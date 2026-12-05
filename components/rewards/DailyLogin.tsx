"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Star, X } from "lucide-react";
import { useApp } from "@/lib/app/store";
import { useMe } from "@/lib/app/me-store";
import { useBackClose } from "@/lib/app/back";
import { Coin } from "@/components/ui/kit";
import { claimDailyLogin, getDailyLogin, type DailyLoginDay, type DailyLoginState } from "@/lib/api/dailyLogin";
import { RewardItemArt, rewardItemLabel } from "./RewardItemArt";

const SEEN = "panchayat-daily-login-seen-v1";
/** Other parts of the app (the Home shortcut) open the calendar with this event. */
export const OPEN_DAILY_LOGIN = "panchayat:daily-login";

const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const seenToday = () => {
  try {
    return window.localStorage.getItem(SEEN) === todayKey();
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    window.localStorage.setItem(SEEN, todayKey());
  } catch {
    /* fine */
  }
};
const short = (n: number) => (n >= 10_000_000 ? `${+(n / 10_000_000).toFixed(1)}Cr` : n >= 100_000 ? `${+(n / 100_000).toFixed(1)}L` : n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(n));

function useCountdown(at?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!at) return;
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [at]);
  if (!at) return "";
  const m = Math.max(0, Math.round((at - now) / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/**
 * Daily login calendar: 7 days of rewards (coins plus frames, bubbles, entries, rings, gifts, VIP) set in the admin
 * panel. Opens by itself once a day when today's reward is waiting; the Home shortcut opens it any time.
 * Mounted once in the app shell.
 */
export function DailyLoginPrompt() {
  const { session, toast } = useApp();
  const me = useMe();
  const [state, setState] = useState<DailyLoginState | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [justClaimed, setJustClaimed] = useState<DailyLoginState["claimed"] | null>(null);

  const load = useCallback(
    async (show: "auto" | "always") => {
      try {
        const s = await getDailyLogin();
        setState(s);
        if (!s.enabled) return;
        if (show === "always" || (!s.claimedToday && !seenToday())) setOpen(true);
      } catch {
        /* offline or signed out: try next time */
      }
    },
    [],
  );

  // A few seconds after the app opens (other welcome popups go first)
  useEffect(() => {
    if (!session) return;
    const t = window.setTimeout(() => void load("auto"), 4000);
    return () => window.clearTimeout(t);
  }, [session, load]);
  useEffect(() => {
    const onOpen = () => void load("always");
    window.addEventListener(OPEN_DAILY_LOGIN, onOpen);
    return () => window.removeEventListener(OPEN_DAILY_LOGIN, onOpen);
  }, [load]);

  const close = () => {
    markSeen();
    setOpen(false);
    setJustClaimed(null);
  };
  useBackClose(open, close);

  const claim = async () => {
    setBusy(true);
    try {
      const s = await claimDailyLogin();
      setState(s);
      setJustClaimed(s.claimed ?? null);
      markSeen();
      me.refresh(true);
      toast(`Day ${s.claimed?.day ?? ""} claimed! Rewards are in your wallet and Bag.`, "gold");
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't claim. Try again.", "error");
      void load("always");
    } finally {
      setBusy(false);
    }
  };

  const countdown = useCountdown(state?.nextDayAt);
  const days = state?.days ?? [];
  const today = days.find((d) => d.day === state?.today);
  
  return (
    <AnimatePresence>
      {open && state?.enabled && today ? (
        <motion.div className="fixed inset-0 z-[96] grid place-items-center bg-black/70 px-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} role="dialog" aria-label="Daily login rewards">
          <motion.div
            initial={{ scale: 0.85, y: 20, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[320px] overflow-hidden rounded-[24px] bg-[#1a0d14] p-3.5 pt-4 ring-1 ring-gold/35 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.9)]"
          >
            {/* soft gold light behind the header */}
            <span className="pointer-events-none absolute -top-16 left-1/2 h-32 w-56 -translate-x-1/2 rounded-full bg-gold/25 blur-3xl" aria-hidden />
            <button type="button" onClick={close} aria-label="Close" className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-white/10 text-cream/80">
              <X className="h-4 w-4" />
            </button>

            <div className="relative text-center">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.25em] text-gold/80">Daily check-in</p>
              <h2 className="mt-0.5 font-display text-[20px] font-extrabold leading-tight text-cream">
                {state.claimedToday ? <>Day {today.day} claimed ✓</> : <>Day <span className="text-foil">{today.day}</span> reward is ready</>}
              </h2>
            </div>

            <div className="relative mt-3 grid grid-cols-4 gap-1.5">
              {days.map((d) => (
                <DayTile key={d.day} d={d} wide={d.day === 7} />
              ))}
            </div>

            {today.items.length ? (
              <p className="relative mt-2.5 truncate text-center text-[11.5px] text-muted">
                Today: {today.coins > 0 ? <span className="font-bold text-cream">{today.coins.toLocaleString("en-IN")} coins</span> : null}
                {today.items.map((it, i) => (
                  <span key={i}>
                    {today.coins > 0 || i > 0 ? " + " : ""}
                    <span className="font-bold text-cream">{it.name}</span> <span>({rewardItemLabel(it)})</span>
                  </span>
                ))}
              </p>
            ) : null}

            {state.claimedToday ? (
              <button type="button" onClick={close} className="relative mt-3 w-full rounded-full bg-white/10 py-2.5 text-[13.5px] font-bold text-cream ring-1 ring-white/15">
                {justClaimed ? "Done · see you tomorrow" : `Next reward in ${countdown}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void claim()}
                disabled={busy}
                className="relative mt-3 flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] py-2.5 text-[14.5px] font-extrabold text-[#2a1a0c] shadow-[0_8px_24px_-8px_rgba(231,188,114,0.7)] disabled:opacity-70"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Claim
              </button>
            )}
            <p className="relative mt-1.5 text-center text-[10px] text-muted/80">Miss a day, lose that day · resets at 12:00 AM</p>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** One day of the week: its reward, and claimed ✓ / missed ✗ / today glowing. Day 7 takes two columns. */
function DayTile({ d, wide }: { d: DailyLoginDay; wide: boolean }) {
  const today = d.state === "TODAY";
  const done = d.state === "CLAIMED";
  const missed = d.state === "MISSED";
  const item = d.items[0];
  return (
    <div
      className={`relative flex flex-col items-center justify-between rounded-xl px-1 pb-1.5 pt-1 ${wide ? "col-span-2" : ""} ${
        today
          ? "bg-gradient-to-b from-gold/30 to-gold/[0.06] ring-[1.5px] ring-gold shadow-[0_0_16px_-2px_rgba(231,188,114,0.6)]"
          : wide
            ? "bg-gradient-to-b from-[#4a2030] to-[#2a121c] ring-1 ring-gold/40"
            : "bg-white/[0.05] ring-1 ring-white/10"
      } ${missed ? "opacity-45 grayscale" : ""}`}
    >
      <p className={`text-[9.5px] font-extrabold uppercase tracking-wider ${today ? "text-gold" : "text-muted"}`}>{today ? "Today" : `Day ${d.day}`}</p>
      <div className={`my-0.5 flex items-center justify-center ${wide ? "gap-1" : ""} ${done ? "opacity-50" : ""}`}>
        {item ? <RewardItemArt item={item} className="h-9 w-9" /> : <Coin className="h-7 w-7" />}
        {wide && item && d.coins > 0 ? <Coin className="h-6 w-6" /> : null}
      </div>
      <p className="flex items-center gap-0.5 text-[10.5px] font-bold leading-none text-cream">
        {d.coins > 0 ? (
          <>
            <Coin className="h-2.5 w-2.5" />
            {short(d.coins)}
          </>
        ) : (
          <span className="truncate">{item?.name ?? ""}</span>
        )}
        {d.items.length > (d.coins > 0 ? 0 : 1) ? <span className="text-muted">+{d.coins > 0 ? d.items.length : d.items.length - 1}</span> : null}
      </p>
      {done ? (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-gold text-ink shadow">
            <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
          </span>
        </span>
      ) : null}
      {missed ? <X className="absolute right-1 top-1 h-3 w-3 text-muted" /> : null}
      {wide && !today && !done && !missed ? <Star className="absolute right-1 top-1 h-3 w-3 fill-gold text-gold" /> : null}
    </div>
  );
}
