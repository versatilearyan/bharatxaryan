"use client";

/**
 * The village, drawn on a canvas. The server owns the game; this draws what it says and walks your own villager at once
 * (the same speed and walls as the server), so the controls feel instant. Other people are smoothed toward the latest
 * position the server sent. Controls: a joystick (touch), W A S D or the arrow keys.
 * The village is drawn in 3D (village3d.ts): the flat ground once into one picture, every building / tree once into
 * its own picture; each frame only copies them, sorted with the people so everyone walks behind and in front of things.
 */
import { useEffect, useRef } from "react";
import { publish } from "@/lib/realtime/stomp";
import { SUIT_COLORS, drawAcc, drawHat } from "./looks";
import { buildSprites, covers, drawGround, type Sprite } from "./village3d";
import { GADDAR_COLORS, gaddarMoveDest, type GaddarMap, type GaddarMe, type GaddarPlayer, type GaddarSnap, type GaddarTaskKind } from "@/lib/api/gaddar";

export type FieldControls = { work: boolean };
/** A puff of smoke where a gaddaar went into or came out of a vent. */
export type FieldEffect = { x: number; y: number; at: number; inVent: boolean };
export type Near = { task: boolean; taskId: number; taskKind: GaddarTaskKind | null; body: boolean; chaupal: boolean; victim: boolean; vent: boolean; fix: boolean };

type Props = {
  roomId: string;
  map: GaddarMap;
  myId: string;
  players: GaddarPlayer[];
  me: GaddarMe | undefined;
  snapRef: React.MutableRefObject<GaddarSnap | null>;
  controls: React.MutableRefObject<FieldControls>;
  /** The joystick writes its direction here (-1..1). */
  stick: React.MutableRefObject<{ x: number; y: number }>;
  effects: React.MutableRefObject<FieldEffect[]>;
  /** While a little kaam game is open the villager stands still. */
  frozen: boolean;
  /** Called a few times a second with what is near you, to light the buttons. */
  onNear: (n: Near) => void;
  /** Called once the village has been drawn (the loading screen waits for it). */
  onReady: () => void;
};

const VIEW_W = 760;
const LAYER = 1.5; // the still village is drawn once at this scale and then only copied
const KILL_RANGE = 85, REPORT_RANGE = 110, EMERGENCY_RANGE = 100, TASK_RANGE = 70, FIX_RANGE = 75, VENT_RANGE = 60;

/** Profile pictures, loaded once. null = not ready (or it failed): the character keeps a plain face. */
const PHOTOS = new Map<string, HTMLImageElement | "bad">();
function photoOf(url?: string): HTMLImageElement | null {
  if (!url) return null;
  const have = PHOTOS.get(url);
  if (have === "bad") return null;
  if (have) return have.complete && have.naturalWidth > 0 ? have : null;
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.onerror = () => PHOTOS.set(url, "bad");
  img.src = url;
  PHOTOS.set(url, img);
  return null;
}

/** Loads everyone's picture before the round starts (resolves when all are in or failed, or after maxMs). */
export function preloadPhotos(urls: (string | undefined)[], maxMs = 4000): Promise<void> {
  const list = [...new Set(urls.filter((u): u is string => !!u))];
  return new Promise((done) => {
    let left = list.length;
    if (!left) return done();
    const t = window.setTimeout(done, maxMs);
    const one = () => {
      if (--left <= 0) {
        window.clearTimeout(t);
        done();
      }
    };
    for (const u of list) {
      photoOf(u);
      const img = PHOTOS.get(u);
      if (!img || img === "bad" || (img.complete && img.naturalWidth > 0)) one();
      else {
        img.addEventListener("load", one, { once: true });
        img.addEventListener("error", one, { once: true });
      }
    }
  });
}

function blocked(map: GaddarMap, x: number, y: number) {
  const r = map.radius;
  if (x < r || y < r || x > map.w - r || y > map.h - r) return true;
  for (const w of map.walls) {
    const cx = Math.max(w.x, Math.min(x, w.x + w.w));
    const cy = Math.max(w.y, Math.min(y, w.y + w.h));
    if (Math.hypot(x - cx, y - cy) < r) return true;
  }
  return false;
}

