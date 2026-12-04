"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, Camera, Check, ChevronLeft, ChevronsUpDown, Crown, Ellipsis, Flame, Gift, MessageCircle, Pencil, Plus, Quote, RefreshCw, Search, Shield, Trophy, UsersRound } from "lucide-react";
import { Glyph, RewardArt } from "./ParivarUi";
import { ParivarGiftSheet } from "./ParivarGift";
import { useServerRooms, userPersonId } from "@/lib/app/server-rooms";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Coin, ScreenHeader } from "@/components/ui/kit";
import { backdropStyle } from "@/components/ui/PanchayatBackground";
import { parivarApi, parivarExtra, type ParivarApplication, type ParivarCard, type ParivarConfig, type ParivarProfile, type ParivarRole, type RankRow, type TasksInfo, type KavachInfo, type ChestsInfo, treasureApi, type TreasureInfo } from "@/lib/api/parivar";
import { useApp } from "@/lib/app/store";
import { FRAME_ORDER, FramedPicture, SignBadge, frameName } from "./ParivarFrames";
import { ChestArt, TreasureSheet, TreasureWatcher, themeOf } from "./FamilyTreasure";
import { ParivarGuideSheet } from "./ParivarGuide";
import { HelpSheet, RedPacketSheet, parivarRedApi } from "./ParivarFamilyExtras";
import { ChatSheet, CheerSheet, ChestsSheet, ChoriSheet, FeatureTiles, GachaSheet, KavachSheet, NewsTab as NewsPanel, WorldNews, ShopSheet, TasksTab, type SheetName } from "./ParivarExtras";

const n = (v: number) => v.toLocaleString("en-IN");
/** Big numbers the Indian way: 1.5 L (lakh), 18 Cr (crore). Small ones stay as they are. */
const lakhCr = (v: number) => (v >= 1e7 ? `${+(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `${+(v / 1e5).toFixed(2)} L` : n(v));
/** Turns "fancy font" letters people paste in (𝑾𝑬𝑳𝑪𝑶𝑴𝑬, 𝓦𝓮𝓵𝓬𝓸𝓶𝓮, ｗｉｄｅ…) back into plain letters so they show in the app's own font. Emoji are kept. */
const plainText = (v?: string | null) => (v ?? "").normalize("NFKC");
const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const errText = (e: unknown, fallback = "That didn't work. Try again.") => (e instanceof Error && e.message ? e.message : fallback);
const EMBLEMS = ["🪔", "🦚", "👑", "🐘", "🌺", "🏏", "🎵", "🌙", "🔥", "🪷"];
const COLORS = ["#e7bc72", "#f4515b", "#19c3b2", "#8f6bff", "#ff8a3d", "#3fa7ff", "#ff5c8a", "#6fe0a6"];
const ROLE_LABEL: Record<ParivarRole, string> = { LEADER: "Mukhiya", DEPUTY: "Up-Mukhiya", ADMIN: "Sahayak", MEMBER: "Sadasya" };

export function Emblem({ p, size = 48 }: { p: Pick<ParivarCard, "emblem" | "color" | "logoUrl"> & { frame?: string }; size?: number }) {
  const inner = p.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.logoUrl} alt="" className="h-full w-full object-cover" />
  ) : (
    <span className="grid h-full w-full place-items-center" style={{ fontSize: size * 0.52, background: `radial-gradient(circle at 30% 25%, ${p.color}aa, ${p.color}33 70%), #1c1b22` }} aria-hidden>
      {p.emblem}
    </span>
  );
  return (
    <FramedPicture frame={p.frame} size={size}>
      {inner}
    </FramedPicture>
  );
}

function LevelBadge({ level }: { level: number }) {
  return <span className="rounded-md bg-gold/15 px-1.5 py-0.5 text-[10.5px] font-extrabold text-gold">Lv {level}</span>;
}

