"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isCalm, isLite } from "@/lib/app/graphics";
import { fileKey, fileUrl, warm } from "@/lib/app/svga-store";

type Video = Awaited<ReturnType<import("svga").Parser["load"]>>;

// Each file is downloaded and parsed only once. One parser can't handle two files at the same time (the second one
// never resolves), so there are a few parsers, each with its own line: on a normal phone 3 files are read at once
// (a Bag or Shop full of animations fills in 3x faster), on a weak phone 1 (less memory at a time).
type Lane = { parser: import("svga").Parser | null; queue: Promise<unknown>; waiting: number };
const lanes: Lane[] = [];
function laneCount() {
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-lite") ? 2 : 3;
}
/** The line with the fewest files waiting. */
function pickLane(): Lane {
  while (lanes.length < laneCount()) lanes.push({ parser: null, queue: Promise.resolve(), waiting: 0 });
  return lanes.slice(0, laneCount()).reduce((a, b) => (b.waiting < a.waiting ? b : a));
}
const cache = new Map<string, Promise<Video>>();

/** Download and parse a file ahead of time, so it can play the moment it's shown. */
export function preloadSvga(src: string) {
  // Videos and pictures are fetched by the browser itself; only SVGA needs parsing ahead
  const path = src.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".mp4") || /\.(png|jpe?g|webp|gif|avif)$/.test(path)) return Promise.resolve(undefined);
  return load(src);
}

/**
 * How many parsed files stay in memory. A parsed SVGA holds every picture of the animation decoded, so a few big
 * gifts or VIP frames take tens of MB each; kept forever, a long evening of gifts filled the phone's memory until
 * Android killed the page (in the app: the whole app closed). Only the most recently used ones stay now; an
 * animation still on screen keeps its own copy, so nothing visible disappears.
 */
function cacheLimit() {
  const lite = typeof document !== "undefined" && document.documentElement.hasAttribute("data-lite");
  // Enough that a Bag, a Shop page or a room's gifts stay ready when you come back (no second wait); older ones go
  // first, and their pictures are freed at once (see closeVideo), so memory still stays bounded
  // iPhone Safari closes a page that holds much memory far sooner than Android: it keeps fewer
  const ios = typeof navigator !== "undefined" && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  return ios ? 8 : lite ? 14 : 30;
}

/**
 * The parser decodes every picture of a file into an ImageBitmap (raw pixels: a 10 MB VIP frame is 50-100 MB decoded),
 * and nothing ever freed them: dropping a file from the cache, or destroying its player, left the pixels alive until
 * the browser felt like collecting them. iPhone Safari kills a tab long before that ("A problem repeatedly occurred").
 * Now each file counts the animations using it, and its bitmaps are closed (freed at once) when it has left the
 * cache and nothing on screen uses it any more.
 */
const users = new Map<string, number>();
/** Files dropped from the cache while still on screen: closed when their last animation goes. */
const orphans = new Map<string, Promise<Video>>();

function closeVideo(p: Promise<Video>) {
  p.then((v) => {
    for (const img of Object.values((v as unknown as { images?: Record<string, unknown> }).images ?? {})) {
      if (img && typeof (img as ImageBitmap).close === "function") (img as ImageBitmap).close();
    }
  }).catch(() => undefined);
}

function evict(keep: string) {
  for (const [k, p] of cache) {
    if (cache.size <= cacheLimit()) break;
    if (k === keep) continue;
    cache.delete(k);
    if ((users.get(k) ?? 0) > 0) orphans.set(k, p);
    else closeVideo(p);
  }
}

function acquire(src: string) {
  src = fileKey(src);
  users.set(src, (users.get(src) ?? 0) + 1);
}

function release(src: string) {
  src = fileKey(src);
  const n = (users.get(src) ?? 1) - 1;
  if (n > 0) {
    users.set(src, n);
    return;
  }
  users.delete(src);
  const o = orphans.get(src);
  if (o) {
    orphans.delete(src);
    closeVideo(o);
  }
}

