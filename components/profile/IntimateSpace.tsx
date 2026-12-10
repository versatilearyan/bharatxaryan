"use client";

import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Check, ChevronDown, Gavel, Lock, Palette, Plus, Trash2 } from "lucide-react";
import { tagsApi } from "@/lib/api/room-games";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { TagPairArt, useTagTitle } from "@/components/rooms/TagParts";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { Coin, ScreenHeader } from "@/components/ui/kit";
import { usePeople } from "@/lib/app/people";
import { ME_ID, useApp } from "@/lib/app/store";
import { NICKNAME_MAX, choosableRelationships, TAG_SLOTS, TAG_THEMES, TOKENS, partnerOf, relationshipById, tagColors, tagLevel, tagLevelName, tagSlotsFor, tokenById, type RelationshipId, type Tag } from "@/lib/app/tags";

/** 3,01,67,002 → "3.0Cr", 25,90,134 → "25.9L". */
const compact = (n: number) => (n >= 1e7 ? `${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));


/**
 * BFF (the intimate space): someone's tags won in BFF Kharidari, each with its
 * level, intimacy, token and perks. There is no limit on tags (the admin panel can bring the slot limits back).
 */
export function IntimateSpace({ personId }: { personId: string }) {
  const { pop, tagsOf, profile, openRoom, openProfile, vip, toast, refreshCoins } = useApp();
  const person = usePeople();
  const mine = personId === ME_ID;
  const owner = person(personId);
  const name = mine ? profile.name : owner.name;
  // Backend users: their BFF tags come from the server
  const { loadServerTags } = useApp();
  useEffect(() => {
    if (personId === "me" || personId.startsWith("srv-user:")) void loadServerTags(personId);
  }, [personId, loadServerTags]);
  const tags = [...tagsOf(personId)].sort((x, y) => y.intimacy - x.intimacy);
  const topLevel = tags.reduce((m, t) => Math.max(m, tagLevel(t.intimacy).level), 0);
  const totalIntimacy = tags.reduce((n, t) => n + t.intimacy, 0);
  // 5 slots for everyone, one more per VIP level, up to 12 (the server's count wins for backend users)
  const [serverSlots, setServerSlots] = useState<number | null>(null);
  const [slotInfo, setSlotInfo] = useState<{ max: number; price: number; canBuy: boolean; unlimited: boolean } | null>(null);
  const [buying, setBuying] = useState(false);
  useEffect(() => {
    const uid = personId === "me" ? undefined : personId.startsWith("srv-user:") ? personId.slice(9) : null;
    if (uid === null) return;
    let off = false;
    tagsApi
      .slots(uid)
      .then((x) => {
        if (off) return;
        setServerSlots(x.slots);
        setSlotInfo({ max: x.max, price: x.price, canBuy: x.canBuy, unlimited: x.unlimited });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [personId, tags.length]);
  const maxSlots = slotInfo?.max ?? TAG_SLOTS;
  // No limit: the number of tags is the number of slots, and there is nothing to open or buy
  const unlimited = slotInfo?.unlimited ?? true;
  const slots = unlimited ? tags.length : Math.min(maxSlots, Math.max(serverSlots ?? tagSlotsFor(mine ? vip.level : 0), tags.length));
  const buySlot = async () => {
    if (buying) return;
    setBuying(true);
    try {
      const x = await tagsApi.buySlot();
      setServerSlots(x.slots);
      setSlotInfo({ max: x.max, price: x.price, canBuy: x.canBuy, unlimited: x.unlimited });
      void refreshCoins();
      toast("A new BFF slot is open", "gold");
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't open the slot.", "error");
    } finally {
      setBuying(false);
    }
  };
  const empty = mine && !unlimited ? slots - tags.length : 0;
  const invite = () => {
    pop();
    openRoom("r-kharidari");
  };

  return (
    <div className="bff-page app-scroll h-full pb-safe" style={{ background: "linear-gradient(180deg, #3a1f5c 0%, #1c1230 40%, #111114 100%)" }}>
      <ScreenHeader title={mine ? "My BFF" : `${name}'s BFF`} onBack={pop} />

      <div className="flex flex-col items-center px-4 text-center">
        <button type="button" onClick={() => openProfile(personId)} className="rounded-full p-[3px] transition active:scale-95" style={{ background: "linear-gradient(135deg, #ff7fa8, #e7bc72, #b48bff)" }} aria-label={mine ? "Open my profile" : `Open ${name}'s profile`}>
          <PersonAvatar person={owner} size={76} />
        </button>
        <p className="mt-2 font-display text-[17px] font-extrabold text-cream">{name}</p>
        <div className="mt-3 grid w-full grid-cols-3 gap-2">
          {[
            { label: unlimited ? "BFF tags" : "BFF slots", value: unlimited ? String(tags.length) : `${tags.length}/${slots}` },
            { label: "Top level", value: tags.length ? `Lv ${topLevel}` : "–" },
            { label: "Total intimacy", value: compact(totalIntimacy) },
          ].map((x) => (
            <div key={x.label} className="rounded-2xl bg-white/[0.06] px-2 py-2.5 ring-1 ring-white/10">
              <p className="font-display text-[16px] font-extrabold text-cream">{x.value}</p>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-cream/50">{x.label}</p>
            </div>
          ))}
        </div>
        {!unlimited ? (
          <div className="mt-2 flex gap-1.5" aria-hidden>
            {Array.from({ length: slots }, (_, i) => (
              <span key={i} className={`h-1.5 w-6 rounded-full ${i < tags.length ? "bg-gradient-to-r from-[#ff7fa8] to-gold" : "bg-white/15"}`} />
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-5 space-y-3 px-4">
        {tags.map((t) => (
          <TagCard key={t.id} tag={t} viewer={personId} />
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <button key={`e${i}`} type="button" onClick={invite} className="flex w-full items-center gap-3 rounded-3xl border border-dashed border-white/20 px-4 py-3.5 text-left">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.07] text-cream/70">
              <Plus className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-[14px] font-semibold text-cream">Empty slot</span>
              <span className="text-[11.5px] text-cream/55">Find a BFF in Kharidari Bazaar</span>
            </span>
          </button>
        ))}
        {mine && unlimited ? (
          <button type="button" onClick={invite} className="flex w-full items-center gap-3 rounded-3xl border border-dashed border-white/20 px-4 py-3.5 text-left">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.07] text-cream/70">
              <Plus className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-[14px] font-semibold text-cream">Find another BFF</span>
              <span className="text-[11.5px] text-cream/55">No limit on BFF tags. Win more in Kharidari Bazaar</span>
            </span>
          </button>
        ) : null}
        {mine && !unlimited && slotInfo?.canBuy ? (
          <button type="button" disabled={buying} onClick={() => void buySlot()} className="flex w-full items-center gap-3 rounded-3xl bg-black/25 px-4 py-3.5 text-left disabled:opacity-60">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-gold/15 text-gold">
              <Lock className="h-4.5 w-4.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold text-cream">Open a new slot</span>
              <span className="text-[11.5px] text-cream/55">Hold one more BFF tag, up to {maxSlots} slots</span>
            </span>
            <span className="flex items-center gap-1 rounded-full bg-gold px-3 py-1.5 text-[12.5px] font-extrabold text-ink">
              {buying ? "…" : slotInfo.price > 0 ? (
                <>
                  <Coin className="h-3.5 w-3.5" /> {slotInfo.price.toLocaleString("en-IN")}
                </>
              ) : (
                "Free"
              )}
            </span>
          </button>
        ) : null}
        {tags.length === 0 && !mine ? (
          <div className="rounded-3xl bg-white/[0.05] p-6 text-center ring-1 ring-white/10">
            <p className="font-semibold text-cream">No BFF yet</p>
            <p className="mt-1 text-[12.5px] text-muted">{name} hasn&apos;t made a BFF yet.</p>
          </div>
        ) : null}
        {mine ? (
          <button type="button" onClick={invite} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7b5cff] to-[#a98bff] text-[14px] font-extrabold text-white">
            <Gavel className="h-4 w-4" aria-hidden /> Go to Kharidari Bazaar
          </button>
        ) : null}
      </div>

      {/* How it works */}
      <section className="mx-4 mt-6 rounded-3xl bg-white/[0.04] p-4 ring-1 ring-white/10" aria-labelledby="how-tags">
        <h2 id="how-tags" className="font-display text-[15px] font-bold text-cream">
          How BFF works
        </h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12.5px] text-cream/75">
          <li>In a Kharidari room set to BFF, the person on the auction seat sets a tag declaration like Besties or Bro.</li>
          <li>Everyone bids with gifts. The biggest gift volume when the timer ends wins, and the two become BFF.</li>
          <li>The winning gift volume unlocks a token: {TOKENS.map((t) => `${t.emoji} ${t.label}${t.min ? ` (${t.min.toLocaleString("en-IN")}+)` : ""}`).join(", ")}.</li>
          <li>Every coin of gifts between you adds 1 intimacy. Intimacy raises the BFF level up to Lv 10. Lv 10 needs 1 crore intimacy.</li>
          <li>Tap anyone&apos;s picture to open their profile.</li>
          <li>Sit beside your BFF in a room and your token shows between your seats.</li>
          <li>Give your BFF a pet name and a colour theme with Customize. Either of you can change it.</li>
          <li>{unlimited ? "You can have as many BFFs as you like, even several of the same type (for example several Confidants), each with a different person." : `You can have many BFFs of the same type (for example several Confidants), each with a different person. Every BFF uses one slot; open more slots with coins, up to ${maxSlots}.`}</li>
        </ol>
      </section>
      <div className="h-8" />
    </div>
  );
}

function TagCard({ tag, viewer }: { tag: Tag; viewer: string }) {
  const { breakTag, openProfile } = useApp();
  const [editing, setEditing] = useState(false);
  const c = tagColors(tag);
  const person = usePeople();
  const tagTitle = useTagTitle();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const rel = relationshipById(tag.relation);
  const token = tokenById(tag.token);
  const lv = tagLevel(tag.intimacy);
  const partner = partnerOf(tag, viewer);
  const partnerName = partner === ME_ID ? "You" : person(partner).name;
  const mine = tag.a === ME_ID || tag.b === ME_ID;

  return (
    <article className="relative overflow-hidden rounded-[26px] p-[1.5px]" style={{ background: `linear-gradient(135deg, ${c.from}, #e7bc72 45%, ${c.to})`, boxShadow: `0 14px 34px -14px ${c.glow}99` }}>
     <div className="dk relative overflow-hidden rounded-[24.5px]" style={{ ["--bff-from" as string]: c.from, ["--bff-to" as string]: c.to, background: "#0d0c10" }}>
      {/* The animated rose-arch backdrop, darkened so names and numbers stay readable, with a touch of the tag's colour */}
      <CardVideo />
      <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(120% 60% at 50% 0%, ${c.from}2e, transparent 65%), linear-gradient(180deg, rgba(8,7,12,0.25) 0%, rgba(8,7,12,0.55) 40%, rgba(8,7,12,0.86) 100%)` }} />
      {/* A slow shine across the card */}
      <motion.span aria-hidden className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/10 to-transparent" animate={{ x: ["0%", "450%"] }} transition={{ duration: 3.6, repeat: Infinity, repeatDelay: 2.4, ease: "easeInOut" }} />

      <div className="relative px-4 pb-3 pt-3.5">
        {/* Top row: tag type on the left, level on the right */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-bold text-cream/85 ring-1 ring-white/10">
            {rel.emoji} {rel.label}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 shadow-[0_0_16px_rgba(255,220,150,0.35)]" style={{ background: `linear-gradient(135deg, #fff1d5, ${c.from})` }}>
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#1c1b22] px-1 font-display text-[11.5px] font-extrabold text-gold">{lv.level >= 10 ? "👑" : lv.level}</span>
            <span className="font-display text-[12px] font-extrabold text-[#1c1b22]">
              Lv {lv.level} · {tagLevelName(lv.level)}
            </span>
          </span>
        </div>

        {/* The pair: tap a picture to open that profile */}
        <div className="mt-3">
          <TagPairArt tag={tag} size={60} showNames onPerson={openProfile} />
        </div>

        <div className="mt-2 text-center">
          {tag.nickname ? (
            <span className="mb-1 inline-block rounded-full px-3 py-0.5 font-display text-[13px] font-extrabold text-white shadow" style={{ background: `linear-gradient(90deg, ${c.from}, ${c.to})` }}>
              “{tag.nickname}”
            </span>
          ) : null}
          <p className="truncate font-display text-[15px] font-extrabold text-cream">
            {partnerName} <span className="font-semibold text-cream/60">· {tagTitle(tag, viewer)}</span>
          </p>
          <p className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] text-cream/65">
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5">
              {token.emoji} {token.label}
            </span>
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5">Since {new Date(tag.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
            <span className="max-w-[160px] truncate rounded-full bg-white/[0.07] px-2 py-0.5">{tag.roomName}</span>
          </p>
        </div>
        {tag.declaration ? <p className="mt-2 rounded-xl bg-black/25 px-2.5 py-1.5 text-center text-[11.5px] italic text-cream/80">“{tag.declaration}”</p> : null}

        {/* Intimacy toward the next level */}
        <div className="mt-3 rounded-2xl bg-black/25 p-3 ring-1 ring-white/[0.06]">
          <div className="flex items-baseline justify-between text-[11px] text-cream/65">
            <span className="font-semibold">Intimacy</span>
            <span>
              <b className="font-display text-[13px] text-cream">{tag.intimacy.toLocaleString("en-IN")}</b>
              {lv.next ? <span className="text-cream/50"> / {lv.next.toLocaleString("en-IN")}</span> : <span className="text-gold"> · Max level</span>}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/45" role="progressbar" aria-label={lv.next ? `Intimacy toward level ${lv.level + 1}` : "Max level"} aria-valuenow={Math.round(lv.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${c.from}, #e7bc72)` }} initial={{ width: 0 }} animate={{ width: `${lv.progress * 100}%` }} transition={{ duration: 0.7 }} />
          </div>
          <p className="mt-2 text-center text-[11px] text-cream/70">
            {lv.next ? (
              <>
                <b className="text-cream">{(lv.next - tag.intimacy).toLocaleString("en-IN")}</b> more intimacy to Lv {lv.level + 1}
              </>
            ) : (
              <span className="font-semibold text-gold">Max level reached</span>
            )}
          </p>
        </div>

        {mine ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-2 flex h-9 w-full items-center justify-center gap-1 rounded-full text-[12px] font-bold text-cream/70 hover:text-cream">
            {open ? "Hide settings" : "Tag settings"} <ChevronDown className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} aria-hidden />
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="relative border-t border-white/10 px-4 pb-4 pt-1">
          {mine ? (
            <>
              <button type="button" onClick={() => setEditing(true)} className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-[13px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${c.from}, ${c.to})` }}>
                <Palette className="h-4 w-4" aria-hidden /> Customize tag
              </button>
              {confirm ? (
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setConfirm(false)} className="h-10 flex-1 rounded-full bg-white/10 text-[13px] font-bold text-cream">
                    Keep tag
                  </button>
                  <button type="button" onClick={() => breakTag(tag.id)} className="h-10 flex-1 rounded-full bg-[#f4515b] text-[13px] font-bold text-white">
                    Remove for good
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirm(true)} className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-[12.5px] font-bold text-cream/60 hover:text-cream">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove tag
                </button>
              )}
            </>
          ) : null}
        </div>
      ) : null}
     </div>
      {mine ? <TagCustomizeSheet tag={tag} open={editing} onClose={() => setEditing(false)} /> : null}
    </article>
  );
}

/** Tag card backdrop video: plays only while the card is on screen, to spare phones. */
const CARD_VIDEO = "/bff/tag-card-bg.mp4";
const CARD_POSTER = "/bff/tag-card-bg.jpg";
function CardVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? void v.play().catch(() => undefined) : v.pause()), { threshold: 0.05 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return <video ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover" src={CARD_VIDEO} poster={CARD_POSTER} muted loop playsInline preload="metadata" />;
}

/** Either person in a tag: change its type, pet name and colour theme. */
function TagCustomizeSheet({ tag, open, onClose }: { tag: Tag; open: boolean; onClose: () => void }) {
  const { customizeTag, toast } = useApp();
  const [relation, setRelation] = useState<RelationshipId>(tag.relation);
  const [nickname, setNickname] = useState(tag.nickname ?? "");
  const [theme, setTheme] = useState<string>(tag.theme ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setRelation(tag.relation);
    setNickname(tag.nickname ?? "");
    setTheme(tag.theme ?? "");
  }, [open, tag]);
  const preview = tagColors({ relation, theme: (theme || undefined) as Tag["theme"] });
  const save = () => {
    setBusy(true);
    customizeTag(tag.id, { relation, nickname: nickname.trim(), theme })
      .then(() => {
        toast("Tag updated", "gold");
        onClose();
      })
      .catch((e: unknown) => toast(e instanceof Error && e.message ? e.message : "Couldn't save that.", "error"))
      .finally(() => setBusy(false));
  };
  return (
    <BottomSheet open={open} onClose={onClose} title="Customize tag">
      <div className="space-y-4 pb-2">
        <div className="rounded-2xl p-4 text-center" style={{ background: `linear-gradient(135deg, ${preview.from}, ${preview.to})` }}>
          <p className="font-display text-[17px] font-extrabold text-white drop-shadow">{nickname.trim() ? `“${nickname.trim()}”` : relationshipById(relation).label}</p>
          <p className="text-[11.5px] font-semibold text-white/80">
            {relationshipById(relation).label} · Lv {tagLevel(tag.intimacy).level}
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Tag type</p>
          <div className="grid grid-cols-3 gap-2">
            {choosableRelationships().map((r) => (
              <button key={r.id} type="button" onClick={() => setRelation(r.id)} className={`rounded-xl px-2 py-2 text-[12.5px] font-bold ring-1 transition ${relation === r.id ? "text-white ring-transparent" : "text-cream/80 ring-white/10"}`} style={relation === r.id ? { background: `linear-gradient(135deg, ${r.tint}, ${r.deep})` } : undefined}>
                {r.emoji} {r.label}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Pet name</span>
          <input value={nickname} onChange={(e) => setNickname(e.target.value.slice(0, NICKNAME_MAX))} placeholder="Chai Partner, Partner in crime…" className="h-11 w-full rounded-xl bg-white/[0.06] px-3 text-[14px] text-cream outline-none ring-1 ring-white/10 focus:ring-gold/60" />
          <span className="mt-1 block text-right text-[10.5px] text-muted">
            {nickname.length}/{NICKNAME_MAX}
          </span>
        </label>
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Theme</p>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={() => setTheme("")} aria-pressed={theme === ""} className={`h-10 rounded-full px-3 text-[12px] font-bold ring-2 ${theme === "" ? "text-cream ring-gold" : "text-cream/70 ring-white/10"}`}>
              Default
            </button>
            {TAG_THEMES.map((t) => (
              <button key={t.id} type="button" onClick={() => setTheme(t.id)} aria-label={t.label} aria-pressed={theme === t.id} className={`h-10 w-10 rounded-full ring-2 transition ${theme === t.id ? "scale-110 ring-gold" : "ring-white/10"}`} style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }} />
            ))}
          </div>
        </div>
        <button type="button" disabled={busy} onClick={save} className="h-12 w-full rounded-full bg-gradient-to-r from-[#ff7fa8] to-gold text-[15px] font-extrabold text-ink disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </BottomSheet>
  );
}
