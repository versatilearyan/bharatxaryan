"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { Loader2 } from "lucide-react";
import { holdBackground } from "@/lib/app/svga-store";

/**
 * A screen whose code downloads the first time it opens. Before this, the screen's dark panel slid in empty while the
 * code downloaded (a black screen on a slow network or a fresh install), and stayed black when the download failed,
 * which happens to a page left open across a deploy (the old build's files are gone). Now:
 * - a spinner shows while it downloads,
 * - a failed download is tried again (a dropped connection usually works the second time),
 * - if it still fails, the screen says a new version is out and offers a tap to update, instead of staying black,
 * - `preload()` fetches the code ahead of time, so screens people open a lot appear at once.
 */
type Loader<P> = () => Promise<ComponentType<P>>;

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

async function load<P>(loader: Loader<P>, failed: ComponentType<P>): Promise<ComponentType<P>> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return await loader();
    } catch (e) {
      last = e;
      await wait(400 * (i + 1));
    }
  }
  console.error("Screen code failed to load", last);
  return failed;
}

/** For a panel that opens over the page (the gift panel): no spinner in the page, and a small update bar if it fails. */
function UpdateBar() {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(90px+env(safe-area-inset-bottom))] z-[200] flex justify-center px-4">
      <button type="button" onClick={() => window.location.reload()} className="pointer-events-auto h-11 rounded-full bg-gold px-5 text-[13.5px] font-extrabold text-ink shadow-lg">
        A new version is ready · Tap to update
      </button>
    </div>
  );
}

function ScreenLoading() {
  return (
    <div className="flex h-full w-full items-center justify-center" aria-busy="true">
      <Loader2 className="h-8 w-8 animate-spin text-gold/80" />
    </div>
  );
}

function ScreenUpdate() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 px-8 text-center">
      <p className="text-[15px] font-bold text-cream">A new version of Panchayat is out</p>
      <p className="text-[13px] text-muted">This screen needs it. Tap below to update (takes a second).</p>
      <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-gold px-6 py-2.5 text-sm font-extrabold text-ink">
        Tap to update
      </button>
    </div>
  );
}

export function lazyScreen<P extends object>(loader: Loader<P>, opts: { quiet?: boolean } = {}) {
  const failed = (opts.quiet ? UpdateBar : ScreenUpdate) as ComponentType<P>;
  let pending: Promise<ComponentType<P>> | null = null;
  let ready = false;
  const get = (opening = true) => {
    // Opening it now: background animation downloads wait, so this screen gets the line first
    if (opening && !ready) holdBackground(5000);
    // Keep a successful download; forget a failed one so the next open tries again
    pending ??= load(loader, failed).then((c) => {
      if (c === failed) pending = null;
      else ready = true;
      return c;
    });
    return pending;
  };
  const C = dynamic<P>(() => get(), { ssr: false, loading: opts.quiet ? () => null : ScreenLoading }) as ComponentType<P> & { preload: () => Promise<unknown> };
  C.preload = () => get(false).catch(() => undefined);
  return C;
}

/** Fetches these screens' code one after another once the phone is idle, so they open without a wait. */
export function preloadScreens(screens: { preload: () => Promise<unknown> }[], delayMs = 8000) {
  // iPhones (and light graphics) keep memory low: only the first three are fetched ahead there
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios || document.documentElement.hasAttribute("data-lite")) screens = screens.slice(0, 3);
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const t = window.setTimeout(() => {
    const run = async () => {
      for (const s of screens) await s.preload();
    };
    if (idle) idle(() => void run(), { timeout: 10000 });
    else void run();
  }, delayMs);
  return () => window.clearTimeout(t);
}