export function GaddarField({ roomId, map, myId, players, me, snapRef, controls, stick, effects, frozen, onNear, onReady }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ players, me, map, frozen });
  live.current = { players, me, map, frozen };
  const nearRef = useRef(onNear);
  nearRef.current = onNear;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const keys = new Set<string>();
    const onKey = (e: KeyboardEvent, down: boolean) => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", " "].includes(k)) {
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
        if (down) keys.add(k);
        else keys.delete(k);
        if (k === " ") controls.current.work = down;
        e.preventDefault();
      }
    };
    const kd = (e: KeyboardEvent) => onKey(e, true);
    const ku = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);

    // Positions: mine (predicted) and everyone else's (smoothed toward the server)
    const pos = new Map<string, { x: number; y: number; tx: number; ty: number; alive: boolean; moving: boolean; face: number }>();
    let mine = { x: map.meeting[0], y: map.meeting[1], init: false };
    let last = performance.now();
    let sentAt = 0;
    let sent = { dx: 0, dy: 0, work: false };
    let nearAt = 0;
    let raf = 0;
    let t = 0;
    // Lite phones run the village at about 30 frames a second (half the work, far less heat); others at the screen's rate
    const lite = document.documentElement.hasAttribute("data-lite");
    let drawnAt = 0;

    const resize = () => {
      // Layout size, not the on-screen box: the same when the page is turned sideways with CSS
      // Lite phones (and the Android app) draw at a lower resolution: much less work for the GPU, less heat
      const dpr = Math.min(lite ? 1.1 : 1.5, window.devicePixelRatio || 1);
      cv.width = Math.max(2, Math.round(cv.clientWidth * dpr));
      cv.height = Math.max(2, Math.round(cv.clientHeight * dpr));
    };
    // The still village (ground, buildings, trees) is drawn once; every frame only copies the part in view
    const layer = document.createElement("canvas");
    layer.width = Math.round(map.w * LAYER);
    layer.height = Math.round(map.h * LAYER);
    const lctx = layer.getContext("2d");
    if (lctx) {
      lctx.scale(LAYER, LAYER);
      drawGround(lctx, map);
    }
    // Lite phones keep the tall things at a lower resolution (less memory)
    const sprites = buildSprites(map, lite ? 1 : LAYER);
    window.setTimeout(() => readyRef.current(), 50);
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (lite && now - drawnAt < 31) return;
      drawnAt = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const { players: plist, me: my, map: m, frozen: still } = live.current;
      const snap = snapRef.current;
      const meInfo = plist.find((p) => p.id === myId);
      const alive = my ? my.alive : meInfo?.alive !== false;
      const inVent = !!my?.vent;

      // Server positions
      if (snap) {
        for (const [id, x, y, a, mv] of snap.p) {
          const cur = pos.get(id);
          if (!cur) pos.set(id, { x, y, tx: x, ty: y, alive: a === 1, moving: mv === 1, face: 1 });
          else {
            cur.tx = x;
            cur.ty = y;
            cur.alive = a === 1;
            cur.moving = mv === 1;
          }
          if (id === myId && !mine.init) mine = { x, y, init: true };
        }
        // Someone gone from the picture (in a vent, or left): stop drawing them
        const present = new Set(snap.p.map((q) => q[0]));
        for (const id of [...pos.keys()]) if (!present.has(id) && id !== myId) pos.delete(id);
      }

      // My own walking, at once
      let dx = stick.current.x, dy = stick.current.y;
      if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
      if (keys.has("d") || keys.has("arrowright")) dx += 1;
      if (keys.has("w") || keys.has("arrowup")) dy -= 1;
      if (keys.has("s") || keys.has("arrowdown")) dy += 1;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      if (controls.current.work || still || inVent) {
        dx = 0;
        dy = 0;
      }
      if (inVent && my?.vent) {
        mine = { x: my.vent.x, y: my.vent.y, init: true };
      } else if (mine.init) {
        const nx = mine.x + dx * m.speed * dt;
        const ny = mine.y + dy * m.speed * dt;
        if (!alive) {
          mine.x = Math.max(m.radius, Math.min(m.w - m.radius, nx));
          mine.y = Math.max(m.radius, Math.min(m.h - m.radius, ny));
        } else {
          if (!blocked(m, nx, mine.y)) mine.x = nx;
          if (!blocked(m, mine.x, ny)) mine.y = ny;
        }
        // Follow the server: a big difference (a meeting, a vent) snaps; a small one only when standing still
        const s = pos.get(myId);
        if (s) {
          const err = Math.hypot(s.tx - mine.x, s.ty - mine.y);
          if (err > 120) {
            mine.x = s.tx;
            mine.y = s.ty;
          } else if (dx === 0 && dy === 0 && err > 1) {
            const k = 1 - Math.exp(-dt * 8);
            mine.x += (s.tx - mine.x) * k;
            mine.y += (s.ty - mine.y) * k;
          }
        }
        if (dx !== 0) {
          const me2 = pos.get(myId);
          if (me2) me2.face = dx > 0 ? 1 : -1;
        }
      }

      // Tell the server (about 15 times a second while it changes, once a second otherwise)
      const wantWork = controls.current.work && !inVent;
      if (now - sentAt > 66 && (Math.abs(dx - sent.dx) > 0.02 || Math.abs(dy - sent.dy) > 0.02 || wantWork !== sent.work || now - sentAt > 1000)) {
        sentAt = now;
        sent = { dx, dy, work: wantWork };
        // Offline for a moment (reconnecting): keep drawing; the next send goes once the line is back
        try {
          publish(gaddarMoveDest(roomId), { dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100, work: wantWork });
        } catch {
          sentAt = now - 750; // try again in a quarter second
        }
      }

      // Smooth the others
      for (const [id, p] of pos) {
        if (id === myId) {
          p.x = mine.x;
          p.y = mine.y;
          continue;
        }
        const k = 1 - Math.exp(-dt * 14);
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
        if (Math.abs(p.tx - p.x) > 1) p.face = p.tx > p.x ? 1 : -1;
      }

      // What is near me
      if (now - nearAt > 200 && mine.init) {
        nearAt = now;
        let taskId = 0;
        let taskKind: GaddarTaskKind | null = null;
        let best = TASK_RANGE;
        for (const tk of my?.tasks ?? []) {
          const d = Math.hypot(tk.x - mine.x, tk.y - mine.y);
          if (tk.p < 1 && d <= best) {
            best = d;
            taskId = tk.id;
            taskKind = tk.kind;
          }
        }
        const body = !!snap?.b.some((b) => Math.hypot(b[1] - mine.x, b[2] - mine.y) <= REPORT_RANGE);
        const chaupal = Math.hypot(m.meeting[0] - mine.x, m.meeting[1] - mine.y) <= EMERGENCY_RANGE;
        let victim = false;
        if (my?.role === "GADDAR" && !inVent) {
          for (const [id, p] of pos) {
            if (id !== myId && p.alive && !my.mates.includes(id) && Math.hypot(p.x - mine.x, p.y - mine.y) <= KILL_RANGE) victim = true;
          }
        }
        const nearVent = my?.role === "GADDAR" && !inVent && m.vents.some((v) => Math.hypot(v.x - mine.x, v.y - mine.y) <= VENT_RANGE);
        let fix = false;
        if (snap?.sb && my?.role !== "GADDAR" && alive) {
          const pts: [number, number][] = snap.sb[0] === "L" ? [m.lightFix] : m.reactor;
          fix = pts.some((q) => Math.hypot(q[0] - mine.x, q[1] - mine.y) <= FIX_RANGE);
        }
        nearRef.current({ task: taskId !== 0, taskId, taskKind, body, chaupal, victim, vent: !!nearVent, fix });
      }

      draw(ctx, cv, layer, sprites, m, plist, my, snap, pos, mine, myId, alive, inVent, effects.current, t, lite);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      // free the pictures at once (iPhones count canvas memory strictly)
      for (const sp of sprites) {
        sp.img.width = 0;
        sp.img.height = 0;
      }
      layer.width = 0;
      layer.height = 0;
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      try {
        publish(gaddarMoveDest(roomId), { dx: 0, dy: 0, work: false });
      } catch {
        /* offline: the server stops you on its own */
      }
    };
  }, [roomId, map, myId, snapRef, controls, stick, effects]);

  return <canvas ref={canvas} className="h-full w-full touch-none select-none" aria-label="Village" />;
}

