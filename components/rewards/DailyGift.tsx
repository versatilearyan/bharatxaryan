"use client";

/**
 * Sarpanch's daily red packet and the locked prize.
 *  - While the app is open it tells the server once a minute (that is the "active time" the locked prize counts).
 *  - Today's red packet pops up by itself on the home screen, once a day (not inside a room): tap it, it opens with an
 *    animation and the coins fly into the wallet. (Older Sarpanch chat messages' buttons still open it.)
 */
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Lock, LockOpen, X } from "lucide-react";
import { api } from "@/lib/api/client";
import { readToken } from "@/lib/auth/token";
import { useApp } from "@/lib/app/store";
import { Coin } from "@/components/ui/kit";
import { useBackClose } from "@/lib/app/back";

export const DAILY_GIFT_EVENT = "panchayat:daily-gift";

type State = {
  dailyEnabled: boolean;
  dailyCoins: number;
  dailyClaimed: boolean;
  bonus: { enabled: boolean; coins: number; daysRequired: number; daysDone: number; minutesRequired: number; todayMinutes: number; unlocked: boolean; claimed: boolean };
};

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
function read(raw: unknown): State {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const b = (o.bonus && typeof o.bonus === "object" ? o.bonus : {}) as Record<string, unknown>;
  return {
    dailyEnabled: o.dailyEnabled === true,
    dailyCoins: num(o.dailyCoins),
    dailyClaimed: o.dailyClaimed === true,
    bonus: { enabled: b.enabled === true, coins: num(b.coins), daysRequired: num(b.daysRequired, 7), daysDone: num(b.daysDone), minutesRequired: num(b.minutesRequired, 120), todayMinutes: num(b.todayMinutes), unlocked: b.unlocked === true, claimed: b.claimed === true },
  };
}

