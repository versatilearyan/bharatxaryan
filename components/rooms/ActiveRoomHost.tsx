"use client";

import { DarkZone } from "@/lib/app/darkZone";
import { NameText } from "@/components/ui/NameText";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { publishActiveVoice } from "@/lib/app/active-voice";
import { RoomCover } from "@/components/rooms/RoomCover";
import { VipEntryBanner } from "@/components/effects/VipFx";
import { preloadSvga } from "@/components/effects/SvgaAnim";
import { useMarket } from "@/lib/app/market-store";
import { useEntryQueue, type EntryItem } from "./useRoomFx";
import { AnimatePresence, motion } from "framer-motion";
import { Gavel, Mic, MicOff, MonitorPlay, X } from "lucide-react";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { usePeople } from "@/lib/app/people";
import { ME_ID, useApp } from "@/lib/app/store";
import type { Room } from "@/lib/app/types";
import { KharidariRoom } from "./KharidariRoom";
import { RoomOverlays, SeatInvitePrompt } from "./RoomOverlays";
import { RoomGamePill } from "@/components/games/jackaroo/RoomGamePill";
import { useAuction, type Auction } from "./useAuction";
import { BLUE_SEAT, PkContext, RED_SEAT, usePk } from "./usePk";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useRoomSession, type RoomMode, type RoomSession } from "./useRoomSession";
import { VoiceRoom } from "./VoiceRoom";
import { isCoupleRoom } from "./CoupleRoom";
import { WatchTogetherRoom } from "./WatchTogetherRoom";
import { nameFace, nameTone } from "@/lib/app/fonts";
import { RoomRedPacket } from "@/components/redpacket/RedPacket";
import { RoomTreasureButton } from "./RoomTreasure";

/**
 * Keeps the room you joined mounted for as long as you're in it.
 * Minimising slides the room away but its seats, chat and YouTube player keep
 * running, and a mini player floats above the tabs so you can browse the app.
 */
export function ActiveRoomHost() {
  const { activeRoomId, roomById } = useApp();
  const room = activeRoomId ? roomById(activeRoomId) : undefined;
  if (!room) return null;
  return <ActiveRoom key={room.id} room={room} />;
}

