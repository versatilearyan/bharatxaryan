"use client";

/**
 * Room game tools (server rooms), live for everyone in the room:
 *  - Scoreboard: a small board on the room; the owner / admins add or take points (+/-) for anyone.
 *  - Lottery: the owner / an admin draws 1–5 random winners from the whole room or only the seats; everyone sees
 *    the names spin and land on the same winners (the server picks).
 *  - Drawing: draw & guess. The drawer gets a secret word and draws; everyone else guesses. A right guess scores
 *    on the scoreboard when it is on (guesser +10, drawer +5). The owner / an admin picks the round time (30 s to
 *    5 min, 90 s at first) and can change it while a round runs.
 * The room menu opens them with openRoomTool("lottery" | "scoreboard" | "drawing").
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Eraser, Minus, Paintbrush, Plus, RefreshCw, Trash2, Trophy, X } from "lucide-react";
import { api } from "@/lib/api/client";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { usePeople } from "@/lib/app/people";
import { ME_ID, useApp } from "@/lib/app/store";
import { myUserIdFromToken } from "@/lib/auth/token";
import { subscribe } from "@/lib/realtime/stomp";
import type { RoomSession } from "./useRoomSession";

const TOOL_EVENT = "panchayat:room-tool";
type ToolKind = "lottery" | "scoreboard" | "drawing";
export function openRoomTool(kind: ToolKind) {
  window.dispatchEvent(new CustomEvent(TOOL_EVENT, { detail: kind }));
}

type Stroke = { p: [number, number][]; c: string; w: number; e?: boolean };
type Lottery = { id: string; pool: "ROOM" | "SEATS"; candidates: string[]; winners: string[]; by: string; at: number };
type Drawing = { round: number; drawerId: string; over: boolean; endsAt: number; seconds?: number; hint: string; letters: number; guessed: string[]; word?: string; strokes: Stroke[] };
type Tools = { scoreboard: { on: boolean; title: string; rows: { userId: string; points: number }[] }; lottery: Lottery | null; drawing: Drawing | null; serverTime?: number; roundSeconds?: number };
type Guess = { id: number; userId: string; text: string; close?: boolean; right?: boolean };

const base = (roomId: string) => `/api/v1/voice-rooms/${encodeURIComponent(roomId)}/tools`;
const call = <T,>(roomId: string, path: string, method: "GET" | "POST" | "PUT" = "POST", body?: unknown) => api<T>(`${base(roomId)}${path}`, { auth: true, method, body });

function usePid() {
  const mine = myUserIdFromToken();
  return useCallback((uid: string) => (mine && uid === mine ? ME_ID : `srv-user:${uid}`), [mine]);
}

/** Mounted once in a server room: listens, and shows the scoreboard, the lottery draw and the drawing board. */
export function RoomTools({ s }: { s: RoomSession }) {
  const roomId = s.room.server?.id;
  const { toast } = useApp();
  const person = usePeople();
  const pid = usePid();
  const me = myUserIdFromToken();
  const [tools, setTools] = useState<Tools | null>(null);
  const [open, setOpen] = useState<ToolKind | null>(null);
  const [draw, setDraw] = useState<Lottery | null>(null);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [incoming, setIncoming] = useState<{ round: number; stroke: Stroke } | null>(null);
  const seq = useRef(0);

  const load = useCallback(() => {
    if (!roomId) return;
    call<Tools>(roomId, "", "GET")
      .then(setTools)
      .catch(() => undefined);
  }, [roomId]);

  // Listen as soon as the room is open (even if voice can't connect); load again once the join has gone through
  const ready = s.participants?.status === "ready";
  useEffect(() => {
    if (ready) load();
  }, [ready, load]);
  useEffect(() => {
    if (!roomId) return;
    load();
    return subscribe(`/topic/voice-rooms/${roomId}/tools`, (body) => {
      const b = body as { type?: string; state?: Tools; lottery?: Lottery; round?: number; stroke?: Stroke; userId?: string; text?: string; close?: boolean; drawerId?: string; why?: string; word?: string; delta?: number; seconds?: number; by?: string };
      if (b.type === "STROKE" && b.stroke) {
        setIncoming({ round: b.round ?? 0, stroke: b.stroke });
        return;
      }
      if (b.state) setTools((t) => ({ ...b.state!, drawing: b.state!.drawing ? { ...b.state!.drawing, word: b.state!.drawing.word ?? (t?.drawing?.round === b.state!.drawing.round ? t?.drawing?.word : undefined) } : null }));
      if (b.type === "LOTTERY" && b.lottery) setDraw(b.lottery);
      if (b.type === "DRAW_START") {
        setGuesses([]);
        // The drawer fetches the secret word
        if (b.drawerId && b.drawerId === me) load();
      }
      if (b.type === "DRAW_WORD" && tools?.drawing?.drawerId === me) load();
      if (b.type === "GUESS" && b.userId && b.text) setGuesses((g) => [...g.slice(-30), { id: ++seq.current, userId: b.userId!, text: b.text!, close: b.close }]);
      if (b.type === "GUESSED" && b.userId) setGuesses((g) => [...g.slice(-30), { id: ++seq.current, userId: b.userId!, text: "", right: true }]);
      if (b.type === "DRAW_TIME" && b.seconds && b.by !== me) toast(`⏱️ Drawing round ka time ab ${timeText(b.seconds)}`);
      if (b.type === "DRAW_END" && b.word) toast(b.why === "TIME_UP" ? `⏰ Time up! Word tha: ${b.word}` : b.why === "ALL_GUESSED" ? `🎉 Sabne guess kar liya: ${b.word}` : `Round khatam: ${b.word}`, "gold");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, load, me]);

  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<ToolKind>).detail);
    window.addEventListener(TOOL_EVENT, on);
    return () => window.removeEventListener(TOOL_EVENT, on);
  }, []);

  if (!roomId) return null;
  const nameOf = (uid: string) => (uid === me ? "You" : person(pid(uid)).name);
  const run = async (p: Promise<unknown>, ok?: string) => {
    try {
      const r = await p;
      if (r && typeof r === "object" && "scoreboard" in (r as object)) setTools(r as Tools);
      if (ok) toast(ok, "gold");
      return true;
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "That didn't work.", "error");
      return false;
    }
  };

  const members = (s.participants?.members ?? []).filter((m) => m.inBackend);

  return (
    <MotionConfig reducedMotion="never">
      {tools?.scoreboard.on ? <ScoreWidget tools={tools} nameOf={nameOf} pid={pid} canEdit={s.canModerate} onOpen={() => setOpen("scoreboard")} /> : null}
      {tools?.drawing ? (
        <DrawingBoard
          roomId={roomId}
          d={tools.drawing}
          me={me}
          canModerate={s.canModerate}
          nameOf={nameOf}
          guesses={guesses}
          incoming={incoming}
          run={run}
          onNext={() => setOpen("drawing")}
        />
      ) : null}
      <AnimatePresence>{draw ? <LotteryDraw key={draw.id} l={draw} nameOf={nameOf} pid={pid} onDone={() => setDraw(null)} /> : null}</AnimatePresence>

      <ScoreSheet open={open === "scoreboard"} onClose={() => setOpen(null)} tools={tools} members={members} nameOf={nameOf} pid={pid} canEdit={s.canModerate} roomId={roomId} run={run} />
      <LotterySheet open={open === "lottery"} onClose={() => setOpen(null)} roomId={roomId} run={run} />
      <DrawStartSheet open={open === "drawing"} onClose={() => setOpen(null)} roomId={roomId} lastSeconds={tools?.roundSeconds ?? 90} members={members} nameOf={nameOf} pid={pid} run={run} />
    </MotionConfig>
  );
}

