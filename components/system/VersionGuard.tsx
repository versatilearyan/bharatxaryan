"use client";

import { useEffect, useState } from "react";

/**
 * Makes sure everybody runs the latest release. Pages that were opened before a deploy keep the old code in memory, so
 * this asks the server which build is live (when the page opens, when the person comes back to it, and every few
 * minutes). When a newer build is out it shows a "Tap to update" bar. It never reloads by itself.
 */
export function VersionGuard() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let first: string | null = null;
    const check = async () => {
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        if (!r.ok) return;
        const { id } = (await r.json()) as { id?: string };
        if (!id || id === "dev") return;
        if (first === null) first = id;
        else if (id !== first) {
          setStale(true);
        }
      } catch {
        // offline: try again later
      }
    };
    void check();
    const t = window.setInterval(() => document.visibilityState === "visible" && void check(), 5 * 60_000);
    const onVis = () => {
      // Back on the page: check for a new release (it only shows the bar; people lost what they were doing on a reload)
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  if (!stale) return null;
  return (
    // At the bottom, just above the tab bar, where a thumb reaches it easily
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+max(var(--sb),0px))] z-[200] flex justify-center px-4">
      <button type="button" onClick={() => window.location.reload()} className="pointer-events-auto flex h-12 w-full max-w-[380px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#f6d899] to-[#d9a84f] px-5 text-[14px] font-extrabold text-[#2a1a0c] shadow-[0_10px_30px_-8px_rgba(0,0,0,0.7)] ring-2 ring-[#fff3d0]/40">
        ✨ A new version is ready · Tap to update
      </button>
    </div>
  );
}
