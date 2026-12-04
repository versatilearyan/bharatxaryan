"use client";

/**
 * Animation files kept on the phone (the browser's Cache Storage, which survives closing the app): a gift, frame or
 * entry animation is downloaded once and from then on read from the phone, with no download and no wait for the
 * server. The files are stored exactly as they are (nothing is compressed or changed).
 *
 * - fileUrl(src): a link to read the file from: the phone's copy (a blob: link) when there is one, else it downloads
 *   it now, keeps it, and gives the local copy. Falls back to the normal link if storage isn't available.
 * - prefetch(list): quietly downloads files into the phone's store ahead of time (download only: nothing is decoded,
 *   so it costs no memory), one at a time, when the phone is idle; never on "data saver" or a 2G connection.
 */

const STORE = "panchayat-anim-v1";
/** At most this many files kept; the oldest go first. */
const MAX_FILES = 80;

const usable = () => typeof window !== "undefined" && "caches" in window && window.isSecureContext;

/** Same file, one request: several players asking at once share the download. */
const inflight = new Map<string, Promise<Blob | null>>();

/** Files already checked for a newer version in this session. */
const checked = new Set<string>();

/**
 * Once a session, asks the server whether a kept file changed (a tiny "has it changed?" request using the file's
 * ETag / date); only a changed file is downloaded again. The copy on the phone plays meanwhile.
 */
function recheck(src: string, kept: Response) {
  if (checked.has(src)) return;
  checked.add(src);
  const etag = kept.headers.get("etag");
  const date = kept.headers.get("last-modified");
  if (!etag && !date) return;
  void (async () => {
    try {
      const h: Record<string, string> = {};
      if (etag) h["If-None-Match"] = etag;
      if (date) h["If-Modified-Since"] = date;
      const r = await fetch(src, { mode: "cors", credentials: "omit", cache: "no-store", headers: h });
      if (r.status === 200) {
        const c = await caches.open(STORE);
        await c.put(src, r);
      }
    } catch {
      /* offline: keep what we have */
    }
  })();
}

async function fromStore(src: string): Promise<Blob | null> {
  try {
    const c = await caches.open(STORE);
    const hit = await c.match(src);
    if (!hit) return null;
    recheck(src, hit.clone());
    return await hit.blob();
  } catch {
    return null;
  }
}

async function trim(c: Cache) {
  try {
    const keys = await c.keys();
    for (let i = 0; i < keys.length - MAX_FILES; i++) await c.delete(keys[i]);
  } catch {
    /* nothing to do */
  }
}

/** Downloads a file and keeps it on the phone. null when it couldn't. */
function download(src: string): Promise<Blob | null> {
  let p = inflight.get(src);
  if (p) return p;
  p = (async () => {
    try {
      const r = await fetch(src, { mode: "cors", credentials: "omit" });
      if (!r.ok) return null;
      checked.add(src);
      const keep = r.clone();
      const blob = await r.blob();
      void (async () => {
        try {
          const c = await caches.open(STORE);
          await c.put(src, keep);
          await trim(c);
        } catch {
          /* full or private mode: it still plays this time */
        }
      })();
      return blob;
    } catch {
      return null;
    } finally {
      inflight.delete(src);
    }
  })();
  inflight.set(src, p);
  return p;
}

/**
 * Where to read the file from. Call done() once the file has been read (frees the local link).
 */
export async function fileUrl(src: string): Promise<{ url: string; done: () => void }> {
  const plain = { url: src, done: () => undefined };
  if (!usable() || src.startsWith("blob:") || src.startsWith("data:")) return plain;
  const blob = (await fromStore(src)) ?? (await download(src));
  if (!blob) return plain;
  const url = URL.createObjectURL(blob);
  return { url, done: () => URL.revokeObjectURL(url) };
}

/** Is the phone short of data or on a slow line? Then nothing is fetched ahead. */
function frugal() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (c.saveData === true || c.effectiveType === "2g" || c.effectiveType === "slow-2g");
}

const idle = (f: () => void) =>
  ((window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300)))(f, { timeout: 4000 });

/** Quietly puts these files on the phone, one at a time. Returns a stop function. */
export function prefetch(list: string[]): () => void {
  if (!usable() || frugal()) return () => undefined;
  let stop = false;
  const todo = [...new Set(list.filter(Boolean))];
  const next = (i: number) => {
    if (stop || i >= todo.length) return;
    idle(async () => {
      if (stop) return;
      const src = todo[i];
      const have = await fromStore(src).catch(() => null);
      if (!have && !stop) await download(src);
      next(i + 1);
    });
  };
  next(0);
  return () => {
    stop = true;
  };
}

/* ---- Background warm-up for animations waiting off screen ---- */

const warmQueue: string[] = [];
const warmSeen = new Set<string>();
let warmRunning = 0;
const WARM_AT_ONCE = 2;

function warmNext() {
  while (warmRunning < WARM_AT_ONCE && warmQueue.length) {
    const src = warmQueue.shift()!;
    warmRunning++;
    void (async () => {
      try {
        const have = await fromStore(src).catch(() => null);
        if (!have) await download(src);
      } finally {
        warmRunning--;
        warmNext();
      }
    })();
  }
}

/**
 * An animation further down the page (a long Bag or Shop): download its file to the phone now, quietly, two at a time,
 * so it is ready when you scroll to it. Download only (nothing decoded, no memory used). Skipped on data saver / 2G.
 */
export function warm(src: string) {
  if (!src || warmSeen.has(src) || !usable() || frugal() || src.startsWith("blob:") || src.startsWith("data:")) return;
  warmSeen.add(src);
  warmQueue.push(src);
  warmNext();
}
