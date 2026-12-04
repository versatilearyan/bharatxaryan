"use client";

/**
 * Home: the featured card for Spy in the Village, at the very top.
 * A gold-framed night chaupal: four villagers in a line, one of them a shadow with glowing eyes,
 * and Jasoos Chacha sweeping his magnifier over them.
 */
import { useId } from "react";
import { motion } from "framer-motion";
import { Flame, Play, Search } from "lucide-react";
import { ChaupalBackdrop, JasoosChacha } from "@/components/games/spy/SpyArt";
import { rememberPlayed } from "@/lib/games/live";
import { useApp } from "@/lib/app/store";
import { useGraphics } from "@/lib/app/graphics";

/** iPhones close a page that uses a lot of memory: the card holds still there (and on light/smooth graphics). */
const isIos = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

const OUT = "#1a0b12";

/** One villager head and shoulders. `spy` draws the shadow with the hat and glowing eyes. */
function Villager({ x, kind }: { x: number; kind: "pagdi" | "dupatta" | "cap" | "spy" }) {
  if (kind === "spy") {
    return (
      <g transform={`translate(${x} 0)`}>
        <path d="M-26 120 Q-27 78 0 76 Q27 78 26 120Z" fill="#0b0f1f" stroke="#2a3560" strokeWidth="2" />
        <circle cx="0" cy="56" r="21" fill="#0b0f1f" stroke="#2a3560" strokeWidth="2" />
        {/* fedora */}
        <ellipse cx="0" cy="40" rx="30" ry="6" fill="#05070f" stroke="#2a3560" strokeWidth="2" />
        <path d="M-17 39 Q-16 18 0 18 Q16 18 17 39Z" fill="#05070f" stroke="#2a3560" strokeWidth="2" />
        <rect x="-16" y="32" width="32" height="5" fill="#c0262d" />
        {/* glowing eyes that blink */}
        <motion.g animate={{ scaleY: [1, 1, 0.1, 1, 1] }} transition={{ duration: 3.2, repeat: Infinity, times: [0, 0.45, 0.5, 0.55, 1] }} style={{ transformOrigin: "0px 56px" }}>
          <ellipse cx="-8" cy="56" rx="5" ry="3" fill="#ff3b3b" />
          <ellipse cx="8" cy="56" rx="5" ry="3" fill="#ff3b3b" />
          <ellipse cx="-8" cy="56" rx="9" ry="6" fill="#ff3b3b" opacity="0.35" />
          <ellipse cx="8" cy="56" rx="9" ry="6" fill="#ff3b3b" opacity="0.35" />
        </motion.g>
        <motion.text x="0" y="12" textAnchor="middle" fontSize="22" fontWeight="900" fill="#ffd24a" stroke="#5a2a06" strokeWidth="1.5" animate={{ y: [12, 6, 12] }} transition={{ duration: 1.6, repeat: Infinity }}>
          ?
        </motion.text>
      </g>
    );
  }
  const cloth = kind === "pagdi" ? "#2f9e5b" : kind === "dupatta" ? "#e0457b" : "#3a7bd5";
  return (
    <g transform={`translate(${x} 0)`} stroke={OUT} strokeWidth="2.5" strokeLinejoin="round">
      <path d="M-26 120 Q-27 78 0 76 Q27 78 26 120Z" fill={cloth} />
      <path d="M-10 78 Q0 88 10 78" fill="none" />
      <circle cx="0" cy="56" r="21" fill="#e7a46a" />
      {kind === "pagdi" ? (
        <>
          <path d="M-22 50 Q-24 28 0 26 Q24 28 22 50 Q0 40 -22 50Z" fill="#ff8a1f" />
          <path d="M-20 44 Q0 34 20 44" fill="none" stroke="#c25e00" />
          <path d="M-10 68 Q0 64 10 68" fill="#2a1a10" />
        </>
      ) : kind === "dupatta" ? (
        <>
          <path d="M-24 64 Q-28 30 0 30 Q28 30 24 64 Q22 44 0 40 Q-22 44 -24 64Z" fill="#2b1830" />
          <path d="M-28 70 Q-30 30 0 26 Q30 30 28 70 L22 66 Q24 38 0 34 Q-24 38 -22 66Z" fill="#ff5fa2" opacity="0.85" />
          <circle cx="0" cy="46" r="2.4" fill="#d8352a" stroke="none" />
        </>
      ) : (
        <>
          <path d="M-21 48 Q-20 30 0 30 Q20 30 21 48Z" fill="#f4efe2" />
          <path d="M-21 48 L21 48" />
        </>
      )}
      <circle cx="-7" cy="57" r="2.6" fill={OUT} stroke="none" />
      <circle cx="7" cy="57" r="2.6" fill={OUT} stroke="none" />
      <path d="M-6 66 Q0 70 6 66" fill="none" strokeWidth="2" />
    </g>
  );
}