function ActiveRoom({ room }: { room: Room }) {
  const { roomOpen } = useApp();
  const rawS = useRoomSession(room);
  // The auction keeps its clock and simulated bidders running in the background too
  const auction = useAuction(rawS);
  // PK battles keep scoring while the room is minimised, like the auction
  const pk = usePk(rawS);

  // A 1v1 fighter (red or blue seat) tries to leave or move while the PK is live: confirm first, since it forfeits
  // the battle to the other side. Wrapping takeSeat/leaveSeat here covers every "move" or "leave" button in the room.
  const [pkConfirm, setPkConfirm] = useState<null | { message: string; run: () => void }>(null);
  const onPkSeat = pk.pk?.phase === "live" && pk.pk.mode === "1v1" && (rawS.mySeat === RED_SEAT || rawS.mySeat === BLUE_SEAT);
  const takeSeat = useCallback(
    (index: number) => {
      if (onPkSeat && index !== rawS.mySeat) {
        setPkConfirm({ message: "You're fighting in this PK. Moving to another seat forfeits it — the other side wins. Move anyway?", run: () => rawS.takeSeat(index) });
        return;
      }
      rawS.takeSeat(index);
    },
    [onPkSeat, rawS],
  );
  const leaveSeat = useCallback(() => {
    if (onPkSeat) {
      setPkConfirm({ message: "You're fighting in this PK. Leaving your seat forfeits it — the other side wins. Leave anyway?", run: () => rawS.leaveSeat() });
      return;
    }
    rawS.leaveSeat();
  }, [onPkSeat, rawS]);
  const s = useMemo(() => ({ ...rawS, takeSeat, leaveSeat }), [rawS, takeSeat, leaveSeat]);
  const mode = s.mode;
  // Screens on top of the room (Ludo) use its mic without opening it
  const sRef = useRef(s);
  sRef.current = s;
  useEffect(() => {
    publishActiveVoice({
      roomServerId: room.server?.id,
      seated: s.seated,
      muted: s.muted,
      speakingIds: s.speakingIds,
      toggleMute: () => sRef.current.toggleMute(),
      sitToTalk: () => {
        const cur = sRef.current;
        if (cur.seated) return true;
        const free = cur.seats.findIndex((id, i) => i > 0 && !id && !cur.closedSeats.includes(i));
        if (free < 0) return false;
        cur.takeSeat(free);
        return true;
      },
    });
  }, [room.server?.id, s.seated, s.muted, s.speakingIds]);
  useEffect(() => () => publishActiveVoice(null), []);

  return (
    <DarkZone.Provider value={true}>
      <motion.section
        className="dk absolute inset-0 z-[45] bg-ink"
        initial={{ y: "100%" }}
        animate={{ y: roomOpen ? 0 : "100%" }}
        transition={{ type: "spring", stiffness: 340, damping: 38 }}
        style={{ pointerEvents: roomOpen ? "auto" : "none" }}
        inert={!roomOpen}
        aria-label={room.name}
      >
        <PkContext.Provider value={pk}>{mode === "youtube" && !isCoupleRoom(s) ? <WatchTogetherRoom s={s} /> : mode === "kharidari" ? <KharidariRoom s={s} a={auction} /> : <VoiceRoom s={s} />}</PkContext.Provider>
        <RoomRedPacket s={s} />
        <RoomTreasureButton s={s} />
        <RoomGamePill roomId={room.server?.id} inRoom={roomOpen} />
        <RoomOverlays s={s} />
        <EntryEffect s={s} />
      </motion.section>
      {/* Outside the room screen so it shows even while the room is minimised */}
      <SeatInvitePrompt s={s} />
      <AnimatePresence>{!roomOpen ? <MiniRoom s={s} mode={mode} a={auction} /> : null}</AnimatePresence>

      {/* A PK fighter tries to leave or move seats while the battle is live: confirm, since it forfeits */}
      <Modal open={pkConfirm !== null} onClose={() => setPkConfirm(null)} title="Leave the PK?" className="max-w-[320px] text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-coral/15 text-coral">
          <AlertTriangle className="h-6 w-6" aria-hidden />
        </span>
        <p className="mt-3 text-[13px] leading-relaxed text-cream/80">{pkConfirm?.message}</p>
        <button
          type="button"
          onClick={() => {
            pkConfirm?.run();
            setPkConfirm(null);
          }}
          className="mt-4 h-11 w-full rounded-full bg-coral font-display text-[14px] font-extrabold text-white"
        >
          Yes, forfeit and leave
        </button>
        <button type="button" onClick={() => setPkConfirm(null)} className="mt-2 h-10 w-full rounded-full text-[13px] font-semibold text-cream/60">
          Stay and keep fighting
        </button>
      </Modal>
    </DarkZone.Provider>
  );
}

/**
 * Entry banners (SVGA) with the person's name, each played once.
 * Rooms on the backend announce you and everyone who joins after you, with
 * the entry animation from each person's own participants record (see
 * useEntryQueue). Other rooms play yours from the Bag, once, as before.
 * Banners play one at a time.
 */
function EntryEffect({ s }: { s: RoomSession }) {
  const mine = useMarket().effectsFor(ME_ID).entry;
  const live = useEntryQueue(s, ME_ID);
  const [local, setLocal] = useState<EntryItem[]>(() => (!s.participants && mine ? [{ key: "me", personId: ME_ID, set: mine }] : []));
  const item = s.participants ? live.queue[0] : local[0];
  const done = s.participants ? live.done : () => setLocal([]);
  return item ? <EntryBanner key={item.key} item={item} onDone={done} /> : null;
}

/**
 * One entry banner: it slides in from the right and sits on the right, just below the last row of seats.
 * A file that can't be loaded is skipped.
 */
