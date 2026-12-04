"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Ban } from "lucide-react";
import { api } from "@/lib/api/client";
import { useApp } from "@/lib/app/store";

/* The silent observer (a trusted staff account, invisible in rooms) can ban an account from inside the room. */

let observerCache: Promise<boolean> | null = null;
/** Is the signed-in account a silent observer? Asked once per visit. */
export function useIsObserver() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    observerCache ??= api<{ observer?: boolean }>("/api/v1/observer/me", { auth: true })
      .then((d) => d?.observer === true)
      .catch(() => false);
    let live = true;
    void observerCache.then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, []);
  return on;
}

const LENGTHS: { days: number | null; label: string }[] = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: null, label: "Permanent" },
];

export function ObserverBan({ roomId, personId, name, onDone }: { roomId: string; personId: string; name: string; onDone: () => void }) {
  const { toast } = useApp();
  const [days, setDays] = useState<number | null>(7);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const userId = personId.startsWith("srv-user:") ? personId.slice(9) : personId;
  const ban = async () => {
    if (!window.confirm(`Ban ${name}'s account ${days ? `for ${days} day${days === 1 ? "" : "s"}` : "for good"}? They are signed out and removed from the room.`)) return;
    setBusy(true);
    try {
      await api(`/api/v1/voice-rooms/${encodeURIComponent(roomId)}/observer/ban`, { method: "POST", auth: true, body: { user: userId, days, reason: reason.trim() } });
      toast(`${name} is banned`, "gold");
      onDone();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't ban. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 rounded-2xl bg-[#fdf0f0] p-3 ring-1 ring-[#f3c4c4]">
      <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-[#a42323]">
        <Ban className="h-4 w-4" aria-hidden /> Ban account (safety team)
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {LENGTHS.map((l) => (
          <button key={l.label} type="button" onClick={() => setDays(l.days)} aria-pressed={days === l.days} className={`rounded-full px-3 py-1 text-[12px] font-bold ring-1 ${days === l.days ? "bg-[#a42323] text-white ring-[#a42323]" : "bg-white text-[#6d6575] ring-[#e6dada]"}`}>
            {l.label}
          </button>
        ))}
      </div>
      <input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="Reason (they see it)" className="mt-2 h-10 w-full rounded-xl bg-white px-3 text-[13px] text-[#1f1d3a] ring-1 ring-[#e6dada] focus:outline-none" />
      <button type="button" disabled={busy} onClick={() => void ban()} className="mt-2 h-10 w-full rounded-full bg-[#a42323] text-[13.5px] font-extrabold text-white disabled:opacity-50">
        {busy ? "Banning…" : "Ban account"}
      </button>
      <ObserverWarn roomId={roomId} userId={userId} name={name} />
      <ObserverRestrictions roomId={roomId} userId={userId} name={name} days={days} reason={reason} />
    </div>
  );
}

const WARN_TEXT = "Your behaviour in the room was reported to the safety team. This is a warning: please be respectful and follow the Panchayat rules. If it happens again, your account can be muted or banned.";

/** The safety team warns someone: Daroga ji sends them the warning in their Daroga ji chat. */
function ObserverWarn({ roomId, userId, name }: { roomId: string; userId: string; name: string }) {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(WARN_TEXT);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api(`/api/v1/voice-rooms/${encodeURIComponent(roomId)}/observer/warn`, { method: "POST", auth: true, body: { user: userId, message: text.trim() } });
      toast(`Daroga ji warned ${name}`, "gold");
      setOpen(false);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't send the warning. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 border-t border-[#f3c4c4] pt-2.5">
      {open ? (
        <>
          <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-[#b45309]">
            <AlertTriangle className="h-4 w-4" aria-hidden /> Warning from Daroga ji
          </p>
          <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 900))} rows={3} className="mt-2 w-full rounded-xl bg-white px-3 py-2 text-[13px] text-[#1f1d3a] ring-1 ring-[#e6dada] focus:outline-none" />
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy || !text.trim()} onClick={() => void send()} className="h-10 flex-1 rounded-full bg-[#d97706] text-[13.5px] font-extrabold text-white disabled:opacity-50">
              {busy ? "Sending…" : "Send warning"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-full bg-white px-4 text-[13px] font-bold text-[#6d6575] ring-1 ring-[#e6dada]">
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => { setText(WARN_TEXT); setOpen(true); }} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#fff4e0] text-[13.5px] font-extrabold text-[#b45309] ring-1 ring-[#f5d49a]">
          <AlertTriangle className="h-4 w-4" aria-hidden /> Send warning
        </button>
      )}
    </div>
  );
}

const KIND_LABEL: Record<string, string> = {
  CHAT_BAN: "Chat ban",
  MOMENT_BAN: "Moment ban",
  SEAT_BAN: "Seat ban",
  EMOTE_BAN: "Emote ban",
  GIFT_BAN: "Gifting ban",
  COIN_FREEZE: "Coins freeze",
  TOPUP_FREEZE: "Top-up freeze",
};
const KIND_ORDER = ["CHAT_BAN", "SEAT_BAN", "EMOTE_BAN", "GIFT_BAN", "MOMENT_BAN", "COIN_FREEZE", "TOPUP_FREEZE"];

/**
 * The safety team's restrictions on someone, from inside the room: tap one to put it on (for the length chosen above,
 * with the reason above) and tap it again to lift it. Red = on now.
 */
function ObserverRestrictions({ roomId, userId, name, days, reason }: { roomId: string; userId: string; name: string; days: number | null; reason: string }) {
  const { toast } = useApp();
  const [active, setActive] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const base = `/api/v1/voice-rooms/${encodeURIComponent(roomId)}/observer`;
  const read = (d: { active?: { kind?: string }[] } | null) => setActive((d?.active ?? []).map((r) => String(r.kind)));
  useEffect(() => {
    let live = true;
    api<{ active?: { kind?: string }[] }>(`${base}/restrictions?user=${encodeURIComponent(userId)}`, { auth: true })
      .then((d) => live && read(d))
      .catch(() => live && setActive([]));
    return () => {
      live = false;
    };
  }, [base, userId]);
  const toggle = async (kind: string) => {
    const on = !(active ?? []).includes(kind);
    setBusy(kind);
    try {
      read(await api<{ active?: { kind?: string }[] }>(`${base}/restrict`, { method: "POST", auth: true, body: { user: userId, kind, on, days, reason: reason.trim() } }));
      toast(on ? `${KIND_LABEL[kind]} on ${name}` : `${KIND_LABEL[kind]} lifted`, "gold");
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't change it. Try again.", "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mt-3 border-t border-[#f3c4c4] pt-2.5">
      <p className="text-[12.5px] font-extrabold text-[#a42323]">Restrictions</p>
      <p className="text-[11px] text-[#8d7070]">Tap to put on (for the length above), tap again to lift.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {KIND_ORDER.map((k) => {
          const on = (active ?? []).includes(k);
          return (
            <button
              key={k}
              type="button"
              disabled={active === null || busy !== null}
              onClick={() => void toggle(k)}
              aria-pressed={on}
              className={`rounded-full px-3 py-1 text-[12px] font-bold ring-1 disabled:opacity-60 ${on ? "bg-[#a42323] text-white ring-[#a42323]" : "bg-white text-[#6d6575] ring-[#e6dada]"}`}
            >
              {busy === k ? "…" : on ? `✓ ${KIND_LABEL[k]}` : KIND_LABEL[k]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
