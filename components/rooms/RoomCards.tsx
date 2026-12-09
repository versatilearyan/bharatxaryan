"use client";

import { RoomLevelBadge } from "@/components/rooms/RoomLevel";
import { OfficialBadge, OfficialPkBadge } from "@/components/rooms/OfficialBadge";
import { usePublicProfile } from "@/components/profile/usePublicProfile";
import { onMicIn, useLiveCounts } from "@/lib/app/live-counts";
import { RoomCover } from "@/components/rooms/RoomCover";
import { motion } from "framer-motion";
import { Crown, Gavel, Heart, Lock, Mic, MonitorPlay, UsersRound } from "lucide-react";
import { CharmBadge } from "@/components/ui/CharmBadge";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { LiveDot, Pill, formatCount } from "@/components/ui/kit";
import { usePeople } from "@/lib/app/people";
import { useApp } from "@/lib/app/store";
import type { Room, RoomType } from "@/lib/app/types";
import { nameFace } from "@/lib/app/fonts";
import { coupleNames, coupleOfRoom } from "@/lib/app/couple-room";

/** A Couple Room shows its names without the 💞 (the Couple Room tag says it). */
const shownName = (room: Room) => (coupleOfRoom(room) ? coupleNames(room) : room.name);

export const ROOM_TYPE_LABEL: Record<RoomType, string> = { voice: "Voice", watch: "YouTube", kharidari: "Kharidari" };
export const ROOM_TYPE_ICON = { voice: Mic, watch: MonitorPlay, kharidari: Gavel } as const;

/** Backend rooms: how many people are in the room now (live), else the capacity. */
const headcount = (room: Room, live?: Record<string, number> | null) => {
  if (!room.server) return formatCount(room.members);
  // Once the live counts have loaded, a room missing from them has nobody in it
  const n = live ? (live[room.server.id] ?? 0) : undefined;
  if (n !== undefined) {
    const mic = onMicIn(room.server.id);
    return mic ? `🎙 ${mic} on mic · ${n} in room` : `${n} in room`;
  }
  return room.server.maxParticipants ? `Up to ${room.server.maxParticipants}` : "";
};

export function RoomTypeBadge({ type }: { type: RoomType }) {
  const Icon = ROOM_TYPE_ICON[type];
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-cream/[0.08] px-2 py-0.5 text-[10.5px] font-semibold text-cream/80">
      <Icon className="h-3 w-3" aria-hidden />
      {ROOM_TYPE_LABEL[type]}
    </span>
  );
}

/** "● 16 online · 🎙 4": the green dot pulses while people are in the room; an empty room says Quiet. */
function OnlineNow({ n, mic }: { n: number; mic: number }) {
  if (n === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-cream/25" aria-hidden />
        Quiet
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-speak">
      <span className="relative flex h-2 w-2" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-speak/60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-speak" />
      </span>
      {n} online
      {mic ? <span className="font-semibold text-cream/65">· 🎙 {mic}</span> : null}
    </span>
  );
}

