"use client";

/**
 * Room Details for Spy in the Village: the owner, guests (members), visitors, the room's settings and the Advanced
 * Room section (level requirement, background, announcement, admins, prolong / donate, donation history). Settings
 * an Advanced Room unlocks show greyed out with "Go Enable" until it is one.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Check, ChevronRight, Clock, Copy, Crown, ImagePlus, Loader2, LogOut, Megaphone, Palette, Shield, ShieldCheck, Sparkles, UserCheck, UserPlus, Users, X } from "lucide-react";
import { MODE_INFO, SPY_BACKGROUNDS, spyApi, type SpyAdvancedInfo, type SpyDonation, type SpyGuest, type SpyRoom } from "@/lib/api/spy";
import { useApp } from "@/lib/app/store";
import { isPlayApp } from "@/lib/native/bridge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { BackdropSwatch } from "./SpyArt";
import { FONT, Face, PasswordPad, PopCard, SpyPage } from "./SpyParts";
import { NumberWheel, Toggle, planLabel } from "./SpyHome";

type Act = (a: string, b?: Record<string, unknown>) => Promise<boolean>;
const msgOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "That didn't work.");
const daysLeft = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 86_400_000));

export function DetailsPage({
  open,
  room,
  onClose,
  act,
  onExit,
  onPeople,
  onRoom,
}: {
  open: boolean;
  room: SpyRoom;
  onClose: () => void;
  act: Act;
  onExit: () => void;
  onPeople: () => void;
  onRoom: (r: SpyRoom) => void;
}) {
  const { toast } = useApp();
  const owner = room.me.owner;
  const manage = !!room.me.manage;
  const lobby = room.phase === "LOBBY";
  const adv = room.advanced;
  const active = !!adv?.active;
  const [sub, setSub] = useState<null | "guests" | "background" | "prolong" | "history">(null);
  const [sheet, setSheet] = useState<null | "players" | "category" | "level" | "announce" | "pin" | "enable">(null);
  const [title, setTitle] = useState(room.title);
  const [cats, setCats] = useState<{ key: string; name: string; icon: string }[]>([]);
  const [info, setInfo] = useState<SpyAdvancedInfo | null>(null);
  const ownerSeat = room.seats.find((s) => s.id === room.owner);
  const [ownerFace, setOwnerFace] = useState<{ name: string; avatarUrl?: string } | null>(null);

  useEffect(() => {
    if (open) setTitle(room.title);
  }, [open, room.title]);
  useEffect(() => {
    if (!open) return;
    void spyApi
      .home()
      .then((h) => {
        setCats(h.categories);
        setInfo(h.advanced ?? null);
      })
      .catch(() => undefined);
    void spyApi
      .people(room.id)
      .then((list) => {
        const o = list.find((p) => p.owner || p.id === room.owner);
        if (o) setOwnerFace({ name: o.name, avatarUrl: o.avatarUrl });
      })
      .catch(() => undefined);
  }, [open, room.id, room.owner]);

  const catName = room.fixedCategory ? (room.fixedCategory === "RANDOM" ? "Random" : (cats.find((c) => c.key === room.fixedCategory)?.name ?? room.fixedCategory)) : "Players vote";
  const ownerName = ownerSeat?.name ?? ownerFace?.name ?? "Owner";
  const ownerAvatar = ownerSeat?.avatarUrl ?? ownerFace?.avatarUrl;
  // Advanced Rooms are bought with coins; the Play Store app sells nothing
  const canBuy = !!info?.enabled && (info?.plans.length ?? 0) > 0 && !isPlayApp();
  const goEnable = () => {
    if (!canBuy) {
      toast("Advanced Rooms are not available here right now.", "default");
      return;
    }
    if (adv) setSub("prolong");
    else if (owner) setSheet("enable");
    else toast("Only the room owner can make this an Advanced Room.", "default");
  };

  const guestBtn =
    !owner && room.myGuest !== "GUEST" ? (
      <button
        type="button"
        disabled={room.myGuest === "PENDING"}
        onClick={() => void act("guest-apply").then((ok) => ok && toast("Request sent to the owner.", "gold"))}
        className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2b7cf0] to-[#3aa0ff] px-4 py-2 text-[13.5px] font-extrabold text-white shadow-[0_4px_12px_-4px_#2b7cf0] disabled:from-[#c5cbd6] disabled:to-[#c5cbd6] disabled:shadow-none"
      >
        {room.myGuest === "PENDING" ? (
          <>
            <Clock className="h-4 w-4" /> Applied
          </>
        ) : (
          <>
            <UserPlus className="h-4 w-4" /> Apply for Guest
          </>
        )}
      </button>
    ) : room.myGuest === "GUEST" ? (
      <span className="flex items-center gap-1 rounded-full bg-[#e3f8ea] px-3 py-1.5 text-[12.5px] font-extrabold text-[#16713b]">
        <UserCheck className="h-4 w-4" /> Guest
      </span>
    ) : null;

  return (
    <SpyPage open={open} title="Room Details" onClose={onClose}>
      {/* Owner */}
      <div className="flex items-center gap-3 bg-white px-5 py-4">
        <span className="relative">
          <Face name={ownerName} avatarUrl={ownerAvatar} size={58} />
          <Crown className="absolute -top-2.5 left-1/2 h-5 w-5 -translate-x-1/2 fill-[#ffd34d] text-[#c98a00]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[17px] font-extrabold ${active ? "bg-gradient-to-r from-[#e0261a] to-[#ff7a12] bg-clip-text text-transparent" : ""}`}>{room.title}</span>
          <span className="block truncate text-[12.5px] text-[#8a94a8]">Owner · {ownerName}</span>
        </span>
        {guestBtn}
      </div>

      <Section>
        <Line icon={<Users className="h-5 w-5 text-[#2b7cf0]" />} label="Guest List" value={`${room.guestCount ?? 0}/${room.limit ?? 40}`} badge={manage && room.waiting ? room.waiting : 0} onClick={() => setSub("guests")} />
        <Line icon={<Users className="h-5 w-5 text-[#8a94a8]" />} label="Current Visitors" value={String(room.visitors)} onClick={onPeople} />
      </Section>

      <Section title="Room">
        <div className="flex min-h-[56px] items-center justify-between gap-3 px-5">
          <span className="text-[15.5px] font-semibold">Title</span>
          {owner ? (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 30))}
              onBlur={() => title.trim() && title !== room.title && void act("settings", { title: title.trim() })}
              className="w-[60%] bg-transparent text-right text-[15px] text-[#6a7690] focus:outline-none"
            />
          ) : (
            <span className="truncate text-[15px] text-[#6a7690]">{room.title}</span>
          )}
        </div>
        <Line
          label="Room ID"
          value={
            <span className="flex items-center gap-1.5 font-mono">
              {room.code} <Copy className="h-4 w-4" />
            </span>
          }
          onClick={() =>
            void navigator.clipboard
              ?.writeText(room.code)
              .then(() => toast("Room ID copied", "gold"))
              .catch(() => undefined)
          }
          chevron={false}
        />
        <div className="flex min-h-[56px] items-center justify-between gap-3 px-5">
          <span className="text-[15.5px] font-semibold">Mode</span>
          {manage && lobby ? (
            <div className="flex gap-2">
              {(["CLASSIC", "WORDLESS"] as const).map((m) => (
                <button key={m} type="button" onClick={() => m !== room.mode && void act("settings", { mode: m })} className={`rounded-lg px-2.5 py-1 text-[13px] font-bold ring-2 ${room.mode === m ? "text-[#2b7cf0] ring-[#2b7cf0]" : "text-[#8a94a8] ring-[#dfe5ef]"}`}>
                  {MODE_INFO[m].name}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-[15px] text-[#6a7690]">{MODE_INFO[room.mode].name}</span>
          )}
        </div>
        <Line label="Players" value={`${room.size}`} onClick={manage && lobby ? () => setSheet("players") : undefined} />
        <Line label="Category" value={catName} onClick={manage ? () => setSheet("category") : undefined} />
        <div className="flex min-h-[56px] items-center justify-between gap-3 px-5">
          <span className="text-[15.5px] font-semibold">
            Password {room.locked && owner && room.password ? <span className="ml-1 font-mono text-[#6a7690]">({room.password})</span> : null}
          </span>
          {owner ? (
            <Toggle
              on={room.locked}
              onChange={(on) => {
                if (on) setSheet("pin");
                else void act("settings", { clearPassword: true });
              }}
            />
          ) : (
            <span className="text-[15px] text-[#6a7690]">{room.locked ? "On" : "Off"}</span>
          )}
        </div>
      </Section>

      {/* Advanced */}
      <div className="mt-3 bg-white">
        <div className="flex items-center justify-between gap-2 px-5 pb-1 pt-4">
          <span className={`${FONT} flex items-center gap-1.5 text-[16px] font-extrabold`}>
            <Crown className="h-5 w-5 fill-[#ffd34d] text-[#c98a00]" /> Advanced
          </span>
          {active && adv ? (
            <span className="rounded-full bg-[#fff1e0] px-2.5 py-1 text-[12px] font-extrabold text-[#c25a06]">Active · {daysLeft(adv.until)} days left</span>
          ) : (
            <button type="button" onClick={goEnable} className="flex items-center gap-1 rounded-full bg-gradient-to-r from-[#e0261a] to-[#ff7a12] px-3.5 py-1.5 text-[13px] font-extrabold text-white shadow-[0_4px_12px_-4px_#e0261a]">
              <Sparkles className="h-4 w-4" /> {adv ? (owner ? "Renew" : "Donate") : "Go Enable"}
            </button>
          )}
        </div>
        {!active ? <p className="px-5 pb-2 text-[12px] text-[#8a94a8]">{adv ? "This Advanced Room ran out. Add time to turn its features back on." : "Turn this into an Advanced Room to unlock these."}</p> : null}
        <div className={`divide-y divide-[#eef1f6] ${active ? "" : "pointer-events-none opacity-45"}`}>
          <Line icon={<Shield className="h-5 w-5 text-[#6a7690]" />} label="Level Requirement" value={adv?.levelReq ? `Lv ${adv.levelReq}+` : "None"} onClick={manage ? () => setSheet("level") : undefined} />
          <Line icon={<Palette className="h-5 w-5 text-[#6a7690]" />} label="Background" value={bgName(adv?.background)} onClick={owner ? () => setSub("background") : undefined} />
          <Line icon={<Megaphone className="h-5 w-5 text-[#6a7690]" />} label="Announcement" value={adv?.announcement ? "Set" : "None"} onClick={owner ? () => setSheet("announce") : undefined} />
          <Line icon={<ShieldCheck className="h-5 w-5 text-[#6a7690]" />} label="Admin" value={`${adv?.admins.length ?? 0}/3`} onClick={() => setSub("guests")} />
        </div>
        {adv ? (
          <div className="divide-y divide-[#eef1f6] border-t border-[#eef1f6]">
            <Line icon={<Clock className="h-5 w-5 text-[#6a7690]" />} label={owner ? "Prolong Duration" : "Donate to this room"} value={active ? `${daysLeft(adv.until)} days` : "Ran out"} onClick={canBuy ? () => setSub("prolong") : undefined} />
            <Line icon={<Sparkles className="h-5 w-5 text-[#6a7690]" />} label="Donation History" onClick={() => setSub("history")} />
          </div>
        ) : null}
      </div>

      <div className="p-5">
        <button type="button" onClick={onExit} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#f2483a] text-[17px] font-extrabold text-white">
          <LogOut className="h-5 w-5" /> Exit
        </button>
      </div>

      {/* Sheets */}
      <NumberWheel open={sheet === "players"} value={room.size} onClose={() => setSheet(null)} onPick={(n) => void act("settings", { size: n })} />
      <PasswordPad
        open={sheet === "pin"}
        title="Set a password"
        onCancel={() => setSheet(null)}
        onDone={(p) => {
          setSheet(null);
          void act("settings", { password: p });
        }}
      />
      <BottomSheet open={sheet === "category"} onClose={() => setSheet(null)} title="Category">
        <div className="grid grid-cols-2 gap-2 px-5 pb-6">
          {[{ key: "VOTE", name: "Players vote", icon: "🗳️" }, { key: "RANDOM", name: "Random", icon: "🎲" }, ...cats].map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                setSheet(null);
                void act("settings", { category: c.key });
              }}
              className={`rounded-2xl px-3 py-3 text-[13.5px] font-bold ${(room.fixedCategory ?? "VOTE") === c.key ? "bg-[#2b7cf0] text-white" : "bg-white/10"}`}
            >
              {c.icon} {c.name}
            </button>
          ))}
        </div>
      </BottomSheet>
      <LevelSheet open={sheet === "level"} value={adv?.levelReq ?? 0} onClose={() => setSheet(null)} onPick={(n) => void act("settings", { level: n })} />
      <AnnounceSheet open={sheet === "announce"} value={adv?.announcement ?? ""} onClose={() => setSheet(null)} onSave={(t) => act("settings", { announcement: t })} />
      <EnableSheet open={sheet === "enable"} info={info} room={room} onClose={() => setSheet(null)} onRoom={onRoom} />

      <GuestsPage open={sub === "guests"} room={room} onClose={() => setSub(null)} act={act} />
      <BackgroundPage open={sub === "background"} room={room} onClose={() => setSub(null)} act={act} onRoom={onRoom} />
      <ProlongPage open={sub === "prolong"} room={room} info={info} onClose={() => setSub(null)} onRoom={onRoom} />
      <HistoryPage open={sub === "history"} room={room} onClose={() => setSub(null)} />
    </SpyPage>
  );
}