/** Frees a canvas's pixels now (Safari keeps a removed canvas's memory until a later garbage collection). */
function freeCanvas(c: HTMLCanvasElement | OffscreenCanvas | null | undefined) {
  if (!c) return;
  try {
    c.width = 0;
    c.height = 0;
  } catch {
    /* already gone */
  }
}

async function load(src: string) {
  // The same file under a newly signed link (links are re-signed daily) is still the same file: keyed without the signature
  const key = fileKey(src);
  let p = cache.get(key);
  if (p) {
    // Most recently used goes to the end, so the oldest is first in line to be dropped
    cache.delete(key);
    cache.set(key, p);
  } else {
    // The file comes from the phone's own store when it was downloaded before (no wait for the internet); the
    // download starts now, while an earlier file may still be parsing
    const file = fileUrl(src);
    const lane = pickLane();
    lane.waiting++;
    p = lane.queue.then(() =>
      Promise.all([import("svga"), file]).then(async ([{ Parser }, f]) => {
        const parser = (lane.parser ??= new Parser());
        try {
          return await parser.load(f.url);
        } catch (e) {
          // The local copy didn't read: the normal link once more
          if (f.url !== src) return parser.load(src);
          throw e;
        } finally {
          f.done();
        }
      }),
    );
    lane.queue = p.catch(() => undefined).finally(() => {
      lane.waiting--;
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    evict(key);
  }
  return p;
}

/**
 * In development only: say which file couldn't be played and the likely cause,
 * so a missing VIP cosmetic isn't a silent mystery. Only the file's address
 * (without any query string) is logged, never tokens or response bodies.
 */
const warned = new Set<string>();
export function warnSvga(src: string, e: unknown) {
  if (process.env.NODE_ENV === "production" || warned.has(src)) return;
  warned.add(src);
  const where = src.split("?")[0];
  let crossOrigin = false;
  try {
    crossOrigin = new URL(src, window.location.href).origin !== window.location.origin;
  } catch {
    /* not a URL */
  }
  const why = e instanceof Error && e.message ? e.message : String(e ?? "unknown error");
  console.warn(
    `[SVGA] Couldn't play ${where}: ${why}.` +
      (crossOrigin ? " The file is on another site: check it downloads (status 200) and that the response allows this site (Access-Control-Allow-Origin)." : "") +
      " Check it is an SVGA file. The normal UI is shown instead.",
  );
}

/** Never draw an animation bigger than this many canvas pixels (about 1080×2340 at 3×), to keep phones smooth. */
const MAX_CANVAS_PIXELS = 3_200_000;
/** In Smooth graphics: about a 720p screen at 1.5×. */
const LITE_CANVAS_PIXELS = 1_100_000;

/**
 * The player draws every frame at the file's own size (setSize in svga 2.1.1),
 * so on a phone a 510 px wide file shown 390 px wide on a 3× screen is
 * stretched about 2.3 times by the browser and looks soft. This draws it at the
 * size it's shown at instead: the canvas gets that many pixels, and the
 * player's drawing surface is scaled to match, with high-quality smoothing.
 * It relies on the player's internal `ofsCanvas` (svga 2.1.1) and skips itself
 * if that isn't there. Firefox is skipped: there the player draws each frame on
 * a fresh canvas that can't be scaled.
 */
function sharpen(player: import("svga").Player, canvas: HTMLCanvasElement, size: { width: number; height: number }) {
  if (/firefox/i.test(navigator.userAgent) || !size.width || !size.height) return;
  const ofs = (player as unknown as { ofsCanvas?: HTMLCanvasElement | OffscreenCanvas }).ofsCanvas;
  if (!ofs || typeof ofs.getContext !== "function") return;
  const shown = Math.max(canvas.clientWidth / size.width, canvas.clientHeight / size.height);
  // Weaker phones draw fewer pixels per frame (same animation, same colours), so big gifts never stutter or heat the phone
  const calm = isCalm();
  const lite = isLite();
  const maxScale = calm ? 1.5 : lite ? 2 : 3;
  const budget = calm ? LITE_CANVAS_PIXELS : lite ? 1_800_000 : MAX_CANVAS_PIXELS;
  let k = Math.min(maxScale, (window.devicePixelRatio || 1) * shown, Math.sqrt(budget / (size.width * size.height)));
  if (!Number.isFinite(k) || k <= 1.05) return;
  k = Math.round(k * 100) / 100;
  canvas.width = Math.round(size.width * k);
  canvas.height = Math.round(size.height * k);
  // The player sizes the drawing surface from the canvas each frame, then asks it for a context to draw the sprites on
  const get = ofs.getContext.bind(ofs) as (type: "2d") => CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  (ofs as unknown as { getContext: typeof get }).getContext = (type: "2d") => {
    const ctx = get(type);
    if (ctx && "setTransform" in ctx) {
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.imageSmoothingQuality = "high";
    }
    return ctx;
  };
}

/**
 * Plays an SVGA animation on a canvas. `loop` 0 loops forever. The canvas is
 * sized with CSS (className or style), and drawn at the size it's shown at
 * (see sharpen). Renders nothing visible if the file can't be played. onReady
 * fires once the first frame is playing, onError when the file can't be
 * downloaded or parsed.
 */
/** What kind of file a link is, from its extension (admin uploads can be SVGA, MP4 or a picture). */
export function mediaKind(src: string): "svga" | "mp4" | "image" {
  const path = src.split(/[?#]/)[0].toLowerCase();
  if (/\.(mp4|webm|mov|m4v)$/.test(path)) return "mp4";
  if (/\.(png|jpe?g|webp|gif|avif)$/.test(path)) return "image";
  return "svga";
}

/**
 * A person's picture and name put into an animation's own slots (entry banners made with an avatar placeholder).
 * slot: the image key for the picture; "" finds it by its name (avatar, head, photo …). The name goes into a key
 * named like "name" or "nick" when the file has one.
 */
export type SvgaFill = { photo?: string; name?: string; slot?: string; onMissing?: () => void };

const AVATAR_KEY = /(avatar|head|photo|portrait|touxiang|tou_?xiang|user_?(img|pic|icon|head)|^img_?avatar|^pic_?user)/i;
const NAME_KEY = /(nick|user_?name|^name|_name$|^text_?name)/i;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** A round picture (or the first letter of the name when there's no picture), drawn square for the slot. */
async function avatarCanvas(photo: string | undefined, name: string | undefined): Promise<HTMLCanvasElement> {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  const img = photo ? await loadImage(photo) : null;
  if (img) {
    const k = Math.max(size / img.width, size / img.height);
    const w = img.width * k;
    const h = img.height * k;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  } else {
    ctx.fillStyle = "#5b3a8a";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 120px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((name ?? "?").trim().slice(0, 1).toUpperCase() || "?", size / 2, size / 2 + 6);
  }
  ctx.restore();
  return c;
}

/** The name, white with a dark outline, shrunk to fit the slot. */
function nameCanvas(name: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 96;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  let px = 64;
  ctx.font = `800 ${px}px system-ui, sans-serif`;
  while (px > 24 && ctx.measureText(name).width > c.width - 16) {
    px -= 4;
    ctx.font = `800 ${px}px system-ui, sans-serif`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(4, px / 8);
  ctx.strokeStyle = "rgba(40,12,0,0.9)";
  ctx.strokeText(name, c.width / 2, c.height / 2);
  ctx.fillStyle = "#fff";
  ctx.fillText(name, c.width / 2, c.height / 2);
  return c;
}

/** The parsed file with the person's picture and name in its slots (a copy: the cached file stays as it is). */
async function filled(video: Video, fill: SvgaFill): Promise<Video> {
  const keys = Object.keys(video.images ?? {});
  const avatarKey = fill.slot ? (keys.includes(fill.slot) ? fill.slot : null) : (keys.find((k) => AVATAR_KEY.test(k)) ?? null);
  const nameKey = fill.name ? (keys.find((k) => k !== avatarKey && NAME_KEY.test(k)) ?? null) : null;
  if (!avatarKey) fill.onMissing?.();
  if (!avatarKey && !nameKey) return video;
  const replace: Record<string, HTMLCanvasElement> = {};
  if (avatarKey) replace[avatarKey] = await avatarCanvas(fill.photo, fill.name);
  if (nameKey && fill.name) replace[nameKey] = nameCanvas(fill.name);
  return { ...video, replaceElements: { ...video.replaceElements, ...replace } } as Video;
}

export function SvgaAnim(props: { src: string; loop?: number; className?: string; style?: CSSProperties; onEnd?: () => void; onReady?: () => void; onError?: () => void; observe?: boolean; fill?: SvgaFill; still?: boolean }) {
  const kind = mediaKind(props.src);
  if (kind === "mp4") return <Mp4Anim {...props} />;
  if (kind === "image") return <ImageAnim {...props} />;
  return <SvgaCanvas {...props} />;
}

/** iPhone Safari keeps a removed video's decoder and frames in memory until the source is cleared: clear it. */
export function releaseVideo(v: HTMLVideoElement | null) {
  if (!v) return;
  try {
    v.pause();
    v.removeAttribute("src");
    v.load();
  } catch {
    /* already gone */
  }
}

/** An MP4 effect: muted (sound plays separately), inline, looping when `loop` is 0. */
function Mp4Anim({ src, loop = 0, className = "", style, onEnd, onReady, onError }: { src: string; loop?: number; className?: string; style?: CSSProperties; onEnd?: () => void; onReady?: () => void; onError?: () => void }) {
  const [failed, setFailed] = useState(false);
  const vref = useRef<HTMLVideoElement>(null);
  const srcRef = useRef(src);
  srcRef.current = src;
  // Only when the video leaves the page: on a new src React has already set it before cleanups run. A remount of the
  // same element (React development mode does this on purpose) puts the source back
  useEffect(() => {
    const v = vref.current;
    if (v && !v.getAttribute("src")) {
      v.src = srcRef.current;
      void v.play().catch(() => undefined);
    }
    return () => releaseVideo(v);
  }, []);
  if (failed) return null;
  return (
    <video
      ref={vref}
      src={src}
      className={`object-contain ${className}`}
      style={style}
      autoPlay
      muted
      playsInline
      loop={loop === 0}
      preload="auto"
      aria-hidden
      onPlaying={onReady}
      onEnded={onEnd}
      onError={() => {
        warnSvga(src, new Error("the video couldn't be played"));
        setFailed(true);
        onError?.();
      }}
    />
  );
}

/** A still picture effect. A one-shot (`loop` > 0) ends after a short show. */
function ImageAnim({ src, loop = 0, className = "", style, onEnd, onReady, onError }: { src: string; loop?: number; className?: string; style?: CSSProperties; onEnd?: () => void; onReady?: () => void; onError?: () => void }) {
  const [failed, setFailed] = useState(false);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  useEffect(() => {
    if (loop === 0) return;
    const t = window.setTimeout(() => endRef.current?.(), 3000);
    return () => window.clearTimeout(t);
  }, [src, loop]);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`object-contain ${className}`}
      style={style}
      aria-hidden
      onLoad={onReady}
      onError={() => {
        setFailed(true);
        onError?.();
      }}
    />
  );
}

/**
 * `still`: the animation is shown but not kept moving. It plays up to its middle frame (so art that fades in
 * is fully drawn), then holds there; when `still` turns off it plays on. Used for seat frames of people who
 * aren't speaking, so a full room doesn't run 8-10 big animations at once.
 */
function SvgaCanvas({ src, loop = 0, className = "", style, onEnd, onReady, onError, observe = true, fill, still = false }: { src: string; loop?: number; className?: string; style?: CSSProperties; onEnd?: () => void; onReady?: () => void; onError?: () => void; observe?: boolean; fill?: SvgaFill; still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const stillRef = useRef(still);
  stillRef.current = still;
  const playerRef = useRef<import("svga").Player | null>(null);
  const heldRef = useRef(false);

  // Turning `still` off plays a held animation on; turning it on holds it at the next middle frame
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    if (!still && heldRef.current) {
      heldRef.current = false;
      p.resume();
    }
  }, [still]);

  useEffect(() => {
    let player: import("svga").Player | null = null;
    let cancelled = false;
    let stopWatch = () => {};
    const canvasEl = ref.current;
    acquire(src);
    // Cards far below the screen (a long Bag or Shop) wait until they come near it, so the ones you see load first
    const near = (): Promise<void> =>
      !observe || typeof IntersectionObserver === "undefined" || !canvasEl
        ? Promise.resolve()
        : new Promise((resolve) => {
            // Meanwhile its file downloads to the phone in the background, so it shows at once when reached
            warm(src);
            const io = new IntersectionObserver(
              (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                  io.disconnect();
                  resolve();
                }
              },
              { rootMargin: "400px 0px" },
            );
            io.observe(canvasEl);
            const prev = stopWatch;
            stopWatch = () => {
              io.disconnect();
              prev();
            };
          });
    (async () => {
      try {
        await near();
        if (cancelled) return;
        const [{ Player }, parsed] = await Promise.all([import("svga"), load(src)]);
        const video = fill ? await filled(parsed, fill) : parsed;
        if (cancelled || !ref.current) return;
        player = new Player({ container: ref.current, loop, isUseIntersectionObserver: observe });
        player.onEnd = () => endRef.current?.();
        const pl = player;
        pl.onProcess = () => {
          // Hold only on a frame that was really drawn (off screen the player skips drawing, and the canvas would stay empty)
          const drawn = (pl as unknown as { isBeIntersection?: boolean }).isBeIntersection !== false;
          if (stillRef.current && !heldRef.current && drawn && pl.currentFrame >= Math.floor(pl.totalFrames / 2)) {
            heldRef.current = true;
            pl.pause();
          }
        };
        playerRef.current = player;
        await player.mount(video);
        if (cancelled) return;
        const el = ref.current;
        const p = player;
        if (el.clientWidth > 0) sharpen(p, el, video.size);
        else {
          // Not laid out yet (hidden, or still sliding in): sharpen as soon as it has a size, or it stays blurry
          const ro = new ResizeObserver(() => {
            if (el.clientWidth > 0) {
              ro.disconnect();
              sharpen(p, el, video.size);
            }
          });
          ro.observe(el);
          stopWatch = () => ro.disconnect();
        }
        player.start();
        readyRef.current?.();
      } catch (e) {
        if (!cancelled) {
          warnSvga(src, e);
          setFailed(true);
          errorRef.current?.();
        }
      }
    })();
    return () => {
      cancelled = true;
      stopWatch();
      playerRef.current = null;
      heldRef.current = false;
      const ofs = (player as unknown as { ofsCanvas?: HTMLCanvasElement | OffscreenCanvas } | null)?.ofsCanvas;
      player?.destroy();
      // Free the pixels now: the canvas on the page and the player's own drawing surface
      freeCanvas(canvasEl);
      freeCanvas(ofs);
      release(src);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, loop, observe, fill?.photo, fill?.name, fill?.slot]);

  if (failed) return null;
  return <canvas ref={ref} className={className} style={style} aria-hidden />;
}
