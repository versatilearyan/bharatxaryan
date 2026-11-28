"use client";

import { useEffect, useState } from "react";
import { api } from "./client";

/**
 * Feature switches from the admin panel (Settings → Features). New features ship OFF: the app hides them until a
 * Super Admin turns them on. Read once per app start (and again after 5 minutes); anything unknown counts as off.
 */
type Flags = Record<string, boolean>;
let cached: { at: number; flags: Flags } | null = null;
let loading: Promise<Flags> | null = null;

async function load(): Promise<Flags> {
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.flags;
  loading ??= api<unknown>("/api/v1/features", { auth: true })
    .then((d) => {
      const flags: Flags = {};
      if (d && typeof d === "object") for (const [k, v] of Object.entries(d as Record<string, unknown>)) flags[k] = v === true;
      cached = { at: Date.now(), flags };
      return flags;
    })
    .catch(() => cached?.flags ?? {})
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function useFeature(name: string): boolean {
  const [on, setOn] = useState(() => cached?.flags[name] === true);
  useEffect(() => {
    let live = true;
    void load().then((f) => live && setOn(f[name] === true));
    return () => {
      live = false;
    };
  }, [name]);
  return on;
}