function bgName(key?: string) {
  if (key === "PHOTO") return "My photo";
  return SPY_BACKGROUNDS.find((b) => b.key === key)?.name ?? "Chaupal Night";
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 bg-white">
      {title ? <p className="px-5 pb-1 pt-3 text-[11.5px] font-bold uppercase tracking-[0.14em] text-[#8a94a8]">{title}</p> : null}
      <div className="divide-y divide-[#eef1f6]">{children}</div>
    </div>
  );
}

function Line({ icon, label, value, onClick, badge = 0, chevron = true }: { icon?: React.ReactNode; label: string; value?: React.ReactNode; onClick?: () => void; badge?: number; chevron?: boolean }) {
  return (
    <button type="button" disabled={!onClick} onClick={onClick} className="flex min-h-[56px] w-full items-center gap-3 px-5 text-left disabled:cursor-default">
      {icon}
      <span className="flex-1 text-[15.5px] font-semibold">{label}</span>
      {badge > 0 ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#f2483a] px-1.5 text-[11px] font-black text-white">{badge}</span> : null}
      {value !== undefined ? <span className="max-w-[55%] truncate text-[14.5px] text-[#6a7690]">{value}</span> : null}
      {onClick && chevron ? <ChevronRight className="h-4 w-4 text-[#b5bdcb]" /> : null}
    </button>
  );
}

/* ------------------------------------------------------------------ */

function LevelSheet({ open, value, onClose, onPick }: { open: boolean; value: number; onClose: () => void; onPick: (n: number) => void }) {
  const levels = [0, 1, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50];
  return (
    <BottomSheet open={open} onClose={onClose} title="Level Requirement">
      <div className="px-5 pb-6">
        <p className="mb-3 text-[12.5px] text-white/70">People below this level can't enter. The owner, admins and guests always can.</p>
        <div className="grid grid-cols-4 gap-2">
          {levels.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                onPick(n);
                onClose();
              }}
              className={`rounded-2xl py-3 text-[14px] font-extrabold ${value === n ? "bg-[#2b7cf0] text-white" : "bg-white/10"}`}
            >
              {n === 0 ? "None" : `Lv ${n}+`}
            </button>
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}

function AnnounceSheet({ open, value, onClose, onSave }: { open: boolean; value: string; onClose: () => void; onSave: (t: string) => Promise<boolean> }) {
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setText(value);
  }, [open, value]);
  return (
    <BottomSheet open={open} onClose={onClose} title="Room announcement">
      <div className="px-5 pb-6">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 150))}
          rows={4}
          placeholder="Welcome everyone! Be kind and have fun."
          className="w-full resize-none rounded-2xl bg-white/10 p-3 text-[15px] placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#2b7cf0]"
        />
        <div className="mt-1 flex justify-between text-[11.5px] text-white/60">
          <span>Pinned at the top of the room for everyone.</span>
          <span>{text.length}/150</span>
        </div>
        <div className="mt-3 flex gap-3">
          {value ? (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                if (await onSave("")) onClose();
                setBusy(false);
              }}
              className="h-11 flex-1 rounded-full bg-white/10 font-bold"
            >
              Remove
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy || !text.trim() || text.trim() === value}
            onClick={async () => {
              setBusy(true);
              if (await onSave(text.trim())) onClose();
              setBusy(false);
            }}
            className="flex h-11 flex-1 items-center justify-center rounded-full bg-[#2b7cf0] font-bold disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Save"}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

