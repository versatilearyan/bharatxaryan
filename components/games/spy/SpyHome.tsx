"use client";

/**
 * Spy in the Village, first screen: the evening chaupal, the hanging sign, two mode cards (tap = quick play),
 * Search Room, Create Room and the gold reward for sending word pairs.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, ChevronLeft, ChevronRight, Crown, Gift, Home, Loader2, Lock, Plus, Search, Users } from "lucide-react";
import { MODE_INFO, spyApi, type SpyAdvancedInfo, type SpyHome as SpyHomeData, type SpyListRoom, type SpyMode, type SpyRoom } from "@/lib/api/spy";
import { useApp } from "@/lib/app/store";
import { isPlayApp } from "@/lib/native/bridge";
import { ChaupalBackdrop, JasoosChacha, SpyLogo } from "./SpyArt";
import { ContributePage, FONT, Face, Glossy, PasswordPad, PopCard, RulesPage, SpyPage } from "./SpyParts";

const msgOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "That didn't work.");

export function SpyHome({ onEnter }: { onEnter: (room: SpyRoom) => void }) {
  const { pop, toast } = useApp();
  const [home, setHome] = useState<SpyHomeData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [page, setPage] = useState<"search" | "create" | "rules" | "words" | null>(null);

  useEffect(() => {
    const load = () =>
      void spyApi
        .home()
        .then(setHome)
        .catch(() => undefined);
    load();
    const every = window.setInterval(load, 15_000);
    return () => window.clearInterval(every);
  }, []);

  const quick = async (mode: SpyMode) => {
    setBusy(mode);
    try {
      onEnter(await spyApi.quick(mode));
    } catch (e) {
      toast(msgOf(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative h-full overflow-hidden bg-[#0d2a6b] text-white">
      <ChaupalBackdrop />
      <div className="app-scroll relative h-full overflow-y-auto pb-10">
        <header className="pt-safe flex items-center justify-between px-3 pt-2">
          <button type="button" onClick={pop} aria-label="Exit" className="grid h-11 w-11 place-items-center rounded-full bg-black/25 ring-1 ring-white/15">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <AnimatePresence>
            {home && home.online > 0 ? (
              <motion.span initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1.5 text-[12px] font-bold ring-1 ring-white/15">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#4dff8a]" /> {home.online.toLocaleString()} in the village now
              </motion.span>
            ) : null}
          </AnimatePresence>
          <button type="button" onClick={() => setPage("rules")} aria-label="Game rules" className="grid h-11 w-11 place-items-center rounded-full bg-black/25 ring-1 ring-white/15">
            <BookOpen className="h-5 w-5" />
          </button>
        </header>

        <motion.div className="mx-auto mt-1 w-[86%] max-w-[340px] origin-top" initial={{ rotate: -4, y: -30, opacity: 0 }} animate={{ rotate: [-4, 2, -1, 0], y: 0, opacity: 1 }} transition={{ duration: 1.1 }}>
          <SpyLogo className="w-full drop-shadow-[0_10px_20px_rgba(0,0,0,0.45)]" />
        </motion.div>

        {home && !home.enabled ? <p className="mx-5 mt-3 rounded-2xl bg-black/35 p-3 text-center text-[13px] font-semibold">The game is closed for a short while. Please come back soon.</p> : null}

        <div className="mx-4 mt-5 space-y-4">
          <ModeCard mode="CLASSIC" tone="orange" busy={busy === "CLASSIC"} onClick={() => void quick("CLASSIC")} />
          <ModeCard mode="WORDLESS" tone="sky" busy={busy === "WORDLESS"} onClick={() => void quick("WORDLESS")} />

          <div className="grid grid-cols-2 gap-3 pt-1">
            <Glossy tone="blue" className="h-[74px]" onClick={() => setPage("search")}>
              <span className={`${FONT} flex items-center justify-center gap-2 text-[19px] font-extrabold leading-tight`}>
                <Search className="h-6 w-6" /> Search
                <br />
                Room
              </span>
            </Glossy>
            <Glossy tone="blue" className="h-[74px]" onClick={() => setPage("create")}>
              <span className={`${FONT} flex items-center justify-center gap-2 text-[19px] font-extrabold leading-tight`}>
                <Home className="h-6 w-6" /> Create
                <br />
                Room
              </span>
            </Glossy>
          </div>

          <button type="button" onClick={() => setPage("words")} className="flex w-full items-center gap-3 rounded-[20px] bg-gradient-to-b from-[#2f6fe0] to-[#1f52b8] p-2 pr-4 text-left shadow-[0_4px_0_rgba(0,0,0,0.3)] ring-[3px] ring-[#0d3a8c]">
            <span className="flex items-center gap-1.5 rounded-full bg-[#0d3a8c] px-3 py-2 text-[13px] font-extrabold text-[#ffd34d]">
              <Gift className="h-4 w-4" /> Gold Reward
            </span>
            <span className="flex-1 text-[13.5px] font-bold">Contribute word pairs to the game</span>
            <ChevronRight className="h-5 w-5 opacity-70" />
          </button>
        </div>
      </div>

      <SearchPage open={page === "search"} onClose={() => setPage(null)} onEnter={onEnter} />
      <CreatePage open={page === "create"} onClose={() => setPage(null)} onEnter={onEnter} advanced={home?.advanced} />
      <RulesPage open={page === "rules"} onClose={() => setPage(null)} />
      <ContributePage open={page === "words"} onClose={() => setPage(null)} categories={home?.categories ?? []} reward={home?.reward ?? 0} />
    </div>
  );
}

function ModeCard({ mode, tone, busy, onClick }: { mode: SpyMode; tone: "orange" | "sky"; busy: boolean; onClick: () => void }) {
  const info = MODE_INFO[mode];
  return (
    <Glossy tone={tone} className="block h-[112px] w-full !overflow-visible text-left" onClick={onClick} disabled={busy}>
      <span className="absolute -top-7 left-1 block">
        <JasoosChacha pose={mode === "CLASSIC" ? "magnifier" : "question"} size={112} />
      </span>
      {/* a soft pattern like a festive border */}
      <span className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-15 [background-image:radial-gradient(circle_at_10px_10px,white_2px,transparent_3px)] [background-size:22px_22px]" />
      <span className="relative block pl-[124px] pr-3 pt-5">
        <span className={`${FONT} block text-[24px] font-black leading-none drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]`}>{info.name}</span>
        <span className="mt-2 block text-[12.5px] font-semibold text-white/90">{info.line}</span>
        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 text-[11.5px] font-extrabold">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "▶"} Quick play</span>
      </span>
    </Glossy>
  );
}

