"use client";

import { ObserverBan, useIsObserver } from "./ObserverBan";
import { NameText } from "@/components/ui/NameText";
import { VipAvatar, VipBadge } from "@/components/effects/VipFx";
import { useRoomFx } from "./useRoomFx";
import { usePublicProfile } from "@/components/profile/usePublicProfile";
import { useServerPeople } from "@/lib/app/server-rooms";
import { profileEffects } from "@/lib/app/vip-cosmetics";
import { RoomCover } from "@/components/rooms/RoomCover";
import { CpBannerPill } from "@/components/market/CpParts";
import { CardCpPill, useRoomSocial } from "./RoomSocial";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, Check, ChevronRight, Copy, Crown, Eye, Gift, Heart, Lock, LockOpen, MessageCircle, Mic, MicOff, Pencil, Shield, ShieldOff, User, UserMinus, UserPlus, UserX, X } from "lucide-react";
import { SunsetScene } from "@/components/art/SunsetScene";
import { GiftPanel } from "@/components/gifts/LazyGiftPanel";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { CharmBadge } from "@/components/ui/CharmBadge";
import { OfficialTick } from "@/components/sarpanch/Sarpanch";
import { Button, formatCount } from "@/components/ui/kit";
import { usePeople } from "@/lib/app/people";
import { ROOM_LEVEL_TABLE, roomExpLevel, vipName } from "@/lib/app/levels";
import { ME_ID, useApp } from "@/lib/app/store";
import { ParivarNameChip } from "@/components/parivar/ParivarScreens";
import { MicQueueSheet, RoleBadge } from "./RoomParts";
import { RoomPeopleSheet } from "./RoomPeopleSheet";
import { TagStrip, TagTitleChip } from "./TagParts";
import { RoomInfoSheet, RoomSettingsScreen } from "./RoomSettings";
import type { RoomSession } from "./useRoomSession";
import { nameFace } from "@/lib/app/fonts";
import { notify } from "@/lib/app/notify";
import { LevelPill } from "@/components/profile/IdTags";
import { FriendButton, ProposeButton, useCanPropose } from "@/components/social/FriendButton";
import { ServerProposeSheet } from "@/components/market/ServerCp";
import { useBackClose } from "@/lib/app/back";

