"use client";

/**
 * Refer & earn: your invite link (with WhatsApp and share), how many friends
 * joined and what you earned. A friend who joins with your link pays you the
 * reward set in the admin panel once they finish the referral tasks (active
 * time on some days, their own voice room, time in that room); the server
 * checks and pays. A person who joined with someone's link sees their own tasks.
 */
import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Circle, Clock, Copy, Gift, Mic, Radio, Share2, Smartphone, UserPlus, Users } from "lucide-react";
import { api } from "@/lib/api/client";
import { useApp } from "@/lib/app/store";
import { Coin, ScreenHeader } from "@/components/ui/kit";
import { Toran } from "@/components/ui/Toran";
import { coinText } from "@/lib/api/referral-rates";

type Tasks = {
  enabled: boolean;
  activeMinutes: number;
  activeDays: number;
  roomMinutes: number;
  roomDays: number;
  deadlineDays: number;
};
type Progress = {
  activeDaysDone: number;
  activeDays: number;
  activeMinutes: number;
  todayActiveMinutes: number;
  hasRoom: boolean;
  roomDaysDone: number;
  roomDays: number;
  roomMinutes: number;
  todayRoomMinutes: number;
  deadline?: string;
};
type Friend = {
  userId: string;
  name: string;
  avatarUrl?: string;
  joinedAt?: string;
  reward?: number;
  status?: "PENDING" | "PAID" | "EXPIRED" | "NONE";
  progress?: Progress;
};
type Mine = {
  code: string;
  link: string;
  enabled?: boolean;
  reward: number;
  welcomeGift?: number;
  count: number;
  earned: number;
  pending?: number;
  tasks?: Tasks;
  friends: Friend[];
};
type MyTasks = { status?: string; inviter?: string; progress?: Progress };

const hrs = (m: number) => (m % 60 === 0 ? `${m / 60} ghante` : `${m} min`);
const daysLeft = (iso?: string) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000)) : null);

/** The three steps with ticks; today's minutes under the ones that count by day. */
function Steps({ p }: { p: Progress }) {
  const rows: { done: boolean; label: string; sub?: string }[] = [];
  if (p.activeDays > 0)
    rows.push({
      done: p.activeDaysDone >= p.activeDays,
      label: `${p.activeDays} din, roz ${hrs(p.activeMinutes)} active (${p.activeDaysDone}/${p.activeDays})`,
      sub: `Aaj: ${hrs(Math.min(p.todayActiveMinutes, p.activeMinutes))} / ${hrs(p.activeMinutes)}`,
    });
  rows.push({ done: p.hasRoom, label: "Apna voice room banao" });
  if (p.roomDays > 0)
    rows.push({
      done: p.roomDaysDone >= p.roomDays,
      label: `${p.roomDays} din, roz ${hrs(p.roomMinutes)} apne room mein (${p.roomDaysDone}/${p.roomDays})`,
      sub: `Aaj: ${hrs(Math.min(p.todayRoomMinutes, p.roomMinutes))} / ${hrs(p.roomMinutes)}`,
    });
  const left = daysLeft(p.deadline);
  return (
    <div className="mt-2 space-y-1.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-start gap-2">
          {r.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4ade80]" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-cream/40" />}
          <span className="min-w-0">
            <span className={`block text-[12.5px] ${r.done ? "text-cream/60 line-through" : "text-cream/90"}`}>{r.label}</span>
            {!r.done && r.sub ? <span className="block text-[11px] text-muted">{r.sub}</span> : null}
          </span>
        </div>
      ))}
      {left !== null ? (
        <p className="flex items-center gap-1 pt-0.5 text-[11px] text-gold/80">
          <Clock className="h-3.5 w-3.5" /> {left} din baaki
        </p>
      ) : null}
    </div>
  );
}