function SearchPage({ open, onClose, onEnter }: { open: boolean; onClose: () => void; onEnter: (r: SpyRoom) => void }) {
  const { toast } = useApp();
  const [q, setQ] = useState("");
  const [rooms, setRooms] = useState<SpyListRoom[] | null>(null);
  const [ask, setAsk] = useState<SpyListRoom | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let stop = false;
    const load = () =>
      spyApi
        .rooms(q)
        .then((r) => !stop && setRooms(r))
        .catch(() => !stop && setRooms([]));
    const t = window.setTimeout(load, q ? 300 : 0);
    const every = window.setInterval(load, 6000);
    return () => {
      stop = true;
      window.clearTimeout(t);
      window.clearInterval(every);
    };
  }, [open, q]);

  const join = async (r: SpyListRoom, password?: string) => {
    setBusy(r.id);
    try {
      onEnter(await spyApi.join({ id: r.id, password }));
    } catch (e) {
      const m = msgOf(e);
      if (m === "PASSWORD") setAsk(r);
      else toast(m, "error");
    } finally {
      setBusy(null);
    }
  };
  const byCode = async () => {
    const code = q.trim().toUpperCase();
    if (code.length < 4) return;
    setBusy("code");
    try {
      onEnter(await spyApi.join({ code }));
    } catch (e) {
      const m = msgOf(e);
      if (m === "PASSWORD") setAsk({ id: "", code } as SpyListRoom);
      else toast(m, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <SpyPage open={open} title="Search Room" onClose={onClose}>
      <div className="sticky top-0 z-10 bg-[#f6f8fc] p-4 pb-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void byCode();
          }}
          className="flex gap-2"
        >
          <span className="flex h-12 flex-1 items-center gap-2 rounded-full bg-white px-4 ring-1 ring-[#dfe5ef] focus-within:ring-2 focus-within:ring-[#2b7cf0]">
            <Search className="h-5 w-5 text-[#8a94a8]" />
            <input value={q} onChange={(e) => setQ(e.target.value.slice(0, 30))} placeholder="Room ID or name" aria-label="Room ID or name" className="min-w-0 flex-1 bg-transparent text-[15px] focus:outline-none" />
          </span>
          <button type="submit" disabled={q.trim().length < 4 || busy !== null} className="h-12 rounded-full bg-[#2b7cf0] px-5 font-bold text-white disabled:opacity-40">
            {busy === "code" ? <Loader2 className="h-5 w-5 animate-spin" /> : "Go"}
          </button>
        </form>
      </div>
      <div className="space-y-2.5 p-4 pt-2">
        {rooms === null ? <Loader2 className="mx-auto mt-10 h-7 w-7 animate-spin text-[#2b7cf0]" /> : null}
        {rooms && rooms.length === 0 ? (
          <div className="mt-8 text-center text-[#6a7690]">
            <JasoosChacha pose="question" size={110} className="mx-auto" />
            <p className="mt-2 font-semibold">No rooms right now. Create one and call your friends!</p>
          </div>
        ) : null}
        {rooms?.map((r) => (
          <motion.button
            key={r.id}
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => void join(r)}
            className={`relative flex w-full items-center gap-3 overflow-hidden rounded-2xl p-3 text-left shadow-sm ${r.advanced ? "bg-gradient-to-r from-[#fff1ee] to-white ring-2 ring-[#ff7a6b]" : "bg-white ring-1 ring-[#e8edf5]"}`}
          >
            {r.advanced ? <span className="absolute right-0 top-0 rounded-bl-xl bg-gradient-to-r from-[#ff5a4a] to-[#e0261a] px-2 py-0.5 text-[9.5px] font-black tracking-wide text-white">ADVANCED</span> : null}
            <span className="relative">
              <Face name={r.owner} avatarUrl={r.ownerAvatar} size={50} />
              {r.advanced ? <Crown className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 fill-[#ffd34d] text-[#c98a00]" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 truncate text-[15px] font-extrabold">
                {r.locked ? <Lock className="h-3.5 w-3.5 shrink-0 text-[#a06a00]" /> : null}
                <span className={`truncate ${r.advanced ? "bg-gradient-to-r from-[#e0261a] to-[#ff7a12] bg-clip-text text-transparent" : ""}`}>{r.title}</span>
              </span>
              <span className="mt-0.5 flex items-center gap-2 text-[12px] text-[#6a7690]">
                <span className={`rounded-md px-1.5 py-px text-[10.5px] font-bold text-white ${r.mode === "WORDLESS" ? "bg-[#2f8fe0]" : "bg-[#ff8a12]"}`}>{MODE_INFO[r.mode].name}</span>
                ID {r.code}
                {r.levelReq ? <span className="rounded-md bg-[#eef1f6] px-1.5 py-px text-[10.5px] font-bold text-[#4a5670]">Lv {r.levelReq}+</span> : null}
              </span>
            </span>
            <span className="text-right">
              <span className="flex items-center justify-end gap-1 text-[14px] font-extrabold text-[#1b2a4a]">
                <Users className="h-4 w-4" /> {r.seated}/{r.size}
              </span>
              <span className={`text-[11px] font-bold ${r.playing ? "text-[#c9271c]" : "text-[#16713b]"}`}>{busy === r.id ? "Joining..." : r.playing ? "Playing" : "Waiting"}</span>
            </span>
          </motion.button>
        ))}
      </div>
      <PasswordPad
        open={!!ask}
        onCancel={() => setAsk(null)}
        onDone={(pin) => {
          const r = ask;
          setAsk(null);
          if (!r) return;
          if (r.id) void join(r, pin);
          else
            void spyApi
              .join({ code: r.code, password: pin })
              .then(onEnter)
              .catch((e) => toast(msgOf(e), "error"));
        }}
      />
    </SpyPage>
  );
}

