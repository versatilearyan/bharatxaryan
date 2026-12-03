"use client";

/**
 * Discover → Billboard: a Times Square style wall for Panchayat's precious members. Everyone who tops up (payment
 * gateway or manual UPI) goes up for a day with what they got and the title that came with it; the admin can put
 * anyone up by hand. A scrolling LED ticker on top, the newest ones turn on the big lit billboard, the rest hang
 * below as smaller boards. The server decides who is up and for how long.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Crown, PartyPopper, Sparkles } from "lucide-react";
import { api } from "@/lib/api/client";
import { useOpenByPublicId } from "@/components/sarpanch/Sarpanch";

type Entry = { id: string; userId: string; publicId?: string; name: string; avatarUrl?: string; what: string; title?: string | null; message?: string | null; at: string };

const NEON = [
  { ring: "#ff3d9a", glow: "rgba(255,61,154,0.55)", from: "#3a0a2a", to: "#12051a" },
  { ring: "#29e7ff", glow: "rgba(41,231,255,0.5)", from: "#062a3a", to: "#050f1a" },
  { ring: "#ffd23d", glow: "rgba(255,210,61,0.55)", from: "#3a2a06", to: "#1a1205" },
  { ring: "#7dff6b", glow: "rgba(125,255,107,0.45)", from: "#0d3a12", to: "#05140a" },
  { ring: "#b47dff", glow: "rgba(180,125,255,0.55)", from: "#25103a", to: "#0d0619" },
];

function ago(at: string): string {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  if (m < 1) return "abhi abhi";
  if (m < 60) return `${m} min pehle`;
  const h = Math.round(m / 60);
  return `${h} ghante pehle`;
}

function Avatar({ e, size }: { e: Entry; size: number }) {
  return e.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={e.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="grid h-full w-full place-items-center rounded-full bg-gradient-to-br from-[#7b5cff] to-coral font-display font-extrabold text-white" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {(e.name ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

/** A row of little bulbs that chase around the frame. */
function Bulbs({ count, side }: { count: number; side: "top" | "bottom" }) {
  return (
    <div className={`pointer-events-none absolute inset-x-3 ${side === "top" ? "top-1.5" : "bottom-1.5"} flex justify-between`} aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-[#ffe7a3]"
          animate={{ opacity: [0.25, 1, 0.25], boxShadow: ["0 0 0px #ffd36b", "0 0 8px #ffd36b", "0 0 0px #ffd36b"] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: (i % 4) * 0.3 }}
        />
      ))}
    </div>
  );
}

/** The LED news ticker running across the top. */
function Ticker({ list }: { list: Entry[] }) {
  const text = list.map((e) => `★ CONGRATULATIONS ${e.name.toUpperCase()} · ${e.what.toUpperCase()}${e.title ? ` · ${e.title.toUpperCase()}` : ""} `).join("   ");
  return (
    <div className="relative overflow-hidden rounded-xl bg-black py-1.5 ring-1 ring-[#ff9d2e]/40 shadow-[inset_0_0_18px_rgba(255,140,0,0.25)]">
      <motion.div
        className="whitespace-nowrap font-mono text-[12.5px] font-bold tracking-[0.18em] text-[#ffb13d] [text-shadow:0_0_6px_rgba(255,170,40,0.9)]"
        animate={{ x: ["0%", "-50%"] }}
        transition={{ duration: Math.max(14, list.length * 6), repeat: Infinity, ease: "linear" }}
      >
        {text}&nbsp;&nbsp;&nbsp;{text}
      </motion.div>
    </div>
  );
}

