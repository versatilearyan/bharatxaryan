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
  const upcoming = days.filter((d) => d.state === "UPCOMING");

  return (
    <AnimatePresence>
      {open && state?.enabled && today ? (
        <motion.div className="fixed inset-0 z-[96] grid place-items-center bg-black/75 px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label="Daily login rewards">
          <motion.div
            initial={{ scale: 0.88, y: 24, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className="relative max-h-[88vh] w-full max-w-[380px] overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#3d1424] via-[#22101a] to-[#140a10] p-5 ring-1 ring-gold/40 shadow-[0_20px_60px_-10px_rgba(0,0,0,0.8)]"
          >
            <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-white/10 text-cream">
              <X className="h-5 w-5" />
            </button>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-gold/80">Daily login</p>
            <h2 className="mt-1 font-display text-[26px] font-extrabold leading-tight text-cream">
              {state.claimedToday ? (
                <>Day {today.day} claimed ✓</>
              ) : (
                <>
                  Day <span className="text-foil">{today.day}</span> is ready
                </>
              )}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted">New day at 12:00 AM · in {countdown}</p>

            <Steps days={days} />

            <div className="mt-4 rounded-3xl bg-gradient-to-b from-gold/15 to-gold/[0.03] p-4 ring-1 ring-gold/35">
              {today.coins > 0 ? (
                <div className="flex items-center gap-3">
                  <Coin className="h-12 w-12" />
                  <div>
                    <p className="font-display text-[30px] font-extrabold leading-none text-foil">{today.coins.toLocaleString("en-IN")}</p>
                    <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted">Coins</p>
                  </div>
                </div>
              ) : null}
              {today.items.length ? (
                <div className={`grid gap-2 ${today.coins > 0 ? "mt-3" : ""} ${today.items.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                  {today.items.map((it, i) => (
                    <div key={i} className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/30 px-2 py-3 text-center ring-1 ring-white/10">
                      <RewardItemArt item={it} className="h-16 w-16" />
                      <p className="max-w-full truncate text-[13px] font-bold text-cream">{it.name}</p>
                      <p className="text-[11px] text-muted">{rewardItemLabel(it)}</p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {upcoming.length ? (
              <>
                <div className="mt-4 flex items-baseline justify-between">
                  <p className="text-[12px] font-extrabold uppercase tracking-widest text-cream/80">Coming up</p>
                  <p className="text-[11px] text-muted">miss a day, lose that day</p>
                </div>
                <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
                  {upcoming.map((d) => (
                    <div key={d.day} className={`flex w-[92px] shrink-0 flex-col items-center gap-1 rounded-2xl px-2 py-2.5 ring-1 ${d.day === 7 ? "bg-gold/10 ring-gold/50" : "bg-white/[0.04] ring-white/10"}`}>
                      <p className={`text-[11px] font-extrabold uppercase tracking-wider ${d.day === 7 ? "text-gold" : "text-muted"}`}>Day {d.day}</p>
                      {d.items[0] ? <RewardItemArt item={d.items[0]} className="h-11 w-11" /> : <Coin className="h-9 w-9" />}
                      {d.coins > 0 ? (
                        <p className="flex items-center gap-1 text-[12.5px] font-bold text-cream">
                          <Coin className="h-3.5 w-3.5" />
                          {short(d.coins)}
                        </p>
                      ) : null}
                      {d.items.length > 1 ? <p className="text-[10.5px] text-muted">+{d.items.length - 1} more</p> : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            {state.claimedToday ? (
              <button type="button" onClick={close} className="mt-5 h-13 w-full rounded-full bg-white/10 py-3.5 text-[15px] font-bold text-cream ring-1 ring-white/15">
                {justClaimed ? "Done · see you tomorrow" : `Come back in ${countdown}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void claim()}
                disabled={busy}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] py-3.5 text-[16px] font-extrabold text-[#2a1a0c] shadow-[0_10px_30px_-8px_rgba(231,188,114,0.6)] disabled:opacity-70"
              >
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : null} Claim day {today.day}
              </button>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** Day 1-7 dots: claimed ✓, missed ✗, today glowing, day 7 a star. */
function Steps({ days }: { days: DailyLoginDay[] }) {
  return (
    <div className="mt-4 flex items-start justify-between">
      {days.map((d, i) => {
        const last = i === days.length - 1;
        const tone =
          d.state === "CLAIMED"
            ? "bg-gold text-ink ring-gold"
            : d.state === "MISSED"
              ? "bg-transparent text-muted ring-white/20"
              : d.state === "TODAY"
                ? "bg-cream text-[#3d1424] ring-gold shadow-[0_0_18px_4px_rgba(231,188,114,0.55)]"
                : "bg-white/[0.06] text-cream/70 ring-white/15";
        return (
          <div key={d.day} className="relative flex flex-1 flex-col items-center">
            {!last ? <span className={`absolute left-1/2 top-[15px] h-0.5 w-full ${d.state === "CLAIMED" ? "bg-gold/70" : "bg-white/12"}`} aria-hidden /> : null}
            <span className={`relative grid h-8 w-8 place-items-center rounded-full text-[13px] font-extrabold ring-2 ${tone}`}>
              {d.state === "CLAIMED" ? <Check className="h-4 w-4" strokeWidth={3} /> : d.state === "MISSED" ? <X className="h-4 w-4" /> : d.day === 7 ? <Star className="h-4 w-4" /> : d.day}
            </span>
            <span className={`mt-1 text-[10.5px] font-semibold ${d.state === "TODAY" ? "text-cream" : d.state === "MISSED" ? "text-muted line-through" : "text-muted"}`}>{d.state === "TODAY" ? "Today" : `Day ${d.day}`}</span>
          </div>
        );
      })}
    </div>
  );
}