/* ================================ scoreboard ================================ */

function ScoreWidget({ tools, nameOf, pid, onOpen }: { tools: Tools; nameOf: (u: string) => string; pid: (u: string) => string; canEdit: boolean; onOpen: () => void }) {
  const person = usePeople();
  const [small, setSmall] = useState(false);
  const rows = tools.scoreboard.rows.slice(0, small ? 1 : 3);
  return (
    <motion.div drag dragMomentum={false} className="absolute left-2 top-[calc(var(--st,0px)+108px)] z-30 w-[148px] touch-none rounded-2xl bg-black/55 p-2 text-cream ring-1 ring-gold/40 backdrop-blur-md" aria-label="Scoreboard">
      <button type="button" onClick={() => setSmall((v) => !v)} className="flex w-full items-center gap-1 text-left">
        <Trophy className="h-3.5 w-3.5 text-gold" />
        <span className="min-w-0 flex-1 truncate text-[11px] font-extrabold text-gold">{tools.scoreboard.title}</span>
      </button>
      {rows.length ? (
        <ol className="mt-1 space-y-0.5">
          {rows.map((r, i) => (
            <li key={r.userId} className="flex items-center gap-1.5 text-[11px]">
              <span className="w-3 text-cream/60">{i + 1}</span>
              <PersonAvatar person={{ ...person(pid(r.userId)), frame: "none" }} size={16} />
              <span className="min-w-0 flex-1 truncate">{nameOf(r.userId)}</span>
              <b className={r.points < 0 ? "text-coral" : "text-gold"}>{r.points}</b>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-1 text-[10.5px] text-cream/60">Abhi koi points nahi</p>
      )}
      <button type="button" onClick={onOpen} className="mt-1 w-full rounded-full bg-white/10 py-0.5 text-[10.5px] font-bold text-cream/85">
        Poora board
      </button>
    </motion.div>
  );
}

function ScoreSheet({ open, onClose, tools, members, nameOf, pid, canEdit, roomId, run }: { open: boolean; onClose: () => void; tools: Tools | null; members: { personId: string; userId: string }[]; nameOf: (u: string) => string; pid: (u: string) => string; canEdit: boolean; roomId: string; run: (p: Promise<unknown>, ok?: string) => Promise<boolean> }) {
  const person = usePeople();
  const [step, setStep] = useState(1);
  const score = new Map((tools?.scoreboard.rows ?? []).map((r) => [r.userId, r.points]));
  const ids = useMemo(() => {
    const set = new Set<string>([...members.map((m) => m.userId), ...(tools?.scoreboard.rows ?? []).map((r) => r.userId)]);
    return [...set].sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, tools]);
  const add = (uid: string, d: number) => void run(call(roomId, "/scoreboard/points", "POST", { userId: Number(uid), delta: d }));
  const on = tools?.scoreboard.on ?? false;
  return (
    <BottomSheet open={open} onClose={onClose} title={tools?.scoreboard.title ?? "Scoreboard"} tall>
      <div className="px-4 pb-6">
        {canEdit ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void run(call(roomId, "/scoreboard", "PUT", { on: !on }), on ? "Scoreboard hidden" : "Scoreboard on")} className={`h-9 rounded-full px-4 text-[12.5px] font-extrabold ${on ? "bg-white/10 text-cream" : "bg-gold text-ink"}`}>
              {on ? "Hide board" : "Show board"}
            </button>
            <span className="text-[12px] text-cream/70">Step:</span>
            {[1, 5, 10, 50].map((n) => (
              <button key={n} type="button" onClick={() => setStep(n)} className={`h-8 min-w-9 rounded-full px-2 text-[12px] font-bold ${step === n ? "bg-gold text-ink" : "bg-white/10 text-cream"}`}>
                {n}
              </button>
            ))}
            <button type="button" onClick={() => window.confirm("Sabke points 0 kar dein?") && void run(call(roomId, "/scoreboard/reset"), "Points reset")} className="ml-auto flex h-8 items-center gap-1 rounded-full bg-coral/15 px-3 text-[12px] font-bold text-coral">
              <RefreshCw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        ) : null}
        {ids.length === 0 ? <p className="py-6 text-center text-[13px] text-cream/60">Room mein abhi koi nahi.</p> : null}
        <ul className="space-y-1.5">
          {ids.map((uid, i) => (
            <li key={uid} className="flex items-center gap-2.5 rounded-2xl bg-white/[0.05] px-3 py-2">
              <span className="w-5 text-center text-[12px] font-bold text-cream/50">{i + 1}</span>
              <PersonAvatar person={{ ...person(pid(uid)), frame: "none" }} size={34} />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-cream">{nameOf(uid)}</span>
              {canEdit ? (
                <button type="button" onClick={() => add(uid, -step)} aria-label={`Take ${step} points from ${nameOf(uid)}`} className="grid h-8 w-8 place-items-center rounded-full bg-coral/20 text-coral">
                  <Minus className="h-4 w-4" />
                </button>
              ) : null}
              <b className={`w-12 text-center font-display text-[16px] ${(score.get(uid) ?? 0) < 0 ? "text-coral" : "text-gold"}`}>{score.get(uid) ?? 0}</b>
              {canEdit ? (
                <button type="button" onClick={() => add(uid, step)} aria-label={`Give ${step} points to ${nameOf(uid)}`} className="grid h-8 w-8 place-items-center rounded-full bg-[#2ea44f]/25 text-[#7dff9a]">
                  <Plus className="h-4 w-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </BottomSheet>
  );
}

/* ================================ lottery ================================ */

function LotterySheet({ open, onClose, roomId, run }: { open: boolean; onClose: () => void; roomId: string; run: (p: Promise<unknown>, ok?: string) => Promise<boolean> }) {
  const [pool, setPool] = useState<"ROOM" | "SEATS">("ROOM");
  const [count, setCount] = useState(1);
  const [me, setMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const ok = await run(call(roomId, "/lottery", "POST", { pool, count, includeMe: me }));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <BottomSheet open={open} onClose={onClose} title="🎰 Lottery">
      <div className="space-y-4 px-4 pb-6">
        <div>
          <p className="mb-1.5 text-[12px] font-bold text-cream/70">Kisme se chunna hai?</p>
          <div className="grid grid-cols-2 gap-2">
            {(["ROOM", "SEATS"] as const).map((p) => (
              <button key={p} type="button" onClick={() => setPool(p)} aria-pressed={pool === p} className={`rounded-2xl p-3 text-left ring-2 ${pool === p ? "bg-gold/15 ring-gold" : "bg-white/[0.05] ring-white/10"}`}>
                <span className="block text-[20px]">{p === "ROOM" ? "🏠" : "🪑"}</span>
                <span className="block text-[13.5px] font-extrabold text-cream">{p === "ROOM" ? "Poora room" : "Sirf seats"}</span>
                <span className="block text-[11px] text-cream/60">{p === "ROOM" ? "Room mein sab log" : "Jo mic seat pe baithe hain"}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[12px] font-bold text-cream/70">Kitne winners?</p>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setCount(n)} className={`h-10 flex-1 rounded-full text-[14px] font-extrabold ${count === n ? "bg-gold text-ink" : "bg-white/10 text-cream"}`}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-cream/80">
          <input type="checkbox" checked={me} onChange={(e) => setMe(e.target.checked)} className="h-4 w-4 accent-[#e7bc72]" /> Mujhe bhi shaamil karo
        </label>
        <button type="button" disabled={busy} onClick={() => void go()} className="h-12 w-full rounded-full bg-gradient-to-b from-[#ffe9a8] to-[#e7a93a] font-display text-[15px] font-black text-[#5a1a00] disabled:opacity-60">
          {busy ? "Chun rahe hain…" : "🎰 Lottery chalao"}
        </button>
        <p className="text-center text-[11px] text-cream/55">Server random chunta hai. Room mein sabko same winner dikhega.</p>
      </div>
    </BottomSheet>
  );
}

/** Everyone: names spin on a reel, slow down, and land on the winners. */
function LotteryDraw({ l, nameOf, pid, onDone }: { l: Lottery; nameOf: (u: string) => string; pid: (u: string) => string; onDone: () => void }) {
  const person = usePeople();
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const pool = l.candidates.length ? l.candidates : l.winners;
  useEffect(() => {
    let k = 0;
    let delay = 60;
    let t: number;
    const tick = () => {
      k++;
      setI(k);
      delay *= 1.12;
      if (delay < 420) t = window.setTimeout(tick, delay);
      else setDone(true);
    };
    t = window.setTimeout(tick, delay);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(onDone, 6000);
    return () => window.clearTimeout(t);
  }, [done, onDone]);
  const spinning = pool[i % pool.length];
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-[70] grid place-items-center bg-black/65 px-6 backdrop-blur-sm" role="dialog" aria-label="Lottery">
      <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="relative w-full max-w-[300px] rounded-3xl bg-gradient-to-b from-[#3a1d5c] to-[#140b22] p-5 text-center ring-2 ring-gold/60">
        <button type="button" onClick={onDone} aria-label="Close" className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/10 text-cream">
          <X className="h-4 w-4" />
        </button>
        <p className="font-display text-[18px] font-black text-gold">🎰 Lottery</p>
        <p className="text-[11.5px] text-cream/60">{l.pool === "SEATS" ? "Seats" : "Poora room"} · {pool.length} log</p>
        {!done ? (
          <div className="mt-4 flex flex-col items-center gap-2">
            <PersonAvatar person={{ ...person(pid(spinning)), frame: "none" }} size={72} />
            <p className="font-display text-[17px] font-extrabold text-white">{nameOf(spinning)}</p>
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-[13px] font-bold text-cream/80">{l.winners.length > 1 ? "Winners 🎉" : "Winner 🎉"}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              {l.winners.map((w, k) => (
                <motion.div key={w} initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: k * 0.15, type: "spring", stiffness: 260, damping: 14 }} className="flex w-20 flex-col items-center">
                  <span className="rounded-full p-[3px] ring-2 ring-gold shadow-[0_0_20px_rgba(231,188,114,0.7)]">
                    <PersonAvatar person={{ ...person(pid(w)), frame: "none" }} size={56} />
                  </span>
                  <span className="mt-1 w-full truncate text-[12px] font-extrabold text-gold">{nameOf(w)}</span>
                </motion.div>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

/* ================================ drawing ================================ */

const DRAW_TIMES = [30, 60, 90, 120, 180, 300];
const timeText = (s: number) => (s < 60 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s / 60} min`);


function DrawStartSheet({ open, onClose, roomId, lastSeconds, members, nameOf, pid, run }: { open: boolean; onClose: () => void; roomId: string; lastSeconds: number; members: { userId: string }[]; nameOf: (u: string) => string; pid: (u: string) => string; run: (p: Promise<unknown>, ok?: string) => Promise<boolean> }) {
  const person = usePeople();
  const [seconds, setSeconds] = useState(lastSeconds);
  useEffect(() => {
    if (open) setSeconds(lastSeconds);
  }, [open, lastSeconds]);
  const start = async (uid: string) => {
    if (await run(call(roomId, "/drawing/start", "POST", { drawerId: Number(uid), seconds }), "✏️ Drawing round shuru")) onClose();
  };
  return (
    <BottomSheet open={open} onClose={onClose} title="✏️ Drawing: kaun banayega?" tall>
      <div className="px-4 pb-6">
        <p className="mb-3 text-[12px] text-cream/65">Jise chunoge use ek secret word milega. Woh draw karega, baaki {timeText(seconds)} mein guess karenge. Scoreboard on ho to sahi guess pe +10, drawer ko +5.</p>
        <p className="mb-1.5 text-[12px] font-bold text-cream/80">⏱️ Round ka time</p>
        <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Round time">
          {DRAW_TIMES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={seconds === s} onClick={() => setSeconds(s)} className={`h-8 rounded-full px-3 text-[12px] font-bold ${seconds === s ? "bg-gold text-ink" : "bg-white/10 text-cream"}`}>
              {timeText(s)}
            </button>
          ))}
        </div>
        <ul className="space-y-1.5">
          {members.map((m) => (
            <li key={m.userId}>
              <button type="button" onClick={() => void start(m.userId)} className="flex w-full items-center gap-2.5 rounded-2xl bg-white/[0.05] px-3 py-2 text-left active:bg-white/10">
                <PersonAvatar person={{ ...person(pid(m.userId)), frame: "none" }} size={34} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-cream">{nameOf(m.userId)}</span>
                <Paintbrush className="h-4 w-4 text-gold" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </BottomSheet>
  );
}

const COLORS = ["#ffffff", "#111111", "#ff4d5e", "#ffb020", "#ffe14d", "#3ddc97", "#3d9bff", "#a46bff", "#ff7ab8", "#8b5a2b"];

function DrawingBoard({ roomId, d, me, canModerate, nameOf, guesses, incoming, run, onNext }: { roomId: string; d: Drawing; me: string | null; canModerate: boolean; nameOf: (u: string) => string; guesses: Guess[]; incoming: { round: number; stroke: Stroke } | null; run: (p: Promise<unknown>, ok?: string) => Promise<boolean>; onNext: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawer = me !== null && d.drawerId === me;
  const [color, setColor] = useState("#ffffff");
  const [width, setWidth] = useState(5);
  const [eraser, setEraser] = useState(false);
  const [guess, setGuess] = useState("");
  const [now, setNow] = useState(Date.now());
  const [min, setMin] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const cur = useRef<[number, number][] | null>(null);
  const strokes = useRef<Stroke[]>([]);
  const iGuessed = me !== null && d.guessed.includes(me);

  const paint = useCallback((st: Stroke) => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || st.p.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = st.e ? "destination-out" : "source-over";
    ctx.strokeStyle = st.c;
    ctx.lineWidth = (st.w * c.width) / 320;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(st.p[0][0] * c.width, st.p[0][1] * c.height);
    for (const [x, y] of st.p.slice(1)) ctx.lineTo(x * c.width, y * c.height);
    if (st.p.length === 1) ctx.lineTo(st.p[0][0] * c.width + 0.1, st.p[0][1] * c.height);
    ctx.stroke();
    ctx.restore();
  }, []);
  const repaint = useCallback(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const st of strokes.current) paint(st);
  }, [paint]);

  // The board from the server (new round, clear, or joining late)
  useEffect(() => {
    strokes.current = [...d.strokes];
    repaint();
  }, [d.round, d.strokes, repaint]);
  // Live strokes from the drawer
  useEffect(() => {
    if (!incoming || incoming.round !== d.round || drawer) return;
    strokes.current.push(incoming.stroke);
    paint(incoming.stroke);
  }, [incoming, d.round, drawer, paint]);
  useEffect(() => {
    if (d.over) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [d.over]);

  const at = (e: RPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!drawer || d.over) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    cur.current = [at(e)];
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!cur.current) return;
    const p = at(e);
    const last = cur.current[cur.current.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.004) return;
    cur.current.push(p);
    paint({ p: [last, p], c: color, w: width, e: eraser });
  };
  const up = () => {
    const pts = cur.current;
    cur.current = null;
    if (!pts || pts.length === 0) return;
    const st: Stroke = { p: pts.slice(0, 400), c: color, w: width, ...(eraser ? { e: true } : {}) };
    strokes.current.push(st);
    if (pts.length === 1) paint(st);
    void api(`${base(roomId)}/drawing/stroke`, { auth: true, method: "POST", body: { points: st.p, color: st.c, width: st.w, eraser } }).catch(() => undefined);
  };
  const sendGuess = async () => {
    const g = guess.trim();
    if (!g) return;
    setGuess("");
    try {
      const r = await api<{ correct?: boolean }>(`${base(roomId)}/drawing/guess`, { auth: true, method: "POST", body: { text: g } });
      if (r?.correct) navigator.vibrate?.(30);
    } catch (e) {
      setGuess(g);
      void run(Promise.reject(e));
    }
  };
  const left = Math.max(0, Math.ceil((d.endsAt - now) / 1000));

  return (
    <motion.div drag={min} dragMomentum={false} className={`absolute inset-x-2 z-40 rounded-3xl bg-[#16101f]/95 p-2.5 ring-1 ring-gold/40 shadow-2xl backdrop-blur ${min ? "top-[calc(var(--st,0px)+60px)] w-[180px]" : "top-[calc(var(--st,0px)+60px)]"}`} aria-label="Drawing game">
      <div className="flex items-center gap-2">
        <Paintbrush className="h-4 w-4 shrink-0 text-gold" />
        <p className="min-w-0 flex-1 truncate text-[12px] font-bold text-cream">
          {d.over ? (
            <>
              Word tha: <b className="text-gold">{d.word}</b>
            </>
          ) : drawer ? (
            <>
              Draw karo: <b className="text-gold">{d.word ?? "…"}</b>
            </>
          ) : (
            <>
              {nameOf(d.drawerId)} draw kar rahe hain · <span className="font-mono tracking-widest text-gold">{d.hint}</span>
            </>
          )}
        </p>
        {!d.over ? (
          canModerate ? (
            <button type="button" onClick={() => setTimeOpen((v) => !v)} aria-label="Time badlo" className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ring-gold/50 ${left <= 10 ? "bg-coral text-white" : "bg-white/10 text-cream"}`}>
              ⏱️ {left}s
            </button>
          ) : (
            <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${left <= 10 ? "bg-coral text-white" : "bg-white/10 text-cream"}`}>{left}s</span>
          )
        ) : null}
        <button type="button" onClick={() => setMin((v) => !v)} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-cream" aria-label={min ? "Bada karo" : "Chhota karo"}>
          {min ? "▢" : "–"}
        </button>
      </div>
      {timeOpen && canModerate && !d.over ? (
        <div className="mt-2 rounded-2xl bg-white/[0.06] p-2">
          <p className="text-[11px] font-bold text-cream/70">Ab se kitna time? (agle rounds bhi itne ke)</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {DRAW_TIMES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setTimeOpen(false);
                  void run(call(roomId, "/drawing/time", "POST", { seconds: s }), `⏱️ Time ${timeText(s)} set`);
                }}
                className={`h-7 rounded-full px-2.5 text-[11.5px] font-bold ${d.seconds === s ? "bg-gold text-ink" : "bg-white/10 text-cream"}`}
              >
                {timeText(s)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {min ? null : (
        <>
          <div className="relative mt-2 overflow-hidden rounded-2xl bg-[#241a33] ring-1 ring-white/10" style={{ aspectRatio: "4 / 3" }}>
            <canvas
              ref={canvas}
              width={640}
              height={480}
              className={`absolute inset-0 h-full w-full ${drawer && !d.over ? "cursor-crosshair touch-none" : ""}`}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            />
            {d.guessed.length ? <span className="absolute right-2 top-2 rounded-full bg-[#2ea44f]/80 px-2 py-0.5 text-[10.5px] font-bold text-white">✓ {d.guessed.length} ne guess kiya</span> : null}
          </div>
          {drawer && !d.over ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => (setColor(c), setEraser(false))} aria-label={`Colour ${c}`} className={`h-6 w-6 rounded-full ring-2 ${color === c && !eraser ? "ring-gold" : "ring-white/20"}`} style={{ background: c }} />
              ))}
              <button type="button" onClick={() => setEraser((v) => !v)} aria-pressed={eraser} aria-label="Eraser" className={`grid h-7 w-7 place-items-center rounded-full ${eraser ? "bg-gold text-ink" : "bg-white/10 text-cream"}`}>
                <Eraser className="h-3.5 w-3.5" />
              </button>
              <input type="range" min={2} max={24} value={width} onChange={(e) => setWidth(Number(e.target.value))} aria-label="Brush size" className="w-20 accent-[#e7bc72]" />
              <button type="button" onClick={() => void run(call(roomId, "/drawing/clear"))} aria-label="Clear the board" className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-cream">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              {strokes.current.length === 0 ? (
                <button type="button" onClick={() => void run(call(roomId, "/drawing/word"))} className="h-7 rounded-full bg-white/10 px-2.5 text-[11px] font-bold text-cream">
                  Naya word
                </button>
              ) : null}
            </div>
          ) : null}
          {!drawer && !d.over ? (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void sendGuess();
              }}
            >
              <input value={guess} onChange={(e) => setGuess(e.target.value.slice(0, 40))} disabled={iGuessed} placeholder={iGuessed ? "✓ Aapne sahi guess kiya!" : "Guess likho…"} className="h-10 min-w-0 flex-1 rounded-full bg-white/10 px-4 text-[13px] text-cream placeholder:text-cream/45 focus:outline-none focus:ring-2 focus:ring-gold/50" aria-label="Your guess" />
              <button type="submit" disabled={iGuessed || !guess.trim()} className="h-10 rounded-full bg-gold px-4 text-[13px] font-extrabold text-ink disabled:opacity-50">
                Guess
              </button>
            </form>
          ) : null}
          {guesses.length ? (
            <ul className="no-scrollbar mt-2 flex max-h-16 flex-col-reverse gap-0.5 overflow-y-auto text-[11.5px]">
              {[...guesses].reverse().map((g) => (
                <li key={g.id} className={g.right ? "font-bold text-[#7dff9a]" : "text-cream/75"}>
                  {g.right ? `✓ ${nameOf(g.userId)} ne sahi guess kiya!` : `${nameOf(g.userId)}: ${g.text}${g.close ? " (bahut paas!)" : ""}`}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-2 flex justify-end gap-2">
            {!d.over && (drawer || canModerate) ? (
              <button type="button" onClick={() => void run(call(roomId, "/drawing/end"))} className="h-8 rounded-full bg-white/10 px-3 text-[11.5px] font-bold text-cream">
                Round khatam
              </button>
            ) : null}
            {d.over && canModerate ? (
              <button type="button" onClick={onNext} className="h-8 rounded-full bg-gold px-3 text-[11.5px] font-extrabold text-ink">
                Agla round
              </button>
            ) : null}
            {canModerate ? (
              <button type="button" onClick={() => void run(call(roomId, "/drawing/close"))} className="h-8 rounded-full bg-coral/20 px-3 text-[11.5px] font-bold text-coral">
                Band karo
              </button>
            ) : null}
          </div>
        </>
      )}
    </motion.div>
  );
}
