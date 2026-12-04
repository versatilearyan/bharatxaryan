"use client";

/** Small pieces shared by the Spy in the Village screens: glossy buttons, avatars, the password pad, rules, word pairs. */
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Gift, Loader2, X } from "lucide-react";
import { spyApi, type SpyCategory, type SpySubmission } from "@/lib/api/spy";
import { useBackClose } from "@/lib/app/back";
import { JasoosChacha } from "./SpyArt";

export const FONT = "font-display";

/** A glossy, chunky button with a dark rim (the game's main button look). */
export function Glossy({ tone = "blue", className = "", children, ...rest }: { tone?: "blue" | "orange" | "gold" | "green" | "red" | "sky" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const tones: Record<string, string> = {
    blue: "from-[#4aa3ff] via-[#2b7cf0] to-[#1a5fd0] ring-[#0d3a8c]",
    sky: "from-[#8fd8ff] via-[#55b8f5] to-[#2f8fe0] ring-[#145aa3]",
    orange: "from-[#ffd34d] via-[#ffad1f] to-[#ff7a12] ring-[#9a4a06]",
    gold: "from-[#e8b64a] via-[#c99327] to-[#a8741a] ring-[#6a4408]",
    green: "from-[#5be08a] via-[#2fbf68] to-[#1c9a4f] ring-[#0e5a2c]",
    red: "from-[#ff7a6b] via-[#f2483a] to-[#c9271c] ring-[#7a120b]",
  };
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95, y: 2 }}
      className={`relative overflow-hidden rounded-[22px] bg-gradient-to-b ${tones[tone]} text-white shadow-[0_5px_0_rgba(0,0,0,0.35),inset_0_2px_0_rgba(255,255,255,0.45)] ring-[3px] disabled:opacity-55 ${className}`}
      {...(rest as object)}
    >
      <span className="pointer-events-none absolute inset-x-2 top-1 h-[42%] rounded-[18px] bg-white/25" />
      <span className="relative">{children}</span>
    </motion.button>
  );
}