/** Plans to pick from, with a confirm step. */
function PlanPicker({ info, label, onPay }: { info: SpyAdvancedInfo | null; label: string; onPay: (planId: string) => Promise<void> }) {
  const [plan, setPlan] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!plan && info?.plans[0]) setPlan(info.plans[0].id);
  }, [plan, info]);
  const chosen = info?.plans.find((p) => p.id === plan);
  if (!info) return <Loader2 className="mx-auto my-6 h-6 w-6 animate-spin text-[#2b7cf0]" />;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {info.plans.map((p) => (
          <button key={p.id} type="button" onClick={() => setPlan(p.id)} className={`rounded-xl px-2 py-3 text-center ring-2 transition ${plan === p.id ? "bg-[#fff1e0] ring-[#ff8a12]" : "bg-white ring-[#eceff4]"}`}>
            <span className="block text-[14px] font-extrabold text-[#1b2a4a]">{planLabel(p.days)}</span>
            <span className="mt-0.5 block text-[13px] font-bold text-[#c98a00]">🪙 {p.price.toLocaleString()}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={!chosen}
        onClick={() => setConfirm(true)}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#e0261a] to-[#ff7a12] text-[16px] font-extrabold text-white shadow-[0_6px_18px_-6px_#e0261a] disabled:opacity-50"
      >
        <Crown className="h-5 w-5" /> {label} {chosen ? `· 🪙 ${chosen.price.toLocaleString()}` : ""}
      </button>
      <PopCard open={confirm} onClose={() => setConfirm(false)}>
        <p className={`${FONT} text-center text-[18px] font-extrabold`}>{label}?</p>
        <p className="mt-1 text-center text-[13.5px] text-[#4a5670]">{chosen ? `${planLabel(chosen.days)} for ${chosen.price.toLocaleString()} gold coins.` : ""}</p>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={() => setConfirm(false)} className="h-11 flex-1 rounded-full font-bold text-[#2b7cf0] ring-2 ring-[#9cc8ff]">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !chosen}
            onClick={async () => {
              if (!chosen) return;
              setBusy(true);
              await onPay(chosen.id);
              setBusy(false);
              setConfirm(false);
            }}
            className="flex h-11 flex-1 items-center justify-center rounded-full bg-gradient-to-r from-[#e0261a] to-[#ff7a12] font-bold text-white disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Pay"}
          </button>
        </div>
      </PopCard>
    </>
  );
}