function Avatar({ name, url, size = 36 }: { name: string; url?: string; size?: number }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="shrink-0 rounded-full object-cover ring-1 ring-gold/35" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#5a2a3a] to-[#2a1520] font-bold text-gold ring-1 ring-gold/35" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/* ---------------------------- Discover and ranking ---------------------------- */

/** `embedded`: shown inside the Discover tab (no back header; room for the bottom bar). */
export function ParivarListScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const { pop, push, toast } = useApp();
  const [view, setView] = useState<"list" | "weekly" | "total">("list");
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState("");
  const [cards, setCards] = useState<ParivarCard[] | null>(null);
  const [me, setMe] = useState<{ parivarId: string | null; role: ParivarRole | null; appliedTo: string | null; enabled: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const [sort, setSort] = useState<"popular" | "top" | "new" | "weekly">("popular");
  const [featured, setFeatured] = useState<ParivarCard[] | null>(null);

  useEffect(() => {
    parivarApi
      .list("", "top")
      .then((r) => setFeatured(r.content.slice(0, 5)))
      .catch(() => setFeatured([]));
  }, [tick]);
  useEffect(() => {
    parivarApi
      .mine()
      .then(setMe)
      .catch(() => undefined);
  }, [tick]);
  useEffect(() => {
    if (view !== "list") return;
    let live = true;
    const t = window.setTimeout(() => {
      parivarApi
        .list(q.trim(), sort)
        .then((r) => live && setCards(r.content))
        .catch(() => live && setCards([]));
    }, q ? 250 : 0);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [view, q, tick, sort]);

  if (me && !me.enabled) {
    return (
      <div className={`app-scroll h-full ${embedded ? "pb-[calc(110px+var(--mini,0px)+var(--sb))]" : "pb-8"}`} style={embedded ? undefined : backdropStyle("parivar")}>
        {embedded ? null : <ScreenHeader title="Parivar" onBack={pop} />}
        <div className="px-8 pt-24 text-center">
          <Glyph icon={UsersRound} size={72} className="mx-auto" />
          <p className="mt-2 font-display text-[22px] font-extrabold text-cream">Parivar is coming soon</p>
          <p className="mt-1 text-[13px] text-muted">Get your people ready!</p>
        </div>
      </div>
    );
  }

  const mine = me?.parivarId ?? null;
  const actions: { key: string; label: string; icon: typeof Trophy; on: boolean; run: () => void }[] = [
    { key: "rank", label: "Rankings", icon: Trophy, on: view !== "list", run: () => setView((v) => (v === "list" ? "weekly" : "list")) },
    { key: "search", label: "Search", icon: Search, on: searching, run: () => { setView("list"); setSearching((v) => !v); } },
    { key: "create", label: "Create", icon: Plus, on: false, run: () => (mine ? toast("You are already in a Parivar.", "error") : push({ kind: "parivar-create" })) },
    { key: "mine", label: "My Parivar", icon: UsersRound, on: false, run: () => (mine ? push({ kind: "parivar-chat", id: mine }) : toast("Join a Parivar first.", "error")) },
  ];

  return (
    <div className={`app-scroll h-full ${embedded ? "pb-[calc(110px+var(--mini,0px)+var(--sb))] pt-3" : "pb-8"}`} style={embedded ? undefined : backdropStyle("parivar")}>
      {embedded ? null : <ScreenHeader title="Parivar" onBack={pop} />}
      <div className="mx-4 grid grid-cols-4 gap-2.5 pb-4">
        {actions.map((a) => (
          <button key={a.key} type="button" onClick={a.run} className="flex flex-col items-center gap-2 transition active:scale-95">
            <span className={`relative grid h-[58px] w-[58px] place-items-center overflow-hidden rounded-[20px] ring-1 ${a.on ? "bg-gradient-to-br from-[#f6d899] to-[#d9a84f] text-[#2a1a0c] shadow-[0_10px_24px_-8px_rgb(231_188_114/0.75)] ring-gold/60" : "bg-gradient-to-b from-white/[0.11] to-white/[0.03] text-gold ring-white/12"}`}>
              <span aria-hidden className="absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
              <a.icon className="h-6 w-6" aria-hidden />
            </span>
            <span className="text-[11.5px] font-bold tracking-wide text-cream/85">{a.label}</span>
          </button>
        ))}
      </div>
      {searching && view === "list" ? (
        <div className="mx-4 mb-2 flex h-11 items-center gap-2 rounded-full bg-white/[0.08] px-4">
          <Search className="h-4 w-4 text-muted" aria-hidden />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, sign or Parivar ID" className="min-w-0 flex-1 bg-transparent text-[14px] text-cream placeholder:text-cream/35 focus:outline-none" aria-label="Search Parivars" />
        </div>
      ) : null}

      {view !== "list" ? (
        <>
          <div className="mx-4 mb-1 flex rounded-full bg-white/[0.07] p-1" role="tablist">
            {(["weekly", "total"] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`flex-1 rounded-full py-1.5 text-[13px] font-bold ${view === k ? "bg-gradient-to-b from-[#f2cf8c] to-[#d9a84f] text-[#2a1a0c]" : "text-cream/70"}`}>
                {k === "weekly" ? "This week" : "All time"}
              </button>
            ))}
          </div>
          <RankingView period={view} />
        </>
      ) : (
        <>
          {!q && featured && featured.length ? (
            <section className="mb-4" aria-label="Featured Parivars">
              <p className="mx-4 mb-2 flex items-center gap-2 font-display text-[19px] font-black text-cream">
                <span aria-hidden className="h-5 w-1.5 rounded-full bg-gradient-to-b from-[#f6d899] to-[#c2417a]" /> Featured
              </p>
              <ul className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-4 pb-1">
                {featured.map((c, i) => (
                  <li key={c.id} className="w-[210px] shrink-0 snap-start">
                    <motion.button type="button" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} onClick={() => push(c.id === mine ? { kind: "parivar-chat", id: c.id } : { kind: "parivar", id: c.id })} className="relative block w-full overflow-hidden rounded-[24px] p-3.5 text-left ring-1 ring-[#e7bc72]/40 active:scale-[0.98]" style={{ background: `linear-gradient(155deg, ${c.color || "#7a2a6a"}55, rgba(30,10,36,0.95) 70%)` }}>
                      <span aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-30 blur-2xl" style={{ background: c.color || "#e7bc72" }} />
                      <span className="relative flex items-center gap-2.5">
                        <Emblem p={c} size={52} />
                        <span className="min-w-0">
                          <span className="block truncate font-display text-[15px] font-black text-cream">{c.name}</span>
                          <span className="mt-0.5 inline-flex items-center gap-0.5 rounded-md bg-gradient-to-r from-[#2d6f9e] to-[#3fa7ff] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                            <Shield className="h-3 w-3" aria-hidden /> Lv {c.level}
                          </span>
                        </span>
                      </span>
                      <span className="relative mt-2.5 flex items-center justify-between text-[11.5px] font-bold text-cream/70">
                        <span className="flex items-center gap-1">
                          <UsersRound className="h-3.5 w-3.5 text-gold" aria-hidden /> {n(c.members)}/{n(c.capacity)}
                        </span>
                        <span className="text-gold">#{i + 1}</span>
                      </span>
                    </motion.button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="no-scrollbar mx-4 mb-3 flex gap-2 overflow-x-auto" role="tablist" aria-label="Sort Parivars">
            {([["popular", "Popular"], ["top", "Top"], ["new", "New"], ["weekly", "This week"]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={sort === k} onClick={() => { setCards(null); setSort(k); }} className={`h-9 shrink-0 rounded-full px-4 text-[13px] font-extrabold ${sort === k ? "bg-gradient-to-b from-[#f6d899] to-[#d9a84f] text-[#2a1a0c]" : "pn-glass text-cream/75"}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="mx-4 mb-2 flex items-end justify-between">
            <p className="font-display text-[17px] font-extrabold text-cream">{q ? "Results" : sort === "new" ? "Newly created" : sort === "top" ? "Top Parivars" : sort === "weekly" ? "Most active this week" : "Popular Parivars"}</p>
            {cards ? <p className="text-[11.5px] font-semibold text-cream/45">{n(cards.length)} found</p> : null}
          </div>
          <ul className="space-y-2.5 px-4">
            {cards === null ? [0, 1, 2].map((i) => <li key={i} className="h-[104px] animate-pulse rounded-[24px] bg-white/[0.05]" />) : null}
            {cards && !cards.length ? <li className="py-12 text-center text-[13px] text-muted">{q ? "No Parivar matches." : "No Parivars yet. Be the first to start one."}</li> : null}
            {(cards ?? []).map((c, i) => {
              const mineCard = c.id === mine;
              const pct = Math.min(100, Math.round((c.members / Math.max(1, c.capacity)) * 100));
              return (
                <motion.li key={c.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04, type: "spring", stiffness: 260, damping: 26 }}>
                  <button type="button" onClick={() => push(mineCard ? { kind: "parivar-chat", id: c.id } : { kind: "parivar", id: c.id })} className={`relative flex w-full items-center gap-3 overflow-hidden rounded-[24px] bg-gradient-to-br from-white/[0.09] to-white/[0.02] p-3 pr-3.5 text-left ring-1 transition active:scale-[0.985] ${mineCard ? "ring-gold/55" : "ring-white/10"}`}>
                    <span aria-hidden className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full opacity-25 blur-2xl" style={{ background: c.color || "#e7bc72" }} />
                    <span className="relative shrink-0">
                      <Emblem p={c} size={60} />
                    </span>
                    <span className="relative min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-display text-[17px] font-extrabold text-cream">{c.name}</span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-gradient-to-r from-[#2d6f9e] to-[#3fa7ff] px-1.5 py-0.5 text-[10.5px] font-extrabold text-white">
                          <Shield className="h-3 w-3" aria-hidden /> {c.level}
                        </span>
                      </span>
                      <span className="mt-1 flex items-center gap-2">
                        <SignBadge sign={c.sign} frame={c.frame} size="sm" />
                        {c.leader ? (
                          <span className="flex min-w-0 items-center gap-1 text-[12px] text-cream/60">
                            <Crown className="h-3 w-3 shrink-0 text-gold" aria-hidden />
                            <span className="truncate">{c.leader}</span>
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1 block truncate text-[12px] font-medium text-cream/45">{plainText(c.intro) || "No introduction yet."}</span>
                    </span>
                    <span className="relative flex shrink-0 flex-col items-end gap-1.5 self-stretch justify-between py-0.5">
                      {mineCard ? <span className="rounded-full bg-gold/20 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-gold">MINE</span> : <span />}
                      <span className="flex flex-col items-end">
                        <span className="flex items-center gap-1 text-[12.5px] font-bold text-cream/80">
                          <UsersRound className="h-3.5 w-3.5 text-gold" aria-hidden /> {n(c.members)}/{n(c.capacity)}
                        </span>
                        <span className="mt-1 h-1.5 w-14 overflow-hidden rounded-full bg-white/10">
                          <span className="block h-full rounded-full bg-gradient-to-r from-gold to-coral" style={{ width: `${pct}%` }} />
                        </span>
                      </span>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
          {!mine && cards ? (
            <div className="dk mx-4 mt-4 flex items-center gap-3 rounded-[24px] bg-gradient-to-r from-[#3a1622] to-[#1c1019] in-data-[theme=light]:from-[#141416] in-data-[theme=light]:to-[#0b0b0c] p-4 ring-1 ring-gold/25">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold ring-1 ring-gold/30">
                <Plus className="h-6 w-6" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[15px] font-extrabold text-cream">Start your own Parivar</span>
                <span className="text-[12px] text-cream/55">Pick a name, logo and sign. Your people join you.</span>
              </span>
              <button type="button" onClick={() => push({ kind: "parivar-create" })} className="shrink-0 rounded-full bg-gradient-to-b from-[#f2cf8c] to-[#d9a84f] px-4 py-2 text-[12.5px] font-extrabold text-[#2a1a0c]">
                Create
              </button>
            </div>
          ) : null}
          <button type="button" onClick={() => { setCards(null); setTick((t) => t + 1); }} className="mx-auto mt-5 flex items-center gap-2 rounded-full px-5 py-2 text-[14px] font-bold text-gold active:bg-white/10">
            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
          </button>
        </>
      )}
    </div>
  );
}

function RankingView({ period }: { period: "weekly" | "total" }) {
  const { push } = useApp();
  const [data, setData] = useState<{ rows: RankRow[]; mine: RankRow | null } | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    parivarApi
      .ranking(period)
      .then((d) => live && setData(d))
      .catch(() => live && setData({ rows: [], mine: null }));
    return () => {
      live = false;
    };
  }, [period]);
  if (!data) return <div className="mx-4 mt-4 h-52 animate-pulse rounded-3xl bg-cream/[0.06]" />;
  const [first, second, third] = data.rows;
  const rest = data.rows.slice(3);
  const open = (id: string) => push({ kind: "parivar", id });
  const Pod = ({ r, h, ring }: { r?: RankRow; h: string; ring: string }) =>
    r ? (
      <button type="button" onClick={() => open(r.id)} className={`flex flex-col items-center ${h}`}>
        <span className="relative">
          <Emblem p={r} size={r.rank === 1 ? 72 : 58} />
          <span className="absolute -bottom-2 left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full text-[12px] font-extrabold text-ink" style={{ background: ring }}>
            {r.rank}
          </span>
        </span>
        <span className="mt-3 max-w-[96px] truncate text-[12.5px] font-bold text-cream">{r.name}</span>
        <span className="text-[11px] text-gold">{n(r.score)}</span>
      </button>
    ) : (
      <span />
    );
  return (
    <div className="pb-24">
      <div className="mx-4 mt-4 grid grid-cols-3 items-end gap-2 rounded-3xl bg-gradient-to-b from-gold/15 to-transparent p-4 ring-1 ring-gold/20">
        <Pod r={second} h="pb-2" ring="#c9d6ff" />
        <Pod r={first} h="pb-6" ring="#ffd36e" />
        <Pod r={third} h="pb-0" ring="#ffb59a" />
      </div>
      <ul className="mt-3 space-y-1.5 px-4">
        {!data.rows.length ? <li className="py-10 text-center text-[13px] text-muted">Nothing here yet.</li> : null}
        {rest.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => open(r.id)} className="flex w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-left ring-1 ring-line">
              <span className="w-7 text-center font-display text-[15px] font-extrabold text-muted">{r.rank}</span>
              <Emblem p={r} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-bold text-cream">{r.name}</span>
                <span className="text-[11px] text-muted">[{r.sign}] · Lv {r.level}</span>
              </span>
              <span className="text-[12.5px] font-bold text-gold">{n(r.score)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Your own Parivar, always at the bottom */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[430px] px-3 pb-[calc(var(--sb)+10px)]">
        {data.mine ? (
          <div className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-[#241018]/95 px-3 py-2.5 ring-1 ring-gold/40 backdrop-blur">
            <span className="w-7 text-center font-display text-[15px] font-extrabold text-gold">{data.mine.rank}</span>
            <Emblem p={data.mine} size={38} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-bold text-cream">{data.mine.name}</span>
              <span className="text-[11px] text-muted">
                [{data.mine.sign}] · Lv {data.mine.level} · {n(data.mine.score)}
              </span>
            </span>
            <button type="button" onClick={() => open(data.mine!.id)} className="rounded-full bg-gold px-3.5 py-1.5 text-[12px] font-extrabold text-ink">
              Enter
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => push({ kind: "parivar-create" })} className="pointer-events-auto flex h-11 w-full items-center justify-center rounded-2xl bg-[#241018]/95 text-[13px] font-bold text-gold ring-1 ring-gold/40 backdrop-blur">
            You are not in a Parivar. Start or join one
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------------------------- Create ---------------------------- */

/** Centre-crops a picture to a square JPEG so logos stay small and look the same everywhere. */
async function squareCrop(file: File, side: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = side;
  c.height = side;
  const g = c.getContext("2d");
  if (!g) throw new Error("This browser can't prepare the picture.");
  g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, side, side);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("The picture couldn't be read."))), "image/jpeg", 0.88));
}

export function ParivarCreateScreen() {
  const { pop, push, toast, refreshCoins } = useApp();
  const [cfg, setCfg] = useState<ParivarConfig | null>(null);
  const [name, setName] = useState("");
  const [sign, setSign] = useState("");
  const [intro, setIntro] = useState("");
  const [emblem, setEmblem] = useState(EMBLEMS[0]);
  const [color, setColor] = useState(COLORS[0]);
  const [joinMode, setJoinMode] = useState<"OPEN" | "APPROVAL">("OPEN");
  const [confirm, setConfirm] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [logoUrl, setLogoUrl] = useState("");
  const [logoPath, setLogoPath] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const idem = useRef(parivarApi.newKey());

  const pickLogo = async (file?: File) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g)$/.test(file.type)) return toast("Use a PNG or JPG picture.", "error");
    setLogoBusy(true);
    try {
      const blob = await squareCrop(file, 512);
      const up = await parivarApi.uploadLogo(blob);
      setLogoPath(up.path);
      setLogoUrl(URL.createObjectURL(blob));
    } catch (e) {
      toast(errText(e, "The picture didn't upload. Try again."), "error");
    } finally {
      setLogoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  useEffect(() => {
    parivarApi
      .config()
      .then(setCfg)
      .catch(() => undefined);
  }, []);

  const valid = name.trim().length >= 3 && /^[A-Za-z0-9]{2,8}$/.test(sign.trim()) && !logoBusy;
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const p = await parivarApi.create({ name: name.trim(), sign: sign.trim().toUpperCase(), emblem, color, intro: intro.trim(), joinMode, logo: logoPath || undefined }, idem.current);
      void refreshCoins();
      toast(`${p.name} is ready`, "gold");
      setCreated(p.name);
      await new Promise((r) => window.setTimeout(r, 1600));
      pop();
      push({ kind: "parivar", id: p.id });
    } catch (e) {
      toast(errText(e), "error");
      setBusy(false);
      setConfirm(false);
      // A new attempt after an error is a new request
      idem.current = parivarApi.newKey();
    }
  };

  return (
    <div className="app-scroll h-full pb-10" style={backdropStyle("parivar")}>
      {created ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[90] grid place-items-center bg-black/80 px-8 text-center" role="status">
          <div>
            <motion.p initial={{ scale: 0.3, rotate: -20 }} animate={{ scale: [0.3, 1.25, 1], rotate: 0 }} transition={{ duration: 0.7 }} className="text-[84px] leading-none" aria-hidden>
              {emblem}
            </motion.p>
            <p className="mt-4 font-display text-[26px] font-black text-[#f6d899]">Parivar ban gaya! 🎉</p>
            <p className="mt-1 text-[15px] font-bold text-cream">{created}</p>
            <p className="mt-1 text-[12.5px] text-cream/60">Ab apne logon ko bulao.</p>
          </div>
        </motion.div>
      ) : null}
      <ScreenHeader title="Create New Parivar" onBack={pop} />
      <div className="space-y-4 px-4">
        <div className="flex items-center gap-4 rounded-3xl p-4 ring-1 ring-gold/25" style={{ backgroundImage: "radial-gradient(circle at 100% 0%, rgb(231 188 114 / 0.18), transparent 55%), linear-gradient(135deg, #3a1622, #1c1019 75%)" }}>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={logoBusy} className="relative grid h-[92px] w-[92px] shrink-0 place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-gold/45 bg-black/25 text-gold/80 active:scale-95" aria-label="Choose a Parivar picture">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex flex-col items-center gap-1 text-[10.5px] font-semibold">
                <Camera className="h-6 w-6" aria-hidden /> Add logo
              </span>
            )}
            {logoBusy ? <span className="absolute inset-0 grid place-items-center bg-black/55"><span className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-gold" /></span> : null}
          </button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => void pickLogo(e.target.files?.[0])} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[19px] font-extrabold text-cream">{name.trim() || "Your Parivar"}</p>
            <div className="mt-1.5">
              <SignBadge sign={sign || "SIGN"} frame="wood" size="lg" />
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-cream/60">Members wear this sign after their name</p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold tracking-[0.14em] text-muted uppercase">Frames grow as your Parivar levels up</p>
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
            {FRAME_ORDER.map((fr, i) => (
              <span key={fr} className="flex shrink-0 flex-col items-center gap-1.5 rounded-2xl bg-surface px-2.5 py-2 ring-1 ring-line">
                <SignBadge sign={sign || "SIGN"} frame={fr} size="sm" />
                <span className="text-[10px] font-semibold text-cream/55">{frameName(fr)}</span>
                <span className="text-[9.5px] text-cream/35">Lv {i + 1}+</span>
              </span>
            ))}
          </div>
        </div>

        <div>
          <label className="text-[13px] font-bold text-cream" htmlFor="pv-name">
            Name
          </label>
          <input id="pv-name" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gaon Ke Sher" className="mt-1.5 h-12 w-full rounded-2xl bg-surface px-4 text-[15px] text-cream ring-1 ring-line placeholder:text-cream/30 focus:ring-gold/50 focus:outline-none" />
        </div>
        <div>
          <label className="text-[13px] font-bold text-cream" htmlFor="pv-sign">
            Sign <span className="font-medium text-muted">2 to 8 letters or numbers</span>
          </label>
          <input id="pv-sign" value={sign} maxLength={8} onChange={(e) => setSign(e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase())} placeholder="e.g. GKSHER" className="mt-1.5 h-12 w-full rounded-2xl bg-surface px-4 text-[15px] font-bold tracking-widest text-cream ring-1 ring-line placeholder:text-cream/30 focus:ring-gold/50 focus:outline-none" />
        </div>
        <div>
          <label className="text-[13px] font-bold text-cream" htmlFor="pv-intro">
            Introduction
          </label>
          <textarea id="pv-intro" value={intro} maxLength={300} rows={3} onChange={(e) => setIntro(e.target.value)} placeholder="What is your Parivar about?" className="mt-1.5 w-full resize-none rounded-2xl bg-surface px-4 py-3 text-[14px] text-cream ring-1 ring-line placeholder:text-cream/30 focus:ring-gold/50 focus:outline-none" />
        </div>
        {!logoUrl ? (
          <div>
            <span className="text-[13px] font-bold text-cream">
              No logo yet? <span className="font-medium text-muted">Pick an emblem</span>
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {EMBLEMS.map((e) => (
                <button key={e} type="button" onClick={() => setEmblem(e)} aria-pressed={emblem === e} className={`grid h-11 w-11 place-items-center rounded-xl text-[22px] ring-1 ${emblem === e ? "bg-gold/20 ring-gold" : "bg-surface ring-line"}`}>
                  {e}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)} aria-pressed={color === c} aria-label={`Colour ${c}`} className={`h-8 w-8 rounded-full ring-2 ${color === c ? "ring-cream" : "ring-transparent"}`} style={{ background: c }} />
              ))}
            </div>
          </div>
        ) : null}
        <div>
          <p className="text-[13px] font-bold text-cream">Who can join</p>
          <div className="mt-1.5 flex rounded-2xl bg-surface p-1 ring-1 ring-line" role="radiogroup" aria-label="How people join">
            {(
              [
                ["OPEN", "Anyone"],
                ["APPROVAL", "By approval"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={joinMode === k} onClick={() => setJoinMode(k)} className={`flex-1 rounded-xl py-2.5 text-[13.5px] font-bold ${joinMode === k ? "bg-gradient-to-b from-[#f2cf8c] to-[#d9a84f] text-[#2a1a0c]" : "text-cream/70"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <button type="button" disabled={!valid || !cfg?.canCreate || busy} onClick={() => setConfirm(true)} className="h-12 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[15px] font-extrabold text-[#2a1a0c] disabled:opacity-45">
          {cfg?.requiredCoins ? `Create · ${n(cfg.requiredCoins)} coins` : "Create Parivar"}
        </button>
        {cfg ? (
          <div className="text-center text-[12px] text-muted">
            You have {n(cfg.myCoins)} coins{cfg.requiredCoins ? <> — a Parivar costs {n(cfg.requiredCoins)}.</> : "."}
            {cfg.requiredCharm > 0 ? (
              <p className="mt-1">
                Charm needed: {n(Math.min(cfg.myCharm, cfg.requiredCharm))} / {n(cfg.requiredCharm)} {cfg.consumeCharm ? "(used up when you create)" : "(only checked, you keep it)"}
              </p>
            ) : null}
            {cfg.problems.length ? (
              <ul className="mt-2 space-y-0.5 text-[12px] text-coral">
                {cfg.problems.map((pr) => (
                  <li key={pr}>• {pr}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      <BottomSheet open={confirm} onClose={() => !busy && setConfirm(false)} title="Create this Parivar?">
        <div className="px-5 pb-6 text-center">
          <div className="flex justify-center">
            <Emblem p={{ emblem, color, logoUrl: logoUrl || undefined, frame: "wood" }} size={64} />
          </div>
          <p className="mt-2 font-display text-[19px] font-extrabold text-cream">{name.trim()}</p>
          <div className="mt-1.5">
            <SignBadge sign={sign.toUpperCase()} frame="wood" />
          </div>
          <p className="mt-3 text-[13px] text-cream/80">
            {cfg?.requiredCoins === null ? "" : `${n(cfg?.requiredCoins ?? 0)} coins will be taken from your wallet.`}
            {cfg && cfg.requiredCharm > 0 ? ` ${cfg.consumeCharm ? `${n(cfg.requiredCharm)} Charm will be used up.` : ""}` : ""}
          </p>
          <button type="button" disabled={busy} onClick={() => void create()} className="mt-4 h-12 w-full rounded-full bg-gold font-display text-[15px] font-extrabold text-ink disabled:opacity-60">
            {busy ? "Creating…" : "Yes, create it"}
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}

/* ---------------------------- Profile ---------------------------- */

type Tab = "profile" | "tasks" | "members" | "news" | "manage";

export function ParivarHome({ id }: { id: string }) {
  const { pop, push, toast, refreshCoins } = useApp();
  const [p, setP] = useState<ParivarProfile | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("profile");
  const [donate, setDonate] = useState(false);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const prof = await parivarApi.profile(id);
      setP(prof);
      setError("");
      if (prof.myRole) parivarExtra.unread(id).then((u) => setUnread(u.unread)).catch(() => undefined);
    } catch (e) {
      setError(errText(e, "Couldn't load this Parivar."));
    }
  }, [id]);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => window.clearInterval(t);
  }, [load]);

  const [wk, setWk] = useState<TasksInfo | null>(null);
  const [kv, setKv] = useState<KavachInfo | null>(null);
  const [ch, setCh] = useState<ChestsInfo | null>(null);
  const [trs, setTrs] = useState<TreasureInfo | null>(null);
  const [more, setMore] = useState(false);
  const [editAnn, setEditAnn] = useState(false);
  const [menu, setMenu] = useState(false);
  const [giftTo, setGiftTo] = useState<string | undefined>();
  const [giftOver, setGiftOver] = useState(false);
  const member = Boolean(p?.myRole);
  /** What the Parivar owns from chests, Gacha and the shop: Kavach and chests waiting to be used or sent. */
  const kavachStock = (kv?.types ?? []).reduce((a, t) => a + (t.owned ?? 0), 0);
  // Every chest the Parivar owns (bought, or won in Gacha), whatever its type's level
  const [store, setStore] = useState<{ kind: string; ref: string | number; qty: number; name?: string }[]>([]);
  const storeChests = store.filter((r) => r.kind === "CHEST" && r.qty > 0);
  const chestStock = storeChests.reduce((a, r) => a + r.qty, 0);
  /** Family Treasure chests: claimed ones wait in the Treasury (unlocking, then ready to send); the rest wait to be claimed. */
  const trClaimed = (trs?.chests ?? []).filter((c) => c.status === "TREASURE");
  // The timer keeps running on this card too: a chest turns "Unlocked" the moment its time is up, not at the next reload
  const [trNow, setTrNow] = useState(() => Date.now());
  const trLoadedAt = useRef(Date.now());
  useEffect(() => {
    trLoadedAt.current = Date.now();
  }, [trs]);
  useEffect(() => {
    if (!trClaimed.some((c) => !c.ready && c.secondsLeft > 0)) return;
    const t = window.setInterval(() => setTrNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [trClaimed]);
  const trLeft = (c: { ready?: boolean; secondsLeft: number }) => (c.ready ? 0 : Math.max(0, c.secondsLeft - Math.floor((trNow - trLoadedAt.current) / 1000)));
  const trReady = trClaimed.filter((c) => trLeft(c) <= 0).length;
  const trToClaim = (trs?.chests ?? []).filter((c) => c.status === "AVAILABLE").length;
  const trCount = trClaimed.length + trToClaim;
  const loadExtras = useCallback(() => {
    if (!member) return;
    parivarExtra.tasks(id).then(setWk).catch(() => undefined);
    parivarExtra.kavach(id).then(setKv).catch(() => undefined);
    parivarExtra.chests(id).then(setCh).catch(() => undefined);
    parivarExtra.inventory(id).then(setStore).catch(() => undefined);
    treasureApi.state(id).then(setTrs).catch(() => undefined);
  }, [id, member]);
  useEffect(() => {
    loadExtras();
  }, [loadExtras, p?.funds, p?.exp]);
  // Chests and Kavach won in Gacha / bought / used: refresh the stock whenever a sheet closes
  const sheetOpen = sheet !== null;
  useEffect(() => {
    if (!sheetOpen) loadExtras();
  }, [sheetOpen, loadExtras]);

  const run = async (f: () => Promise<unknown>, ok?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
      if (ok) toast(ok, "gold");
      await load();
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const updateNow = () => {
    const lu = p?.levelUp;
    if (!p || !lu) return;
    if (!lu.ready) {
      toast(`Family fund needs ${n(Math.max(0, lu.fundNeeded - p.funds))} more. Donate to the fund, then level up.`, "gold");
      setDonate(true);
    } else if (p.myRole === "LEADER") {
      if (window.confirm(`Level up to ${lu.level}? ${lu.spendAll ? `The whole family fund (${n(lu.fundUsed ?? p.funds)}) will be used and the fund starts again from 0.` : `${n(lu.fundNeeded)} will be taken from the family fund.`}`)) void run(() => parivarApi.levelUp(p.id), `Your Parivar is now level ${lu.level}`);
    } else toast("Ready! Only the Mukhiya can level the Parivar up.", "gold");
  };

  if (!p)
    return (
      <div className="h-full bg-ink">
        <ScreenHeader title="Parivar" onBack={pop} />
        {error ? (
          <button type="button" onClick={() => void load()} className="mx-6 mt-10 block w-[calc(100%-3rem)] rounded-2xl bg-coral/10 p-4 text-center text-[13px] text-coral">
            {error} Tap to retry.
          </button>
        ) : (
          <div className="mx-auto mt-24 h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-gold" aria-label="Loading" />
        )}
      </div>
    );

  const isMember = Boolean(p.myRole);
  const can = (perm: string) => p.myPerms.includes(perm as never);
  if (!isMember) return <ParivarPreview p={p} busy={busy} run={run} toast={toast} onBack={pop} />;
  const tabs: { key: Tab; label: string }[] = [
    { key: "profile", label: "Profile" },
    ...(isMember ? [{ key: "tasks" as Tab, label: "Tasks" }] : []),
    { key: "members", label: `Members ${p.memberCount}` },
    { key: "news", label: unread ? `News (${unread})` : "News" },
    ...(isMember ? [{ key: "manage" as Tab, label: p.pendingApplications ? `Manage (${p.pendingApplications})` : "Manage" }] : []),
  ];
  const nextPct = p.nextLevelExp ? Math.min(100, (p.exp / p.nextLevelExp) * 100) : 100;

  return (
    <div className="app-scroll flex h-full flex-col" style={backdropStyle("parivar")}>
      <div className="sticky top-0 z-20 bg-[#2a0f18]/90 backdrop-blur-md">
        <header className="pt-safe relative flex h-14 items-center px-2">
          <button type="button" onClick={pop} className="grid h-10 w-10 place-items-center rounded-full text-cream active:bg-white/10" aria-label="Back">
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </button>
          <h1 className="flex-1 pl-10 text-center font-display text-[18px] font-extrabold text-cream">Parivar</h1>
          <button type="button" onClick={() => push({ kind: "parivar-list" })} className="grid h-10 w-10 place-items-center rounded-full active:bg-white/10" aria-label="Rankings">
            <RewardArt kind="PODIUM" size={26} />
          </button>
          <button type="button" onClick={() => setMenu((v) => !v)} className="grid h-10 w-10 place-items-center rounded-full text-cream active:bg-white/10" aria-label="More" aria-expanded={menu}>
            <Ellipsis className="h-5 w-5" aria-hidden />
          </button>
          {menu ? (
            <div className="absolute top-[calc(var(--st)+52px)] right-3 z-30 w-52 overflow-hidden rounded-2xl bg-[#241018] py-1 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.8)] ring-1 ring-gold/25">
              <button type="button" onClick={() => { setMenu(false); push({ kind: "parivar-chat", id: p.id }); }} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[13.5px] font-semibold text-cream active:bg-white/10">
                <MessageCircle className="h-4 w-4 text-gold" aria-hidden /> Parivar chat
              </button>
              <button type="button" onClick={() => { setMenu(false); push({ kind: "parivar-list" }); }} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[13.5px] font-semibold text-cream active:bg-white/10">
                <Trophy className="h-4 w-4 text-gold" aria-hidden /> Rankings
              </button>
              {p.myRole !== "LEADER" ? (
                <button type="button" onClick={() => { setMenu(false); if (window.confirm(`Leave ${p.name}?`)) void run(async () => { await parivarApi.leave(); pop(); }, "You left the Parivar"); }} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[13.5px] font-semibold text-coral active:bg-white/10">
                  Leave Parivar
                </button>
              ) : null}
            </div>
          ) : null}
        </header>
        <div className="no-scrollbar flex overflow-x-auto border-b border-white/[0.07] px-2" role="tablist">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`relative shrink-0 flex-1 whitespace-nowrap px-3 pt-1.5 pb-3 font-display text-[15px] font-extrabold transition-colors ${tab === t.key ? "text-cream" : "text-cream/45"}`}>
              {t.label}
              {tab === t.key ? <motion.span layoutId="pv-tab" className="absolute bottom-1.5 left-1/2 h-[3px] w-6 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#f6d899] to-[#d9a84f]" /> : null}
            </button>
          ))}
        </div>
      </div>

      <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="flex-1">
        {tab === "profile" ? (
          <div className="pb-4">
            <div aria-hidden className="mx-4 mt-3 h-[84px] rounded-[26px] ring-1 ring-[#e7bc72]/35" style={{ background: `radial-gradient(60% 120% at 85% 0%, ${p.color || "#e7bc72"}66, transparent 70%), linear-gradient(135deg, #3a1450, #5a1230 70%, #2a0d1c)` }} />
            <section className="-mt-9 flex items-center gap-4 px-6">
              <span className="rounded-[28px] bg-[#12081a] p-1 ring-2 ring-[#e7bc72]/70 shadow-[0_0_28px_-6px_rgba(231,188,114,0.55)]">
                <Emblem p={p} size={80} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="truncate font-display text-[21px] leading-tight font-extrabold text-cream">{p.name}</span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-gradient-to-b from-[#3fd18f] to-[#1f9a63] px-1.5 py-0.5 text-[11px] font-extrabold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                    <Shield className="h-3 w-3" aria-hidden /> {p.level}
                  </span>
                  <SignBadge sign={p.sign} frame={p.frame} />
                </p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-bold text-cream/50">
                  <span>ID: {p.code}</span>
                  <span className="inline-flex items-center gap-1">
                    <UsersRound className="h-3.5 w-3.5" aria-hidden /> {n(p.memberCount)}/{n(p.capacity)}
                  </span>
                  {p.weekRank ? <span className="rounded-full bg-gradient-to-r from-[#f6d899] to-[#e7bc72] px-2 py-0.5 text-[10.5px] font-extrabold text-[#2a1a0c]">Weekly Rank {p.weekRank}</span> : null}
                </p>
              </div>
            </section>

            <ul className="mx-4 mt-4 grid grid-cols-4 gap-2" aria-label="Parivar numbers">
              {([["Members", `${n(p.memberCount)}`], ["Level", `${p.level}`], ["Week rank", p.weekRank ? `#${p.weekRank}` : "–"], ["Total rank", p.totalRank ? `#${p.totalRank}` : "–"]] as const).map(([k, v]) => (
                <li key={k} className="pn-card rounded-2xl py-2.5 text-center">
                  <span className="block font-display text-[17px] font-black text-cream">{v}</span>
                  <span className="text-[10.5px] font-bold text-cream/55">{k}</span>
                </li>
              ))}
            </ul>

            <section className="mt-5 px-4">
              <div className="flex items-center justify-between">
                <SectionTitle>Activeness</SectionTitle>
                <span className="flex items-center gap-1.5">
                  <RewardArt kind="FLAME" size={18} />
                  <span className="text-[14px] font-extrabold text-cream/80">
                    {n(p.nextLevelExp ? Math.min(p.exp, p.nextLevelExp) : p.exp)}
                    {p.nextLevelExp ? `/${n(p.nextLevelExp)}` : ""}
                  </span>
                  {p.levelUp?.expOk && isMember ? (
                    <button type="button" disabled={busy} onClick={updateNow} className="rounded-full bg-gradient-to-r from-[#f6d899] to-[#e7bc72] px-3 py-1 text-[12.5px] font-extrabold text-[#2a1a0c] disabled:opacity-50">
                      Update
                    </button>
                  ) : null}
                  <button type="button" onClick={() => setSheet("cheer")} className="ml-0.5 grid h-6 w-6 place-items-center rounded-full bg-gradient-to-b from-[#ffe08a] to-[#f2b52e] text-[#7a4a10] shadow-[0_2px_6px_rgba(242,181,46,0.45)]" aria-label="Cheer">
                    <Plus className="h-4 w-4" strokeWidth={3} aria-hidden />
                  </button>
                </span>
              </div>
              <div className="relative mt-3 h-2.5 rounded-full bg-white/[0.07] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]">
                <motion.div className="relative h-full rounded-full bg-gradient-to-r from-[#ffcf6b] via-[#ffb347] to-[#f2862e] shadow-[0_0_10px_rgba(255,179,71,0.35)]" initial={{ width: 0 }} animate={{ width: `${nextPct}%` }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}>
                  <span aria-hidden className="absolute inset-x-1.5 top-[2px] h-[2px] rounded-full bg-white/40" />
                </motion.div>
                {[25, 50, 75].map((t) => (
                  <span key={t} aria-hidden className="absolute -bottom-1.5 h-1.5 w-px bg-cream/20" style={{ left: `${t}%` }} />
                ))}
              </div>
              <p className="mt-1.5 text-[11.5px] text-cream/45">
                {!p.nextLevelExp
                  ? "Your Parivar is at the top level 🏆"
                  : p.levelUp?.expOk
                    ? p.levelUp.fundOk
                      ? `Activeness complete ✓ · Level ${p.levelUp.level} is ready`
                      : `Activeness complete ✓ · Fill the family fund to level up to Lv.${p.level + 1}`
                    : `Next level Lv.${p.level + 1}: ${n(p.nextLevelExp)} activeness`}
              </p>
              {isMember ? (
                <div className="mt-3">
                  <WeeklyActiveness p={p} info={wk} onOpenTreasure={() => setSheet("treasure")} />
                </div>
              ) : null}
              {p.levelUp && isMember ? (
                <div className="mt-3 rounded-2xl bg-white/[0.04] p-3.5 ring-1 ring-white/[0.08]">
                  <p className="flex items-center gap-2 text-[13px] font-extrabold text-cream">
                    <RewardArt kind="EXP" size={20} /> Level {p.levelUp.level} needs both
                  </p>
                  <ul className="mt-2 space-y-1.5 text-[12px] font-semibold">
                    <li className={`flex items-center gap-2 ${p.levelUp.expOk ? "text-[#7fe0a0]" : "text-cream/65"}`}>
                      <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${p.levelUp.expOk ? "bg-[#7fe0a0] text-ink" : "ring-1 ring-cream/30"}`}>{p.levelUp.expOk ? "✓" : ""}</span>
                      Activity {lakhCr(Math.min(p.exp, p.levelUp.expNeeded))} / {lakhCr(p.levelUp.expNeeded)}
                    </li>
                    <li className={`flex items-center gap-2 ${p.levelUp.fundOk ? "text-[#7fe0a0]" : "text-cream/65"}`}>
                      <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${p.levelUp.fundOk ? "bg-[#7fe0a0] text-ink" : "ring-1 ring-cream/30"}`}>{p.levelUp.fundOk ? "✓" : ""}</span>
                      Family fund {lakhCr(Math.min(p.funds, p.levelUp.fundNeeded))} / {lakhCr(p.levelUp.fundNeeded)}
                    </li>
                  </ul>
                  {p.levelUp.ready ? (
                    p.myRole === "LEADER" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => window.confirm(`Level up to ${p.levelUp!.level}? ${p.levelUp!.spendAll ? `The whole family fund (${n(p.levelUp!.fundUsed ?? p.funds)}) will be used and the fund starts again from 0.` : `${n(p.levelUp!.fundNeeded)} will be taken from the family fund.`}`) && void run(() => parivarApi.levelUp(p.id), `Your Parivar is now level ${p.levelUp!.level}`)}
                        className="mt-3 h-11 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[14px] font-extrabold text-[#2a1a0c] disabled:opacity-50"
                      >
                        Level up to {p.levelUp.level} · uses {p.levelUp.spendAll ? "all the fund" : `${n(p.levelUp.fundNeeded)} fund`}
                      </button>
                    ) : (
                      <p className="mt-2 text-[11.5px] text-gold">Ready! The Mukhiya can level the Parivar up now.</p>
                    )
                  ) : p.levelUp.expOk ? (
                    <>
                    <p className="mt-2 text-[12px] font-bold leading-snug text-gold">
                      Activeness is complete. Add {n(Math.max(0, p.levelUp.fundNeeded - p.funds))} more to the family fund, then the Mukhiya can level up. Activeness stops here until you level up.
                    </p>
                    <button type="button" onClick={() => setDonate(true)} className="mt-2 h-10 w-full rounded-full bg-white/10 text-[13px] font-extrabold text-gold ring-1 ring-gold/40">
                      Donate to the fund
                    </button>
                    </>
                  ) : (
                    <p className="mt-2 text-[11.5px] leading-snug text-cream/45">The Parivar levels up only when the Mukhiya presses Level up, after both are complete. Levelling up uses the family fund.</p>
                  )}
                </div>
              ) : null}
            </section>

            {!isMember ? (
              <div className="mt-4 px-4">
                {p.myApplication === "PENDING" ? (
                  <button type="button" disabled={busy} onClick={() => void run(() => parivarApi.withdraw(p.id), "Request withdrawn")} className="h-12 w-full rounded-full bg-cream/10 text-[14px] font-bold text-cream">
                    Request sent · tap to withdraw
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || p.memberCount >= p.capacity}
                    onClick={() =>
                      void run(async () => {
                        const r = await parivarApi.join(p.id);
                        if (!r.myRole) toast("Request sent. The Mukhiya will answer it.", "gold");
                      }, p.joinMode === "OPEN" ? `You joined ${p.name}` : undefined)
                    }
                    className="h-12 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[15px] font-extrabold text-[#2a1a0c] disabled:opacity-50"
                  >
                    {p.memberCount >= p.capacity ? "Full" : p.joinMode === "OPEN" ? "Join this Parivar" : "Apply to join"}
                  </button>
                )}
              </div>
            ) : null}

            <Band />

            <section className="px-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-3">
                  <SectionTitle>Treasury</SectionTitle>
                  <span className={`flex min-w-0 items-center gap-1 truncate text-[12.5px] font-extrabold ${kv?.active || kavachStock ? "text-cream/70" : "text-cream/40"}`}>
                    <span className={kv?.active || kavachStock ? "" : "opacity-50 grayscale"}>
                      <RewardArt kind="BARRIER" size={18} />
                    </span>
                    <span className="shrink-0">Kavach</span>
                    <span className={`shrink-0 rounded-full px-1.5 text-[11px] ${kavachStock ? "bg-gold/20 text-gold" : "bg-white/10 text-cream/50"}`} aria-label={`${kavachStock} Kavach in stock`}>×{kavachStock}</span>
                    {kv?.active ? <span className="min-w-0 truncate text-[11px] font-bold text-cream/55">· on: {kv.active.name}</span> : null}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] py-1 pr-1 pl-1.5 ring-1 ring-white/10">
                  <RewardArt kind="FUNDS" size={22} />
                  <span className="text-[14px] font-extrabold text-cream">{n(p.funds)}</span>
                  {isMember ? (
                    <button type="button" onClick={() => setDonate(true)} className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-b from-[#ffe08a] to-[#f2b52e] text-[#7a4a10] shadow-[0_2px_6px_rgba(242,181,46,0.45)]" aria-label="Donate">
                      <Plus className="h-4 w-4" strokeWidth={3} aria-hidden />
                    </button>
                  ) : null}
                </span>
              </div>
              <div className="mt-3 flex items-stretch">
                <button type="button" onClick={() => isMember && setSheet("chests")} className="relative flex w-[84px] shrink-0 flex-col items-center gap-1.5 py-2" aria-label="Chests">
                  <span className="opacity-45 grayscale">
                    <RewardArt kind="CHEST" size={54} />
                  </span>
                  <span className="text-[12.5px] font-extrabold text-cream/50">To Unlock</span>
                </button>
                <span aria-hidden className="mx-1 w-0 shrink-0 border-l-2 border-dotted border-white/15" />
                <div className="app-scroll flex min-h-[110px] flex-1 items-start gap-1 overflow-x-auto px-1 py-2" aria-label="Chests in the Treasury">
                  {(trs?.chests ?? []).map((c) => {
                    const done = c.status === "TREASURE";
                    const ready = done && trLeft(c) <= 0;
                    return (
                      <button key={`t${c.id}`} type="button" onClick={() => isMember && setSheet("treasure")} className="flex w-[74px] shrink-0 flex-col items-center gap-1.5" aria-label={`${c.name}: ${c.status === "AVAILABLE" ? "to claim" : ready ? "unlocked" : "unlocking"}`}>
                        <span className={ready || c.status === "AVAILABLE" ? "" : "opacity-75"}>
                          <ChestArt tier={c.tier} size={54} open={ready} />
                        </span>
                        <span className={`text-[12px] font-extrabold ${ready ? "text-[#7fe0a0]" : c.status === "AVAILABLE" ? "text-gold" : "text-cream/50"}`}>{c.status === "AVAILABLE" ? "To claim" : ready ? "Unlocked" : "Unlocking"}</span>
                      </button>
                    );
                  })}
                  {storeChests.map((t) => (
                    <button key={`s${t.ref}`} type="button" onClick={() => isMember && setSheet("chests")} className="relative flex w-[74px] shrink-0 flex-col items-center gap-1.5" aria-label={`${t.name ?? "Chest"}: ${t.qty} in store`}>
                      <RewardArt kind="CHEST" size={54} />
                      <span className="absolute right-1 top-0 rounded-full bg-coral px-1.5 py-0.5 text-[10px] font-extrabold text-white">×{t.qty}</span>
                      <span className="max-w-full truncate text-[12px] font-extrabold text-cream/60">{t.name ?? "Chest"}</span>
                    </button>
                  ))}
                  {(ch?.sent ?? []).filter((c) => c.status === "OPEN").map((c) => (
                    <button key={`o${c.id}`} type="button" onClick={() => isMember && setSheet("chests")} className="flex w-[74px] shrink-0 flex-col items-center gap-1.5" aria-label={`${c.name}: open`}>
                      <RewardArt kind="CHEST" size={54} />
                      <span className="text-[12px] font-extrabold text-[#7fe0a0]">Open</span>
                    </button>
                  ))}
                  {!trCount && !chestStock && !(ch && ch.sent.some((c) => c.status === "OPEN")) ? <p className="grid min-h-[90px] flex-1 place-items-center text-center text-[14px] font-extrabold text-cream/40">No chest</p> : null}
                </div>
              </div>
            </section>

            <Band />

            <section className="px-4">
              <div className="flex items-center justify-between">
                <SectionTitle>Announcement</SectionTitle>
                {isMember && can("EDIT_ANNOUNCEMENT") ? (
                  <button type="button" onClick={() => setEditAnn((v) => !v)} className="grid h-8 w-8 place-items-center rounded-full text-gold" aria-label="Edit announcement">
                    <Pencil className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
              </div>
              {editAnn ? (
                <AnnouncementEditor plain p={p} busy={busy} onSave={(text) => run(() => parivarApi.update(p.id, { announcement: text }), "Announcement saved").then(() => setEditAnn(false))} />
              ) : (
                <div className="relative mt-4 -rotate-[0.6deg] rounded-[14px_18px_16px_20px] bg-gradient-to-b from-[#fbf1dc] to-[#f1e0bd] px-4 pt-5 pb-4 text-[#3a2612] shadow-[0_10px_24px_-10px_rgba(0,0,0,0.75),inset_0_0_0_1px_rgba(138,84,18,0.18)]">
                  <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden className="absolute -top-3 left-1/2 -translate-x-1/2 rotate-6 drop-shadow-[0_2px_2px_rgba(0,0,0,0.4)]">
                    <circle cx="11" cy="8" r="6.5" fill="#e0456b" />
                    <circle cx="9" cy="6" r="2" fill="#fff" opacity="0.55" />
                    <path d="M11 14.5v10" stroke="#7a6a58" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                  <p className="text-[14px] leading-relaxed font-semibold whitespace-pre-wrap">{p.announcement || (can("EDIT_ANNOUNCEMENT") ? "Write something for your members." : "No announcement yet.")}</p>
                  {(() => {
                    const lead = p.members.find((m) => m.role === "LEADER");
                    return lead && p.announcement ? <p className="mt-2 text-right font-[Dancing_Script] text-[19px] leading-none font-bold text-[#8a5412]">— {lead.name}</p> : null;
                  })()}
                </div>
              )}
            </section>

            <Band />

            <section className="px-4">
              <SectionTitle>Introduction</SectionTitle>
              <div className="relative mt-3">
                <Quote className="absolute top-0 right-0 h-8 w-8 text-gold/15" aria-hidden />
                <p className="relative pr-8 text-[14px] leading-relaxed font-semibold whitespace-pre-wrap text-cream/70">{p.intro || "This Parivar hasn't written an introduction yet."}</p>
                <div className="relative mt-3 flex items-center gap-2 border-t border-dashed border-white/[0.12] pt-3 text-[11.5px] text-cream/50">
                  {(() => {
                    const lead = p.members.find((m) => m.role === "LEADER");
                    return lead ? (
                      <>
                        <Avatar name={lead.name} url={lead.avatarUrl} size={22} />
                        <span>
                          Led by <b className="font-[Dancing_Script] text-[16px] font-bold text-gold">{lead.name}</b>
                        </span>
                      </>
                    ) : null;
                  })()}
                  <span className="ml-auto">Since {new Date(p.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</span>
                </div>
              </div>
            </section>

            {isMember ? (
              <>
                <Band />
                <section className="px-4">
                  <SectionTitle>Activity</SectionTitle>
                  <div className="mt-2">
                    {!p.activity?.length ? (
                      <p className="py-6 text-center text-[12.5px] text-cream/45">Nothing yet. Gifts between members and donations show here.</p>
                    ) : (
                      <ul className="relative before:absolute before:top-5 before:bottom-5 before:left-[19px] before:border-l-2 before:border-dashed before:border-gold/20">
                        {p.activity.map((a, i) => {
                          const kind = `${a.kind} ${a.text}`.toLowerCase();
                          const art = kind.includes("gacha") ? "P_DICE" : kind.includes("donat") ? "FUNDS" : kind.includes("join") || kind.includes("creat") ? "P_THALI" : kind.includes("kavach") || kind.includes("shield") ? "P_KAVACH" : kind.includes("cheer") ? "P_DHOL" : kind.includes("chest") ? "P_CHEST" : kind.includes("chori") || kind.includes("raid") ? "P_MASK" : kind.includes("gift") || kind.includes("sent") ? "P_GIFT" : kind.includes("level") ? "P_ANAAR" : "EXP";
                          return (
                            <motion.li key={a.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="relative flex items-center gap-3 py-2.5">
                              <span className="relative shrink-0 rounded-full ring-[3px] ring-[#1d1018]">
                                <Avatar name={a.who ?? "?"} url={a.whoAvatar} size={40} />
                                <span className="absolute -right-1.5 -bottom-1.5 grid h-[24px] w-[24px] place-items-center rounded-full bg-[radial-gradient(circle_at_50%_35%,#5a2a1c,#2a120f)] ring-[1.5px] ring-gold/60">
                                  <RewardArt kind={art} size={18} />
                                </span>
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] leading-snug text-cream/85">
                                  <b className="font-bold text-cream">{a.who ?? "Someone"}</b> {a.text}
                                  {a.other ? (
                                    <>
                                      {" "}
                                      to <b className="font-bold text-cream">{a.other}</b>
                                    </>
                                  ) : null}
                                </span>
                                <span className="text-[11px] text-cream/40">{ago(a.at)}</span>
                              </span>
                              {a.exp > 0 ? <span className="shrink-0 rounded-full bg-gold/12 px-2.5 py-1 text-[11px] font-extrabold text-gold ring-1 ring-gold/25">+{n(a.exp)}</span> : null}
                            </motion.li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </section>
              </>
            ) : null}
          </div>
        ) : null}

        <div className={tab === "profile" ? "hidden" : "mx-4 mt-4 pb-6"}>
          {tab === "members" ? <MembersPanel p={p} can={can} busy={busy} run={run} onGift={(uid) => { setGiftTo(uid); setSheet("gift"); }} /> : null}

          {tab === "news" ? isMember ? <NewsPanel p={p} onChanged={() => { void load(); loadExtras(); }} /> : <div className="space-y-3"><Section title="Announcement">{p.announcement || <span className="text-muted">No announcement.</span>}</Section><WorldNews /></div> : null}
          {tab === "tasks" && isMember ? <TasksTab p={p} onChanged={() => { void load(); loadExtras(); }} onGo={(m) => (m === "CHEERS" ? setSheet("cheer") : m === "GIFT_EXP" ? (setGiftTo(undefined), setSheet("gift")) : m === "DONATED_COINS" ? setDonate(true) : undefined)} /> : null}

          {tab === "manage" && isMember ? <ManageTab p={p} can={can} run={run} busy={busy} push={() => push({ kind: "parivar-list" })} /> : null}
        </div>
      </motion.div>

      {isMember ? (
        <div className="sticky bottom-0 z-10 mt-auto flex shrink-0 items-end justify-between border-t border-white/[0.07] bg-[#1a0f17]/95 px-5 pt-2 pb-[max(var(--sb),10px)] backdrop-blur-md">
          <button type="button" onClick={() => setSheet("chat")} className="relative grid h-12 w-12 place-items-center rounded-2xl active:bg-white/10" aria-label="Family chat">
            <RewardArt kind="P_CHAT" size={36} />
            {unread ? <span className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-coral ring-2 ring-[#1a0f17]" /> : null}
          </button>
          <span className="ml-auto flex items-end gap-3">
            <button type="button" onClick={() => setSheet("gacha")} className="relative flex flex-col items-center active:scale-95" aria-label="Gacha">
              <motion.span animate={{ rotate: [0, -6, 6, 0] }} transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 2.5 }}>
                <RewardArt kind="P_DICE" size={42} />
              </motion.span>
              <span className="-mt-1 rounded-full bg-gradient-to-b from-[#ffe08a] to-[#e0a842] px-2 py-px text-[10px] font-extrabold text-[#3a2208] shadow-[0_2px_6px_rgba(242,181,46,0.5)]">Gacha</span>
            </button>
            <button type="button" onClick={() => setMore(true)} className="relative mb-1 grid h-11 w-11 place-items-center rounded-[14px_16px_14px_16px] bg-[radial-gradient(circle_at_50%_35%,#5a2a1c,#2a120f)] text-gold shadow-[inset_0_1px_0_rgba(255,220,160,0.18)] ring-1 ring-gold/45 active:scale-95" aria-label="More">
              <Plus className="h-6 w-6" strokeWidth={2.6} aria-hidden />
            </button>
          </span>
        </div>
      ) : null}

      {isMember ? (
        <>
          <ParivarGiftSheet p={p} open={sheet === "gift" || giftOver} onClose={() => { setSheet((s) => (s === "gift" ? null : s)); setGiftOver(false); }} toId={giftTo} onSent={() => void load()} />
          <CheerSheet p={p} open={sheet === "cheer"} onClose={() => setSheet(null)} onChanged={() => { void load(); loadExtras(); }} />
          <GachaSheet p={p} open={sheet === "gacha"} onClose={() => setSheet(null)} onGo={(k) => setSheet(k)} onChanged={() => { void load(); loadExtras(); }} />
          <TreasureSheet p={p} open={sheet === "treasure"} onClose={() => setSheet(null)} onChanged={() => { void load(); loadExtras(); }} />
          <TreasureWatcher p={p} />
          <ParivarGuideSheet p={p} open={sheet === "guide"} onClose={() => setSheet(null)} />
          <ChestsSheet p={p} open={sheet === "chests"} onClose={() => setSheet(null)} onChanged={() => { void load(); loadExtras(); }} />
          <RedPacketSheet p={p} open={sheet === "redpacket"} onClose={() => setSheet(null)} onGo={(k) => setSheet(k)} onChanged={() => { void load(); loadExtras(); }} />
          <HelpSheet p={p} open={sheet === "help"} onClose={() => setSheet(null)} onChanged={() => { void load(); }} />
          <ShopSheet p={p} open={sheet === "shop"} onClose={() => setSheet(null)} onGo={(k) => setSheet(k)} onChanged={() => { void load(); loadExtras(); }} />
          <KavachSheet p={p} open={sheet === "kavach"} onClose={() => setSheet(null)} onChanged={() => { void load(); loadExtras(); }} />
          <ChoriSheet p={p} open={sheet === "chori"} onClose={() => setSheet(null)} onChanged={() => { void load(); loadExtras(); }} />
          <ChatSheet p={p} open={sheet === "chat"} onClose={() => setSheet(null)} onGift={(to) => { setGiftTo(to); setGiftOver(true); }} />
        </>
      ) : null}

      <BottomSheet open={more} onClose={() => setMore(false)} title="Parivar" className="border-t-gold/35 bg-gradient-to-b from-[#3a1420] via-[#24101a] to-[#160c12]">
        <div className="pattern-panchayat pointer-events-none absolute inset-x-0 top-0 h-40 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden />
        <div className="relative px-5 pb-6" onClick={() => setMore(false)}>
          <FeatureTiles p={p} onOpen={(k) => setSheet(k)} />
        </div>
      </BottomSheet>

      <BottomSheet open={donate} onClose={() => setDonate(false)} title="Donate to the Parivar">
        <DonateForm
          funds={p.funds}
          onDonate={async (amount) => {
            await parivarApi.donate(p.id, amount);
            void refreshCoins();
            toast(`You donated ${n(amount)} coins`, "gold");
            setDonate(false);
            await load();
          }}
        />
      </BottomSheet>
    </div>
  );
}

/** A section heading with a little peepal-leaf mark and a pen-drawn underline, so it reads as drawn rather than templated. */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="relative inline-flex shrink-0 items-center gap-1.5 pb-1.5 font-display text-[17px] font-extrabold text-cream">
      <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden className="-mt-0.5 shrink-0">
        <path d="M8 1.5C12.6 3 14.4 8.2 8 14.2 1.6 8.2 3.4 3 8 1.5Z" fill="#e7bc72" stroke="#b9803a" strokeWidth="0.9" />
        <path d="M8 3.4c-.3 3.4-.2 6.9.1 10.6M8 6.4 5.9 4.9M8.1 9.2l2.3-1.6" stroke="#8a5412" strokeWidth="0.8" strokeLinecap="round" fill="none" />
        <path d="M8.1 14.2c.1 1 .5 1.7 1.2 2.2" stroke="#b9803a" strokeWidth="0.9" strokeLinecap="round" fill="none" />
      </svg>
      {children}
      <svg aria-hidden viewBox="0 0 100 6" preserveAspectRatio="none" className="absolute right-1 bottom-0 left-5 h-[5px] w-[calc(100%-1.5rem)]">
        <path d="M1 3.8C14 2.2 23 4.6 37 3.1S63 1.9 76 3.6 92 3.9 99 2.4" stroke="#e7bc72" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </svg>
    </p>
  );
}

/** The divider between Profile sections: a faint strip of the Panchayat crown-and-leaf pattern with a hand-inked rule and a little diya in the middle. */
function Band() {
  return (
    <div aria-hidden className="pattern-panchayat relative my-6 flex h-6 items-center bg-black/25 [background-size:84px_84px]">
      <svg viewBox="0 0 360 12" preserveAspectRatio="none" className="h-3 w-full">
        <path d="M14 6.6C60 5.2 104 7.3 150 5.9M210 6.2c44-1.3 92 .9 136-.6" stroke="#e7bc72" strokeOpacity="0.32" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="1 0 7 3" fill="none" />
      </svg>
      <svg width="30" height="16" viewBox="0 0 30 16" className="absolute left-1/2 -translate-x-1/2">
        <path d="M15 1.6c1.6 2.2 2.4 3.6 0 6.1-2.4-2.5-1.6-3.9 0-6.1Z" fill="#ffb347" />
        <path d="M4 9c3.2 4.6 18.8 4.6 22 0-3.4 1.2-18.6 1.2-22 0Z" fill="#d9a84f" stroke="#8a5412" strokeWidth="0.7" />
      </svg>
    </div>
  );
}

/** The weekly activity card: one chest per Family Treasure target (the admin sets how many there are and their numbers). Tap to open the Treasure. */
function WeeklyActiveness({ p, info, onOpenTreasure }: { p: ParivarProfile; info: TasksInfo | null; onOpenTreasure: () => void }) {
  const [tr, setTr] = useState<TreasureInfo | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void treasureApi.state(p.id).then((r) => live && setTr(r)).catch(() => undefined);
    load();
    const t = window.setInterval(load, 30_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [p.id]);
  const tiers = (tr?.tiers ?? []).filter((t) => t.enabled).sort((a, b) => a.target - b.target);
  const week = tr?.weekActivity ?? info?.weekExp ?? p.weekExp;
  const short = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v));
  return (
    <div className="flex items-stretch gap-2 rounded-[18px_14px_18px_14px] bg-white/[0.045] p-2 ring-1 ring-white/[0.07]">
      <div className="relative flex w-[112px] shrink-0 -rotate-[1.5deg] flex-col justify-center rounded-[10px] bg-gradient-to-b from-[#fff6e4] to-[#f0dcb4] px-2.5 py-2 text-center shadow-[0_6px_14px_-6px_rgba(0,0,0,0.7)] after:absolute after:inset-y-2 after:-right-[3px] after:border-r-[3px] after:border-dotted after:border-[#1d1018]">
        <p className="text-[10.5px] font-extrabold text-[#6b4a22]">Weekly Activeness</p>
        <p className="font-display text-[24px] leading-tight font-extrabold text-[#2a1a0c]">{n(week)}</p>
        <p className="text-[9.5px] font-bold text-[#8a6a42]">Refresh on Mon. 0:00</p>
      </div>
      <div className="scroll-thin flex min-w-0 flex-1 items-center justify-around gap-1 overflow-x-auto">
        {tiers.length ? (
          tiers.map((t) => {
            const reached = t.earnedThisWeek || week >= t.target;
            const waiting = (tr?.chests ?? []).some((c) => c.tier === t.code && c.status === "AVAILABLE");
            const th = themeOf(t.code);
            return (
              <button key={t.id} type="button" onClick={onOpenTreasure} className="relative flex shrink-0 flex-col items-center gap-0.5 px-1" aria-label={`${t.name}, ${short(t.target)} activity`}>
                <motion.span animate={waiting ? { y: [0, -3, 0] } : undefined} transition={{ duration: 1, repeat: Infinity }} className={reached ? "" : "opacity-55 saturate-50"} style={reached ? { filter: `drop-shadow(0 0 8px ${th.glow}99)` } : undefined}>
                  <ChestArt tier={t.code} size={46} />
                </motion.span>
                {waiting ? <span className="absolute top-0 right-0 h-3 w-3 rounded-full bg-[#ff4d4f] ring-2 ring-[#1a0f16]" aria-hidden /> : t.earnedThisWeek ? (
                  <span className="absolute top-0 right-0 grid h-4 w-4 place-items-center rounded-full bg-speak text-ink">
                    <Check className="h-3 w-3" aria-hidden />
                  </span>
                ) : null}
                <span className={`text-[12px] font-extrabold ${reached ? "text-gold" : "text-cream/45"}`}>{short(t.target)}</span>
              </button>
            );
          })
        ) : (
          <p className="self-center px-2 text-[11.5px] text-cream/50">Weekly chests appear here when the admin adds them.</p>
        )}
      </div>
    </div>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div className="rounded-2xl bg-black/30 py-2.5 ring-1 ring-white/10">
      <p className="font-display text-[17px] font-extrabold text-cream">{big}</p>
      <p className="text-[10.5px] text-muted">{label}</p>
    </div>
  );
}

/** A card on the Manage and News tabs: warm surface, slightly uneven corners, a leaf-marked heading and an inked rule under it. */
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="relative rounded-[20px_16px_20px_18px] bg-gradient-to-b from-white/[0.06] to-white/[0.025] p-4 shadow-[0_12px_28px_-18px_rgba(0,0,0,0.9)] ring-1 ring-white/[0.08]">
      <SectionTitle>{title}</SectionTitle>
      {hint ? <p className="mt-1 text-[11.5px] text-cream/45">{hint}</p> : null}
      <div className="mt-3 whitespace-pre-wrap text-[13.5px] leading-snug text-cream/90">{children}</div>
    </div>
  );
}

function ManageTab({ p, can, run, busy, push }: { p: ParivarProfile; can: (perm: string) => boolean; run: (f: () => Promise<unknown>, ok?: string) => Promise<void>; busy: boolean; push: () => void }) {
  const [apps, setApps] = useState<ParivarApplication[] | null>(null);
  const reload = useCallback(() => {
    if (!can("ACCEPT_APPLICATIONS")) return;
    parivarApi
      .applications(p.id)
      .then(setApps)
      .catch(() => setApps([]));
  }, [p.id, can]);
  useEffect(() => reload(), [reload, p.pendingApplications]);
  const mine = p.members.find((m) => m.role === p.myRole);
  void mine;
  const roles: ParivarRole[] = ["DEPUTY", "ADMIN", "MEMBER"];
  const iAmLeader = p.myRole === "LEADER";

  return (
    <div className="space-y-3">
      {can("ACCEPT_APPLICATIONS") ? (
        <Section title={`Requests to join${apps ? ` (${apps.length})` : ""}`}>
          {!apps?.length ? (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed border-white/[0.12] px-3 py-3">
              <span className="opacity-60 grayscale">
                <RewardArt kind="CHAT" size={30} />
              </span>
              <span>
                <span className="block text-[13.5px] font-bold text-cream/75">No requests right now</span>
                <span className="block text-[11.5px] text-cream/40">New requests to join show up here.</span>
              </span>
            </div>
          ) : (
            <ul className="space-y-2">
              {apps.map((a) => (
                <li key={a.id} className="flex items-center gap-2.5 rounded-2xl bg-black/20 px-2.5 py-2">
                  <Avatar name={a.name} url={a.avatarUrl} size={34} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{a.name}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await parivarApi.decide(p.id, a.id, true);
                        reload();
                      }, `${a.name} joined`)
                    }
                    className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-b from-[#3fd18f] to-[#1f9a63] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                    aria-label={`Accept ${a.name}`}
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await parivarApi.decide(p.id, a.id, false);
                        reload();
                      })
                    }
                    className="rounded-full bg-coral/15 px-3 py-1 text-[11.5px] font-bold text-coral"
                  >
                    Reject
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {can("EDIT_ANNOUNCEMENT") ? <AnnouncementEditor p={p} busy={busy} onSave={(text) => run(() => parivarApi.update(p.id, { announcement: text }), "Announcement saved")} /> : null}

      {can("EDIT_PROFILE") ? (
        <Section title="How people join">
          <div className="flex gap-1 rounded-full bg-black/30 p-1 ring-1 ring-white/[0.06]">
            {(
              [
                ["OPEN", "Anyone"],
                ["APPROVAL", "By approval"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" disabled={busy} onClick={() => void run(() => parivarApi.update(p.id, { joinMode: k }), "Saved")} className={`flex-1 rounded-full py-2 text-[13px] font-extrabold transition-colors ${p.joinMode === k ? "bg-gradient-to-b from-[#f6d899] to-[#d9a84f] text-[#2a1a0c] shadow-[0_2px_8px_rgba(217,168,79,0.35)]" : "text-cream/55"}`}>
                {label}
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {iAmLeader ? <IdentityEditor p={p} run={run} busy={busy} /> : null}

      {(can("APPOINT_DEPUTY") || can("APPOINT_ADMIN") || iAmLeader) && p.members.length > 1 ? (
        <Section title="Roles">
          <ul className="space-y-2">
            {p.members
              .filter((m) => m.role !== "LEADER")
              .map((m) => (
                <li key={m.userId} className="flex items-center gap-2.5 border-b border-dashed border-white/[0.08] pb-2 last:border-0 last:pb-0">
                  <Avatar name={m.name} url={m.avatarUrl} size={30} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{m.name}</span>
                  <select
                    value={m.role}
                    disabled={busy}
                    onChange={(e) => void run(() => parivarApi.setRole(p.id, m.userId, e.target.value as ParivarRole), "Role changed")}
                    className="h-9 rounded-full bg-black/35 px-3 text-[12.5px] font-bold text-gold ring-1 ring-gold/25"
                    aria-label={`Role of ${m.name}`}
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                    {iAmLeader ? <option value="LEADER">Make Mukhiya</option> : null}
                  </select>
                </li>
              ))}
          </ul>
        </Section>
      ) : null}

      <button
        type="button"
        disabled={busy}
        onClick={() => window.confirm(p.myRole === "LEADER" ? "Leave and close this Parivar? (Only possible when you are the last member.)" : "Leave this Parivar?") && void run(async () => { await parivarApi.leave(); push(); }, "You left the Parivar")}
        className="mt-2 h-12 w-full rounded-full border-[1.5px] border-dashed border-coral/45 text-[14px] font-extrabold text-coral active:bg-coral/10 disabled:opacity-50"
      >
        Leave Parivar
      </button>
    </div>
  );
}

function AnnouncementEditor({ p, busy, onSave, plain = false }: { p: ParivarProfile; busy: boolean; onSave: (t: string) => void; plain?: boolean }) {
  const [text, setText] = useState(p.announcement ?? "");
  const body = (
    <>
      <div className="relative -rotate-[0.4deg] rounded-[12px_16px_14px_16px] bg-gradient-to-b from-[#fbf1dc] to-[#f1e0bd] shadow-[0_8px_20px_-10px_rgba(0,0,0,0.8),inset_0_0_0_1px_rgba(138,84,18,0.18)]">
        <textarea
          value={text}
          maxLength={500}
          rows={4}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write something for your members…"
          className="block w-full resize-none bg-transparent px-4 pt-3 pb-6 text-[14px] leading-[24px] font-semibold text-[#3a2612] placeholder:text-[#8a6a42]/60 focus:outline-none"
          style={{ backgroundImage: "repeating-linear-gradient(to bottom, transparent 0 23px, rgba(138,84,18,0.14) 23px 24px)", backgroundPosition: "0 12px" }}
          aria-label="Announcement"
        />
        <span className="pointer-events-none absolute right-3 bottom-1.5 text-[10.5px] font-bold text-[#8a6a42]/70">{text.length}/500</span>
      </div>
      <button type="button" disabled={busy || text === (p.announcement ?? "")} onClick={() => onSave(text)} className="mt-3 h-11 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[14px] font-extrabold text-[#2a1a0c] shadow-[0_6px_16px_-6px_rgba(231,188,114,0.6)] disabled:from-white/10 disabled:via-white/10 disabled:to-white/10 disabled:text-cream/35 disabled:shadow-none">
        Save
      </button>
    </>
  );
  return plain ? <div className="mt-4">{body}</div> : <Section title="Announcement" hint="Shown on the Parivar profile as a pinned note.">{body}</Section>;
}

function DonateForm({ funds, onDonate }: { funds: number; onDonate: (amount: number) => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const presets = useMemo(() => [100, 500, 1000, 5000], []);
  const v = Math.round(Number(amount));
  return (
    <div className="px-5 pb-6">
      <p className="text-[12.5px] text-muted">The treasury now has {n(funds)} coins. Your donation is taken from your own wallet and can&apos;t be taken back.</p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {presets.map((x) => (
          <button key={x} type="button" onClick={() => setAmount(String(x))} className={`rounded-xl py-2.5 text-[13px] font-bold ring-1 ${v === x ? "bg-gold/15 text-gold ring-gold/50" : "bg-surface text-cream/80 ring-line"}`}>
            {n(x)}
          </button>
        ))}
      </div>
      <input value={amount} inputMode="numeric" onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder="Or type an amount" className="mt-3 h-12 w-full rounded-2xl bg-surface px-4 text-[15px] text-cream ring-1 ring-line focus:outline-none focus:ring-gold/50" aria-label="Donation amount" />
      {error ? <p className="mt-2 text-[12px] text-coral">{error}</p> : null}
      <button
        type="button"
        disabled={busy || !(v >= 1)}
        onClick={() => {
          setBusy(true);
          setError("");
          onDonate(v).catch((e) => {
            setError(errText(e));
            setBusy(false);
          });
        }}
        className="mt-3 h-12 w-full rounded-full bg-gold font-display text-[15px] font-extrabold text-ink disabled:opacity-50"
      >
        {busy ? "Donating…" : `Donate ${v >= 1 ? n(v) : ""} coins`}
      </button>
    </div>
  );
}


/* ---------------------- Members, preview and chat screens ---------------------- */

const ROLE_PILL: Record<ParivarRole, string> = {
  LEADER: "from-[#ff6b8a] to-[#ff8fa8]",
  DEPUTY: "from-[#3a8dff] to-[#5fb7ff]",
  ADMIN: "from-[#2fbf86] to-[#58d6a2]",
  MEMBER: "",
};
const ROW_TINT = ["bg-[#f6d899]/[0.13]", "bg-[#5fb7ff]/[0.10]", "bg-[#ff8fa8]/[0.10]"];

function RolePill({ role }: { role: ParivarRole }) {
  if (role === "MEMBER") return null;
  return <span className={`mt-1 inline-block rounded-md bg-gradient-to-r px-2.5 py-0.5 text-[11px] font-bold text-white ${ROLE_PILL[role]}`}>{ROLE_LABEL[role]}</span>;
}

type DonationMetric = "gold" | "activity";
type DonationPeriod = "weekly" | "total";
const DONATION_FIELD: Record<DonationMetric, Record<DonationPeriod, "goldDonationWeekly" | "goldDonationTotal" | "activityDonationWeekly" | "activityDonationTotal">> = {
  gold: { weekly: "goldDonationWeekly", total: "goldDonationTotal" },
  activity: { weekly: "activityDonationWeekly", total: "activityDonationTotal" },
};

function MembersPanel({ p, can, busy, run, onGift }: { p: ParivarProfile; can: (perm: string) => boolean; busy: boolean; run: (f: () => Promise<unknown>, ok?: string) => Promise<void>; onGift: (userId: string) => void }) {
  const [q, setQ] = useState("");
  const [metric, setMetric] = useState<DonationMetric>("gold");
  const [sortBy, setSortBy] = useState<DonationPeriod>("total");
  const { myId } = useServerRooms();
  const { openProfile } = useApp();
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const field = DONATION_FIELD[metric][sortBy];
    return [...p.members].filter((m) => !needle || m.name.toLowerCase().includes(needle)).sort((a, b) => b[field] - a[field]);
  }, [p.members, q, metric, sortBy]);
  const sortHeader = (period: DonationPeriod, label: string) => (
    <button type="button" onClick={() => setSortBy(period)} className={`flex items-center gap-0.5 ${sortBy === period ? "text-gold" : "text-cream/45"}`}>
      {label} {sortBy === period ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ChevronsUpDown className="h-3 w-3" aria-hidden />}
    </button>
  );
  return (
    <div className="-mx-4">
      <div className="mx-4 flex items-center gap-3">
        <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-white/[0.08] px-4">
          <Search className="h-4 w-4 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="min-w-0 flex-1 bg-transparent text-[14px] text-cream placeholder:text-cream/35 focus:outline-none" aria-label="Search members" />
        </div>
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-gold">
          <UsersRound className="h-5 w-5" aria-hidden /> {n(p.memberCount)}/{n(p.capacity)}
        </span>
      </div>
      <div className="mx-4 mt-3 flex items-center justify-between">
        <div className="flex gap-4 text-[12.5px] font-bold">
          {([
            ["gold", "Gold Donation"],
            ["activity", "Activity Donation"],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setMetric(key)} className={`relative pb-1 ${metric === key ? "text-gold" : "text-cream/45"}`}>
              {label}
              {metric === key ? <span className="absolute -bottom-0.5 left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-gold" /> : null}
            </button>
          ))}
        </div>
        <div className="flex gap-3 text-[11.5px] font-bold">
          {sortHeader("weekly", "Weekly")}
          {sortHeader("total", "Total")}
        </div>
      </div>
      <ul className="mt-1">
        {rows.map((m, i) => (
          <li key={m.userId} className={`flex items-center gap-3 border-b border-white/[0.06] px-4 py-3 ${q ? "" : (ROW_TINT[i] ?? "")}`}>
            <button type="button" onClick={() => openProfile(m.userId === myId ? "me" : userPersonId(m.userId))} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${m.name}'s profile`}>
              <Avatar name={m.name} url={m.avatarUrl} size={46} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[15px] font-bold text-cream">
                  <span className="truncate">{m.name}</span>
                  {m.role === "LEADER" ? <Crown className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden /> : null}
                </span>
                <RolePill role={m.role} />
              </span>
            </button>
            <span className="flex shrink-0 flex-col items-end text-[11.5px] text-cream/50">
              <span className={`text-[14px] font-semibold ${sortBy === "weekly" ? "text-gold" : "text-cream/70"}`}>{n(m[DONATION_FIELD[metric].weekly])}</span>
              <span className={sortBy === "total" ? "font-semibold text-gold" : ""}>{n(m[DONATION_FIELD[metric].total])} total</span>
            </span>
            {true ? (
              <button type="button" onClick={() => onGift(m.userId)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold/15 text-gold ring-1 ring-gold/30" aria-label={`Send ${m.name} a gift`}>
                <Gift className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
            {can("REMOVE_MEMBERS") && m.role !== "LEADER" && p.myRole !== m.role ? (
              <span className="flex shrink-0 flex-col gap-1">
                <button type="button" disabled={busy} onClick={() => window.confirm(`Remove ${m.name}?`) && void run(() => parivarApi.removeMember(p.id, m.userId), `${m.name} was removed`)} className="rounded-full bg-coral/15 px-3 py-1 text-[11.5px] font-bold text-coral">
                  Remove
                </button>
                <button type="button" disabled={busy} onClick={() => window.confirm(`${m.name} ko ban karein? Wo dobara jud nahi payega.`) && void run(() => parivarRedApi.ban(p.id, m.userId), `${m.name} ko ban kiya`)} className="rounded-full bg-[#7a1226] px-3 py-1 text-[11.5px] font-extrabold text-white">
                  🚫 Ban
                </button>
              </span>
            ) : null}
          </li>
        ))}
        {!rows.length ? <li className="py-10 text-center text-[13px] text-muted">No member matches.</li> : null}
      </ul>
    </div>
  );
}

/** What anyone sees before joining: banner, major members, introduction, requirements and Apply. */
function ParivarPreview({ p, busy, run, toast, onBack }: { p: ParivarProfile; busy: boolean; run: (f: () => Promise<unknown>, ok?: string) => Promise<void>; toast: ReturnType<typeof useApp>["toast"]; onBack: () => void }) {
  const order: ParivarRole[] = ["LEADER", "DEPUTY", "ADMIN"];
  const majors = p.members.filter((m) => m.role !== "MEMBER").sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role)).slice(0, 4);
  const full = p.memberCount >= p.capacity;
  return (
    <div className="relative h-full bg-ink">
      <div className="app-scroll h-full pb-32">
        <div className="relative h-[190px] overflow-hidden" style={{ background: `linear-gradient(160deg, ${p.color || "#5a2a3a"}, #14090f)` }}>
          {p.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.logoUrl} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-55 blur-xl" />
          ) : (
            <span aria-hidden className="absolute inset-0 grid place-items-center text-[120px] opacity-20">
              {p.emblem}
            </span>
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-ink" />
          <button type="button" onClick={onBack} className="pt-safe absolute top-2 left-2 grid h-10 w-10 place-items-center rounded-full bg-black/35 text-cream backdrop-blur" aria-label="Back">
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </button>
        </div>
        <div className="-mt-12 flex items-end gap-3 px-4">
          <Emblem p={p} size={84} />
          <div className="min-w-0 flex-1 pb-1">
            <p className="flex items-center gap-2">
              <span className="truncate font-display text-[20px] leading-tight font-extrabold text-cream">{p.name}</span>
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-gradient-to-r from-[#2d6f9e] to-[#3fa7ff] px-1.5 py-0.5 text-[11px] font-extrabold text-white">
                <Shield className="h-3 w-3" aria-hidden /> {p.level}
              </span>
              <SignBadge sign={p.sign} frame={p.frame} size="sm" />
            </p>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 px-4">
          <div>
            <p className="text-[13px] text-cream/55">ID: {p.code}</p>
            <p className="mt-0.5 flex items-center gap-1 text-[13px] text-cream/70">
              <Flame className="h-4 w-4 text-gold" aria-hidden /> Activeness: {n(p.exp)}
            </p>
          </div>
          {p.weekRank ? <span className="rounded-full bg-gradient-to-r from-[#f6d899] to-[#e7bc72] px-3.5 py-1.5 text-[12.5px] font-extrabold text-[#2a1a0c]">Weekly Rank: {p.weekRank}</span> : null}
        </div>

        <div className="mt-5 px-4">
          <div className="flex items-center justify-between">
            <SectionTitle>Major Members</SectionTitle>
            <span className="text-[13px] text-cream/50">
              {n(p.memberCount)}/{n(p.capacity)}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {majors.map((m) => (
              <div key={m.userId} className="flex flex-col items-center text-center">
                <Avatar name={m.name} url={m.avatarUrl} size={62} />
                <span className="mt-1.5 w-full truncate text-[12px] font-semibold text-cream">{m.name}</span>
                <RolePill role={m.role} />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 border-t border-white/[0.07] px-4 pt-5">
          <SectionTitle>Introduction</SectionTitle>
          <p className="mt-3 text-[14px] leading-relaxed whitespace-pre-line text-cream/75">{p.intro || "This Parivar has not written an introduction yet."}</p>
        </div>

        <div className="mt-6 border-t border-white/[0.07] px-4 pt-5">
          <div className="flex items-center justify-between">
            <SectionTitle>Prerequisites</SectionTitle>
            <span className="text-[13px] text-cream/50">{p.joinMode === "OPEN" ? "Free to join" : "Leader approval"}</span>
          </div>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink via-ink/95 to-transparent px-4 pt-8 pb-[calc(16px+var(--sb))]">
        {p.myApplication === "PENDING" ? (
          <button type="button" disabled={busy} onClick={() => void run(() => parivarApi.withdraw(p.id), "Request withdrawn")} className="h-13 w-full rounded-full bg-white/10 text-[15px] font-bold text-cream">
            Request sent · tap to withdraw
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || full}
            onClick={() =>
              void run(async () => {
                const r = await parivarApi.join(p.id);
                if (!r.myRole) toast("Request sent. The Mukhiya will answer it.", "gold");
              }, p.joinMode === "OPEN" ? `You joined ${p.name}` : undefined)
            }
            className="h-13 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[16px] font-extrabold text-[#2a1a0c] shadow-[0_8px_24px_-8px_rgb(231_188_114/0.6)] disabled:opacity-50"
          >
            {full ? "Full" : p.joinMode === "OPEN" ? "Join" : "Apply"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Opening your Parivar lands in its chat; Home (top right) opens the Parivar itself. */
export function ParivarChatScreen({ id }: { id: string }) {
  const { pop, push } = useApp();
  const [p, setP] = useState<ParivarProfile | null>(null);
  const [error, setError] = useState("");
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftTo, setGiftTo] = useState<string | undefined>();
  useEffect(() => {
    parivarApi
      .profile(id)
      .then(setP)
      .catch((e) => setError(errText(e, "Couldn't open the Parivar chat.")));
  }, [id]);
  if (!p)
    return (
      <div className="h-full bg-ink">
        <ScreenHeader title="Parivar" onBack={pop} />
        {error ? <p className="mx-6 mt-10 rounded-2xl bg-coral/10 p-4 text-center text-[13px] text-coral">{error}</p> : <div className="mx-auto mt-24 h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-gold" aria-label="Loading" />}
      </div>
    );
  if (!p.myRole) {
    // Not a member any more: show the Parivar itself
    return <ParivarHome id={id} />;
  }
  return (
    <div className="relative h-full overflow-hidden bg-ink">
      <ChatSheet p={p} open onClose={pop} onHome={() => push({ kind: "parivar", id })} onGift={(to) => { setGiftTo(to); setGiftOpen(true); }} />
      <ParivarGiftSheet p={p} open={giftOpen} onClose={() => setGiftOpen(false)} toId={giftTo} />
    </div>
  );
}

/** The Mukhiya changes the Parivar's name, title or logo. Each change costs the coins the admin set; the server charges the Mukhiya's wallet. */
function IdentityEditor({ p, run, busy }: { p: ParivarProfile; run: (f: () => Promise<unknown>, ok?: string) => Promise<void>; busy: boolean }) {
  const { toast, coins } = useApp();
  const prices = p.identityPrices ?? { name: 0, sign: 0, logo: 0 };
  const [name, setName] = useState(p.name);
  const [sign, setSign] = useState(p.sign);
  const [logoPath, setLogoPath] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const idem = useRef(parivarApi.newKey());
  useEffect(() => {
    setName(p.name);
    setSign(p.sign);
  }, [p.name, p.sign]);
  const newName = name.trim() !== p.name && name.trim().length > 0;
  const newSign = sign.trim().toUpperCase() !== p.sign && sign.trim().length > 0;
  const newLogo = Boolean(logoPath);
  const cost = (newName ? prices.name : 0) + (newSign ? prices.sign : 0) + (newLogo ? prices.logo : 0);
  const valid = (!newName || name.trim().length >= 3) && (!newSign || /^[A-Za-z0-9]{2,8}$/.test(sign.trim()));
  const pickLogo = async (file?: File) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g)$/.test(file.type)) return toast("Use a PNG or JPG picture.", "error");
    setLogoBusy(true);
    try {
      const blob = await squareCrop(file, 512);
      const up = await parivarApi.uploadLogo(blob);
      setLogoPath(up.path);
      setLogoUrl(URL.createObjectURL(blob));
    } catch (e) {
      toast(errText(e, "The picture didn't upload. Try again."), "error");
    } finally {
      setLogoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const save = () =>
    void run(async () => {
      await parivarApi.changeIdentity(p.id, { name: newName ? name.trim() : undefined, sign: newSign ? sign.trim().toUpperCase() : undefined, logo: newLogo ? logoPath : undefined, key: idem.current });
      idem.current = parivarApi.newKey();
      setLogoPath("");
      setLogoUrl("");
    }, "Saved");
  const priceTag = (n: number) => (n > 0 ? `${n.toLocaleString("en-IN")} coins` : "Free");
  const nothing = !(newName || newSign || newLogo);
  return (
    <Section title="Change name, title or logo">
      <div className="space-y-3">
        <label className="block">
          <span className="flex items-center justify-between text-[12px] font-semibold text-cream/70">
            <span>Name</span>
            <span className="text-gold">{priceTag(prices.name)}</span>
          </span>
          <input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-xl bg-ink px-3 text-[14px] text-cream ring-1 ring-line focus:outline-none" aria-label="Parivar name" />
        </label>
        <label className="block">
          <span className="flex items-center justify-between text-[12px] font-semibold text-cream/70">
            <span>Title (2 to 8 letters or numbers)</span>
            <span className="text-gold">{priceTag(prices.sign)}</span>
          </span>
          <input value={sign} maxLength={8} onChange={(e) => setSign(e.target.value.toUpperCase())} className="mt-1 h-11 w-full rounded-xl bg-ink px-3 text-[14px] uppercase text-cream ring-1 ring-line focus:outline-none" aria-label="Parivar title" />
        </label>
        <div>
          <span className="flex items-center justify-between text-[12px] font-semibold text-cream/70">
            <span>Logo</span>
            <span className="text-gold">{priceTag(prices.logo)}</span>
          </span>
          <div className="mt-1 flex items-center gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-[#2a1520] text-[24px]">
              {logoUrl || p.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl || p.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                p.emblem
              )}
            </span>
            <button type="button" disabled={logoBusy || busy} onClick={() => fileRef.current?.click()} className="rounded-full px-4 py-2 text-[12.5px] font-bold text-cream ring-1 ring-white/20 disabled:opacity-50">
              {logoBusy ? "Uploading…" : "Choose a picture"}
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => void pickLogo(e.target.files?.[0])} />
          </div>
        </div>
        <button type="button" disabled={busy || logoBusy || !valid || nothing || coins < cost} onClick={save} className="h-11 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[14px] font-extrabold text-[#2a1a0c] disabled:opacity-50">
          {nothing ? "Change something first" : coins < cost ? "Not enough coins" : cost > 0 ? `Save · ${cost.toLocaleString("en-IN")} coins` : "Save"}
        </button>
        <p className="text-[11px] text-cream/50">The coins come from your wallet (Mukhiya). Everyone in the Parivar sees the change.</p>
      </div>
    </Section>
  );
}