/** Horizontal list row, like "Popular rooms" in the reference. */
/** "💞 Couple Room": a room only its two partners can go in; everyone else can see it. */
export function CoupleRoomTag({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md p-[1px] shadow-[0_1px_6px_rgba(255,92,138,0.45)] ${className}`} style={{ background: "linear-gradient(90deg,#fff1c9,#e7bc72,#9a6a26)" }} aria-label="Couple Room, only for the couple">
      <span className="inline-flex items-center gap-1 rounded-[5px] bg-gradient-to-r from-[#8a1f45] to-[#3a0f24] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-[#ffe1ec]">
        <Heart className="h-2.5 w-2.5 fill-[#ff5c8a] text-[#ff5c8a]" aria-hidden />
        Couple Room
        <Lock className="h-2.5 w-2.5 text-[#f6d899]" aria-hidden />
      </span>
    </span>
  );
}

export function RoomRow({ room }: { room: Room }) {
  // The host's real name and photo (not "User 9"), loaded once
  usePublicProfile(room.server && room.hostId.startsWith("srv-user:") ? room.hostId : "");
  const live = useLiveCounts();
  const { openRoom, roomLevelOf } = useApp();
  const person = usePeople();
  const host = person(room.hostId);
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={() => openRoom(room.id)}
      className="glass3d lift cv-auto mx-4 my-2 flex w-[calc(100%-2rem)] items-center gap-3 rounded-[24px] p-3 pr-3.5 text-left"
    >
      <span className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-2xl ring-1 ring-white/15 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.8)]">
        <RoomCover room={room} />
        <span className="absolute bottom-1 left-1">
          <PersonAvatar person={host} size={26} />
        </span>
        {room.vip ? (
          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-gold text-ink">
            <Crown className="h-3 w-3" aria-hidden />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={`truncate font-display text-[17px] font-black ${room.vip ? "gold-shine pr-1" : "text-cream"}`} style={nameFace(room.settings?.nameFont)}>{shownName(room)}</span>
          {room.official ? <OfficialBadge /> : null}
          {coupleOfRoom(room) ? <CoupleRoomTag /> : null}
          {room.officialPk ? <OfficialPkBadge title={room.officialPkTitle} /> : null}
          {room.isPrivate || room.password ? <Lock className="h-3.5 w-3.5 shrink-0 text-muted" aria-label={room.password ? "Password" : "Private"} /> : null}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted">
          {/* "Live" is only the default category of a new room: it says nothing, so it isn't shown */}
          {room.category && room.category !== "Live" ? <span className="rounded-md bg-[#3a2f6e]/70 in-data-[theme=light]:bg-[#ece6ff] px-1.5 py-0.5 font-semibold text-[#c9b8ff]">{room.category}</span> : null}
          {room.permanent ? (
            <RoomLevelBadge level={roomLevelOf(room).level} size={22} />
          ) : (
            <span className="rounded-md bg-cream/10 px-1.5 py-0.5 font-bold text-cream/70">Temp</span>
          )}
          {room.server && live ? (
            <OnlineNow n={live[room.server.id] ?? 0} mic={onMicIn(room.server.id)} />
          ) : headcount(room, live) ? (
            <span className="inline-flex items-center gap-1">
              <UsersRound className="h-3 w-3" aria-hidden />
              {headcount(room, live)}
            </span>
          ) : null}
          <span className="inline-flex min-w-0 items-center gap-1">
            <span className="truncate">{host.name}</span>
            <CharmBadge personId={host.id} />
          </span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        {/* Rooms from the server show their live "N online" next to the name instead of a Live badge */}
        {room.server ? null : room.live ? (
          <Pill tone="live">
            <LiveDot /> Live
          </Pill>
        ) : (
          <Pill tone="default">Quiet</Pill>
        )}
        <span className="rounded-full bg-coral/15 px-3 py-1 text-[11.5px] font-bold text-pink">Join</span>
      </span>
    </motion.button>
  );
}

/** Vertical cover card for carousels and grids. */
export function RoomCard({ room, wide = false }: { room: Room; wide?: boolean }) {
  // The host's real name and photo (not "User 9"), loaded once
  usePublicProfile(room.server && room.hostId.startsWith("srv-user:") ? room.hostId : "");
  const live = useLiveCounts();
  const { openRoom } = useApp();
  const person = usePeople();
  const host = person(room.hostId);
  const Icon = ROOM_TYPE_ICON[room.type];
  return (
    <motion.button
      type="button"
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      onClick={() => openRoom(room.id)}
      className={`dk group relative shrink-0 overflow-hidden rounded-3xl text-left ring-1 ${room.vip ? "ring-gold/40" : "ring-line"} ${wide ? "w-full" : "w-[168px]"}`}
      aria-label={`${room.name}, ${ROOM_TYPE_LABEL[room.type]} room hosted by ${host.name}${room.server ? "" : `, ${room.members} people`}`}
    >
      <span className={`block ${wide ? "aspect-[16/9]" : "aspect-[4/5]"}`}>
        <RoomCover room={room} shade />
      </span>
      <span className="absolute left-2.5 top-2.5 flex gap-1.5">
        {room.vip ? (
          <Pill tone="vip">
            <Crown className="h-3 w-3" aria-hidden /> VIP
          </Pill>
        ) : room.live ? (
          <Pill tone="live">
            <LiveDot /> Live
          </Pill>
        ) : null}
      </span>
      <span className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-black/45 text-cream backdrop-blur">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      <span className="absolute inset-x-0 bottom-0 p-3">
        <span className={`line-clamp-2 font-display text-[15px] font-bold leading-tight ${room.vip ? "gold-shine pr-1" : "text-cream"}`} style={nameFace(room.settings?.nameFont)}>{shownName(room)}</span>
        {room.official ? <OfficialBadge className="mt-1" /> : null}
        {coupleOfRoom(room) ? <CoupleRoomTag className="mt-1" /> : null}
        {room.officialPk ? <OfficialPkBadge title={room.officialPkTitle} className="ml-1 mt-1" /> : null}
        <span className="mt-1.5 flex items-center gap-1.5 text-[11px] text-cream/75">
          <PersonAvatar person={host} size={18} />
          <span className="truncate">{host.name}</span>
          {headcount(room, live) ? (
            <span className="ml-auto inline-flex items-center gap-0.5">
              <UsersRound className="h-3 w-3" aria-hidden />
              {headcount(room, live)}
            </span>
          ) : null}
        </span>
      </span>
    </motion.button>
  );
}
