"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { CpLink, useCpLevelBetween } from "./RoomSocial";
import { TagLink } from "./TagParts";
import { usePeople } from "@/lib/app/people";
import { ME_ID, useApp } from "@/lib/app/store";
import { giftById } from "@/lib/app/data";
import { relationshipById, tagLevel } from "@/lib/app/tags";
import { charmFromCoins } from "@/lib/app/progress";
import type { RoomSession } from "./useRoomSession";

/**
 * Relationship Advancement: two people sit on the stage, and the charm from the gifts they
 * send each other raises their intimacy for this round. Five chests open at 50K, 100K,
 * 500K, 1M and 10M charm. Rewards are shown here; handing them out needs the backend.
 */
export const CHESTS = [
  { id: "normal", name: "Normal Chest", need: 50_000, short: "50K", img: "/art/chests/normal.webp", glow: "#ffb84d", reward: "Exclusive Relationship card", days: 7 },
  { id: "rare", name: "Rare Chest", need: 100_000, short: "100K", img: "/art/chests/rare.webp", glow: "#3fa9ff", reward: "Exclusive Relationship card", days: 15 },
  { id: "epic", name: "Epic Chest", need: 500_000, short: "500K", img: "/art/chests/epic.webp", glow: "#b65cff", reward: "Exclusive Relationship card", days: 30 },
  { id: "mythical", name: "Mythical Chest", need: 1_000_000, short: "1M", img: "/art/chests/mythical.webp", glow: "#ff3b3b", reward: "Exclusive Relationship card", days: 60 },
  { id: "legendary", name: "Legendary Chest", need: 10_000_000, short: "10M", img: "/art/chests/legendary.webp", glow: "#ffd45c", reward: "Exclusive Relationship card", days: 90 },
] as const;

/** Where each chest sits on the bar (%); the bar fills piecewise between them */
const SPOTS = [12, 32, 53, 74, 92];
const fillPct = (v: number) => {
  let prevV = 0;
  let prevP = 0;
  for (let i = 0; i < CHESTS.length; i++) {
    const c = CHESTS[i];
    if (v <= c.need) return prevP + ((v - prevV) / (c.need - prevV)) * (SPOTS[i] - prevP);
    prevV = c.need;
    prevP = SPOTS[i];
  }
  return 100;
};

/** `lastTo`: who received the latest gift between the pair; the receiver of the gift that opens a chest gets its reward */
export type AdvanceState = { pair: [string | null, string | null]; intimacy: number; opened: string[]; lastTo?: string | null };
export const emptyAdvance = (): AdvanceState => ({ pair: [null, null], intimacy: 0, opened: [] });

/** One of the five chest pictures; a locked chest is dimmed, an opened one glows */
export function ChestImg({ i, open = false, size = 40 }: { i: number; open?: boolean; size?: number }) {
  const c = CHESTS[i];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={c.img}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className="object-contain"
      style={{ width: size, height: size, filter: open ? `drop-shadow(0 0 ${Math.round(size / 6)}px ${c.glow})` : "saturate(0.75) brightness(0.85)" }}
    />
  );
}