function CreatePage({ open, onClose, onEnter, advanced }: { open: boolean; onClose: () => void; onEnter: (r: SpyRoom) => void; advanced?: SpyAdvancedInfo }) {
  const { toast, profile } = useApp();
  const [mode, setMode] = useState<SpyMode>("CLASSIC");
  const [size, setSize] = useState(8);
  const [title, setTitle] = useState("");
  const [password, setPassword] = useState<string | null>(null);
  const [askPin, setAskPin] = useState(false);
  const [wheel, setWheel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adv, setAdv] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  // The Play Store app sells nothing, so Advanced Rooms are not offered there
  const canAdvanced = !!advanced?.enabled && advanced.plans.length > 0 && !isPlayApp();
  const mine = advanced?.mine;
  const chosen = advanced?.plans.find((p) => p.id === plan) ?? null;

  useEffect(() => {
    if (adv && !plan && advanced?.plans[0]) setPlan(advanced.plans[0].id);
  }, [adv, plan, advanced]);

  const create = async () => {
    setBusy(true);
    try {
      if (adv && chosen) {
        onEnter(await spyApi.buyAdvanced({ plan: chosen.id, mode, size, password: password ?? undefined, title: title.trim() || undefined }));
      } else {
        onEnter(await spyApi.create({ mode, size, password: password ?? undefined, title: title.trim() || undefined }));
      }
    } catch (e) {
      toast(msgOf(e), "error");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  const openMine = async () => {
    if (!mine) return;
    setBusy(true);
    try {
      onEnter(await spyApi.join({ id: mine.id }));
    } catch (e) {
      toast(msgOf(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const daysLeft = mine ? Math.max(0, Math.ceil((mine.expiresAt - Date.now()) / 86_400_000)) : 0;

  return (
    <SpyPage open={open} title="Create Room" onClose={onClose}>
      {mine && canAdvanced ? (
        <button type="button" onClick={() => void openMine()} className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl bg-gradient-to-r from-[#e0261a] to-[#ff7a12] p-3 text-left text-white shadow-[0_8px_20px_-8px_#e0261a]">
          <Crown className="h-8 w-8 shrink-0 fill-[#ffd34d] text-[#ffd34d]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-extrabold">{mine.title}</span>
            <span className="block text-[12px] font-semibold text-white/90">
              Your Advanced Room · {mine.active ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : "ran out"} · ID {mine.code}
            </span>
          </span>
          <span className="rounded-full bg-white/20 px-3 py-1.5 text-[13px] font-extrabold">Open</span>
        </button>
      ) : null}
      <div className="mt-4 divide-y divide-[#eef1f6] bg-white">
        <Row label="Mode">
          <div className="flex gap-2">
            {(["CLASSIC", "WORDLESS"] as SpyMode[]).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 text-[13.5px] font-bold ring-2 ${mode === m ? "text-[#2b7cf0] ring-[#2b7cf0]" : "text-[#8a94a8] ring-[#dfe5ef]"}`}>
                {MODE_INFO[m].name}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Room name">
          <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 30))} placeholder={mine && adv ? mine.title : `${profile.name || "My"}'s room`} className="w-[60%] bg-transparent text-right text-[15px] text-[#4a5670] placeholder:text-[#a8b1c2] focus:outline-none" />
        </Row>
        <Row label="Players" onClick={() => setWheel(true)}>
          <span className="flex items-center gap-1 text-[15px] text-[#6a7690]">
            {size} persons <ChevronRight className="h-4 w-4" />
          </span>
        </Row>
        <Row label="Password">
          <span className="flex items-center gap-2">
            {password ? <span className="font-mono text-[14px] tracking-widest text-[#6a7690]">{password}</span> : null}
            <Toggle
              on={password !== null}
              onChange={(on) => {
                if (on) setAskPin(true);
                else setPassword(null);
              }}
            />
          </span>
        </Row>
        {canAdvanced ? (
          <Row label="Advanced Room">
            <Toggle on={adv} onChange={setAdv} />
          </Row>
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {adv && canAdvanced && advanced ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mx-4 mt-4 rounded-2xl bg-gradient-to-b from-[#fff6e8] to-white p-4 ring-1 ring-[#ffd9a0]">
              <p className={`${FONT} flex items-center gap-1.5 text-[17px] font-extrabold text-[#b3470a]`}>
                <Crown className="h-5 w-5 fill-[#ffd34d] text-[#c98a00]" /> {mine ? "Add time to your Advanced Room" : "Advanced Room benefits"}
              </p>
              <ul className="mt-2 grid grid-cols-1 gap-1.5 text-[13px] text-[#4a5670]">
                {[
                  `Up to ${advanced.advancedLimit} members (normal rooms: ${advanced.normalLimit})`,
                  "Red highlighted name in the room list",
                  "4 exclusive backgrounds or your own photo",
                  "Room announcement and up to 3 admins",
                  "Entry level requirement",
                  "Members can donate to keep the room going",
                ].map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#2fbf68]" />
                    {b}
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {advanced.plans.map((p) => (
                  <button key={p.id} type="button" onClick={() => setPlan(p.id)} className={`rounded-xl px-2 py-2.5 text-center ring-2 transition ${plan === p.id ? "bg-[#fff1e0] ring-[#ff8a12]" : "bg-white ring-[#eceff4]"}`}>
                    <span className="block text-[14px] font-extrabold text-[#1b2a4a]">{planLabel(p.days)}</span>
                    <span className="mt-0.5 flex items-center justify-center gap-1 text-[13px] font-bold text-[#c98a00]">🪙 {p.price.toLocaleString()}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11.5px] text-[#8a94a8]">The features stop when the time runs out. You or your members can add more time from Room Details.</p>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <p className="px-5 pt-3 text-[12.5px] text-[#8a94a8]">
        {mode === "CLASSIC" ? `With ${size} players: ${size >= 7 ? "2 spies" : "1 spy"} with a similar word.` : "1 spy with no word, who must guess yours."} The game starts when every chair is full and everyone is ready.
      </p>
      <div className="p-5">
        <button
          type="button"
          disabled={busy || (adv && !chosen)}
          onClick={() => (adv && chosen ? setConfirm(true) : void create())}
          className={`flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-[17px] font-extrabold text-white disabled:opacity-50 ${adv ? "bg-gradient-to-r from-[#e0261a] to-[#ff7a12] shadow-[0_6px_20px_-6px_#e0261a]" : "bg-[#2b9cf0] shadow-[0_6px_20px_-6px_#2b9cf0]"}`}
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : adv ? <Crown className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          {adv && chosen ? `${mine ? "Add time" : "Create"} · 🪙 ${chosen.price.toLocaleString()}` : "Create"}
        </button>
      </div>
      <PasswordPad
        open={askPin}
        title="Set a password"
        onCancel={() => setAskPin(false)}
        onDone={(pin) => {
          setPassword(pin);
          setAskPin(false);
        }}
      />
      <NumberWheel open={wheel} value={size} onClose={() => setWheel(false)} onPick={setSize} />
      <PopCard open={confirm} onClose={() => setConfirm(false)}>
        <p className={`${FONT} text-center text-[18px] font-extrabold`}>{mine ? "Add time?" : "Create an Advanced Room?"}</p>
        <p className="mt-1 text-center text-[13.5px] text-[#4a5670]">
          {chosen ? `${planLabel(chosen.days)} for ${chosen.price.toLocaleString()} gold coins.` : ""} {mine ? "The time is added to your room." : "You own it until the time runs out."}
        </p>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={() => setConfirm(false)} className="h-11 flex-1 rounded-full font-bold text-[#2b7cf0] ring-2 ring-[#9cc8ff]">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void create()} className="flex h-11 flex-1 items-center justify-center rounded-full bg-gradient-to-r from-[#e0261a] to-[#ff7a12] font-bold text-white disabled:opacity-60">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Pay"}
          </button>
        </div>
      </PopCard>
    </SpyPage>
  );
}

export function planLabel(days: number) {
  if (days % 365 === 0) return days === 365 ? "1 year" : `${days / 365} years`;
  if (days % 30 === 0) return days === 30 ? "1 month" : `${days / 30} months`;
  if (days % 7 === 0) return days === 7 ? "1 week" : `${days / 7} weeks`;
  return days === 1 ? "1 day" : `${days} days`;
}

function Row({ label, children, onClick }: { label: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <div role={onClick ? "button" : undefined} onClick={onClick} className="flex min-h-[60px] items-center justify-between gap-3 px-5">
      <span className="text-[16px] font-semibold text-[#1b2a4a]">{label}</span>
      {children}
    </div>
  );
}

export function Toggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`relative h-8 w-14 rounded-full transition-colors ${on ? "bg-[#2b9cf0]" : "bg-[#dfe3ea]"}`}>
      <motion.span className="absolute top-1 h-6 w-6 rounded-full bg-white shadow" animate={{ left: on ? 28 : 4 }} transition={{ type: "spring", stiffness: 500, damping: 30 }} />
    </button>
  );
}

/** A bottom sheet with a 4-8 scroll wheel. */
export function NumberWheel({ open, value, onClose, onPick }: { open: boolean; value: number; onClose: () => void; onPick: (n: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (open) setV(value);
  }, [open, value]);
  const nums = [4, 5, 6, 7, 8];
  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="fixed inset-0 z-[85] flex flex-col justify-end bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 300 }} animate={{ y: 0 }} exit={{ y: 300 }} className="rounded-t-2xl bg-white pb-[max(env(safe-area-inset-bottom),12px)] text-[#1b2a4a]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3">
              <button type="button" onClick={onClose} className="text-[16px]">
                Cancel
              </button>
              <span className="text-[17px] font-extrabold">Players</span>
              <button
                type="button"
                onClick={() => {
                  onPick(v);
                  onClose();
                }}
                className="text-[16px] font-bold text-[#2b7cf0]"
              >
                OK
              </button>
            </div>
            <div className="relative mx-4 mb-4 py-2">
              {nums.map((n) => (
                <button key={n} type="button" onClick={() => setV(n)} className={`block h-11 w-full rounded-xl text-center transition-all ${v === n ? "bg-[#f1f4f9] text-[26px] font-bold" : "text-[18px] text-[#a8b1c2]"}`}>
                  {n}
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