export function Face({ name, avatarUrl, size = 56, className = "" }: { name?: string; avatarUrl?: string; size?: number; className?: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [avatarUrl]);
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#5aa0ff] to-[#2a5bd0] font-black text-white ${className}`} style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {avatarUrl && !bad ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} className="h-full w-full object-cover" draggable={false} />
      ) : (
        (name || "?").slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

/** A white card that pops up in the middle, with Jasoos Chacha peeking over its top edge. */
export function PopCard({ open, children, onClose, peek = true, wide = false }: { open: boolean; children: ReactNode; onClose?: () => void; peek?: boolean; wide?: boolean }) {
  useBackClose(open && !!onClose, () => onClose?.());
  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="absolute inset-0 z-40 grid place-items-center bg-[#04102e]/45 px-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            className={`relative w-full ${wide ? "max-w-[360px]" : "max-w-[330px]"}`}
            initial={{ scale: 0.6, y: 40 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.7, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            {peek ? (
              <motion.div className="absolute -top-[86px] left-3 z-10" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15, type: "spring" }}>
                <JasoosChacha pose="peek" size={118} />
              </motion.div>
            ) : null}
            <div className="relative rounded-[26px] bg-gradient-to-b from-white to-[#eef5ff] p-5 pt-7 text-[#1b2a4a] shadow-[0_18px_50px_-10px_rgba(0,0,0,0.6)] ring-4 ring-[#cfe3ff]">{children}</div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** Four digit boxes and a number pad. */
export function PasswordPad({ open, title = "Enter password", onCancel, onDone }: { open: boolean; title?: string; onCancel: () => void; onDone: (pin: string) => void }) {
  const [pin, setPin] = useState("");
  useEffect(() => {
    if (open) setPin("");
  }, [open]);
  useBackClose(open, onCancel);
  const press = (d: string) => setPin((p) => (d === "del" ? p.slice(0, -1) : p.length >= 4 ? p : p + d));
  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="fixed inset-0 z-[80] flex flex-col justify-end bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="grid flex-1 place-items-center px-6">
            <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="w-full max-w-[320px] rounded-[24px] bg-white p-5 text-center text-[#1b2a4a] shadow-2xl">
              <p className={`${FONT} text-[19px] font-extrabold`}>🔒 {title}</p>
              <div className="mt-4 flex justify-center gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={`grid h-14 w-12 place-items-center rounded-xl text-[26px] font-black ${pin.length === i ? "bg-[#e6f1ff] ring-2 ring-[#2b7cf0]" : "bg-[#f1f3f7]"}`}>
                    {pin[i] ?? ""}
                  </span>
                ))}
              </div>
              <div className="mt-5 flex gap-3">
                <button type="button" onClick={onCancel} className="h-12 flex-1 rounded-full font-bold text-[#2b7cf0] ring-2 ring-[#9cc8ff]">
                  Cancel
                </button>
                <button type="button" disabled={pin.length !== 4} onClick={() => onDone(pin)} className="h-12 flex-1 rounded-full bg-[#2b7cf0] font-bold text-white disabled:opacity-40">
                  Confirm
                </button>
              </div>
            </motion.div>
          </div>
          <motion.div initial={{ y: 200 }} animate={{ y: 0 }} className="grid grid-cols-3 gap-2 bg-[#d3d8e0] p-2 pb-[max(env(safe-area-inset-bottom),8px)]">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d, i) =>
              d === "" ? (
                <span key={i} />
              ) : (
                <button key={i} type="button" onClick={() => press(d)} className="h-12 rounded-lg bg-white text-[24px] font-semibold text-[#111] shadow-[0_1px_0_#8a8f99] active:bg-[#e8e8e8]">
                  {d === "del" ? "⌫" : d}
                </button>
              ),
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** A full-screen page that slides in (rules, word pairs). */
export function SpyPage({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useBackClose(open, onClose);
  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="fixed inset-0 z-[70] flex flex-col bg-[#f6f8fc] text-[#1b2a4a]" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", stiffness: 300, damping: 32 }}>
          <header className="pt-safe flex items-center gap-2 bg-white px-3 pb-3 pt-3 shadow-sm">
            <button type="button" onClick={onClose} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full text-[#1b2a4a]">
              <X className="h-6 w-6" />
            </button>
            <h2 className={`${FONT} flex-1 text-center text-[18px] font-extrabold`}>{title}</h2>
            <span className="w-10" />
          </header>
          <div className="app-scroll flex-1 overflow-y-auto">{children}</div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function RulesPage({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"characters" | "wordless">("characters");
  return (
    <SpyPage open={open} title="Game Rules" onClose={onClose}>
      <nav className="flex gap-6 bg-white px-5">
        {(
          [
            ["characters", "Who's the Spy"],
            ["wordless", "Wordless Spy"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`relative pb-2 pt-1 text-[15px] font-bold ${tab === k ? "text-[#2b7cf0]" : "text-[#8a94a8]"}`}>
            {label}
            {tab === k ? <span className="absolute inset-x-3 -bottom-px h-[3px] rounded-full bg-[#2b7cf0]" /> : null}
          </button>
        ))}
      </nav>
      <div className="space-y-5 p-5 text-[14.5px] leading-relaxed">
        <div className="flex gap-4">
          <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-[#ffe9cf] text-[42px]">🧑‍🌾</span>
          <div>
            <p className="font-extrabold">Villager</p>
            <p className="text-[#4a5670]">All villagers get the same secret word.</p>
            <p className="mt-1 font-extrabold">Goal</p>
            <p className="text-[#4a5670]">Find the spy from how everyone describes their word.</p>
          </div>
        </div>
        <div className="flex gap-4">
          <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#d9e8ff]">
            <JasoosChacha pose="peek" size={80} />
          </span>
          <div>
            <p className="font-extrabold">Spy</p>
            <p className="text-[#4a5670]">{tab === "wordless" ? "Gets no word at all, and knows it." : "Gets a similar but different word, and doesn't know they are the spy!"}</p>
            <p className="mt-1 font-extrabold">Goal</p>
            <p className="text-[#4a5670]">{tab === "wordless" ? "Guess the villagers' word from their clues and hide your identity." : "Blend in and don't get voted out."}</p>
          </div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="font-extrabold">How many spies</p>
          <p className="text-[#4a5670]">{tab === "wordless" ? "4 to 8 players: 1 spy." : "4 to 6 players: 1 spy. 7 or 8 players: 2 spies."}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="font-extrabold">How to play</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-[#4a5670]">
            <li>Everyone picks a category, then each player secretly sees their word.</li>
            <li>One by one, each player describes their word on the mic. Don't say the word itself!</li>
            <li>After everyone has spoken, vote for who you think is the spy. The most-voted player is out.</li>
            <li>Time is short, so think fast. Throw a free 🍅 at a bad clue and a 🌼 at a good one.</li>
          </ol>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="font-extrabold">How to win</p>
          <p className="text-[#4a5670]">
            {tab === "wordless"
              ? "If the spy survives to the end, or is voted out but guesses the villagers' word, the spy wins. If the spy is caught and guesses wrong, the villagers win."
              : "Villagers win when every spy is voted out. Spies win when they are as many as the villagers, or when they survive the last round."}
          </p>
        </div>
      </div>
    </SpyPage>
  );
}

/** Send a word pair; gold when the team adds it. Also shows what I sent before. */
export function ContributePage({ open, onClose, categories, reward }: { open: boolean; onClose: () => void; categories: SpyCategory[]; reward: number }) {
  const [cat, setCat] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [mine, setMine] = useState<SpySubmission[]>([]);
  useEffect(() => {
    if (!open) return;
    setMsg(null);
    void spyApi
      .mine()
      .then((d) => setMine(d.items ?? []))
      .catch(() => undefined);
  }, [open]);
  useEffect(() => {
    if (!cat && categories[0]) setCat(categories[0].key);
  }, [categories, cat]);
  const clean = (s: string) => s.replace(/[^A-Za-z0-9 '&.-]/g, "").slice(0, 40);
  const send = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await spyApi.submit({ category: cat, a: a.trim(), b: b.trim() });
      setMsg({ ok: true, text: `Sent! You get ${reward} gold if it's added.` });
      setA("");
      setB("");
      const d = await spyApi.mine();
      setMine(d.items ?? []);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Couldn't send." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <SpyPage open={open} title="Contribute word pairs" onClose={onClose}>
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#ffe9a8] to-[#ffd36b] p-4 text-[#5a3a00]">
          <Gift className="h-8 w-8 shrink-0" />
          <p className="text-[13.5px] font-semibold leading-snug">
            Send two similar English words, like <b>Tea / Coffee</b>. When our team adds your pair to the game you get <b>{reward} gold</b>.
          </p>
        </div>
        <div>
          <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-[#8a94a8]">Category</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button key={c.key} type="button" onClick={() => setCat(c.key)} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${cat === c.key ? "bg-[#2b7cf0] text-white" : "bg-white text-[#4a5670] ring-1 ring-[#dfe5ef]"}`}>
                {c.icon} {c.name}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-[#8a94a8]">Villager word</span>
            <input value={a} onChange={(e) => setA(clean(e.target.value))} placeholder="Tea" className="h-12 w-full rounded-xl bg-white px-3 text-[16px] font-semibold ring-1 ring-[#dfe5ef] focus:outline-none focus:ring-2 focus:ring-[#2b7cf0]" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-[#8a94a8]">Spy word</span>
            <input value={b} onChange={(e) => setB(clean(e.target.value))} placeholder="Coffee" className="h-12 w-full rounded-xl bg-white px-3 text-[16px] font-semibold ring-1 ring-[#dfe5ef] focus:outline-none focus:ring-2 focus:ring-[#2b7cf0]" />
          </label>
        </div>
        {msg ? <p className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${msg.ok ? "bg-[#e3f8ea] text-[#16713b]" : "bg-[#ffe7e5] text-[#b3261e]"}`}>{msg.text}</p> : null}
        <button type="button" disabled={busy || !a.trim() || !b.trim() || !cat} onClick={() => void send()} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#2b7cf0] text-[16px] font-extrabold text-white disabled:opacity-45">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} Send pair
        </button>
        {mine.length ? (
          <div>
            <p className="mb-2 mt-2 text-[12px] font-bold uppercase tracking-wider text-[#8a94a8]">Your pairs</p>
            <ul className="space-y-2">
              {mine.map((s) => (
                <li key={s.id} className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5 text-[14px] shadow-sm">
                  <span className="font-semibold">
                    {s.a} / {s.b}
                  </span>
                  <span className={`text-[12px] font-bold ${s.status === "APPROVED" ? "text-[#16713b]" : s.status === "REJECTED" ? "text-[#b3261e]" : "text-[#a06a00]"}`}>
                    {s.status === "APPROVED" ? `Added +${s.reward} gold` : s.status === "REJECTED" ? "Not added" : "Waiting"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </SpyPage>
  );
}