/** Sheets and cards shared by every room mode: profile card, seat menu, room info, people. */
export function RoomOverlays({ s }: { s: RoomSession }) {
  const [giftTo, setGiftTo] = useState<string | null>(null);
  // The gift panel's code downloads as soon as you're in a room, so it opens at once when you tap Gift
  useEffect(() => {
    // Not on iPhones / light graphics: there memory matters more than the first open
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || document.documentElement.hasAttribute("data-lite")) return;
    const t = window.setTimeout(() => void GiftPanel.preload(), 2500);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <>
      <RoomProfileCard s={s} onGift={(id) => setGiftTo(id)} />
      <SeatMenuSheet s={s} />
      <RoomInfoSheet s={s} />
      <RoomSettingsScreen s={s} />
      <RoomPeopleSheet s={s} />
      <MicQueueSheet s={s} />
      <GiftPanel open={Boolean(giftTo)} onClose={() => setGiftTo(null)} s={s} initialTo={giftTo ?? undefined} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Profile card                                                         */
/* ------------------------------------------------------------------ */

function RoomProfileCard({ s, onGift }: { s: RoomSession; onGift: (id: string) => void }) {
  const { profile, toggleFollow, openConversation, minimizeRoom, toast, membershipOf, openIntimateSpace, openProfile, push, session } = useApp();
  const person = usePeople();
  const id = s.cardId;
  const p = id ? person(id) : null;
  // Backend users: their public profile (GET /users/{id}/profile) is loaded when the card opens,
  // and its VIP fields win; until then (or if it fails) their participants record is used
  // (only an answer from this open counts: a kept one from an earlier open could show a cosmetic they've since taken off)
  const pub = usePublicProfile(id && id !== ME_ID ? id : "");
  const official = Boolean(pub.data?.officialCode);
  // Their CP and BFF tags from the server (for the CP pill, tag title and BFF strip)
  useRoomSocial(id);
  const roomFx = useRoomFx(s).fxFor(id ?? "", p?.vip);
  const theirVip = useServerPeople()[id ?? ""]?.vip;
  const cardFx = (id && id !== ME_ID && pub.loadedFor === id && profileEffects(theirVip)) || roomFx;
  const close = () => s.openCard(null);
  useBackClose(Boolean(p && id), close);
  const observer = useIsObserver();

  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && s.openCard(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, s]);

  if (!p || !id) return <AnimatePresence />;
  const role = id === s.room.hostId ? "owner" : s.coOwners.includes(id) ? "co-owner" : s.admins.includes(id) ? "admin" : null;
  const onMic = s.seatedIds.includes(id);
  const following = profile.following.includes(id);
  const manage = s.canManage(id);
  const coOwnerCap = ROOM_LEVEL_TABLE[roomExpLevel(s.room.exp ?? 0).level - 1]?.coOwners ?? 0;
  const membership = membershipOf(s.room, id);
  const eligible = membership.joined && membership.followed;
  const me = id === ME_ID;
  // Their own profile banner (yours from your profile; others from their public profile)
  const banner = me ? profile.banner : (pub.data?.bannerUrl ?? p.banner);

  const Action = ({ icon, label, onClick, danger }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) => (
    <button type="button" onClick={onClick} className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] font-semibold ${danger ? "text-[#e2404a]" : "text-[#3a3340]"} hover:bg-black/[0.04]`}>
      <span className={`grid h-10 w-10 place-items-center rounded-full ${danger ? "bg-[#ffe3e5]" : "bg-[#f1edf4]"}`}>{icon}</span>
      {label}
    </button>
  );

  return (
    <AnimatePresence>
      <div className="absolute inset-0 z-[55] grid place-items-center p-6" role="dialog" aria-modal="true" aria-label={`${p.name}'s profile`}>
        <motion.button type="button" aria-label="Close" className="absolute inset-0 bg-black/65" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={close} />
        <motion.div
          className="relative w-full max-w-[340px] overflow-hidden rounded-3xl bg-white shadow-2xl"
          initial={{ opacity: 0, scale: 0.92, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        >
          <div className="relative h-28">
            {banner ? <img src={banner} alt="" className="h-full w-full object-cover" /> : <SunsetScene theme="rose" motif="lanterns" />}
            <button type="button" onClick={close} className="absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full bg-black/35 text-white" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
            {/* Their CP's photo on the banner, opening the couple's Love Home */}
            {session && (id === ME_ID || id.startsWith("srv-user:")) ? (
              <CardCpPill
                personId={id}
                gender={p.gender}
                onOpen={() => {
                  close();
                  minimizeRoom();
                  push({ kind: "love-home", personId: id });
                }}
                className="absolute bottom-2 right-0"
              />
            ) : (
              <CpBannerPill
                personId={id}
                variant="card"
                onOpen={() => {
                  close();
                  minimizeRoom();
                  push({ kind: "love-home", personId: id });
                }}
                className="absolute bottom-2 right-0"
              />
            )}
          </div>
          <div className="px-5 pb-5">
            <div className="-mt-7 flex items-end gap-3">
              <button type="button" onClick={() => (close(), openProfile(p.id))} aria-label={`Open ${p.name}'s profile`} className="shrink-0 rounded-full">
                {/* This person's own VIP frame (from their profile, or their participants record until it loads) */}
                <VipAvatar
                  frame={cardFx.frame}
                  size={76}
                  // Room for the frame's art, so it never covers the name, badges or ID beside and below it
                  framedStyle={(_, f) => ({ marginLeft: Math.max(0, f.side - 12), marginRight: f.side, marginBottom: f.below + 4 })}
                  render={(s, framed) => (framed ? <PersonAvatar person={{ ...p, frame: "none" }} size={s} className="rounded-full" /> : <PersonAvatar person={p} size={s} className="rounded-full ring-4 ring-white" />)}
                />
              </button>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-[19px] font-extrabold text-[#1c1820]">
                  <span className={`${vipName(p.vip)} truncate`} style={nameFace(p.nameFont)}><NameText text={p.name} /></span> {official ? <OfficialTick className="h-5 w-5 shrink-0" /> : null} {cardFx.badge ? <VipBadge set={cardFx.badge} level={p.vip ?? (cardFx.badge.level || undefined)} size={18} animated /> : null} {role ? <RoleBadge role={role} /> : null}
                </p>
                {/* An official account (blue tick): no level and no charm, like Sarpanch */}
                {official ? (
                  <p className="mt-0.5 text-[12px] font-extrabold text-[#2d8cff]">Official Panchayat account</p>
                ) : pub.data?.internal ? null : (
                <div className="mt-0.5 flex items-center gap-1">
                  {/* Backend users: their real level and charm from their profile (loaded when the card opens) */}
                  {p.id.startsWith("srv-user:") ? (
                    pub.data?.level ? <LevelPill level={pub.data.level} gender={p.gender} size="sm" /> : <span className="h-4 w-9 animate-pulse rounded bg-black/[0.06]" />
                  ) : (
                    <LevelPill level={p.level} gender={p.gender} size="sm" />
                  )}
                  {p.id.startsWith("srv-user:") ? (
                    pub.data ? <CharmBadge personId={id} light showCount points={pub.data.charmPoints ?? 0} legacy={pub.data.charmLegacy} /> : null
                  ) : (
                    <CharmBadge personId={id} light showCount />
                  )}
                </div>
                )}
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const uid = pub.data?.officialCode ?? pub.data?.publicId ?? p.uid;
                  navigator.clipboard?.writeText(uid).catch(() => {});
                  toast(`ID ${uid} copied`);
                }}
                className="flex items-center gap-1 text-[13px] font-bold text-[#8d8796]"
              >
                ID: {pub.data?.officialCode ?? pub.data?.publicId ?? p.uid} <Copy className="h-3.5 w-3.5" aria-hidden />
              </button>
              {/* Their family (Parivar) badge, instead of Member / Fan */}
              <ParivarNameChip personId={id} onBeforeOpen={() => (close(), minimizeRoom())} />
            </div>
            <TagTitleChip personId={id} className="mt-1.5 !text-[#7a3fa8]" />
            <p className="mt-1.5 line-clamp-2 text-[13px] text-[#5b5163]">{pub.data?.bio ?? p.bio}</p>
            <TagStrip
              personId={id}
              light
              onOpen={() => {
                close();
                minimizeRoom();
                openIntimateSpace(id);
              }}
            />

            {me ? (
              // Your own card: your profile and a gift to yourself, then your seat controls
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => (close(), openProfile(id))} className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#3aa0f0] text-[13px] font-bold text-white">
                  <User className="h-4 w-4" /> My profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    onGift(id);
                  }}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff7d8e] to-[#f4515b] text-[13px] font-bold text-white"
                >
                  <Gift className="h-4 w-4" /> Gift
                </button>
              </div>
            ) : observer ? null : (
            // The safety team (internal ID) gets no Add friend / Chat / Gift: only Ban and Restrictions below
            <div className="mt-4 grid grid-cols-3 gap-2">
              {id.startsWith("srv-user:") ? (
                <FriendButton userId={id.slice(9)} light />
              ) : (
                <button type="button" onClick={() => toggleFollow(id)} className={`flex h-11 items-center justify-center gap-1.5 rounded-full text-[13px] font-bold ${following ? "bg-[#f1edf4] text-[#3a3340]" : "bg-coral text-white"}`}>
                  {following ? <Check className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />} {following ? "Following" : "Follow"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  close();
                  minimizeRoom();
                  openConversation(id);
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#3aa0f0] text-[13px] font-bold text-white"
              >
                <MessageCircle className="h-4 w-4" /> Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  onGift(id);
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff7d8e] to-[#f4515b] text-[13px] font-bold text-white"
              >
                <Gift className="h-4 w-4" /> Gift
              </button>
            </div>
            )}
            {!me && !observer && id.startsWith("srv-user:") ? <CardPropose userId={id.slice(9)} name={p.name} /> : null}

            {me && onMic ? (
              <div className="mt-4 border-t border-black/[0.06] pt-3">
                <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#8d8796]">Your seat</p>
                <div className="grid grid-cols-4">
                  <Action icon={s.muted ? <Mic className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />} label={s.muted ? "Unmute" : "Mute"} onClick={() => s.toggleMute()} />
                  {/* Spectate: leave the seat but stay in the room as a listener. The owner's seat is fixed. */}
                  {!s.isOwner ? (
                    <Action
                      icon={<Eye className="h-4.5 w-4.5" />}
                      label="Spectate"
                      onClick={() => {
                        s.leaveSeat();
                        close();
                      }}
                    />
                  ) : null}
                </div>
                {s.isOwner ? <p className="mt-1 text-[11.5px] text-[#6d6575]">As the owner, your seat is fixed at the top of the room.</p> : null}
              </div>
            ) : null}

            {manage && !me ? (
              <div className="mt-4 border-t border-black/[0.06] pt-3">
                <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#8d8796]">{s.isOwner ? "Owner tools" : "Admin tools"}</p>
                <div className="grid grid-cols-4">
                  {role === "co-owner" ? null : onMic ? (
                    <>
                      <Action icon={s.adminMuted.includes(id) ? <Mic className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />} label={s.adminMuted.includes(id) ? "Unmute" : "Mute"} onClick={() => s.toggleForceMute(id)} />
                      {id !== s.room.hostId ? <Action icon={<UserMinus className="h-4.5 w-4.5" />} label="Lift up" onClick={() => s.removeFromMic(id)} /> : null}
                    </>
                  ) : (
                    <Action icon={<Mic className="h-4.5 w-4.5" />} label="Invite to mic" onClick={() => s.inviteToSeat(id)} />
                  )}
                  {s.hasOwnerPower && role !== "co-owner" ? (
                    <Action
                      icon={role === "admin" ? <ShieldOff className="h-4.5 w-4.5" /> : <Shield className="h-4.5 w-4.5" />}
                      label={role === "admin" ? "Remove admin" : "Make admin"}
                      onClick={() => s.setAdmin(id, role !== "admin")}
                    />
                  ) : null}
                  {s.isOwner && (coOwnerCap > 0 || role === "co-owner") ? (
                    <Action
                      icon={role === "co-owner" ? <ShieldOff className="h-4.5 w-4.5" /> : <Crown className="h-4.5 w-4.5" />}
                      label={role === "co-owner" ? "Remove co-owner" : "Make co-owner"}
                      onClick={() => s.setCoOwner(id, role !== "co-owner")}
                    />
                  ) : null}
                  {role === "co-owner" ? null : (
                    <>
                      <Action icon={<UserX className="h-4.5 w-4.5" />} label="Kick out" danger onClick={() => s.kick(id)} />
                      {s.room.server ? <Action icon={<Ban className="h-4.5 w-4.5" />} label="Ban" danger onClick={() => s.ban(id)} /> : null}
                    </>
                  )}
                </div>
              </div>
            ) : null}
            {manage && s.isOwner && !role && !eligible ? (
              <p className="mt-2 rounded-xl bg-[#f6f3f8] p-2.5 text-[11.5px] text-[#6d6575]">
                {p.name} hasn&apos;t {!membership.joined && !membership.followed ? "joined or followed" : !membership.joined ? "joined" : "followed"} this room yet, so they can&apos;t be made an admin.
              </p>
            ) : null}
            {observer && id !== ME_ID && s.room.server ? <ObserverBan roomId={s.room.server.id} personId={id} name={p.name} onDone={close} /> : null}
            {!manage && s.canModerate && id !== ME_ID ? (
              <p className="mt-4 rounded-xl bg-[#f6f3f8] p-2.5 text-[11.5px] text-[#6d6575]">{role === "owner" ? "This is the room owner." : "Only the owner can manage another admin."}</p>
            ) : null}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ */
/* Seat menu                                                            */
/* ------------------------------------------------------------------ */

function SeatMenuSheet({ s }: { s: RoomSession }) {
  const person = usePeople();
  const [inviting, setInviting] = useState(false);
  const index = s.seatMenu;
  const open = index !== null;
  const close = () => {
    s.setSeatMenu(null);
    setInviting(false);
  };
  const id = index !== null ? s.seats[index] : null;
  const mine = id === ME_ID;
  const closed = index !== null && s.closedSeats.includes(index);
  /** Listeners, and people on other seats (accepting moves them here). Never the owner or you. */
  const invitable = [...s.listenerIds, ...s.seatedIds.filter((x) => x !== ME_ID && x !== s.room.hostId && x !== s.seats[0] && x !== id)];

  const Line = ({ label, onClick, danger }: { label: string; onClick: () => void; danger?: boolean }) => (
    <button type="button" onClick={onClick} className={`block w-full border-b border-line py-3.5 text-center text-[15px] font-semibold ${danger ? "text-[#ff8a8f]" : "text-cream"}`}>
      {label}
    </button>
  );

  return (
    <BottomSheet open={open} onClose={close} title={mine ? "Your seat" : index !== null ? `Seat No.${index + 1}` : ""}>
      <div className="px-5 pb-4">
        {index === null ? null : mine ? (
          <>
            <Line
              label={s.muted ? "Unmute my mic" : "Mute my mic"}
              onClick={() => {
                s.toggleMute();
                close();
              }}
            />
            {s.isOwner ? (
              <p className="py-3 text-center text-[12px] text-muted">As the owner, your seat is fixed at the top of the room.</p>
            ) : (
              <Line
                label="Leave the mic"
                onClick={() => {
                  s.leaveSeat();
                  close();
                }}
              />
            )}
          </>
        ) : inviting ? (
          <ul>
            {invitable.length === 0 ? <p className="py-4 text-center text-[13px] text-muted">Nobody else is in the room right now.</p> : null}
            {invitable.map((pid) => {
              const p = person(pid);
              const from = s.seats.indexOf(pid);
              const waiting = s.pendingInvites.find((i) => i.id === pid);
              return (
                <li key={pid}>
                  <button
                    type="button"
                    onClick={() => {
                      s.inviteToSeat(pid, index);
                      close();
                    }}
                    className="flex w-full items-center gap-3 py-2 text-left"
                  >
                    <PersonAvatar person={p} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-cream">{p.name}</span>
                      <span className="block text-[11.5px] text-muted">
                        {waiting ? `Invite to seat No.${waiting.seat + 1} waiting…` : from >= 0 ? `On seat No.${from + 1}` : "Listening"}
                      </span>
                    </span>
                    <span className="rounded-full bg-coral px-3 py-1 text-[12px] font-bold text-white">{from >= 0 ? "Move here" : "Invite"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            {!s.isOwner && index !== 0 && !closed ? (
              <Line
                label="Take this seat"
                onClick={() => {
                  s.takeSeat(index);
                  close();
                }}
              />
            ) : null}
            {index !== 0 ? (
              <>
                <Line
                  label={closed ? "Open seat" : "Close seat"}
                  onClick={() => {
                    s.setSeatClosed(index, !closed);
                    close();
                  }}
                />
                <Line
                  label={s.mutedSeats.includes(index) ? "Unmute seat" : "Mute seat"}
                  onClick={() => {
                    s.setSeatMuted(index, !s.mutedSeats.includes(index));
                    close();
                  }}
                />
                {s.canModerate && !id ? <Line label="Invite someone" onClick={() => setInviting(true)} /> : null}
              </>
            ) : (
              <p className="py-3 text-center text-[12px] text-muted">This seat belongs to the owner.</p>
            )}
          </>
        )}
        <button type="button" onClick={close} className="mt-1 block w-full py-3.5 text-center text-[15px] font-semibold text-muted">
          Cancel
        </button>
      </div>
    </BottomSheet>
  );
}

/* ------------------------------------------------------------------ */
/* Seat invite prompt                                                   */
/* ------------------------------------------------------------------ */

/** The owner or an admin invited you to a seat: accept or refuse. Gone when it expires or is answered. */
export function SeatInvitePrompt({ s }: { s: RoomSession }) {
  const person = usePeople();
  const { profile, roomOpen, expandRoom } = useApp();
  const inv = s.seatInvite;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  // One sound per invite, not one per room update
  const key = inv ? `${inv.by}:${inv.seat}` : "";
  useEffect(() => {
    if (key) notify("invite");
  }, [key]);
  useEffect(() => {
    setBusy(false);
    if (!inv) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [inv]);
  const left = inv ? Math.max(0, Math.ceil((inv.expiresAt - now) / 1000)) : 0;
  const open = Boolean(inv) && left > 0;
  const by = inv ? (inv.by === ME_ID ? profile.name : person(inv.by).name) : "";
  const moving = s.mySeat >= 0;
  // Back answers "not now" (the same as the decline button)
  useBackClose(open && !busy, () => {
    setBusy(true);
    void s.declineSeatInvite().finally(() => setBusy(false));
  });

  return (
    <AnimatePresence>
      {open && inv ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 px-6" role="dialog" aria-modal="true" aria-label="Seat invite">
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            className="w-full max-w-[320px] rounded-3xl bg-white p-5 text-center shadow-2xl"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#ff7d8e] to-[#f4515b] text-white">
              <Mic className="h-6 w-6" />
            </div>
            <p className="mt-3 text-[16px] font-extrabold text-[#1d1a22]">Seat invite</p>
            {!roomOpen ? <p className="mt-0.5 text-[11.5px] font-semibold text-[#8d8796]">in {s.room.name}</p> : null}
            <p className="mt-1.5 text-[13.5px] leading-snug text-[#4d4656]">
              <span className="font-bold">{by}</span> invited you {moving ? `to move from seat No.${s.mySeat + 1} to` : "to"} seat No.{inv.seat + 1}.
            </p>
            <p className="mt-1 text-[11.5px] text-[#8d8796]">Expires in {left}s</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void s.declineSeatInvite().finally(() => setBusy(false));
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#f1edf4] text-[14px] font-bold text-[#4d4656] disabled:opacity-60"
              >
                <X className="h-4 w-4" /> Refuse
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void s.acceptSeatInvite().finally(() => setBusy(false));
                  if (!roomOpen) expandRoom();
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff7d8e] to-[#f4515b] text-[14px] font-bold text-white disabled:opacity-60"
              >
                <Check className="h-4 w-4" /> Accept
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

/** Propose with a ring, only when neither of you has a CP. */
function CardPropose({ userId, name }: { userId: string; name: string }) {
  const can = useCanPropose(userId);
  const [open, setOpen] = useState(false);
  if (!can) return null;
  return (
    <>
      <ProposeButton light onPropose={() => setOpen(true)} />
      <ServerProposeSheet open={open} onClose={() => setOpen(false)} toUserId={userId} toName={name} />
    </>
  );
}