function EntryBanner({ item, onDone }: { item: EntryItem; onDone: () => void }) {
  const { profile, vip } = useApp();
  const person = usePeople();
  const [show, setShow] = useState(false);
  const [top, setTop] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const src = item.set;
  const me = item.personId === ME_ID;
  const p = me ? null : person(item.personId);
  // Wait until the banner file is loaded and the seats have settled, place it once, then slide it in.
  // (Showing it earlier made the art pop in late and the banner jump when the seats moved.)
  useEffect(() => {
    let cancelled = false;
    Promise.all([preloadSvga(src.entry), new Promise((r) => window.setTimeout(r, 600))])
      .then(() => {
        const room = box.current?.parentElement;
        if (cancelled || !room) return;
        const seats = Array.from(room.querySelectorAll("[data-seat]"));
        const roomTop = room.getBoundingClientRect().top;
        setTop(seats.length ? Math.max(...seats.map((el) => el.getBoundingClientRect().bottom)) - roomTop - 8 : room.clientHeight * 0.46);
        setShow(true);
      })
      .catch(() => !cancelled && doneRef.current());
    return () => {
      cancelled = true;
    };
  }, [src.entry]);
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setShow(false), 4800);
    return () => window.clearTimeout(t);
  }, [show]);
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden={!show}>
      <AnimatePresence onExitComplete={() => doneRef.current()}>
        {show ? (
          <motion.div
            className="absolute right-2 w-[60%] max-w-[240px]"
            style={{ top }}
            initial={{ x: "110%" }}
            animate={{ x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 28 }}
            role="status"
          >
            <VipEntryBanner
              set={src}
              fill={{ photo: me ? profile.photo : p!.photo, name: me ? profile.name : p!.name }}
              avatar={<PersonAvatar person={me ? { id: ME_ID, look: profile.look, photo: profile.photo, frame: "none" } : { ...p!, frame: "none" }} size={64} className="!h-full !w-full" />}
            >
              <span className={me ? nameTone(vip.level, "text-[#ffe08a]", "room") : "text-[#ffe08a]"}><NameText text={me ? profile.name : p!.name} /></span> entered
            </VipEntryBanner>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Floating "now in room" bar shown while the room runs in the background. */
function MiniRoom({ s, mode, a }: { s: RoomSession; mode: RoomMode; a: Auction }) {
  const { expandRoom, leaveRoom } = useApp();
  const person = usePeople();
  const talking = s.speakingIds.filter((id) => id !== ME_ID);
  const status =
    mode === "youtube" && s.video
      ? `Playing: ${s.video.title}`
      : mode === "kharidari" && a.phase === "bidding"
        ? `Kharidari · ${a.secondsLeft}s left${a.top ? ` · top ${a.top.total.toLocaleString("en-IN")}` : ""}`
      : talking.length
        ? `${talking.map((id) => person(id).name).slice(0, 2).join(" & ")} ${talking.length > 1 ? "are" : "is"} talking`
        : `${s.seatedIds.length} on mic`;

  return (
    <motion.div
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 30, opacity: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      className="dk absolute inset-x-2.5 bottom-[calc(70px+var(--sb))] z-[35] flex items-center gap-2.5 rounded-2xl bg-surface-2/95 in-data-[theme=light]:bg-[#121214]/95 in-data-[theme=light]:ring-gold/30 p-1.5 pr-2 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.8)] ring-1 ring-line-strong backdrop-blur-xl"
    >
      <button type="button" onClick={expandRoom} className="flex min-w-0 flex-1 items-center gap-2.5 text-left" aria-label={`Back to ${s.room.name}`}>
        <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl">
          <RoomCover room={s.room} />
          <span className="absolute inset-0 grid place-items-center bg-black/35">
            {mode === "youtube" ? (
              <MonitorPlay className="h-4 w-4 text-white" aria-hidden />
            ) : mode === "kharidari" ? (
              <Gavel className="h-4 w-4 text-white" aria-hidden />
            ) : (
              <span className="flex h-4 items-end gap-[2px]" aria-hidden>
                {[0, 0.15, 0.3, 0.45].map((d) => (
                  <span key={d} className="block h-4 w-[3px] origin-bottom animate-eq rounded-full bg-speak" style={{ animationDelay: `${d}s` }} />
                ))}
              </span>
            )}
          </span>
        </span>
        <span className="min-w-0">
          <span className={`block truncate text-[13.5px] font-bold ${s.room.vip ? "gold-shine pr-1" : "text-cream"}`} style={nameFace(s.settings.nameFont)}>{s.room.name}</span>
          <span className="block truncate text-[11px] text-speak">{status}</span>
        </span>
      </button>
      <span className="flex -space-x-2">
        {talking.slice(0, 2).map((id) => (
          <PersonAvatar key={id} person={{ ...person(id), frame: "none" }} size={24} className="rounded-full ring-2 ring-surface-2" />
        ))}
      </span>
      {s.seated ? (
        <button type="button" onClick={s.toggleMute} className={`grid h-9 w-9 place-items-center rounded-full ${s.muted ? "bg-cream/10 text-muted" : "bg-coral text-white"}`} aria-label={s.muted ? "Unmute microphone" : "Mute microphone"}>
          {s.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
      ) : null}
      <button type="button" onClick={leaveRoom} className="grid h-9 w-9 place-items-center rounded-full bg-cream/10 text-cream" aria-label="Leave room">
        <X className="h-4 w-4" />
      </button>
    </motion.div>
  );
}