/** The city behind the boards: buildings with lit windows. */
function Skyline() {
  const blocks = [38, 62, 46, 80, 54, 70, 42, 88, 58, 48, 74, 40];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-28 items-end gap-[3px] px-1 opacity-60" aria-hidden>
      {blocks.map((h, i) => (
        <div key={i} className="relative flex-1 rounded-t-[3px] bg-gradient-to-b from-[#1d1530] to-[#0b0814]" style={{ height: `${h}%` }}>
          <div className="absolute inset-1 grid grid-cols-2 gap-[3px]">
            {Array.from({ length: Math.round(h / 12) * 2 }).map((_, j) => (
              <span key={j} className={`h-[3px] rounded-[1px] ${(i + j) % 3 === 0 ? "bg-[#ffd36b]/70" : "bg-white/5"}`} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Featured({ e, onOpen }: { e: Entry; onOpen: (e: Entry) => void }) {
  return (
    <motion.button
      type="button"
      key={e.id}
      onClick={() => onOpen(e)}
      initial={{ opacity: 0, scale: 0.96, rotateX: 12 }}
      animate={{ opacity: 1, scale: 1, rotateX: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 220, damping: 24 }}
      className="relative block w-full overflow-hidden rounded-[26px] bg-gradient-to-br from-[#3b0f2c] via-[#1d0c2e] to-[#0c0a1c] px-5 pb-6 pt-8 text-center ring-2 ring-[#ffd36b]/70 shadow-[0_0_40px_-6px_rgba(255,190,80,0.55)]"
    >
      <Bulbs count={16} side="top" />
      <Bulbs count={16} side="bottom" />
      {/* spotlights */}
      <motion.span className="pointer-events-none absolute -left-16 -top-10 h-72 w-40 rotate-[25deg] bg-gradient-to-b from-white/25 to-transparent blur-xl" animate={{ rotate: [18, 32, 18] }} transition={{ duration: 5, repeat: Infinity }} aria-hidden />
      <motion.span className="pointer-events-none absolute -right-16 -top-10 h-72 w-40 -rotate-[25deg] bg-gradient-to-b from-[#ff7ad1]/30 to-transparent blur-xl" animate={{ rotate: [-18, -32, -18] }} transition={{ duration: 5, repeat: Infinity, delay: 1 }} aria-hidden />
      <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#ffd36b] to-[#ff9d2e] px-3 py-0.5 font-display text-[10.5px] font-extrabold tracking-[0.2em] text-ink shadow">
        PRECIOUS MEMBER
      </span>
      <div className="relative mx-auto mt-3 h-[96px] w-[96px]">
        <motion.span className="absolute -inset-1.5 rounded-full bg-[conic-gradient(from_0deg,#ffd36b,#ff3d9a,#29e7ff,#ffd36b)]" animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} aria-hidden />
        <span className="absolute -inset-0.5 rounded-full bg-[#1d0c2e]" aria-hidden />
        <div className="relative h-full w-full">
          <Avatar e={e} size={96} />
        </div>
        <Crown className="absolute -top-4 left-1/2 h-6 w-6 -translate-x-1/2 text-[#ffd36b] drop-shadow-[0_0_6px_rgba(255,210,100,0.9)]" aria-hidden />
      </div>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.25em] text-[#ffd36b]">
        <PartyPopper className="h-4 w-4" /> Congratulations <PartyPopper className="h-4 w-4 -scale-x-100" />
      </p>
      <motion.p
        className="mt-1 bg-[linear-gradient(90deg,#fff1c9,#ffd36b,#ff9dd1,#fff1c9)] bg-[length:200%_100%] bg-clip-text font-display text-[28px] font-extrabold leading-tight text-transparent"
        animate={{ backgroundPosition: ["0% 0%", "200% 0%"] }}
        transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
      >
        {e.name}
      </motion.p>
      <p className="mx-auto mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[13px] font-bold text-cream ring-1 ring-white/15">
        <Sparkles className="h-4 w-4 text-[#ffd36b]" /> {e.what}
      </p>
      {e.title ? (
        <p className="mt-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ff3d9a] to-[#b47dff] px-3 py-1 text-[12px] font-extrabold text-white shadow-[0_0_14px_rgba(255,61,154,0.6)]">
            <Crown className="h-3.5 w-3.5" /> {e.title}
          </span>
        </p>
      ) : null}
      <p className="mt-3 text-[12.5px] leading-snug text-cream/75">{e.message || "Panchayat ki taraf se dil se shukriya! Aap hamare precious member ho 💛"}</p>
      <p className="mt-2 text-[11px] text-cream/45">{ago(e.at)}</p>
    </motion.button>
  );
}

function Board({ e, i, onOpen }: { e: Entry; i: number; onOpen: (e: Entry) => void }) {
  const c = NEON[i % NEON.length];
  return (
    <motion.li initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.05 }} className="flex flex-col items-center">
      <button
        type="button"
        onClick={() => onOpen(e)}
        className="relative w-full overflow-hidden rounded-2xl px-3 pb-3 pt-4 text-center"
        style={{ background: `linear-gradient(160deg, ${c.from}, ${c.to})`, boxShadow: `0 0 0 1.5px ${c.ring}, 0 0 22px -4px ${c.glow}` }}
      >
        <motion.span className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle at 50% 0%, ${c.glow}, transparent 60%)` }} animate={{ opacity: [0.5, 1, 0.5] }} transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.2 }} aria-hidden />
        <div className="relative mx-auto h-14 w-14 rounded-full p-[2px]" style={{ background: c.ring }}>
          <Avatar e={e} size={52} />
        </div>
        <p className="relative mt-2 truncate font-display text-[15px] font-extrabold text-cream" style={{ textShadow: `0 0 10px ${c.glow}` }}>
          {e.name}
        </p>
        <p className="relative mt-0.5 line-clamp-2 text-[11.5px] font-semibold text-cream/80">{e.what}</p>
        {e.title ? (
          <p className="relative mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10.5px] font-extrabold text-ink" style={{ background: c.ring }}>
            <Crown className="h-3 w-3 shrink-0" /> {e.title}
          </p>
        ) : null}
        <p className="relative mt-1.5 text-[10.5px] font-bold uppercase tracking-[0.15em]" style={{ color: c.ring }}>
          Congratulations 🎉
        </p>
      </button>
      {/* the board's two poles */}
      <div className="flex w-1/2 justify-between" aria-hidden>
        <span className="h-3 w-1 rounded-b bg-gradient-to-b from-[#3a3348] to-transparent" />
        <span className="h-3 w-1 rounded-b bg-gradient-to-b from-[#3a3348] to-transparent" />
      </div>
    </motion.li>
  );
}

export function BillboardFeed() {
  const [list, setList] = useState<Entry[] | null>(null);
  const [off, setOff] = useState(false);
  const [failed, setFailed] = useState(false);
  const [spot, setSpot] = useState(0);
  const openProfile = useOpenByPublicId();

  useEffect(() => {
    let live = true;
    const load = () =>
      api<{ enabled?: boolean; entries?: Entry[] }>("/api/v1/billboard", { auth: true })
        .then((r) => {
          if (!live) return;
          setOff(r.enabled === false);
          setList(r.entries ?? []);
          setFailed(false);
        })
        .catch(() => live && setFailed(true));
    void load();
    const t = window.setInterval(load, 60_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, []);

  // The big board shows the newest few in turn
  const top = (list ?? []).slice(0, 5);
  useEffect(() => {
    if (top.length < 2) return;
    const t = window.setInterval(() => setSpot((s) => (s + 1) % top.length), 5000);
    return () => window.clearInterval(t);
  }, [top.length]);

  const open = (e: Entry) => {
    if (e.publicId) void openProfile(e.publicId);
  };

  if (failed && !list) return <p className="px-6 pt-10 text-center text-[13px] text-muted">Billboard abhi load nahi hua. Thodi der baad dekho.</p>;
  if (!list) {
    return (
      <div className="space-y-3 px-4 pt-4">
        <div className="h-8 animate-pulse rounded-xl bg-white/5" />
        <div className="h-72 animate-pulse rounded-[26px] bg-white/5" />
      </div>
    );
  }

  const featured = top[spot % Math.max(1, top.length)];
  return (
    <div className="relative px-4 pt-3">
      {list.length ? <Ticker list={list.slice(0, 12)} /> : null}

      <div className="relative mt-3 [perspective:900px]">
        {featured ? (
          <AnimatePresence mode="wait">
            <Featured key={featured.id} e={featured} onOpen={open} />
          </AnimatePresence>
        ) : (
          <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-b from-[#1d0c2e] to-[#0b0814] px-6 pb-32 pt-10 text-center ring-1 ring-[#ffd36b]/30">
            <Bulbs count={14} side="top" />
            <p className="font-display text-[20px] font-extrabold text-[#ffd36b] [text-shadow:0_0_10px_rgba(255,210,100,0.6)]">Billboard abhi khali hai</p>
            <p className="mt-1 text-[13px] text-cream/70">{off ? "Billboard abhi band hai." : "Top-up karo aur yahan sabke saamne chamko! ✨"}</p>
            <Skyline />
          </div>
        )}
        {top.length > 1 ? (
          <div className="mt-2 flex justify-center gap-1.5">
            {top.map((e, i) => (
              <button key={e.id} type="button" aria-label={`Show ${e.name}`} onClick={() => setSpot(i)} className={`h-1.5 rounded-full transition-all ${i === spot % top.length ? "w-5 bg-[#ffd36b]" : "w-1.5 bg-white/25"}`} />
            ))}
          </div>
        ) : null}
      </div>

      {list.length > 1 ? (
        <>
          <h2 className="mt-6 flex items-center gap-2 font-display text-[17px] font-bold text-cream">
            <Sparkles className="h-4 w-4 text-[#ffd36b]" /> Aaj ke precious members
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
            {list.map((e, i) => (
              <Board key={e.id} e={e} i={i} onOpen={open} />
            ))}
          </ul>
        </>
      ) : null}

      {list.length ? <p className="mt-5 text-center text-[11.5px] text-cream/45">Har top-up karne wala billboard par chamakta hai ✨</p> : null}
    </div>
  );
}