export function AdvanceStage({ s, st, setSt, canModerate, onChest }: { s: RoomSession; st: AdvanceState; setSt: (f: (x: AdvanceState) => AdvanceState) => void; canModerate: boolean; onChest: (i: number) => void }) {
  const person = usePeople();
  const { tagBetween } = useApp();
  const [picking, setPicking] = useState<0 | 1 | null>(null);
  const [burst, setBurst] = useState<number | null>(null);
  const burstTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
  }, []);
  const [a, b] = st.pair;
  const tag = a && b ? tagBetween(a, b) : null;
  const rel = tag ? relationshipById(tag.relation) : null;
  // A CP outranks a BFF tag: CP partners show their CP badge between the seats
  const cpLevel = useCpLevelBetween(a, b);
  const { minimizeRoom, push, openIntimateSpace } = useApp();
  const openCp = a ? () => (minimizeRoom(), push({ kind: "love-home", personId: a })) : undefined;
  const openTag = a ? () => (minimizeRoom(), openIntimateSpace(a)) : undefined;

  // Gifts the pair send each other raise their intimacy. Count each gift message once.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!seen.current) {
      // Start counting from now, not from gifts already in the chat
      seen.current = new Set(s.messages.map((m) => m.id));
      return;
    }
    let add = 0;
    let lastTo: string | null = null;
    for (const m of s.messages) {
      if (seen.current.has(m.id)) continue;
      seen.current.add(m.id);
      if (m.kind !== "gift" || !a || !b) continue;
      // Intimacy is the charm the gift gives (the server's figure, else worked out from its coins)
      if ((m.fromId === a && m.toId === b) || (m.fromId === b && m.toId === a)) {
        add += m.charm ?? Math.floor(charmFromCoins(giftById(m.giftId).cost * m.count));
        lastTo = m.toId;
      }
    }
    if (seen.current.size > 400) seen.current = new Set(s.messages.map((m) => m.id));
    if (add > 0) setSt((x) => ({ ...x, intimacy: x.intimacy + add, lastTo }));
  }, [s.messages, a, b, setSt]);

  // Open each chest as the bar reaches it
  useEffect(() => {
    const ready = CHESTS.findIndex((c) => st.intimacy >= c.need && !st.opened.includes(c.id));
    if (ready < 0) return;
    const c = CHESTS[ready];
    setSt((x) => ({ ...x, opened: [...x.opened, c.id] }));
    setBurst(ready);
    const nm = (id: string | null) => (id === ME_ID ? "You" : id ? person(id).name : "");
    // The partner who received the gift that opened the chest gets its reward
    const winner = st.lastTo ?? null;
    s.addSystem(`🎁 ${nm(a)} and ${nm(b)} reached ${c.short} charm and opened the ${c.name}!${winner ? ` ${nm(winner)} ${winner === ME_ID ? "get" : "gets"} ${c.reward} · ${c.days} days` : ""}`);
    // Own timer: this effect re-runs when `opened` changes, which must not cancel it
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
    burstTimer.current = window.setTimeout(() => setBurst(null), 2600);
  }, [st.intimacy, st.opened, st.lastTo, setSt, s, a, b, person]);

  const sit = (i: 0 | 1) => {
    const id = st.pair[i];
    if (id) {
      // Owner/admin can clear a seat; anyone can leave their own
      if (canModerate || id === ME_ID) setSt((x) => ({ ...x, pair: (i === 0 ? [null, x.pair[1]] : [x.pair[0], null]) as AdvanceState["pair"], intimacy: 0, opened: [] }));
      else s.openCard(id);
      return;
    }
    if (canModerate) setPicking(i);
    else if (!st.pair.includes(ME_ID)) seat(i, ME_ID);
  };
  const seat = (i: 0 | 1, id: string) => {
    if (id === s.room.hostId) return;
    setSt((x) => {
      if (x.pair.includes(id)) return x;
      const pair = (i === 0 ? [id, x.pair[1]] : [x.pair[0], id]) as AdvanceState["pair"];
      return { pair, intimacy: 0, opened: [] };
    });
    setPicking(null);
  };
  // The room owner runs the game and never sits on a partner seat; an admin can sit themselves
  const owner = s.room.hostId;
  const candidates = [ME_ID, ...s.seatedIds, ...s.listenerIds].filter((id, k, all) => all.indexOf(id) === k && id !== owner && !st.pair.includes(id));

  return (
    <div className="relative z-10 mx-2 mt-2 shrink-0">
      <div className="pointer-events-none absolute inset-x-6 -top-2 bottom-10 rounded-[50%] opacity-70 blur-2xl" aria-hidden style={{ background: "radial-gradient(closest-side, rgb(255 122 217 / 0.45), transparent)" }} />
      {/* The pair */}
      <div className="relative flex items-start justify-center gap-3">
        {[0, 1].map((i) => {
          const id = st.pair[i];
          const p = id ? person(id) : null;
          return (
            <div key={i} className="flex w-[104px] flex-col items-center">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => sit(i as 0 | 1)}
                className="grid h-[84px] w-[84px] place-items-center rounded-full p-[3px]"
                style={{ background: p ? "conic-gradient(from 200deg, #ffd45c, #ff7ad9, #a98bff, #ffd45c)" : "linear-gradient(135deg, #e9c98a, #a77a3a)" }}
                aria-label={p ? `${p.name} on seat ${i + 1}` : `Seat ${i + 1}, empty`}
              >
                <span className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-[#1a0f38]">
                  {p ? <PersonAvatar person={{ ...p, frame: "none" }} size={78} /> : <Plus className="h-8 w-8 text-cream/80" />}
                </span>
              </motion.button>
              <span className="mt-1 max-w-full truncate text-[12px] font-extrabold text-cream">{p ? (id === ME_ID ? "You" : p.name) : "Empty"}</span>
            </div>
          );
        })}
        {/* What links them: their CP badge if they are a CP, else their BFF tag, else a heart */}
        <div className="absolute left-1/2 top-0 flex h-[84px] -translate-x-1/2 flex-col items-center justify-center">
          {cpLevel ? (
            <CpLink gap={40} size={84} level={cpLevel} onOpen={openCp} />
          ) : tag ? (
            <TagLink tag={tag} gap={40} size={84} onOpen={openTag} />
          ) : (
            <motion.span
              className="grid h-9 w-9 place-items-center rounded-full shadow-[0_0_16px_rgb(255_122_217/0.8)]"
              style={{ background: a && b ? "radial-gradient(circle at 35% 30%, #ff9be0, #e0459e)" : "rgb(255 255 255 / 0.1)" }}
              animate={a && b ? { scale: [1, 1.12, 1] } : undefined}
              transition={{ repeat: Infinity, duration: 1.6 }}
              aria-hidden
            >
              <span className="text-[16px]">{a && b ? "💞" : "∞"}</span>
            </motion.span>
          )}
        </div>
        {cpLevel || rel ? (
          <span className="pointer-events-none absolute left-1/2 top-[78px] z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#ff7ad9] to-[#a98bff] px-2 py-[1px] text-[9.5px] font-black text-white shadow-[0_0_10px_rgb(255_122_217/0.6)]">
            {cpLevel ? `CP · Lv ${cpLevel}` : `${rel!.label} · Lv ${tagLevel(tag!.intimacy).level}`}
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 text-center text-[10.5px] text-cream/65">
        {a && b ? (cpLevel ? "CP · send each other gifts to open the chests" : rel ? `${rel.label} · send each other gifts to open the chests` : "Send each other gifts to raise intimacy and open the chests") : canModerate ? "Tap a seat to put someone on it" : "Tap an empty seat to sit"}
      </p>

      {/* Intimacy bar with the three chests */}
      <div className="relative mx-3 mt-3 h-[72px]">
        <div className="absolute inset-x-0 top-[34px] h-2 overflow-hidden rounded-full bg-black/40 ring-1 ring-white/10">
          <motion.div className="h-full rounded-full" style={{ background: "linear-gradient(90deg, #a98bff, #ff7ad9, #ffd45c)" }} animate={{ width: `${Math.min(100, fillPct(st.intimacy))}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        </div>
        <span className="absolute inset-x-0 top-[56px] flex items-center justify-center gap-0.5 text-[10px] font-bold text-cream/70">
          ♥ {st.intimacy.toLocaleString("en-IN")} charm
        </span>
        {CHESTS.map((c, i) => {
          const open = st.opened.includes(c.id);
          return (
            <motion.button
              key={c.id}
              type="button"
              onClick={() => onChest(i)}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: `${SPOTS[i]}%` }}
              animate={burst === i ? { scale: [1, 1.5, 1.2], rotate: [0, -10, 10, 0] } : open ? { y: [0, -2, 0] } : undefined}
              transition={burst === i ? { duration: 0.7 } : { repeat: Infinity, duration: 1.8 }}
              aria-label={`${c.name}, opens at ${c.need.toLocaleString("en-IN")} charm${open ? ", opened" : ""}`}
            >
              <span className="block">
                <ChestImg i={i} open={open} size={38} />
              </span>
              <span className="-mt-1 rounded-full bg-black/40 px-1.5 text-[9.5px] font-extrabold text-cream">{c.short}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Owner/admin: pick who sits */}
      <BottomSheet open={picking !== null} onClose={() => setPicking(null)} title={`Seat ${picking === null ? "" : picking + 1}`}>
        <ul className="max-h-[50vh] overflow-y-auto px-5 pb-5">
          {candidates.length === 0 ? <li className="py-6 text-center text-[13px] text-cream/60">No one else is in the room</li> : null}
          {candidates.map((id) => {
            const p = person(id);
            return (
              <li key={id}>
                <button type="button" onClick={() => picking !== null && seat(picking, id)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-white/5">
                  <PersonAvatar person={p} size={36} />
                  <span className="flex-1 text-[14px] font-bold text-cream">{id === ME_ID ? "You" : p.name}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${id === ME_ID ? "bg-gold text-[#2a1400]" : "text-gold"}`}>{id === ME_ID ? "Sit here" : "Seat"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </div>
  );
}

/** Chest details, with arrows to look at the other chests. Rendered over the whole room. */
export function ChestDialog({ chest, setChest, opened }: { chest: number | null; setChest: (f: number | null | ((c: number | null) => number | null)) => void; opened: string[] }) {
  const st = { opened };
  return (
    <AnimatePresence>
      {chest !== null ? (
        <motion.div className="absolute inset-0 z-[60] grid place-items-center bg-black/60 px-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setChest(null)}>
          <motion.div
            initial={{ scale: 0.85, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[300px] rounded-3xl border-2 border-[#d9b36a]/70 bg-gradient-to-b from-[#2a1458] to-[#170a33] p-4 text-center shadow-[0_0_40px_rgb(169_139_255/0.5)]"
            role="dialog"
            aria-label={CHESTS[chest].name}
          >
            <div className="-mt-8 mb-2 flex items-center justify-between rounded-full bg-gradient-to-r from-[#7b5cff] to-[#a98bff] px-2 py-1.5 text-white shadow">
              <button type="button" onClick={() => setChest((c) => ((c ?? 0) + CHESTS.length - 1) % CHESTS.length)} aria-label="Previous chest">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-display text-[15px] font-black">{CHESTS[chest].name}</span>
              <button type="button" onClick={() => setChest((c) => ((c ?? 0) + 1) % CHESTS.length)} aria-label="Next chest">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <motion.div key={chest} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mx-auto grid h-[120px] place-items-center drop-shadow-[0_0_20px_rgb(255_255_255/0.35)]">
              <ChestImg i={chest} open={st.opened.includes(CHESTS[chest].id)} size={130} />
            </motion.div>
            <p className="mt-2 rounded-xl bg-black/30 px-3 py-2 text-[12.5px] text-cream/85">
              {st.opened.includes(CHESTS[chest].id) ? "Opened this round 🎉" : `It can be unlocked when your intimacy reaches ${CHESTS[chest].need.toLocaleString("en-IN")} charm`}
            </p>
            <div className="mt-3 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
              <p className="text-[13px] font-extrabold text-cream">Chest Rewards</p>
              <div className="mx-auto mt-2 flex w-[92px] flex-col items-center rounded-xl bg-white/10 p-2 ring-1 ring-[#d9b36a]/50">
                <span className="relative grid h-14 w-12 place-items-center rounded-lg bg-gradient-to-b from-[#c9b8ff] to-[#6d4fd1] text-[22px] ring-2 ring-[#f2c76b]">
                  💞
                  <span className="absolute -bottom-1.5 right-[-6px] rounded bg-black/70 px-1 text-[9px] font-black text-gold">{CHESTS[chest].days}Days</span>
                </span>
                <span className="mt-1.5 text-[10.5px] leading-tight text-cream/75">{CHESTS[chest].reward}</span>
              </div>
            </div>
            <p className="mt-2 text-[10.5px] text-cream/55">
              The partner <b className="text-gold">receiving the gift</b> that opens the chest gets its reward. Up to 1 card per player each round.
            </p>
            <button type="button" onClick={() => setChest(null)} className="absolute -bottom-12 left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-white/40 text-white" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
