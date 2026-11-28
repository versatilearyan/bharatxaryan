"use client";

/**
 * Keeps every list of Moments on screen up to date without a manual refresh:
 *  - a like (or unlike) anywhere patches that Moment in every list at once (Discover, Home, Profile, Moments);
 *  - a new post, a delete or a comment tells the lists to load again quietly;
 *  - when the app comes back to the front (or the tab is shown again), the lists load again too,
 *    so likes and comments from other people show up without leaving and re-opening the screen.
 * momentsApi (lib/api/social.ts) sends the signals after the server has answered.
 */
import { useEffect, useRef } from "react";
import type { Moment } from "@/lib/api/social";

type Patch = Partial<Pick<Moment, "liked" | "likeCount" | "commentCount">>;
type PatchFn = (id: string, patch: Patch) => void;
type ChangedFn = () => void;

const patchSubs = new Set<PatchFn>();
const changedSubs = new Set<ChangedFn>();

export function emitMomentPatch(id: string, patch: Patch) {
  patchSubs.forEach((f) => f(id, patch));
}

export function emitMomentsChanged() {
  changedSubs.forEach((f) => f());
}

/**
 * For a component that shows Moments: `setItems` gets each patch, `reload` runs (at most every 2 s) after a post,
 * delete or comment and when the app is shown again. Pass reloadOnChange false for the Moments screen itself,
 * which already changed its own list.
 */
export function useMomentsLive(setItems: (fn: (list: Moment[] | null) => Moment[] | null) => void, reload: () => void, reloadOnChange = true) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const setRef = useRef(setItems);
  setRef.current = setItems;
  useEffect(() => {
    let last = 0;
    const again = () => {
      if (Date.now() - last < 2000) return;
      last = Date.now();
      reloadRef.current();
    };
    const onPatch: PatchFn = (id, patch) => setRef.current((list) => (list ? list.map((m) => (m.id === id ? { ...m, ...patch } : m)) : list));
    const onChanged: ChangedFn = () => again();
    const onVisible = () => {
      if (document.visibilityState === "visible") again();
    };
    patchSubs.add(onPatch);
    if (reloadOnChange) {
      changedSubs.add(onChanged);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("focus", onVisible);
    }
    return () => {
      patchSubs.delete(onPatch);
      changedSubs.delete(onChanged);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [reloadOnChange]);
}
