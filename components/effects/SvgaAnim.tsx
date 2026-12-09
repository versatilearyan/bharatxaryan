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
  // iPhone: one file at a time, so only one file's pictures are being unpacked at any moment (see shrink)
  if (tightMemory()) return 1;
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-lite") ? 2 : 3;
}
export function isIos() {
  return typeof navigator !== "undefined" && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
}
/**
 * Pages that are closed without warning when they use much memory: Safari on iPhone, and the Android app's web view
 * (Android kills the page, the app opens it again and you were out of your room). Big animations there are never
 * unpacked ahead, are kept at a capped size, and are freed as soon as they end.
 */
export function tightMemory() {
  return isIos() || (typeof navigator !== "undefined" && /PanchayatApp\//.test(navigator.userAgent));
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
  // iPhone: only downloaded ahead, not unpacked. Unpacked here it would be kept at full size (the size it's shown at
  // isn't known yet), next to the smaller copy made when it plays: hundreds of MB for one big gift
  if (tightMemory()) return fileUrl(src).then((f) => void f.done());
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
      else if (img && typeof (img as HTMLCanvasElement).getContext === "function") freeCanvas(img as HTMLCanvasElement);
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

/**
 * The size an animation's pictures are kept at, in screen pixels for its longer side, or 0 for as made.
 * A VIP frame is made 750+ px wide with every picture at that size (50+ MB unpacked) but shown on a seat about 70 px
 * wide: on a light page (every iPhone, weaker phones) the pictures are shrunk to the size they're shown at, in a few
 * steps so one shrunk copy serves every place of about that size. Same look on screen, a small part of the memory.
 */
export function keepSize(shownCssPx: number) {
  if (!isLite() || !shownCssPx) return 0;
  const need = shownCssPx * Math.min(window.devicePixelRatio || 1, 2);
  for (const step of [192, 320, 512, 768]) if (need <= step) return step;
  // iPhone, full-screen gifts and entries: a big gift is 100+ pictures as large as the screen (one unpacked at full
  // size took ~1 GB, and Safari closed the page). Kept at about 1.5x the screen's points: a little softer, a fraction
  // of the memory
  return tightMemory() ? 1280 : 0;
}

let resizeWorks: boolean | undefined;

/** A picture still packed as PNG text (iPhone parser, see load): its bytes, width and height (read from its header). */
function packed(b64: string): { bytes: Uint8Array<ArrayBuffer>; w: number; h: number } | null {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length < 24 || bytes[1] !== 0x50) return null;
    const dv = new DataView(bytes.buffer);
    return { bytes, w: dv.getUint32(16), h: dv.getUint32(20) };
  } catch {
    return null;
  }
}

async function shrink(v: Video, px: number): Promise<Video> {
  const size = (v as unknown as { size?: { width: number; height: number } }).size;
  const images = (v as unknown as { images?: Record<string, unknown> }).images;
  if (!px || !size || !images) return v;
  const k = px / Math.max(size.width, size.height);
  // Packed pictures that stay as made are left packed: the player turns them into normal pictures, which the
  // browser may unpack and drop again as it needs
  if (!(k < 0.85)) return v;
  // One picture at a time, so only one is ever unpacked at full size
  for (const [name, img] of Object.entries(images)) {
    const pk = typeof img === "string" ? packed(img) : null;
    const bmp = (pk ? null : img) as ImageBitmap | null;
    const fw = pk ? pk.w : bmp && typeof bmp.width === "number" ? bmp.width : 0;
    const fh = pk ? pk.h : bmp ? bmp.height : 0;
    if (fw < 8 || !fh) continue;
    const w = Math.max(1, Math.round(fw * k));
    const h = Math.max(1, Math.round(fh * k));
    const blob = pk ? new Blob([pk.bytes], { type: "image/png" }) : null;
    let full: ImageBitmap | null = null;
    try {
      // Resized straight from the file or picture where the browser can (no full-size copy on the way)
      let small: unknown = null;
      if (resizeWorks !== false && typeof createImageBitmap === "function") {
        try {
          small = await createImageBitmap((blob ?? bmp) as ImageBitmapSource, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
          if ((small as ImageBitmap).width !== w) {
            (small as ImageBitmap).close();
            small = null;
            resizeWorks = false;
          } else resizeWorks = true;
        } catch {
          small = null;
          resizeWorks = false;
        }
      }
      if (!small) {
        // Otherwise drawn smaller on a canvas kept in normal memory (willReadFrequently), then kept as a bitmap, not a
        // canvas (Safari limits how much canvas memory a page may hold in all)
        const source = blob ? (full = await createImageBitmap(blob)) : bmp;
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) continue;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
        small = c;
        try {
          small = await createImageBitmap(c);
          freeCanvas(c);
        } catch {
          small = c;
        }
      }
      images[name] = small;
      if (bmp && typeof bmp.close === "function") bmp.close();
    } catch {
      /* keep the original */
    } finally {
      full?.close();
    }
  }
  return v;
}

