"use client";

/**
 * Private names you give people ("Change name" in the ⋯ menu on their profile). Only you see them: in rooms (seats,
 * chat), in your chats, and when you @tag them (by this name or their own). GET/PUT /api/v1/remarks.
 */
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api/client";

export const REMARK_MAX = 24;

let names: Record<string, string> = {};
let loadedFor: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Loads your names once per signed-in account (again after a sign-in as someone else). */
export function loadRemarks(account: string | null) {
  if (!account) {
    loadedFor = null;
    if (Object.keys(names).length) {
      names = {};
      emit();
    }
    return;
  }
  if (loadedFor === account) return;
  loadedFor = account;
  api<Record<string, string>>("/api/v1/remarks", { auth: true })
    .then((d) => {
      if (loadedFor !== account || !d || typeof d !== "object") return;
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(d)) if (typeof v === "string" && v.trim()) next[k] = v;
      names = next;
      emit();
    })
    .catch(() => {
      loadedFor = null; // try again next time
    });
}

/** The name you gave this backend user (numeric id), or undefined. */
export const remarkOf = (userId: string | null | undefined) => (userId ? names[userId] : undefined);

/** Saves (blank removes) the name you give someone. */
export async function saveRemark(userId: string, name: string) {
  const clean = name.replace(/\s+/g, " ").trim();
  await api<unknown>(`/api/v1/remarks/${encodeURIComponent(userId)}`, { method: "PUT", auth: true, body: { name: clean } });
  const next = { ...names };
  if (clean) next[userId] = clean;
  else delete next[userId];
  names = next;
  emit();
  return clean;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Re-renders when your names change; returns them by user id. */
export function useRemarks() {
  return useSyncExternalStore(subscribe, () => names, () => names);
}