export function ReferScreen() {
  const { pop, toast } = useApp();
  const [d, setD] = useState<Mine | null>(null);
  const [my, setMy] = useState<MyTasks | null>(null);
  useEffect(() => {
    api<Mine>("/api/v1/referrals/me", { auth: true })
      .then(setD)
      .catch((e) => toast(e instanceof Error ? e.message : "Couldn't load your invite link.", "error"));
    api<MyTasks>("/api/v1/referrals/my-tasks", { auth: true })
      .then(setMy)
      .catch(() => undefined);
  }, [toast]);
  const t = d?.tasks;
  const withTasks = Boolean(t?.enabled);

  const reward = d?.reward ?? 0;
  const gift = d?.welcomeGift ?? 0;
  const on = d?.enabled !== false && reward > 0;
  const text = d ? `Namaste! 🙏 Join me on Panchayat: voice rooms, games, gifts and more.${gift > 0 ? ` Use my link and get a ${coinText(gift)}-coin welcome red packet 🧧` : " Use my link to join."}\n${d.link}` : "";
  const howSteps: { icon: ReactNode; title: string; sub?: string; reward?: boolean }[] = [
    { icon: <Share2 className="h-[18px] w-[18px]" />, title: "Share your link", sub: "On WhatsApp or anywhere" },
    { icon: <UserPlus className="h-[18px] w-[18px]" />, title: "Your friend joins", sub: gift > 0 ? `Signs up with your link and gets a ${coinText(gift)}-coin welcome red packet 🧧` : "Signs up with your link and sets up their profile" },
    ...(on && withTasks && t
      ? [
          ...(t.activeDays > 0 ? [{ icon: <Smartphone className="h-[18px] w-[18px]" />, title: `Active ${hrs(t.activeMinutes)} a day`, sub: `Uses Panchayat ${hrs(t.activeMinutes)} a day on ${t.activeDays} days` }] : []),
          { icon: <Mic className="h-[18px] w-[18px]" />, title: "Makes their own voice room", sub: "Creates a room from the Rooms tab" },
          ...(t.roomDays > 0 ? [{ icon: <Radio className="h-[18px] w-[18px]" />, title: `${hrs(t.roomMinutes)} a day in their room`, sub: `Keeps their room live and stays in it ${hrs(t.roomMinutes)} a day on ${t.roomDays} days` }] : []),
        ]
      : []),
    on
      ? { icon: <Gift className="h-[18px] w-[18px]" />, title: `You get ${coinText(reward)} coins`, sub: withTasks ? "Added to your wallet as soon as your friend finishes. No limit on friends!" : "Added to your wallet right away. No limit on friends!", reward: true }
      : { icon: <Gift className="h-[18px] w-[18px]" />, title: "They join the fun", sub: "Rewards for invites are paused right now", reward: true },
  ];
  const copy = async () => {
    if (!d) return;
    try {
      await navigator.clipboard.writeText(d.link);
      toast("Link copied!", "gold");
    } catch {
      toast(d.link);
    }
  };
  const share = async () => {
    if (!d) return;
    try {
      if (navigator.share) await navigator.share({ title: "Panchayat", text });
      else await copy();
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className="app-scroll relative h-full bg-[radial-gradient(130%_55%_at_50%_0%,#4a1626_0%,#2a1430_42%,#141018_100%)] pb-10">
      <Toran />
      <ScreenHeader title="Refer & earn" onBack={pop} />
      {my?.status === "PENDING" && my.progress ? (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative mx-4 mb-4 rounded-[24px] bg-gradient-to-br from-[#1f3a2a] via-[#1a2a22] to-[#141a18] p-4 ring-1 ring-[#4ade80]/30"
        >
          <p className="font-display text-[16px] font-extrabold text-cream">Apne dost ko coins dilao 🎁</p>
          <p className="mt-0.5 text-[12.5px] text-cream/75">Aap {my.inviter ? <b className="text-cream">{my.inviter}</b> : "apne dost"} ke link se aaye ho. Ye tasks poore karo, unhe coins mil jayenge.</p>
          <Steps p={my.progress} />
        </motion.section>
      ) : null}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative mx-4 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#5a1a28] via-[#3a1420] to-[#1c1824] p-5 text-center ring-1 ring-gold/35"
      >
        <motion.span
          className="pointer-events-none absolute -left-10 top-0 h-full w-16 rotate-12 bg-white/10 blur-md"
          animate={{ x: ["0%", "800%"] }}
          transition={{ duration: 3, repeat: Infinity, repeatDelay: 2 }}
          aria-hidden
        />
        <motion.div
          animate={{ rotate: [0, -6, 6, 0] }}
          transition={{ duration: 2.2, repeat: Infinity }}
          className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-b from-[#ff3b3b] to-[#b3001b] text-[30px] shadow-[0_10px_30px_-8px_rgba(255,59,59,0.7)]"
        >
          🧧
        </motion.div>
        <p className="mt-3 bg-gradient-to-r from-[#fff1c9] via-gold to-[#ffb37a] bg-clip-text font-display text-[24px] font-extrabold text-transparent">
          {d ? (on ? `Get ${coinText(reward)} coins` : "Invite your friends") : "Refer & earn"}
        </p>
        <p className="mt-1 text-[13px] text-cream/80">
          {on
            ? withTasks
              ? "for every friend who joins with your link and finishes the tasks. No limit!"
              : "for every friend who joins Panchayat with your link. No limit!"
            : d
              ? "Share Panchayat with your friends. Rewards for invites are paused right now."
              : ""}
        </p>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-black/35 p-2 ring-1 ring-gold/20">
          <span className="min-w-0 flex-1 truncate px-2 text-left font-mono text-[12.5px] text-cream/90">{d?.link ?? "Loading…"}</span>
          <button type="button" onClick={() => void copy()} disabled={!d} className="flex h-9 items-center gap-1 rounded-xl bg-white/10 px-3 text-[12.5px] font-bold text-cream">
            <Copy className="h-4 w-4" /> Copy
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a
            href={d ? `https://wa.me/?text=${encodeURIComponent(text)}` : undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#25d366] text-[14px] font-extrabold text-white shadow-[0_8px_24px_-10px_rgba(37,211,102,0.8)] ${d ? "" : "pointer-events-none opacity-50"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2s-1 .2-3.3-.7a11.6 11.6 0 0 1-4.6-4.1 5.2 5.2 0 0 1-1.1-2.8 3 3 0 0 1 1-2.2 1 1 0 0 1 .7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.1-.3.3-.1.6a8.6 8.6 0 0 0 1.6 2 7.7 7.7 0 0 0 2.3 1.4c.3.2.5.1.6 0l.8-1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3a2.5 2.5 0 0 1-.1 1.3Z" />
            </svg>
            WhatsApp
          </a>
          <button
            type="button"
            onClick={() => void share()}
            disabled={!d}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-coral to-gold text-[14px] font-extrabold text-white disabled:opacity-50"
          >
            <Share2 className="h-5 w-5" /> Share
          </button>
        </div>
      </motion.section>

      <div className="mx-4 mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-gradient-to-br from-[#2c1622]/95 to-[#1b1622]/95 p-3.5 text-center ring-1 ring-gold/15">
          <Users className="mx-auto h-5 w-5 text-gold" />
          <p className="mt-1 font-display text-[22px] font-extrabold text-cream">{d?.count ?? "–"}</p>
          <p className="text-[11px] text-muted">Friends joined</p>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-[#2c1622]/95 to-[#1b1622]/95 p-3.5 text-center ring-1 ring-gold/15">
          <Gift className="mx-auto h-5 w-5 text-gold" />
          <p className="mt-1 flex items-center justify-center gap-1 font-display text-[22px] font-extrabold text-gold">
            <Coin className="h-5 w-5" /> {d ? d.earned.toLocaleString("en-IN") : "–"}
          </p>
          <p className="text-[11px] text-muted">Coins earned</p>
          {d?.pending ? <p className="mt-0.5 text-[10.5px] text-gold/80">+{d.pending.toLocaleString("en-IN")} pending</p> : null}
        </div>
      </div>

      <h2 className="mx-5 mt-6 font-display text-[17px] font-bold text-cream">How it works</h2>
      {on && withTasks && t ? <p className="mx-5 mt-0.5 text-[12px] text-muted">Your friend has {t.deadlineDays} days to finish the steps. Coins come the moment the last one is done.</p> : null}
      <ol className="relative mx-4 mt-3">
        {howSteps.map((st, i) => (
          <motion.li
            key={st.title}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.05 * i }}
            className="relative flex gap-3 pb-3 last:pb-0"
          >
            {/* the line joining the steps */}
            {i < howSteps.length - 1 ? <span className="absolute left-[19px] top-10 bottom-0 w-[2px] bg-gradient-to-b from-gold/50 to-gold/10" aria-hidden /> : null}
            <span
              className={`relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full ring-1 ${
                st.reward ? "bg-gradient-to-b from-[#ffd36b] to-[#e39b2d] text-ink ring-gold shadow-[0_6px_20px_-6px_rgba(255,190,80,0.8)]" : "bg-[#2a1a26] text-gold ring-gold/30"
              }`}
            >
              {st.icon}
            </span>
            <div className={`min-w-0 flex-1 rounded-2xl px-3 py-2.5 ring-1 ${st.reward ? "bg-gold/10 ring-gold/30" : "bg-black/25 ring-gold/10"}`}>
              <p className="flex items-center gap-1.5 text-[13.5px] font-bold text-cream">
                <span className="text-[11px] font-extrabold text-gold/80">STEP {i + 1}</span> {st.title}
              </p>
              {st.sub ? <p className="mt-0.5 text-[12px] leading-snug text-cream/65">{st.sub}</p> : null}
            </div>
          </motion.li>
        ))}
      </ol>

      {d && d.friends.length ? (
        <>
          <h2 className="mx-5 mt-6 font-display text-[17px] font-bold text-cream">Your friends</h2>
          <ul className="mx-4 mt-2 space-y-2">
            {d.friends.map((f) => (
              <li key={f.userId} className="rounded-2xl bg-gradient-to-r from-[#2c1622]/95 to-[#1b1622]/95 p-2.5 ring-1 ring-gold/15">
                <div className="flex items-center gap-3">
                  {f.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-[#7b5cff] to-coral font-bold text-white">{(f.name ?? "?").slice(0, 1)}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-cream">{f.name ?? "A friend"}</span>
                  {f.status === "PENDING" ? (
                    <span className="flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-[11.5px] font-bold text-gold">
                      <Clock className="h-3.5 w-3.5" /> <Coin className="h-3.5 w-3.5" /> {(f.reward ?? d.reward).toLocaleString("en-IN")}
                    </span>
                  ) : f.status === "EXPIRED" ? (
                    <span className="text-[11.5px] font-semibold text-muted">Time over</span>
                  ) : f.status === "NONE" || !f.reward ? (
                    <span className="text-[11.5px] font-semibold text-muted">No reward</span>
                  ) : (
                    <span className="flex items-center gap-1 text-[12.5px] font-bold text-gold">
                      +<Coin className="h-3.5 w-3.5" /> {f.reward.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
                {f.status === "PENDING" && f.progress ? (
                  <div className="ml-[52px]">
                    <Steps p={f.progress} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