/* ---------------- drawing ---------------- */

type PosMap = Map<string, { x: number; y: number; tx: number; ty: number; alive: boolean; moving: boolean; face: number }>;

function draw(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, layer: HTMLCanvasElement, sprites: Sprite[], m: GaddarMap, plist: GaddarPlayer[], my: GaddarMe | undefined, snap: GaddarSnap | null, pos: PosMap, mine: { x: number; y: number; init: boolean }, myId: string, alive: boolean, inVent: boolean, effects: FieldEffect[], t: number, lite = false) {
  const W = cv.width, H = cv.height;
  // Show about 760 world pixels across, but never more than the map is tall (a tall phone zooms in a little)
  const scale = Math.max(W / VIEW_W, H / m.h);
  const viewW = W / scale;
  const viewH = H / scale;
  const camX = Math.max(0, Math.min(m.w - viewW, mine.x - viewW / 2));
  const camY = Math.max(0, Math.min(m.h - viewH, mine.y - viewH / 2));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#1c2a1c";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(layer, camX * LAYER, camY * LAYER, viewW * LAYER, viewH * LAYER, 0, 0, W, H);
  ctx.setTransform(scale, 0, 0, scale, -camX * scale, -camY * scale);

  // Cloud shadows drifting slowly over the village (not on lite phones)
  if (!lite) {
    for (let i = 0; i < 3; i++) {
      const span = m.w + 900;
      const cx = ((t * (14 + i * 5) + i * 700) % span) - 450;
      const cy = (m.h * (0.2 + i * 0.3) + Math.sin(t * 0.05 + i) * 60) % m.h;
      if (cx + 420 < camX || cx - 420 > camX + viewW || cy + 260 < camY || cy - 260 > camY + viewH) continue;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.6);
      const g = ctx.createRadialGradient(0, 0, 40, 0, 0, 380);
      g.addColorStop(0, "rgba(8,16,30,0.16)");
      g.addColorStop(1, "rgba(8,16,30,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-380, -380, 760, 760);
      ctx.restore();
    }
  }

  const sab = snap?.sb;
  const lightsOut = sab?.[0] === "L";

  // The Sarpanch's bell at the baithak spot: a little wooden frame with a brass bell that swings
  {
    const [bx, by] = m.meeting;
    const glow = ctx.createRadialGradient(bx, by, 4, bx, by, 46);
    glow.addColorStop(0, `rgba(255,214,110,${0.35 + Math.sin(t * 3) * 0.1})`);
    glow.addColorStop(1, "rgba(255,214,110,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(bx - 46, by - 46, 92, 92);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(bx + 8, by + 6, 30, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#6b4423";
    ctx.fillRect(bx - 24, by - 52, 6, 54);
    ctx.fillRect(bx + 18, by - 52, 6, 54);
    ctx.fillStyle = "#8a5a32";
    ctx.fillRect(bx - 28, by - 58, 56, 8);
    ctx.save();
    ctx.translate(bx, by - 50);
    ctx.rotate(Math.sin(t * 2.4) * 0.18);
    const bell = ctx.createLinearGradient(-14, 0, 14, 0);
    bell.addColorStop(0, "#fff0b0");
    bell.addColorStop(0.45, "#e0b24a");
    bell.addColorStop(1, "#8a5a12");
    ctx.fillStyle = bell;
    ctx.beginPath();
    ctx.moveTo(-5, 4);
    ctx.quadraticCurveTo(-7, 14, -15, 28);
    ctx.lineTo(15, 28);
    ctx.quadraticCurveTo(7, 14, 5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#7a5a10";
    ctx.beginPath();
    ctx.arc(0, 30, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // The vent you're hiding in (the grates themselves are part of the ground)
  if (inVent && my?.vent) {
    ctx.strokeStyle = "#ff6b6b";
    ctx.lineWidth = 4;
    ctx.strokeRect(my.vent.x - 28, my.vent.y - 19, 56, 38);
  }

  // Sabotage fix points
  if (sab) {
    const pts: [number, number, string][] = sab[0] === "L" ? [[m.lightFix[0], m.lightFix[1], "Bijli ka box"]] : [[m.reactor[0][0], m.reactor[0][1], "Pump 1"], [m.reactor[1][0], m.reactor[1][1], "Pump 2"]];
    for (const [x, y, label] of pts) {
      ctx.beginPath();
      ctx.arc(x, y, 30 + Math.sin(t * 6) * 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,60,60,0.35)";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#ff4d4d";
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, x, y - 40);
      ctx.fillText(sab[0] === "L" ? "💡" : "💧", x, y + 6);
    }
  }

  // My tasks: a glowing ring on the ground with a beam of light and a floating marker
  if (my) {
    for (const tk of my.tasks) {
      const done = tk.p >= 1;
      const col = done ? "61,200,110" : "255,206,64";
      const pulse = done ? 0 : Math.sin(t * 4) * 0.5 + 0.5;
      ctx.save();
      ctx.translate(tk.x, tk.y);
      ctx.save();
      ctx.scale(1, 0.5);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
      glow.addColorStop(0, `rgba(${col},${0.45 + pulse * 0.2})`);
      glow.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(-44, -44, 88, 88);
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(${col},0.95)`;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (!done) {
        const beam = ctx.createLinearGradient(0, -70, 0, 0);
        beam.addColorStop(0, `rgba(${col},0)`);
        beam.addColorStop(1, `rgba(${col},0.35)`);
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(-4, -70);
        ctx.lineTo(4, -70);
        ctx.lineTo(10, 0);
        ctx.closePath();
        ctx.fill();
      }
      // floating marker
      const fy = -46 + Math.sin(t * 2.5 + tk.id) * 4;
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.arc(1.5, fy + 2, 11, 0, Math.PI * 2);
      ctx.fill();
      const mk = ctx.createRadialGradient(-3, fy - 4, 1, 0, fy, 12);
      mk.addColorStop(0, "#fffbe6");
      mk.addColorStop(1, done ? "#2ea44f" : "#f2a81d");
      ctx.fillStyle = mk;
      ctx.beginPath();
      ctx.arc(0, fy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = done ? "#0f3d1c" : "#4a2a00";
      ctx.font = "900 14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(done ? "✓" : "!", 0, fy + 5);
      if (!done && tk.p > 0) {
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.beginPath();
        ctx.roundRect(-30, 16, 60, 8, 4);
        ctx.fill();
        ctx.fillStyle = "#ffd640";
        ctx.beginPath();
        ctx.roundRect(-30, 16, 60 * tk.p, 8, 4);
        ctx.fill();
      }
      ctx.restore();
      if (Math.hypot(tk.x - mine.x, tk.y - mine.y) < 160) {
        ctx.font = "800 13px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillText(tk.name, tk.x + 1, tk.y - 66 + 1);
        ctx.fillStyle = "#fff";
        ctx.fillText(tk.name, tk.x, tk.y - 66);
      }
    }
  }

  // Bodies (laash)
  for (const b of snap?.b ?? []) {
    const info = plist.find((p) => p.id === b[0]);
    ctx.save();
    ctx.translate(b[1], b[2]);
    ctx.rotate(-0.4);
    ctx.fillStyle = GADDAR_COLORS[(info?.color ?? 0) % GADDAR_COLORS.length];
    ctx.beginPath();
    ctx.ellipse(0, 6, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f2c9a0";
    ctx.beginPath();
    ctx.arc(-18, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-23, -4);
    ctx.lineTo(-17, 2);
    ctx.moveTo(-17, -4);
    ctx.lineTo(-23, 2);
    ctx.stroke();
    ctx.restore();
  }

  // People and everything tall, back to front: whoever stands lower on the map is drawn later (in front)
  const isGaddar = my?.role === "GADDAR";
  const vision = isGaddar ? 340 : lightsOut ? 85 : 260;
  type Item = { y: number; sprite?: Sprite; person?: { id: string; p: PosMap extends Map<string, infer V> ? V : never; info: GaddarPlayer } };
  const items: Item[] = [];
  const vx0 = camX - 60, vx1 = camX + viewW + 60, vy0 = camY - 60, vy1 = camY + viewH + 60;
  for (const sp of sprites) if (sp.x < vx1 && sp.x + sp.w > vx0 && sp.y < vy1 && sp.y + sp.h > vy0) items.push({ y: sp.baseY, sprite: sp });
  const tags: { x: number; y: number; ghost: boolean; name: string; isMe: boolean; mate: boolean }[] = [];
  for (const [id, p] of pos) {
    const info = plist.find((q) => q.id === id);
    if (!info || info.gone) continue;
    const isMe = id === myId;
    if (inVent && isMe) continue;
    if (!p.alive && alive) continue; // the living can't see ghosts
    if (!isMe && alive && Math.hypot(p.x - mine.x, p.y - mine.y) > vision + 30) continue;
    items.push({ y: p.y + 18, person: { id, p, info } });
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) {
    if (it.sprite) {
      const sp = it.sprite;
      // You're behind it: see through it a little so you never lose yourself
      const behind = mine.init && mine.y + 18 < sp.baseY && (covers(sp, mine.x, mine.y - 4) || covers(sp, mine.x, mine.y - 22));
      if (behind) ctx.globalAlpha = 0.5;
      ctx.drawImage(sp.img, sp.x, sp.y, sp.w, sp.h);
      ctx.globalAlpha = 1;
    } else if (it.person) {
      const { id, p, info } = it.person;
      const isMe = id === myId;
      const mate = my?.mates.includes(id) ?? false;
      drawVillager(ctx, p.x, p.y, GADDAR_COLORS[info.color % GADDAR_COLORS.length], p.face, p.moving, t, !p.alive, info.name, isMe, mate, photoOf(info.avatarUrl), info.hat ?? 0, info.suit ?? 0, info.acc ?? 0, false);
      tags.push({ x: p.x, y: p.y, ghost: !p.alive, name: info.name, isMe, mate });
    }
  }
  // Names on top of everything, so a roof never hides who is where
  for (const tg of tags) drawTag(ctx, tg.x, tg.y, tg.name, tg.ghost, tg.isMe, tg.mate);

  // Puffs where a gaddaar went into or came out of a vent
  const nowMs = Date.now();
  for (const e of effects) {
    const age = (nowMs - e.at) / 1000;
    if (age > 1.6) continue;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + age;
      ctx.beginPath();
      ctx.arc(e.x + Math.cos(a) * (10 + age * 28), e.y + Math.sin(a) * (10 + age * 20) - age * 14, 8 + age * 6, 0, Math.PI * 2);
      ctx.fillStyle = "#c9c9d1";
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  while (effects.length && nowMs - effects[0].at > 2000) effects.shift();

  // Fireflies drifting about (cheap: a few dots)
  if (!lightsOut) {
    for (let i = 0; i < 16; i++) {
      const fx = camX + ((i * 197 + t * (6 + (i % 4) * 3) * 10) % viewW);
      const fy = camY + ((i * 113 + Math.sin(t * 0.7 + i) * 40 + 400) % viewH);
      const a = 0.35 + 0.35 * Math.sin(t * 2.2 + i * 1.7);
      ctx.fillStyle = `rgba(255,235,150,${a * 0.35})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,250,200,${a})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fog: the living only see a little way (the traitors a bit further); in a vent the place is dimmed
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (inVent) {
    ctx.fillStyle = "rgba(10,12,24,0.72)";
    ctx.fillRect(0, 0, W, H);
  } else if (alive) {
    const cx = (mine.x - camX) * scale, cy = (mine.y - camY) * scale, r = vision * scale;
    const g = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r);
    g.addColorStop(0, "rgba(8,10,20,0)");
    g.addColorStop(1, lightsOut && !isGaddar ? "rgba(2,3,10,0.97)" : "rgba(8,10,20,0.86)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = "rgba(60,70,120,0.16)";
    ctx.fillRect(0, 0, W, H);
  }
  // Warm late-afternoon light from the top left
  if (!lightsOut && !inVent) {
    const sun = ctx.createLinearGradient(0, 0, W, H);
    sun.addColorStop(0, "rgba(255,214,150,0.10)");
    sun.addColorStop(0.6, "rgba(255,190,120,0.03)");
    sun.addColorStop(1, "rgba(40,20,80,0.10)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
  }
  // A soft dark edge so the middle of the screen stands out
  {
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, "rgba(10,4,24,0)");
    vg.addColorStop(1, "rgba(10,4,24,0.4)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }
  // A red edge while something is being sabotaged
  if (sab) {
    const a = 0.12 + 0.1 * Math.sin(t * 6);
    const g2 = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
    g2.addColorStop(0, "rgba(255,0,0,0)");
    g2.addColorStop(1, `rgba(255,30,30,${a + 0.25})`);
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);
  }
}

export function drawVillager(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, face: number, moving: boolean, t: number, ghost: boolean, name: string, isMe: boolean, mate: boolean, photo: HTMLImageElement | null, hat = 0, suit = 0, acc = 0, tag = true) {
  ctx.save();
  ctx.globalAlpha = ghost ? 0.5 : 1;
  const bob = moving ? Math.sin(t * 14) * 2.5 : 0;
  ctx.translate(x, y + bob);
  ctx.lineJoin = "round";
  // a soft shadow falling to the bottom right (the same sun as the buildings), squashed while stepping
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(6, 22 - bob, 20 - Math.abs(bob), 6.5, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, 21 - bob, 13, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // little puffs of dust at the feet while walking
  if (moving && !ghost) {
    for (let k = 0; k < 3; k++) {
      const ph = (t * 2.2 + k / 3) % 1;
      ctx.fillStyle = `rgba(225,205,165,${0.35 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(-face * (8 + ph * 16) + (k - 1) * 4, 20 - bob - ph * 8, 2.5 + ph * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (isMe) {
    ctx.fillStyle = `${color}33`;
    ctx.beginPath();
    ctx.ellipse(0, 20, 24, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // legs (rounded, lit from the left) and little juttis
  const step = moving ? Math.sin(t * 14) * 4 : 0;
  for (const [lx, lh] of [[-9, 12 + step], [2, 12 - step]] as const) {
    const lg = ctx.createLinearGradient(lx, 0, lx + 7, 0);
    lg.addColorStop(0, "#4a3226");
    lg.addColorStop(1, "#1e120c");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.roundRect(lx, 10, 7, lh, 3);
    ctx.fill();
    ctx.fillStyle = "#8a3b1a";
    ctx.beginPath();
    ctx.ellipse(lx + 3.5 + face * 1.5, 10 + lh, 5, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // kurta
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = "rgba(20,8,30,0.85)";
  ctx.fillStyle = SUIT_COLORS[suit] ?? color;
  ctx.beginPath();
  ctx.roundRect(-16, -12, 32, 31, 11);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(-2, -12, 4, 31);
  // round, 3D-looking body: light from the top left, shade on the lower right
  const sh = ctx.createLinearGradient(-16, -12, 16, 19);
  sh.addColorStop(0, "rgba(255,255,255,0.22)");
  sh.addColorStop(0.55, "rgba(0,0,0,0)");
  sh.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.roundRect(-16, -12, 32, 31, 11);
  ctx.fill();
  // a rim of light on the left edge and a shine on the shoulder: reads as a rounded body
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-14, 14);
  ctx.quadraticCurveTo(-16, -6, -8, -11);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.32)";
  ctx.beginPath();
  ctx.ellipse(-7, -6, 5, 2.6, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // head: the player's own picture when there is one
  {
    const hg = ctx.createRadialGradient(-4, -24, 2, 0, -19, 14);
    hg.addColorStop(0, "#ffe2c2");
    hg.addColorStop(1, "#d9a47a");
    ctx.beginPath();
    ctx.arc(0, -19, 13, 0, Math.PI * 2);
    ctx.fillStyle = hg;
    ctx.fill();
  }
  if (photo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, -19, 12, 0, Math.PI * 2);
    ctx.clip();
    const s2 = Math.max(photo.naturalWidth, photo.naturalHeight) ? 24 / Math.min(photo.naturalWidth, photo.naturalHeight) : 1;
    const w2 = photo.naturalWidth * s2, h2 = photo.naturalHeight * s2;
    ctx.drawImage(photo, -w2 / 2, -19 - h2 / 2, w2, h2);
    ctx.restore();
  } else {
    ctx.fillStyle = "#222";
    ctx.fillRect(face > 0 ? 1 : -7, -22, 3, 4.5);
    ctx.fillRect(face > 0 ? 6 : -2, -22, 3, 4.5);
  }
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = "rgba(20,8,30,0.85)";
  ctx.beginPath();
  ctx.arc(0, -19, 13, 0, Math.PI * 2);
  ctx.stroke();
  drawAcc(ctx, acc);
  drawHat(ctx, hat, color);
  ctx.restore();
  if (tag) drawTag(ctx, x, y, name, ghost, isMe, mate);
}

/** A name tag: a little glass pill above the head. */
function drawTag(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, ghost: boolean, isMe: boolean, mate: boolean) {
  if (!name) return;
  ctx.save();
  ctx.globalAlpha = ghost ? 0.6 : 1;
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  const label = name.length > 12 ? `${name.slice(0, 11)}…` : name;
  const w3 = ctx.measureText(label).width + 16;
  ctx.fillStyle = mate ? "rgba(190,18,40,0.85)" : "rgba(14,8,30,0.62)";
  ctx.beginPath();
  ctx.roundRect(x - w3 / 2, y - 62, w3, 17, 8.5);
  ctx.fill();
  ctx.strokeStyle = isMe ? "#ffe08a" : "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = isMe ? "#ffe08a" : "#fff";
  ctx.fillText(label, x, y - 49.5);
  ctx.restore();
}