function LineUp({ still }: { still: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 260 124" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id={`spot${id}`} cx="0.5" cy="0.4" r="0.6">
          <stop offset="0" stopColor="#fff3c4" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff3c4" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* the spotlight sweeping along the line */}
      {still ? <ellipse cx="160" cy="70" rx="40" ry="62" fill={`url(#spot${id})`} /> : <motion.ellipse cy="70" rx="40" ry="62" fill={`url(#spot${id})`} animate={{ cx: [40, 220, 40] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} />}
      <Villager x={36} kind="pagdi" />
      <Villager x={98} kind="dupatta" />
      <Villager x={160} kind="spy" />
      <Villager x={222} kind="cap" />
    </svg>
  );
}

/** Little gold flourish for the frame's corners. */
function Corner({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 40 40" className={`pointer-events-none absolute h-9 w-9 ${className}`} aria-hidden>
      <path d="M4 36 V12 Q4 4 12 4 H36" fill="none" stroke="#ffe08a" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M10 30 V16 Q10 10 16 10 H30" fill="none" stroke="#c98a1e" strokeWidth="2" strokeLinecap="round" />
      <circle cx="6" cy="6" r="4" fill="#ffd24a" stroke="#7a4a08" strokeWidth="1.5" />
    </svg>
  );
}

export function SpyPromo() {
  const { push } = useApp();
  const g = useGraphics();
  // Held still on iPhones and light/smooth graphics: no endless loops, no big moving layers
  const still = g.lite || g.calm || isIos();
  const loop = <T,>(v: T) => (still ? undefined : v);
  const open = () => {
    rememberPlayed("spy");
    push({ kind: "spy" });
  };
  return (
    <motion.section initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 240, damping: 22 }} className="dk relative mx-4 mt-4" aria-label="Featured game: Spy in the Village">
      {/* glow round the frame: a shadow, not a big blurred layer (that cost a lot of GPU memory on iPhones) */}
      <span className="pointer-events-none absolute inset-0 rounded-[30px] shadow-[0_0_26px_2px_rgba(255,120,40,0.55)]" aria-hidden />
      {/* gold frame: a moving gradient border */}
      <div className="relative overflow-hidden rounded-[30px] p-[3px]">
        {still ? (
          <span className="absolute inset-0 bg-gradient-to-br from-[#ffe08a] via-[#c98a1e] to-[#ffd24a]" aria-hidden />
        ) : (
          <motion.span className="absolute -inset-[60%] bg-[conic-gradient(from_0deg,#7a4a08,#ffe08a,#c98a1e,#fff6cf,#7a4a08,#ffd24a,#7a4a08)]" animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} aria-hidden />
        )}
        <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && open()} className="relative block h-[212px] w-full cursor-pointer overflow-hidden rounded-[27px] text-left">
          <span className="absolute inset-0">
            <ChaupalBackdrop dim={0.25} />
          </span>
          <span className="absolute inset-0 bg-gradient-to-r from-[#07112b]/95 via-[#07112b]/60 to-transparent" />
          <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 to-transparent" />
          {still ? null : <span className="foil-shimmer animate-shimmer pointer-events-none absolute inset-0 opacity-20" aria-hidden />}

          {/* line-up across the bottom right, Chacha on the far right */}
          <span className="absolute bottom-0 right-[70px] block h-[104px] w-[200px] opacity-95">
            <LineUp still={still} />
          </span>
          <motion.span className="absolute -bottom-3 -right-2 block" animate={loop({ rotate: [-3, 3, -3], y: [0, -3, 0] })} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
            <JasoosChacha pose="magnifier" size={118} />
          </motion.span>

          <span className="absolute left-0 top-0 flex w-[64%] flex-col p-4">
            <span className="flex items-center gap-1.5">
              <motion.span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ff3b3b] to-[#ff8a1f] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white shadow-[0_0_12px_rgba(255,80,40,0.8)]" animate={loop({ scale: [1, 1.1, 1] })} transition={{ duration: 1.1, repeat: Infinity }}>
                <Flame className="h-3 w-3 fill-white" aria-hidden /> Hot
              </motion.span>
              <span className="rounded-full bg-[#c6ff3d] px-2 py-0.5 text-[10px] font-black uppercase text-[#14210a]">New</span>
              <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold text-white">4–8 players</span>
            </span>
            <span className="mt-2 font-display text-[13px] font-black uppercase tracking-[0.25em] text-[#ffe08a]">Spy in the</span>
            <span className="-mt-0.5 bg-gradient-to-b from-[#fff6cf] via-[#ffd24a] to-[#ff8a1f] bg-clip-text font-display text-[34px] font-black uppercase italic leading-none text-transparent drop-shadow-[0_3px_0_#5a2a06]">Village</span>
            <span className="mt-1.5 flex items-center gap-1 text-[12px] font-bold text-white/85">
              <Search className="h-3.5 w-3.5 text-[#ffd24a]" aria-hidden /> Ek word, ek jasoos. Pakad sakoge?
            </span>
            <motion.span className="mt-3 inline-flex w-max items-center gap-1.5 rounded-full bg-gradient-to-b from-[#ffe08a] to-[#ff9a1f] px-4 py-2 text-[13px] font-black uppercase text-[#4a2200] shadow-[0_4px_0_#a35400,0_10px_22px_-8px_rgba(255,160,40,0.9)]" whileTap={{ scale: 0.95 }}>
              <Play className="h-4 w-4 fill-[#4a2200]" aria-hidden /> Abhi khelo
            </motion.span>
          </span>

          <Corner className="left-1 top-1" />
          <Corner className="right-1 top-1 rotate-90" />
          <Corner className="bottom-1 left-1 -rotate-90" />
          <Corner className="bottom-1 right-1 rotate-180" />
        </div>
      </div>
    </motion.section>
  );
}