/** The owner turns this (normal) room into their Advanced Room. */
function EnableSheet({ open, info, room, onClose, onRoom }: { open: boolean; info: SpyAdvancedInfo | null; room: SpyRoom; onClose: () => void; onRoom: (r: SpyRoom) => void }) {
  const { toast } = useApp();
  return (
    <SpyPage open={open} title="Advanced Room" onClose={onClose}>
      <div className="p-4">
        <div className="rounded-2xl bg-gradient-to-b from-[#fff6e8] to-white p-4 ring-1 ring-[#ffd9a0]">
          <p className={`${FONT} text-[17px] font-extrabold text-[#b3470a]`}>Make &quot;{room.title}&quot; an Advanced Room</p>
          <ul className="mt-2 space-y-1.5 text-[13px] text-[#4a5670]">
            {[`Up to ${info?.advancedLimit ?? 80} members`, "Red highlighted name in the room list", "4 exclusive backgrounds or your own photo", "Announcement, 3 admins, level requirement", "Stays yours with the same Room ID"].map((b) => (
              <li key={b} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#2fbf68]" />
                {b}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-4">
          <PlanPicker
            info={info}
            label="Enable"
            onPay={async (plan) => {
              try {
                onRoom(await spyApi.buyAdvanced({ plan, mode: room.mode, size: room.size, title: room.title, room: room.id }));
                toast("This is now an Advanced Room! ✨", "gold");
                onClose();
              } catch (e) {
                toast(msgOf(e), "error");
              }
            }}
          />
        </div>
      </div>
    </SpyPage>
  );
}

function ProlongPage({ open, room, info, onClose, onRoom }: { open: boolean; room: SpyRoom; info: SpyAdvancedInfo | null; onClose: () => void; onRoom: (r: SpyRoom) => void }) {
  const { toast } = useApp();
  const adv = room.advanced;
  const owner = room.me.owner;
  const until = adv?.until ?? 0;
  return (
    <SpyPage open={open} title={owner ? "Prolong Duration" : "Donate"} onClose={onClose}>
      <div className="p-4">
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-[#eceff4]">
          <Clock className="h-9 w-9 text-[#ff8a12]" />
          <div>
            <p className="text-[15px] font-extrabold">{adv?.active ? `${daysLeft(until)} days left` : "The room's time ran out"}</p>
            {adv?.active ? <p className="text-[12.5px] text-[#8a94a8]">Ends on {new Date(until).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p> : null}
          </div>
        </div>
        <p className="mt-4 text-[13px] text-[#4a5670]">{owner ? "Add time to keep your room's features." : "Love this room? Donate time to keep it going. Your name goes in the Donation History."}</p>
        <div className="mt-3">
          <PlanPicker
            info={info}
            label={owner ? "Add time" : "Donate"}
            onPay={async (plan) => {
              try {
                onRoom(await spyApi.act(room.id, "donate", { plan }));
                toast(owner ? "Time added! ✨" : "Thank you for donating! 🎉", "gold");
                onClose();
              } catch (e) {
                toast(msgOf(e), "error");
              }
            }}
          />
        </div>
      </div>
    </SpyPage>
  );
}

function HistoryPage({ open, room, onClose }: { open: boolean; room: SpyRoom; onClose: () => void }) {
  const [items, setItems] = useState<SpyDonation[] | null>(null);
  useEffect(() => {
    if (!open) return;
    setItems(null);
    void spyApi
      .donations(room.id)
      .then(setItems)
      .catch(() => setItems([]));
  }, [open, room.id]);
  const label = (d: SpyDonation) => (d.kind === "BUY" ? "Created the room" : d.kind === "PROLONG" ? "Added time" : d.kind === "STAFF" ? "Gift from Panchayat" : "Donated");
  return (
    <SpyPage open={open} title="Donation History" onClose={onClose}>
      {items === null ? <Loader2 className="mx-auto mt-10 h-7 w-7 animate-spin text-[#2b7cf0]" /> : null}
      {items && items.length === 0 ? <p className="mt-10 text-center text-[14px] text-[#8a94a8]">No donations yet.</p> : null}
      <ul className="divide-y divide-[#eef1f6] bg-white">
        {items?.map((d, i) => (
          <li key={i} className="flex items-center gap-3 px-5 py-3">
            <Face name={d.kind === "STAFF" ? "Panchayat" : d.name} avatarUrl={d.avatarUrl} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{d.kind === "STAFF" ? "Panchayat" : d.name}</span>
              <span className="text-[12px] text-[#8a94a8]">
                {label(d)} · {new Date(d.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </span>
            </span>
            <span className="text-right">
              <span className="block text-[14px] font-extrabold text-[#c25a06]">{d.days > 0 ? "+" : ""}{d.days} days</span>
              {d.coins > 0 ? <span className="text-[12px] font-bold text-[#c98a00]">🪙 {d.coins.toLocaleString()}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </SpyPage>
  );
}

function GuestsPage({ open, room, onClose, act }: { open: boolean; room: SpyRoom; onClose: () => void; act: Act }) {
  const [data, setData] = useState<{ guests: SpyGuest[]; waiting: SpyGuest[]; limit: number } | null>(null);
  const [tab, setTab] = useState<"guests" | "requests">("guests");
  const manage = !!room.me.manage;
  const owner = room.me.owner;
  const advOn = !!room.advanced?.active;
  const admins = room.advanced?.admins ?? [];
  useEffect(() => {
    if (!open) return;
    void spyApi
      .guests(room.id)
      .then(setData)
      .catch(() => setData({ guests: [], waiting: [], limit: room.limit ?? 40 }));
  }, [open, room.id, room.version, room.limit]);
  const list = tab === "guests" ? (data?.guests ?? []) : (data?.waiting ?? []);
  return (
    <SpyPage open={open} title={`Guest List (${data?.guests.length ?? room.guestCount ?? 0}/${data?.limit ?? room.limit ?? 40})`} onClose={onClose}>
      {manage ? (
        <div className="flex gap-2 bg-white px-4 pb-3 pt-3">
          {(["guests", "requests"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`relative flex-1 rounded-full py-2 text-[14px] font-bold ${tab === t ? "bg-[#2b7cf0] text-white" : "bg-[#f1f4f9] text-[#4a5670]"}`}>
              {t === "guests" ? "Guests" : "Requests"}
              {t === "requests" && (data?.waiting.length ?? 0) > 0 ? <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#f2483a] px-1 text-[11px] font-black text-white">{data?.waiting.length}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {advOn && owner && tab === "guests" ? <p className="px-5 pt-3 text-[12px] text-[#8a94a8]">Tap the shield to make a guest a room admin (up to 3). Admins can change the mode and players, accept guests, set the level and remove people.</p> : null}
      {data === null ? <Loader2 className="mx-auto mt-10 h-7 w-7 animate-spin text-[#2b7cf0]" /> : null}
      {data && list.length === 0 ? <p className="mt-10 text-center text-[14px] text-[#8a94a8]">{tab === "guests" ? "No guests yet. People can apply from Room Details." : "No requests right now."}</p> : null}
      <ul className="mt-2 divide-y divide-[#eef1f6] bg-white">
        {list.map((g) => {
          const isAdmin = admins.includes(g.id);
          return (
            <li key={g.id} className="flex items-center gap-3 px-5 py-3">
              <span className="relative">
                <Face name={g.name} avatarUrl={g.avatarUrl} size={46} />
                {g.here ? <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-[#2fbf68] ring-2 ring-white" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">{g.name}</span>
                <span className="text-[12px] text-[#8a94a8]">{isAdmin ? "Admin" : tab === "guests" ? "Guest" : "Wants to join"}</span>
              </span>
              {tab === "requests" ? (
                <>
                  <button type="button" onClick={() => void act("guest", { user: g.id, on: false })} aria-label="Decline" className="grid h-9 w-9 place-items-center rounded-full bg-[#ffe7e5] text-[#b3261e]">
                    <X className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => void act("guest", { user: g.id, on: true })} aria-label="Accept" className="grid h-9 w-9 place-items-center rounded-full bg-[#e3f8ea] text-[#16713b]">
                    <Check className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  {owner && advOn ? (
                    <button
                      type="button"
                      onClick={() => void act("admin", { user: g.id, on: !isAdmin })}
                      aria-label={isAdmin ? "Remove admin" : "Make admin"}
                      className={`grid h-9 w-9 place-items-center rounded-full ${isAdmin ? "bg-[#2b7cf0] text-white" : "bg-[#f1f4f9] text-[#6a7690]"}`}
                    >
                      <ShieldCheck className="h-4 w-4" />
                    </button>
                  ) : null}
                  {manage && !(isAdmin && !owner) ? (
                    <button type="button" onClick={() => void act("guest", { user: g.id, on: false })} className="rounded-full bg-[#ffe7e5] px-3 py-1.5 text-[12.5px] font-bold text-[#b3261e]">
                      Remove
                    </button>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </SpyPage>
  );
}

function BackgroundPage({ open, room, onClose, act, onRoom }: { open: boolean; room: SpyRoom; onClose: () => void; act: Act; onRoom: (r: SpyRoom) => void }) {
  const { toast } = useApp();
  const adv = room.advanced;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const current = adv?.background ?? "CHAUPAL";
  const upload = async (f: File) => {
    if (!/^image\/(png|jpe?g)$/.test(f.type)) {
      toast("Pick a JPG or PNG photo.", "error");
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast("The photo can be up to 5 MB.", "error");
      return;
    }
    setBusy(true);
    try {
      onRoom(await spyApi.photo(room.id, f));
      toast("Photo sent. It shows after a quick check by our team.", "gold");
    } catch (e) {
      toast(msgOf(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SpyPage open={open} title="Background" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 p-4">
        {SPY_BACKGROUNDS.map((b) => (
          <Tile key={b.key} name={b.name} selected={current === b.key} exclusive={b.key !== "CHAUPAL"} onClick={() => b.key !== current && void act("settings", { background: b.key })}>
            <BackdropSwatch theme={b.key} />
          </Tile>
        ))}
        {/* Own photo */}
        <Tile name={adv?.photoUrl ? "My photo" : "Upload photo"} selected={current === "PHOTO"} onClick={() => (adv?.photoUrl ? current !== "PHOTO" && void act("settings", { background: "PHOTO" }) : fileRef.current?.click())}>
          {adv?.photoUrl ? (
            <BackdropSwatch theme="PHOTO" photoUrl={adv.photoUrl} />
          ) : (
            <span className="absolute inset-0 grid place-items-center bg-[#eef2f8] text-[#6a7690]">
              {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-8 w-8" />}
            </span>
          )}
        </Tile>
      </div>
      <div className="px-4 pb-6">
        {adv?.photoPending ? (
          <div className="flex items-center gap-3 rounded-2xl bg-[#fff6e0] p-3 ring-1 ring-[#ffd98a]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={adv.photoPending} alt="" className="h-14 w-10 rounded-lg object-cover" />
            <p className="flex-1 text-[13px] font-semibold text-[#8a5a00]">Your new photo is waiting for approval.</p>
          </div>
        ) : null}
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] font-bold text-[#2b7cf0] ring-2 ring-[#9cc8ff] disabled:opacity-50">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />} {adv?.photoUrl ? "Change my photo" : "Upload my own photo"}
        </button>
        <p className="mt-2 text-center text-[11.5px] text-[#8a94a8]">JPG or PNG, up to 5 MB. Photos are checked before everyone can see them.</p>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </div>
    </SpyPage>
  );
}

function Tile({ name, selected, exclusive = false, onClick, children }: { name: string; selected: boolean; exclusive?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={onClick} className={`relative overflow-hidden rounded-2xl text-left ring-[3px] ${selected ? "ring-[#2b7cf0]" : "ring-transparent"}`}>
      <span className="relative block aspect-[3/4] w-full overflow-hidden rounded-2xl bg-[#0d2a6b]">{children}</span>
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-6 text-[13px] font-extrabold text-white">{name}</span>
      {exclusive ? <span className="absolute left-2 top-2 rounded-full bg-gradient-to-r from-[#e0261a] to-[#ff7a12] px-2 py-0.5 text-[9.5px] font-black text-white">EXCLUSIVE</span> : null}
      <AnimatePresence>
        {selected ? (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-[#2b7cf0] text-white ring-2 ring-white">
            <Check className="h-4 w-4" />
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}
