"use client";

/**
 * The charm ladder from the admin panel (GET /api/v1/charm-levels): level names, the points each needs and their
 * badge pictures. Loaded when the site opens, again every few minutes and when you come back to the tab, so a change
 * in Admin > Charm levels shows here by itself. The last copy is kept on this device for the next visit.
 */
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api/client";
import { mediaSrc } from "@/lib/api/rewards";
import { CHARM_TIERS, LEGACY_CHARM_TIERS, charmIconFor, type CharmTier } from "./progress";

const KEY = "panchayat-charm-ladder-v1";
const EVERY_MS = 3 * 60 * 1000;

let version = 0;
const listeners = new Set<() => void>();
let started = false;

function read(raw: unknown): CharmTier[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out: CharmTier[] = [];
  let last = -1;
  for (const [i, x] of raw.entries()) {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    const name = typeof o?.name === "string" ? o.name.trim() : "";
    const min = typeof o?.points === "number" ? o.points : Number(o?.points);
    if (!name || !Number.isFinite(min) || min <= last) return null; // a broken list never replaces a good one
    last = min;
    const rank = i + 1;
    const iconUrl = mediaSrc(o?.iconUrl) ?? undefined;
    out.push({ name, icon: charmIconFor(rank), rank, min, ...(iconUrl ? { iconUrl } : {}) });
  }
  return out;
}

/** The old ladder (charmLegacy users) keeps its points but shows the same uploaded badge for each level. */
function iconsToLegacy(list: CharmTier[]) {
  let changed = false;
  for (const t of LEGACY_CHARM_TIERS) {
    const url = list.find((x) => x.rank === t.rank)?.iconUrl;
    if (t.iconUrl !== url) {
      if (url) t.iconUrl = url;
      else delete t.iconUrl;
      changed = true;
    }
  }
  return changed;
}

function apply(list: CharmTier[]) {
  const legacyChanged = iconsToLegacy(list);
  const same = list.length === CHARM_TIERS.length && list.every((t, i) => t.name === CHARM_TIERS[i].name && t.min === CHARM_TIERS[i].min && t.iconUrl === CHARM_TIERS[i].iconUrl);
  if (same && !legacyChanged) return;
  CHARM_TIERS.splice(0, CHARM_TIERS.length, ...list);
  version++;
  listeners.forEach((l) => l());
}

export async function refreshCharmLadder() {
  try {
    const list = read(await api<unknown>("/api/v1/charm-levels"));
    if (!list) return;
    apply(list);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(list.map((t) => ({ name: t.name, points: t.min, iconUrl: t.iconUrl ?? null }))));
    } catch {
      /* storage unavailable */
    }
  } catch {
    /* offline: keep what we have */
  }
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  try {
    const kept = read(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
    if (kept) apply(kept);
  } catch {
    /* nothing kept */
  }
  void refreshCharmLadder();
  window.setInterval(() => void refreshCharmLadder(), EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshCharmLadder();
  });
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Re-renders the caller when the ladder changes (and starts loading it). */
export function useCharmLadder() {
  return useSyncExternalStore(subscribe, () => version, () => 0);
}