export function DailyGift() {
  const { session, refreshCoins, toast, activeRoomId } = useApp();
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));
  const [st, setSt] = useState<State | null>(null);
  const [busy, setBusy] = useState<"daily" | "bonus" | null>(null);
  const [won, setWon] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [opening, setOpening] = useState(false);

  // The pop-up on the home screen: not over a room, and only once a day on this phone
  useEffect(() => {
    if (!pending || activeRoomId) return;
    const key = `panchayat-daily-popup-${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
    } catch {
      /* storage blocked: still show it */
    }
    setPending(false);
    setWon(null);
    setOpen(true);
  }, [pending, activeRoomId]);

  // the once-a-minute "I'm here" ping
  useEffect(() => {
    if (!session) return;
    const ping = () => {
      if (document.visibilityState !== "visible" || !readToken()) return;
      api<unknown>("/api/v1/daily-gift/ping", { method: "POST", auth: true, body: {} })
        .then((r) => {
          const s = read(r);
          setSt(s);
          // Today's red packet waiting: pop it up once a day (the server keeps the real once-a-day claim)
          if (s.dailyEnabled && s.dailyCoins > 0 && !s.dailyClaimed) setPending(true);
        })
        .catch(() => undefined);
    };
    const first = window.setTimeout(ping, 4000);
    const i = window.setInterval(ping, 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(i);
    };
  }, [session]);

  const show = useCallback(async () => {
    if (!readToken()) return;
    try {
      setSt(read(await api<unknown>("/api/v1/daily-gift", { auth: true })));
      setWon(null);
      setOpen(true);
    } catch {
      toast("Abhi nahi khul paya. Thodi der baad dekho.", "error");
    }
  }, [toast]);

  useEffect(() => {
    const on = () => void show();
    window.addEventListener(DAILY_GIFT_EVENT, on);
    return () => window.removeEventListener(DAILY_GIFT_EVENT, on);
  }, [show]);

  const claim = async (which: "daily" | "bonus") => {
    if (busy) return;
    setBusy(which);
    try {
      if (which === "daily") setOpening(true);
      const r = await api<{ amount: number }>(which === "daily" ? "/api/v1/daily-gift/claim" : "/api/v1/daily-gift/bonus/claim", { method: "POST", auth: true, body: {} });
      // let the envelope finish opening before the coins burst out
      if (which === "daily") await new Promise((res) => window.setTimeout(res, 700));
      setWon(num(r.amount));
      setSt(read(await api<unknown>("/api/v1/daily-gift", { auth: true })));
      void refreshCoins();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Nahi hua. Dobara try karo.", "error");
    } finally {
      setBusy(null);
      setOpening(false);
    }
  };

  const b = st?.bonus;
  return (
    // The red packet always animates, even in Smooth graphics or with the phone's "remove animations" on
    <MotionConfig reducedMotion="never">
    <AnimatePresence>
      {open && st ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm">
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-[calc(max(var(--st,0px),var(--sat,0px))+12px)] grid h-10 w-10 place-items-center rounded-full bg-white/10 text-cream">
            <X className="h-5 w-5" />
          </button>
          <div className="w-full max-w-[380px] space-y-3">
            {won !== null ? <CoinBurst /> : null}

            {st.dailyEnabled ? (
              // Today's red packet, the same big envelope as the new-member Welcome gift: tap it, it shakes open, coins fly out
              <div className="flex flex-col items-center text-center">
                <p className="font-display text-[14px] font-bold text-gold">🙏 Sarpanch ne aaj ka red packet bheja</p>
                <motion.button
                  type="button"
                  onClick={() => void claim("daily")}
                  disabled={st.dailyClaimed || busy !== null}
                  initial={{ scale: 0.6, y: 40 }}
                  animate={opening ? { scale: [1, 1.08, 0.9, 1.15], rotate: [0, -6, 6, 0] } : won !== null || st.dailyClaimed ? { scale: 0.85, y: -10 } : { scale: [1, 1.04, 1], y: 0 }}
                  transition={!opening && won === null && !st.dailyClaimed ? { duration: 1.4, repeat: Infinity } : { duration: 0.7 }}
                  className="relative mt-4 h-[260px] w-[200px] overflow-hidden rounded-[28px] bg-gradient-to-b from-[#ff3b3b] to-[#b3001b] shadow-[0_20px_60px_-10px_rgba(255,59,59,0.7)] ring-2 ring-[#ffd36e]/60 disabled:cursor-default"
                  aria-label={st.dailyClaimed ? "Today's red packet, already opened" : "Open today's red packet"}
                >
                  <span className="absolute inset-x-0 top-0 h-[42%] rounded-b-[50%] bg-gradient-to-b from-[#ff5252] to-[#d1001f] shadow-[0_6px_14px_rgba(0,0,0,0.35)]" aria-hidden />
                  <span className="absolute left-1/2 top-[34%] grid h-16 w-16 -translate-x-1/2 place-items-center rounded-full bg-gradient-to-b from-[#ffe9a8] to-[#e7a93a] font-display text-[26px] font-extrabold text-[#9a1a00] ring-4 ring-[#b3001b]" aria-hidden>
                    {won !== null || st.dailyClaimed ? "✓" : "P"}
                  </span>
                  <span className="absolute inset-x-0 bottom-6 text-center">
                    <span className="block font-display text-[13px] font-bold text-[#ffe9a8]">Daily gift</span>
                    <span className="mt-0.5 flex items-center justify-center gap-1 font-display text-[22px] font-extrabold text-white">
                      <Coin className="h-5 w-5" /> {st.dailyCoins.toLocaleString("en-IN")}
                    </span>
                  </span>
                </motion.button>
                {won !== null ? (
                  <>
                    <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-5 font-display text-[24px] font-extrabold text-gold">
                      +{won.toLocaleString("en-IN")} coins!
                    </motion.p>
                    <p className="mt-1 text-[13px] text-cream/80">Coins aapke wallet me aa gaye 🎉</p>
                  </>
                ) : (
                  <p className="mt-5 text-[13px] text-cream/80">{st.dailyClaimed ? "Aaj ka khul chuka. Kal naya red packet aayega." : busy === "daily" ? "Khul raha hai…" : "Red packet pe tap karke kholo"}</p>
                )}
              </div>
            ) : null}

            {b?.enabled ? (
              <section className="rounded-3xl bg-gradient-to-b from-[#2b1a52] to-[#150a2c] p-4 text-white ring-1 ring-white/20">
                <div className="flex items-center gap-2">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10">{b.unlocked ? <LockOpen className="h-6 w-6 text-[#7dff9a]" /> : <Lock className="h-6 w-6 text-[#ffe27a]" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[16px] font-black">Locked prize</p>
                    <p className="flex items-center gap-1 text-[13px] font-bold text-[#ffe27a]">
                      <Coin className="h-4 w-4" /> {b.coins.toLocaleString("en-IN")} coins
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex gap-1.5" aria-label={`${b.daysDone} of ${b.daysRequired} days done`}>
                  {Array.from({ length: b.daysRequired }).map((_, i) => (
                    <span key={i} className={`h-2.5 flex-1 rounded-full ${i < b.daysDone ? "bg-gradient-to-r from-[#7dff9a] to-[#2ea44f]" : "bg-white/15"}`} />
                  ))}
                </div>
                <p className="mt-1.5 text-[12.5px] font-bold text-white/85">
                  {b.unlocked ? "Prize khul gaya! 🎉" : `${b.daysDone}/${b.daysRequired} din poore. ${Math.max(0, b.daysRequired - b.daysDone)} din aur!`}
                </p>
                {!b.unlocked ? (
                  <>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                      <span className="block h-full rounded-full bg-gradient-to-r from-[#ff7ab8] to-[#ffb347]" style={{ width: `${Math.min(100, (b.todayMinutes / Math.max(1, b.minutesRequired)) * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-[11.5px] text-white/65">
                      Aaj: {b.todayMinutes}/{b.minutesRequired} minute active. Itna rahoge to aaj ka din ginega.
                    </p>
                  </>
                ) : null}
                {b.unlocked ? (
                  <button type="button" disabled={b.claimed || busy !== null} onClick={() => void claim("bonus")} className="mt-3 h-12 w-full rounded-full bg-gradient-to-r from-[#7dff9a] to-[#2ea44f] font-display text-[15px] font-black uppercase text-[#08260f] shadow-[0_4px_0_#16672f] disabled:opacity-60">
                    {b.claimed ? "Prize le liya ✓" : busy === "bonus" ? "Khul raha hai…" : "Prize kholo"}
                  </button>
                ) : null}
              </section>
            ) : null}

            {!st.dailyEnabled && !b?.enabled ? <p className="rounded-2xl bg-white/10 p-4 text-center text-[13px] font-bold text-white">Abhi koi reward chalu nahi hai.</p> : null}
            {/* Easy to reach at the bottom too (the X can sit near the status bar) */}
            {won !== null ? (
              <button type="button" onClick={() => setOpen(false)} className="h-11 w-full rounded-full bg-gradient-to-r from-coral to-gold text-[14px] font-extrabold text-white">
                Let&apos;s go
              </button>
            ) : (
              <button type="button" onClick={() => setOpen(false)} className="h-11 w-full rounded-full bg-white/10 text-[14px] font-bold text-cream ring-1 ring-white/20 active:bg-white/20">
                {st.dailyClaimed ? "Band karo" : "Baad mein"}
              </button>
            )}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
    </MotionConfig>
  );
}

/** Coins bursting out of the opened red packet and flying up (toward the wallet). */
function CoinBurst() {
  const coins = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return { x: Math.cos(a) * (90 + (i % 3) * 30), y: Math.sin(a) * (70 + (i % 4) * 20) - 40, d: (i % 5) * 0.04 };
  });
  return (
    <div className="pointer-events-none fixed inset-0 z-[96] grid place-items-center" aria-hidden>
      {coins.map((c, i) => (
        <motion.span
          key={i}
          className="absolute"
          initial={{ x: 0, y: 0, scale: 0.3, opacity: 1 }}
          animate={{ x: [0, c.x, c.x * 0.4], y: [0, c.y, -window.innerHeight * 0.45], scale: [0.3, 1.2, 0.6], opacity: [1, 1, 0] }}
          transition={{ duration: 1.4, delay: c.d, ease: "easeOut", times: [0, 0.4, 1] }}
        >
          <Coin className="h-8 w-8 drop-shadow-[0_2px_6px_rgba(255,200,60,0.8)]" />
        </motion.span>
      ))}
    </div>
  );
}