async function load(src: string, px = 0) {
  // The same file under a newly signed link (links are re-signed daily) is still the same file: keyed without the signature
  const key = px ? `${fileKey(src)}@${px}` : fileKey(src);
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
        // iPhone: pictures come packed and are unpacked one by one at the size they're kept at (see shrink), not all at
        // full size at once (a big gift: ~300 MB of pictures, ~1 GB in the browser, before being shrunk)
        const parser = (lane.parser ??= new Parser(tightMemory() ? { isDisableImageBitmapShim: true } : undefined));
        try {
          return await shrink(await parser.load(f.url), px);
        } catch (e) {
          // The local copy didn't read: the normal link once more
          if (f.url !== src) return shrink(await parser.load(src), px);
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

/**
 * A couple's pictures for a file with the two slots "avatar_left" (the sender) and "avatar_right" (the partner),
 * like the CP castle gift. Files without both slots play as they are. It's read when the animation starts.
 */
export type SvgaCouple = () => { left: { photo?: string; name?: string }; right: { photo?: string; name?: string } };
const COUPLE_KEYS = ["avatar_left", "avatar_right"] as const;

async function filledCouple(video: Video, couple: SvgaCouple): Promise<Video> {
  const images = video.images ?? {};
  if (!COUPLE_KEYS.every((k) => k in images)) return video;
  const { left, right } = couple();
  // Square pictures: the file's own heart frame is drawn over them
  const [l, r] = await Promise.all([left, right].map((p) => avatarCanvas(p.photo, p.name, false)));
  return { ...video, replaceElements: { ...video.replaceElements, [COUPLE_KEYS[0]]: l, [COUPLE_KEYS[1]]: r } } as Video;
}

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
async function avatarCanvas(photo: string | undefined, name: string | undefined, round = true): Promise<HTMLCanvasElement> {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.save();
  ctx.beginPath();
  if (round) ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  else ctx.rect(0, 0, size, size);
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

export function SvgaAnim(props: { src: string; loop?: number; className?: string; style?: CSSProperties; onEnd?: () => void; onReady?: () => void; onError?: () => void; observe?: boolean; fill?: SvgaFill; couple?: SvgaCouple; still?: boolean }) {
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
/**
 * iPhone: small looping decorations (VIP frames, badges, chat bubbles, small tiles) show as a still picture taken
 * from the animation itself, then the animation is freed. Playing, one VIP frame holds 40-60 MB even shrunk; a still
 * picture about 0.1 MB, so a full room of VIP seats no longer makes Safari close the page ("A problem repeatedly
 * occurred"). Big moments (gift and entry effects) still play. One picture per file and size, kept for the visit.
 */
const stills = new Map<string, string>();
function keepStill(key: string, url: string) {
  stills.set(key, url);
  if (stills.size > 300) {
    const first = stills.keys().next().value as string;
    URL.revokeObjectURL(stills.get(first)!);
    stills.delete(first);
  }
}
function stillOnly(px: number, loop: number, fill?: SvgaFill) {
  return tightMemory() && px > 0 && px <= 320 && loop === 0 && !fill;
}
/** Drops a parsed file from memory now if nothing else is showing it (after its still picture was taken). */
function forget(key: string) {
  const p = cache.get(key);
  if (!p || (users.get(key) ?? 0) > 0) return;
  cache.delete(key);
  closeVideo(p);
}

function SvgaCanvas({ src, loop = 0, className = "", style, onEnd, onReady, onError, observe = true, fill, couple, still = false }: { src: string; loop?: number; className?: string; style?: CSSProperties; onEnd?: () => void; onReady?: () => void; onError?: () => void; observe?: boolean; fill?: SvgaFill; couple?: SvgaCouple; still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const [stillUrl, setStillUrl] = useState<string | null>(null);
  const coupleRef = useRef(couple);
  coupleRef.current = couple;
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
    // Shown small (seat frames, badges, Bag tiles): keep its pictures small too (light page only, see keepSize)
    const px = canvasEl ? keepSize(Math.max(canvasEl.clientWidth, canvasEl.clientHeight, canvasEl.parentElement?.clientWidth ?? 0)) : 0;
    // The same key the cache uses (load), so a shrunk copy is freed when its last animation goes
    const useKey = px ? `${fileKey(src)}@${px}` : src;
    const snap = stillOnly(px, loop, fill);
    if (snap && stills.has(useKey)) {
      setStillUrl(stills.get(useKey)!);
      return;
    }
    setStillUrl(null);
    acquire(useKey);
    let freed = false;
    function freeAll() {
      if (freed) return;
      freed = true;
      stopWatch();
      playerRef.current = null;
      heldRef.current = false;
      const ofs = (player as unknown as { ofsCanvas?: HTMLCanvasElement | OffscreenCanvas } | null)?.ofsCanvas;
      player?.destroy();
      // Free the pixels now: the canvas on the page and the player's own drawing surface
      freeCanvas(canvasEl);
      freeCanvas(ofs);
      release(useKey);
      // iPhone: a gift or entry that played once is freed when it ends (the next one unpacks it again from the phone's
      // copy), so a run of big gifts never piles up in memory
      if (snap || (tightMemory() && loop > 0)) forget(fileKey(useKey));
    }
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
        const [{ Player }, parsed] = await Promise.all([import("svga"), load(src, px)]);
        const video = fill ? await filled(parsed, fill) : coupleRef.current ? await filledCouple(parsed, coupleRef.current) : parsed;
        if (cancelled || !ref.current) return;
        player = new Player({ container: ref.current, loop, isUseIntersectionObserver: observe });
        player.onEnd = () => endRef.current?.();
        const pl = player;
        let snapped = false;
        pl.onProcess = () => {
          if (snap && !snapped && (pl as unknown as { isBeIntersection?: boolean }).isBeIntersection !== false && pl.currentFrame >= Math.floor(pl.totalFrames / 2)) {
            snapped = true;
            pl.pause();
            const c = ref.current;
            if (!c) return;
            c.toBlob((blob) => {
              if (!blob || cancelled) return;
              const url = URL.createObjectURL(blob);
              keepStill(useKey, url);
              setStillUrl(url);
              // The still picture is up: free the animation now, not when this leaves the screen
              freeAll();
            }, "image/png");
            return;
          }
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
      freeAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, loop, observe, fill?.photo, fill?.name, fill?.slot]);

  if (failed) return null;
  // eslint-disable-next-line @next/next/no-img-element
  if (stillUrl) return <img src={stillUrl} className={className} style={style} alt="" aria-hidden draggable={false} />;
  return <canvas ref={ref} className={className} style={style} aria-hidden />;
}
