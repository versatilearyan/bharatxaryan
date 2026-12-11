"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Crown, Gavel, Mic, MicOff, Plus, Volume2, VolumeX } from "lucide-react";
import { GiftArt } from "@/components/art/GiftArt";
import { GiftPanel } from "@/components/gifts/LazyGiftPanel";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Coin, IconButton } from "@/components/ui/kit";
import { usePeople } from "@/lib/app/people";
import { ME_ID, useApp } from "@/lib/app/store";
import { GIFTS_LIVE, GIFTS_SOON_TEXT, giftById } from "@/lib/app/data";
import { DECLARATIONS, DECLARATION_MAX, ORDINARY_OFFERS, TOKENS, choosableRelationships, relationshipById, tokenById, tokenFor, type RelationshipId } from "@/lib/app/tags";
import { RelationIcon } from "@/components/art/RelationIcon";
import type { GiftId } from "@/lib/app/types";
import { ChatInput, EmojiButton, EmojiSheet, GiftButton, InviteSheet, RoomChat, RoomMenuSheet, RoomTopBar, Seat } from "./RoomParts";
import { useTagTitle } from "./TagParts";
import { START_GIFTS, type Auction, type AuctionMode } from "./useAuction";
import type { RoomSession } from "./useRoomSession";
import { AdvanceStage, ChestDialog, emptyAdvance, type AdvanceState } from "./AdvanceStage";
import { playGavel, playSoldFanfare, playTick } from "./auctionSound";

/**
 * Kharidari (auction) mode. Someone sits on the auction seat in the middle of the
 * stage and declares the tag they want; the owner or an admin picks Ordinary bidding
 * or BFF and a starting price gift, and the room bids with gifts. In BFF the winner
 * gets a tag.
 */
export function KharidariRoom({ s, a }: { s: RoomSession; a: Auction }) {
  const { leaveRoom, coins, tagBetween, toast } = useApp();
  const person = usePeople();
  const tagTitle = useTagTitle();
  const [sheet, setSheet] = useState<null | "gift" | "bid-gift" | "emoji" | "menu" | "invite" | "seat-item" | "seat-remove" | "setup" | "declare">(null);
  const [draft, setDraft] = useState("");
  /** The round (by its end time) you joined: only joined bidders see the bid card */
  const [joinedRound, setJoinedRound] = useState(false);
  /** Deal was tapped and the end request is on its way: ignore more taps */
  const [dealing, setDealing] = useState(false);
  /** Which game the stage shows: the auction, or Relationship Advancement (two seats, intimacy chests) */
  const [game, setGame] = useState<"bidding" | "advance">("bidding");
  const [adv, setAdv] = useState<AdvanceState>(emptyAdvance);
  const [chest, setChest] = useState<number | null>(null);
  const [lastPhase, setLastPhase] = useState(a.phase);
  /** "X takes the lead" when the top bidder changes */
  const [lead, setLead] = useState<null | { id: string; total: number; n: number }>(null);
  const lastTop = useRef<string | null>(null);
  useEffect(() => {
    if (a.phase !== "bidding") {
      lastTop.current = null;
      return;
    }
    const top = a.top;
    if (!top || top.id === lastTop.current) return;
    lastTop.current = top.id;
    setLead((x) => ({ id: top.id, total: top.total, n: (x?.n ?? 0) + 1 }));
    const t = window.setTimeout(() => setLead(null), 2600);
    return () => window.clearTimeout(t);
  }, [a.phase, a.top]);
  // A soft tick each second of the last five
  useEffect(() => {
    if (a.phase === "bidding" && a.secondsLeft > 0 && a.secondsLeft <= 5 && s.speakerOn) playTick(a.secondsLeft <= 2);
  }, [a.phase, a.secondsLeft, s.speakerOn]);
  if (lastPhase !== a.phase) {
    // A new phase: forget this round's join and any pending Deal tap
    setLastPhase(a.phase);
    // A round that starts (here or from another admin) always shows the auction
    if (a.phase === "bidding") setGame("bidding");
    if (a.phase !== "bidding") {
      setJoinedRound(false);
      // The round is over: a bid sheet left open would send plain gifts
      setSheet((x) => (x === "bid-gift" ? null : x));
    }
    setDealing(false);
  }
  const close = () => setSheet(null);
  const item = a.itemId ? person(a.itemId) : null;
  const owner = person(s.room.hostId);
  const bidding = a.phase === "bidding";
  const iAmItem = a.itemId === ME_ID;
  // On the auction seat or a Relationship Advancement partner seat you can use the mic
  const onGameSeat = iAmItem || (game === "advance" && adv.pair.includes(ME_ID));
  const { setStageSeat } = s;
  useEffect(() => {
    setStageSeat(onGameSeat);
  }, [onGameSeat, setStageSeat]);
  useEffect(() => () => setStageSeat(false), [setStageSeat]);
  const rel = relationshipById(a.relation);
  const startGift = a.startGift ? giftById(a.startGift) : null;
  const wonTag = a.phase === "sold" && a.winner && a.itemId && a.tagResult && a.tagResult.kind !== "full" && a.tagResult.kind !== "taken" ? tagBetween(a.winner.id, a.itemId) : null;
  const toLead = Math.max(a.startPrice, (a.top && a.top.id !== ME_ID ? a.top.total + 1 : 0)) - a.myTotal;
    // Eight numbered seats in pairs (a ninth only shows if someone is sitting on it)
  const joinedBid = joinedRound || a.myTotal > 0;
  /** Someone has gifted at least the starting price */
  const dealReached = Boolean(a.top && a.startPrice > 0 && a.top.total >= a.startPrice);
  const seatIdx = s.seats.map((_, i) => i).filter((i) => i > 0 && (i <= 8 || s.seats[i]));
  /** The last 10 seconds of a round: the timer turns red and the auctioneer calls it */
  const finalCall = bidding && a.secondsLeft > 0 && a.secondsLeft <= 10;
  const switchGame = (g: "bidding" | "advance") => {
    if (g === game) return;
    if (!s.canModerate) return;
    if (bidding) {
      toast("Finish the bidding round first");
      return;
    }
    setGame(g);
    s.addSystem(`${s.room.hostId === ME_ID ? "Owner" : "Admin"} switched the game to ${g === "advance" ? "relationship advancement" : "relationship bidding"} mode`);
  };
  const statusLine = game === "advance"
    ? s.canModerate
      ? "You can choose to switch the room mode"
      : "Relationship Advancement: gifts between the pair open chests"
    : bidding
    ? finalCall
      ? a.secondsLeft <= 3
        ? "Going twice… last chance!"
        : a.secondsLeft <= 6
          ? "Going once…"
          : "Last 10 seconds! Bid now"
      : "The bidding is on! Biggest gift volume wins"
    : a.phase === "sold"
      ? a.winner
        ? "The relationship is in progress…"
        : "No bids this time"
      : !item
        ? "Waiting for someone on the auction seat"
        : !startGift
          ? "Wait for the guest's bidding setting"
          : "The bidding is about to begin…";

  const onAuctionSeat = () => {
    if (iAmItem) {
      if (bidding) s.openCard(ME_ID);
      else setSheet("declare");
      return;
    }
    if (a.itemId) {
      // The owner or an admin can take someone off the seat (while bidding is closed)
      if (s.canModerate && a.phase === "idle") setSheet("seat-remove");
      else s.openCard(a.itemId);
      return;
    }
    if (a.phase !== "idle") return;
    if (s.canModerate) setSheet("seat-item");
    else a.sitOnAuction(ME_ID);
  };

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#140a28]">
      <AuctionBackdrop />

      <RoomTopBar s={s} onMenu={() => setSheet("menu")} onLeave={leaveRoom} />

      {/* Owner, status line and the round's state */}
      <div className="relative z-10 flex shrink-0 items-center gap-2 px-3">
        <Seat s={s} index={0} size={38} />
        <div className="min-w-0 flex-1 self-start pt-0.5">
          <p className="truncate text-[11.5px] font-semibold text-cream/80">{statusLine}</p>
          {/* Game tabs: the owner or an admin switches; everyone sees which is on */}
          <div className="mt-1 flex gap-1.5" role="tablist" aria-label="Room game">
            <button
              type="button"
              role="tab"
              aria-selected={game === "bidding"}
              onClick={() => switchGame("bidding")}
              className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${game === "bidding" ? `bg-[#7b5cff] text-white ${bidding ? "shadow-[0_0_12px_rgb(123_92_255/0.8)]" : ""}` : "bg-white/10 text-cream/70"}`}
            >
              <Gavel className="-mt-0.5 mr-0.5 inline h-3 w-3" aria-hidden />
              {bidding ? `Bidding · ${a.secondsLeft}s` : a.phase === "sold" ? "Sold" : "Bidding"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={game === "advance"}
              onClick={() => switchGame("advance")}
              className={`min-w-0 truncate rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${game === "advance" ? "bg-[#7b5cff] text-white" : "bg-white/10 text-cream/70"}`}
            >
              Relationship Advancement
            </button>
          </div>
        </div>
        <TopBidders a={a} />
        <span className="sr-only">Owner {owner.name}</span>
      </div>

      {game === "advance" ? (
        <AdvanceStage s={s} st={adv} setSt={setAdv} canModerate={s.canModerate} onChest={setChest} />
      ) : (
        <>
      {/* Stage: the relationship, the person on the auction seat and the starting price */}
      <div className="relative z-10 mx-2 mt-2 shrink-0">
        <div className="pointer-events-none absolute inset-x-6 -top-2 bottom-6 rounded-[50%] opacity-70 blur-2xl" aria-hidden style={{ background: "radial-gradient(closest-side, rgb(169 139 255 / 0.55), transparent)" }} />
        <div className="relative flex items-start justify-center gap-3 pt-1">
          <StageSlot
            onClick={() => (iAmItem && !bidding ? setSheet("declare") : s.canModerate && !bidding && a.phase !== "sold" ? setSheet("setup") : undefined)}
            label={a.mode === "bff" ? rel.label : "On offer"}
            sub={a.mode === "bff" ? (a.declaration ? `“${a.declaration}”` : iAmItem ? "Tap to declare" : "No declaration") : a.offer}
          >
            {a.mode === "bff" ? <RelationIcon id={a.relation} size={40} /> : <span className="text-[26px]">🎁</span>}
          </StageSlot>
          <span className="mt-9 text-[18px] font-black text-[#c9b8ff]/70" aria-hidden>∞</span>
          <div className="relative flex flex-col items-center">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={onAuctionSeat}
              aria-label={item ? `${item.id === ME_ID ? "You are" : `${item.name} is`} on the auction seat` : "Empty auction seat"}
              className="relative grid h-[92px] w-[92px] place-items-center rounded-full p-[3px]"
              style={{ background: "conic-gradient(from 0deg, #f6d899, #a98bff, #ff7ad9, #f6d899)", boxShadow: "0 0 34px -2px rgb(169 139 255 / 0.9)" }}
            >
              <span className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-[#1a0f38]">
                {item ? <PersonAvatar person={item} size={80} speaking={s.speakingIds.includes(item.id)} /> : <Gavel className="h-8 w-8 text-[#c9b8ff]/70" />}
              </span>
              {bidding ? (
                <motion.span
                  key={finalCall ? a.secondsLeft : "t"}
                  initial={finalCall ? { scale: 1.5 } : false}
                  animate={{ scale: 1 }}
                  className={`absolute -bottom-1 rounded-full px-2 py-0.5 text-[10px] font-black text-white shadow ${finalCall ? "bg-gradient-to-r from-[#ff4d6d] to-[#ff8a3d] shadow-[0_0_14px_rgb(255_77_109/0.9)]" : "bg-gradient-to-r from-[#ff7ad9] to-[#7b5cff]"}`}
                  role="timer"
                >
                  {a.secondsLeft}s
                </motion.span>
              ) : null}
            </motion.button>
            <span className="mt-1.5 flex max-w-[110px] items-center gap-1 truncate text-[12px] font-extrabold text-cream">
              {item ? <Crown className="h-3 w-3 shrink-0 text-gold" aria-hidden /> : null}
              {item ? (item.id === ME_ID ? "You" : item.name) : "Auction seat"}
            </span>
            {/* Live lead changes, like an auctioneer calling the new top bid */}
            <AnimatePresence>
              {lead && bidding ? (
                <motion.span
                  key={lead.n}
                  initial={{ y: 8, opacity: 0, scale: 0.9 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: -8, opacity: 0 }}
                  className="absolute -top-5 z-20 flex items-center gap-1 whitespace-nowrap rounded-full bg-gradient-to-r from-[#ffd45c] to-[#ff9f3d] px-2.5 py-0.5 text-[10.5px] font-black text-[#3a2410] shadow-[0_0_12px_rgb(255_200_90/0.7)]"
                  aria-live="polite"
                >
                  👑 {lead.id === ME_ID ? "You take" : `${person(lead.id).name} takes`} the lead · <Coin className="h-3 w-3" /> {lead.total.toLocaleString("en-IN")}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </div>
          <span className="mt-9 text-[18px] font-black text-[#c9b8ff]/70" aria-hidden>∞</span>
          <StageSlot
            onClick={() => (s.canModerate && !bidding && a.phase !== "sold" ? setSheet("setup") : undefined)}
            label={bidding || a.phase === "sold" ? "Top bid" : startGift ? startGift.name : "Price"}
            sub={bidding || a.phase === "sold" ? `${(a.top?.total ?? 0).toLocaleString("en-IN")} coins` : startGift ? `${startGift.cost.toLocaleString("en-IN")} ×1` : "No price set"}
          >
            {startGift ? (
              <span className="h-10 w-10">
                <GiftArt id={startGift.id} />
              </span>
            ) : (
              <Plus className="h-6 w-6 text-cream/50" />
            )}
          </StageSlot>
        </div>

        {/* One clear action under the stage */}
        <div className="mt-2 flex justify-center gap-2">
          {s.canModerate && !bidding && a.phase !== "sold" ? (
            <>
              <StageButton onClick={() => setSheet("setup")}>Settings</StageButton>
              <StageButton gold disabled={!item || !startGift} onClick={() => a.start()}>
                Start
              </StageButton>
            </>
          ) : null}
          {/* While bidding, everyone sees Join and the deal state: Failed until a bid reaches the starting price, then Deal */}
          {bidding ? (
            <>
              {!iAmItem ? (
                <StageButton gold onClick={joinedBid ? undefined : () => setJoinedRound(true)} keepLook>
                  {joinedBid ? "Joined ✓" : "Join"}
                </StageButton>
              ) : null}
              {/* Only the owner or an admin can tap Deal: it closes the round and the top bidder wins */}
              <StageButton deal={dealReached} keepLook onClick={
                  dealReached && s.canModerate && !dealing
                    ? () => {
                        setDealing(true);
                        a.endNow();
                        // If the server never answers, let them tap again
                        window.setTimeout(() => setDealing(false), 5000);
                      }
                    : undefined
                }>
                {dealReached ? (s.canModerate ? "Deal ✋" : "Deal") : "Failed"}
              </StageButton>
              {s.canModerate && !dealReached ? <StageButton onClick={a.endNow}>End now</StageButton> : null}
            </>
          ) : null}
          {!s.canModerate && !item && a.phase === "idle" ? (
            <StageButton gold onClick={() => a.sitOnAuction(ME_ID)}>
              Join
            </StageButton>
          ) : null}
          {iAmItem && !bidding && a.phase !== "sold" ? (
            <>
              <StageButton gold onClick={() => setSheet("declare")}>
                Declare
              </StageButton>
              <StageButton onClick={a.leaveAuction}>Leave</StageButton>
            </>
          ) : null}
          {a.phase === "sold" ? <StageButton deal={Boolean(a.winner)}>{a.winner ? "Deal ✓" : "Failed"}</StageButton> : null}
        </div>
      </div>
        </>
      )}

      {/* VIP podium: the top three gift volumes this round */}
      <Podium a={a} />

      {/* Numbered seats */}
      <div className="relative z-10 mt-1 grid shrink-0 grid-cols-4 justify-items-center gap-x-1 gap-y-3 px-3 pb-3">
        {seatIdx.map((i) => (
          <Seat key={i} s={s} index={i} size={40} numbered />
        ))}
      </div>

      <RoomChat s={s} className="relative z-10 min-h-[64px] flex-1 pb-1.5" />

      {/* Bid card: bids are gifts sent to the person on the auction seat */}
      <AnimatePresence>
        {bidding && a.itemId && !iAmItem && !joinedBid ? (
          <motion.div key="join" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} className="relative z-20 mx-2 mb-1.5 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#1b1030]/95 p-2.5 shadow-[0_-10px_30px_rgb(0_0_0/0.4)] backdrop-blur">
            <div className="min-w-0 flex-1">
              <p className="font-display text-[13.5px] font-extrabold text-cream">The bidding has started</p>
              <p className="truncate text-[10.5px] text-cream/65">
                {item?.name} · {a.secondsLeft}s left{startGift ? ` · starts at ${startGift.cost.toLocaleString("en-IN")} coins` : ""}
              </p>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.93 }}
              animate={{ scale: [1, 1.06, 1] }}
              transition={{ repeat: Infinity, duration: 1.4 }}
              onClick={() => setJoinedRound(true)}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-b from-[#ffe08a] to-[#e0a73a] px-4 text-[13.5px] font-black text-[#3a2410] shadow-[0_3px_0_#a8741f]"
            >
              ✋ Join auction
            </motion.button>
          </motion.div>
        ) : null}
        {bidding && a.itemId && !iAmItem && joinedBid ? (
          <motion.div key="bid" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} className="relative z-20 mx-2 mb-1.5 rounded-2xl border border-white/10 bg-[#1b1030]/95 p-2.5 shadow-[0_-10px_30px_rgb(0_0_0/0.4)] backdrop-blur">
            <div className="flex items-center justify-between">
              <p className="font-display text-[14px] font-extrabold text-cream">{a.bids.length ? "Current Bid" : "Starting Price"}</p>
              <span className="text-[11px] text-cream/70">
                {a.top?.id === ME_ID ? <b className="text-gold">You lead 👑</b> : <>To lead <b className="text-cream">{Math.max(0, toLead).toLocaleString("en-IN")}</b></>}
              </span>
            </div>
            {a.mode === "bff" ? (
              <div className="mt-1.5 flex items-center justify-center gap-3">
                <div className="flex gap-2 text-[20px]" aria-hidden>
                  {TOKENS.map((t) => (
                    <span key={t.id} className={tokenFor(a.myTotal) === t.id && a.myTotal > 0 ? "drop-shadow-[0_0_6px_#f6d899]" : "opacity-70"}>
                      {t.emoji}
                    </span>
                  ))}
                </div>
                <p className="text-[10px] leading-tight text-cream/60">You can unlock any token if the bidding succeeds.</p>
              </div>
            ) : (
              <p className="mt-1.5 text-center text-[11px] text-cream/70">Winner gets “{a.offer}”</p>
            )}
            {!GIFTS_LIVE ? <p className="mt-1.5 text-center text-[11px] font-bold text-gold">{GIFTS_SOON_TEXT}: bidding with gifts opens soon</p> : null}
            {/* Bids go through the app's normal gift section, sent to the person on the auction seat */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setSheet("bid-gift")}
              className={`mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#3fd0ff] to-[#1a9be6] text-[14px] font-black text-white shadow-[0_3px_0_#0f6fae] ${GIFTS_LIVE ? "" : "opacity-50"}`}
            >
              🎁 {a.bids.length ? "Send gifts to bid" : "Send a gift to start bidding"}
            </motion.button>
            {startGift ? (
              <p className="mt-1 text-center text-[10px] text-cream/55">
                Starting price: {startGift.name} · <Coin className="-mt-0.5 inline h-2.5 w-2.5" /> {startGift.cost.toLocaleString("en-IN")}
              </p>
            ) : null}
            <p className="mt-1.5 flex items-center justify-between text-[10.5px] text-cream/55">
              <span>
                Your gifts <b className="text-cream">{a.myTotal.toLocaleString("en-IN")}</b>
              </span>
              <span className="flex items-center gap-1">
                <Coin className="h-3 w-3" /> {coins.toLocaleString("en-IN")}
              </span>
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <ChestDialog chest={chest} setChest={setChest} opened={adv.opened} />
      <BidPaddle a={a} />
      <Countdown a={a} />
      <SoldOverlay a={a} sound={s.speakerOn} wonTagTitle={wonTag ? tagTitle(wonTag, a.winner!.id) : null} />

      {/* Controls */}
      <div className="pb-safe relative z-10 shrink-0 border-t border-white/10 bg-[#140b29]/95 backdrop-blur">
        <div className="flex items-center gap-1.5 px-2.5 py-2">
          <IconButton label={s.speakerOn ? "Turn speaker off" : "Turn speaker on"} onClick={s.toggleSpeaker}>
            {s.speakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5 text-muted" />}
          </IconButton>
          <IconButton label={s.muted ? "Unmute microphone" : "Mute microphone"} onClick={s.toggleMute} active={s.canTalk && !s.muted}>
            {s.canTalk && !s.muted ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5 text-muted" />}
          </IconButton>
          <ChatInput s={s} value={draft} setValue={setDraft} />
          <EmojiButton onClick={() => setSheet("emoji")} />
          <GiftButton onClick={() => setSheet("gift")} />
        </div>
      </div>

      <GiftPanel open={sheet === "gift"} onClose={close} s={s} />
      <GiftPanel open={sheet === "bid-gift"} onClose={close} s={s} initialTo={a.itemId ?? undefined} />
      <EmojiSheet open={sheet === "emoji"} onClose={close} s={s} onInsert={(e) => setDraft((d) => d + e)} />
      <InviteSheet open={sheet === "invite"} onClose={close} roomName={s.room.name} roomId={s.room.server?.id} roomCode={s.room.code} />
      <RoomMenuSheet open={sheet === "menu"} onClose={close} s={s} onInvite={() => setSheet("invite")} />

      {/* Owner: pick who sits on the auction seat */}
      <BottomSheet open={sheet === "seat-item"} onClose={close} title="Auction seat">
        <ul className="px-5 pb-5">
          {/* An invite is waiting for its answer: the owner or an admin can take it back */}
          {a.invite ? (
            <li className="mb-2 flex items-center gap-3 rounded-2xl bg-white/[0.06] px-3 py-2 ring-1 ring-white/10">
              <PersonAvatar person={person(a.invite.id)} size={36} />
              <span className="min-w-0 flex-1 text-[13px] text-cream/85">
                Invited <b className="text-cream">{a.invite.id === ME_ID ? "you" : person(a.invite.id).name}</b>. Waiting for the answer…
              </span>
              <button type="button" onClick={a.cancelInvite} className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold text-cream">
                Cancel
              </button>
            </li>
          ) : null}
          {/* The owner's seat is fixed, so the owner is never offered for the auction seat */}
          {[...(s.isOwner ? [] : [ME_ID]), ...s.seatedIds.filter((id) => id !== ME_ID && id !== s.room.hostId), ...s.listenerIds].map((id) => {
            const p = person(id);
            return (
              <li key={id} className="flex items-center gap-2 py-2">
                <PersonAvatar person={p} size={40} />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-cream">{id === ME_ID ? "Me" : p.name}</span>
                {/* Ask them: they accept or refuse (yourself you just seat) */}
                {id !== ME_ID ? (
                  <button
                    type="button"
                    onClick={() => {
                      a.inviteToAuction(id);
                      close();
                    }}
                    className="rounded-full bg-gradient-to-r from-[#f6d899] to-[#c9954a] px-3 py-1 text-[12px] font-extrabold text-[#2a1a0c]"
                  >
                    Invite
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    a.sitOnAuction(id);
                    close();
                  }}
                  className="rounded-full bg-[#7b5cff] px-3 py-1 text-[12px] font-bold text-white"
                >
                  Seat
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>

      {/* Owner / admin: the person on the auction seat. Take them off, or open their card. */}
      <BottomSheet open={sheet === "seat-remove"} onClose={close} title="Auction seat">
        {item ? (
          <div className="px-5 pb-5">
            <div className="flex items-center gap-3">
              <PersonAvatar person={item} size={48} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold text-cream">{item.name}</p>
                <p className="text-[12px] text-cream/60">is on the auction seat</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                a.removeFromAuction();
                close();
              }}
              className="mt-4 h-11 w-full rounded-full bg-[#e2242f] font-display text-[14px] font-extrabold text-white"
            >
              Remove from the auction seat
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                if (a.itemId) s.openCard(a.itemId);
              }}
              className="mt-2 h-10 w-full rounded-full bg-white/10 text-[13px] font-semibold text-cream"
            >
              View profile
            </button>
          </div>
        ) : null}
      </BottomSheet>

      {/* The invited person: accept to sit on the auction seat, or refuse */}
      <BottomSheet open={Boolean(a.invite && a.invite.id === ME_ID)} onClose={a.declineInvite} title="Auction seat invite">
        <div className="px-5 pb-5 text-center">
          <p className="text-[14px] leading-relaxed text-cream/85">
            {a.invite?.byId && a.invite.byId !== ME_ID ? <b className="text-cream">{person(a.invite.byId).name}</b> : "The owner"} invited you to the auction seat.
            <span className="mt-1 block text-[12px] text-cream/60">You&apos;ll declare the tag you want, and the room bids with gifts.</span>
          </p>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={a.declineInvite} className="h-11 flex-1 rounded-full bg-white/10 text-[14px] font-bold text-cream">
              Refuse
            </button>
            <button type="button" onClick={a.acceptInvite} className="h-11 flex-1 rounded-full bg-gradient-to-r from-[#f6d899] to-[#c9954a] font-display text-[14px] font-extrabold text-[#2a1a0c]">
              Accept
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Owner and admins: Kharidari settings */}
      <KharidariSettings open={sheet === "setup"} onClose={close} a={a} />
      {/* The person on the auction seat: tag declaration */}
      <DeclarationSheet open={sheet === "declare"} onClose={close} a={a} />
    </div>
  );
}

/** The person on the auction seat picks the tag they want and writes a short declaration. */
function DeclarationSheet({ open, onClose, a }: { open: boolean; onClose: () => void; a: Auction }) {
  const [relation, setRelation] = useState<RelationshipId>(a.relation);
  const [text, setText] = useState(a.declaration);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setRelation(a.relation);
      setText(a.declaration);
    }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Tag declaration">
      <div className="px-5 pb-6">
        {a.mode === "bff" ? (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">The tag you want</p>
            <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tag">
              {choosableRelationships().map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={relation === r.id}
                  onClick={() => setRelation(r.id)}
                  className={`flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[12px] font-extrabold ${relation === r.id ? "bg-white/[0.12] text-cream" : "bg-white/[0.04] text-cream/70"}`}
                  style={relation === r.id ? { boxShadow: `inset 0 0 0 1.5px ${r.tint}` } : undefined}
                >
                  <RelationIcon id={r.id} size={34} />
                  {r.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="text-[12px] text-muted">This round is Ordinary bidding, so no tag is formed. Your declaration still shows to bidders.</p>
        )}
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Your declaration</p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, DECLARATION_MAX))}
          rows={2}
          aria-label="Your declaration"
          placeholder="Tell bidders why they should win you…"
          className="mt-2 w-full resize-none rounded-2xl bg-white/[0.06] px-3.5 py-2.5 text-[14px] text-cream placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[#a98bff]"
        />
        <p className="text-right text-[10.5px] text-muted">
          {text.length}/{DECLARATION_MAX}
        </p>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
          {DECLARATIONS.map((d) => (
            <button key={d} type="button" onClick={() => setText(d)} className="shrink-0 rounded-full bg-white/[0.06] px-3 py-1.5 text-[11.5px] text-cream/80">
              {d}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            a.declare(relation, text);
            onClose();
          }}
          className="mt-5 h-12 w-full rounded-full bg-gradient-to-r from-[#7b5cff] to-[#a98bff] text-[16px] font-extrabold text-white"
        >
          Confirm
        </button>
      </div>
    </BottomSheet>
  );
}

function StageSlot({ children, label, sub, onClick }: { children: ReactNode; label: string; sub: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-[84px] flex-col items-center pt-3 text-center" aria-label={`${label}. ${sub}`}>
      <span className="grid h-[60px] w-[60px] place-items-center rounded-2xl bg-gradient-to-b from-white/[0.14] to-white/[0.04] shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_6px_16px_rgb(0_0_0/0.35)] ring-1 ring-[#c9b8ff]/35">{children}</span>
      <span className="mt-1.5 max-w-full truncate text-[11px] font-extrabold text-cream">{label}</span>
      <span className="line-clamp-2 max-w-full text-[9.5px] leading-tight text-cream/55">{sub}</span>
    </button>
  );
}

function StageButton({ children, onClick, gold = false, deal, disabled, keepLook }: { children: ReactNode; onClick?: () => void; gold?: boolean; deal?: boolean; disabled?: boolean; keepLook?: boolean }) {
  const look =
    deal === true
      ? "bg-gradient-to-b from-[#9b7bff] to-[#6a46e8] text-white shadow-[0_0_14px_rgb(155_123_255/0.9)]"
      : deal === false
        ? "bg-gradient-to-b from-[#a98bff] to-[#7b5cff] text-white"
        : gold
          ? "bg-gradient-to-b from-[#fff1c4] to-[#e7bc72] text-[#3a2410] shadow-[0_3px_0_#a8742f]"
          : "bg-white/12 text-cream ring-1 ring-white/15";
  return (
    <motion.button type="button" whileTap={{ scale: 0.95 }} onClick={onClick} disabled={disabled || !onClick} className={`h-8 min-w-[84px] rounded-full px-4 text-[12.5px] font-extrabold ${keepLook ? "" : "disabled:opacity-45"} ${look}`}>
      {children}
    </motion.button>
  );
}

/** The top three bidders as small faces with a TOP crown, at the top right. */
function TopBidders({ a }: { a: Auction }) {
  const person = usePeople();
  return (
    <div className="flex items-center gap-1 self-start rounded-full bg-black/30 py-0.5 pl-1.5 pr-0.5" aria-label="Top bidders">
      <span className="flex items-center gap-0.5 text-[9px] font-black text-gold">
        <Crown className="h-3 w-3" aria-hidden /> TOP
      </span>
      <div className="flex -space-x-1.5">
        {[0, 1, 2].map((i) =>
          a.bids[i] ? (
            <PersonAvatar key={i} person={{ ...person(a.bids[i].id), frame: "none" }} size={22} />
          ) : (
            <span key={i} className="grid h-[22px] w-[22px] place-items-center rounded-full border border-dashed border-cream/25 bg-[#1a0f38] text-[8.5px] font-bold text-cream/40">
              {i + 1}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/** The VIP podium: second, first and third gift volumes this round, in a glowing arch. */
function Podium({ a }: { a: Auction }) {
  const person = usePeople();
  const order = [1, 0, 2];
  return (
    <div className="relative z-10 mx-3 mt-3 shrink-0">
      <div className="flex items-end justify-around rounded-[40px] px-3 pb-2 pt-4" style={{ background: "linear-gradient(180deg, rgb(123 92 255 / 0.28), rgb(40 20 80 / 0.55))", boxShadow: "inset 0 0 0 1.5px rgb(201 184 255 / 0.45), 0 0 24px -6px rgb(169 139 255 / 0.8)" }}>
        {order.map((i) => {
          const b = a.bids[i];
          const size = i === 0 ? 46 : 38;
          return (
            <div key={i} className="flex w-[30%] flex-col items-center">
              <div className="relative">
                {i === 0 ? <Crown className="absolute -top-3.5 left-1/2 h-4 w-4 -translate-x-1/2 text-gold drop-shadow" aria-hidden /> : null}
                {b ? (
                  <PersonAvatar person={{ ...person(b.id), frame: "none" }} size={size} />
                ) : (
                  <span className="grid place-items-center rounded-full border-2 border-dashed border-[#c9b8ff]/35 bg-white/[0.04]" style={{ width: size, height: size }}>
                    <Plus className="h-4 w-4 text-cream/45" />
                  </span>
                )}
              </div>
              <span className="mt-0.5 max-w-full truncate text-[10px] font-bold text-cream/85">{b ? (b.id === ME_ID ? "You" : person(b.id).name) : `No. ${i + 1}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Fixed sparkle spots, so the backdrop looks the same on every render */
const SPARKS = [
  [18, 9, 1.2], [44, 6, 0.6], [70, 8, 2.6], [92, 12, 1.9], [4, 36, 0.2],
  [12, 48, 2.4], [88, 46, 0.9], [6, 70, 1.5], [95, 66, 2.8], [24, 86, 0.4], [76, 84, 1.1], [50, 94, 2.2],
] as const;

/**
 * The auction hall behind the room: velvet curtains with a gold-trimmed valance,
 * two slow spotlights on the stage, a glowing stage floor and twinkling gold dust.
 */
function AuctionBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <style>{`
        @keyframes kh-sway-l { 0%,100% { transform: rotate(-24deg) } 50% { transform: rotate(-14deg) } }
        @keyframes kh-sway-r { 0%,100% { transform: rotate(24deg) } 50% { transform: rotate(14deg) } }
        @keyframes kh-twinkle { 0%,100% { opacity: .15; transform: scale(.6) } 50% { opacity: 1; transform: scale(1) } }
        @keyframes kh-pulse { 0%,100% { opacity: .55 } 50% { opacity: .9 } }
      `}</style>
      {/* Hall */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(130% 70% at 50% 18%, #5a2f9e 0%, #34186a 38%, #1c0e3a 70%, #120824 100%)" }} />
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{ backgroundImage: "repeating-linear-gradient(90deg, #fff 0 1px, transparent 1px 34px), repeating-linear-gradient(0deg, #fff 0 1px, transparent 1px 34px)", maskImage: "linear-gradient(180deg, transparent 0%, #000 45%, transparent 80%)" }}
      />
      {/* Spotlights */}
      <div className="absolute -left-16 -top-10 h-[460px] w-40 origin-top" style={{ animation: "kh-sway-l 7s ease-in-out infinite", background: "linear-gradient(180deg, rgb(255 230 170 / 0.45), rgb(255 210 140 / 0.08) 70%, transparent)", clipPath: "polygon(42% 0, 58% 0, 100% 100%, 0 100%)", filter: "blur(6px)" }} />
      <div className="absolute -right-16 -top-10 h-[460px] w-40 origin-top" style={{ animation: "kh-sway-r 8s ease-in-out infinite", background: "linear-gradient(180deg, rgb(200 170 255 / 0.5), rgb(170 130 255 / 0.08) 70%, transparent)", clipPath: "polygon(42% 0, 58% 0, 100% 100%, 0 100%)", filter: "blur(6px)" }} />
      {/* Stage floor glow under the auction seat */}
      <div className="absolute left-1/2 top-[300px] h-24 w-[115%] -translate-x-1/2 rounded-[50%]" style={{ animation: "kh-pulse 4s ease-in-out infinite", background: "radial-gradient(closest-side, rgb(255 214 140 / 0.35), rgb(169 139 255 / 0.18) 55%, transparent)" }} />
      {/* Curtains */}
      <svg className="absolute left-0 top-0 h-[360px] w-[78px]" viewBox="0 0 78 360" preserveAspectRatio="none">
        <defs>
          <linearGradient id="kh-cur-l" x1="0" x2="1">
            <stop offset="0" stopColor="#3b0d3f" />
            <stop offset=".25" stopColor="#7a1d6e" />
            <stop offset=".45" stopColor="#4a0f48" />
            <stop offset=".7" stopColor="#8a2a7c" />
            <stop offset="1" stopColor="#3b0d3f" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 0H78C66 90 52 170 46 250C42 300 30 340 0 360Z" fill="url(#kh-cur-l)" opacity=".85" />
        <path d="M46 250C42 300 30 340 0 360" stroke="#f2c76b" strokeOpacity=".55" strokeWidth="1.5" fill="none" />
      </svg>
      <svg className="absolute right-0 top-0 h-[360px] w-[78px] -scale-x-100" viewBox="0 0 78 360" preserveAspectRatio="none">
        <path d="M0 0H78C66 90 52 170 46 250C42 300 30 340 0 360Z" fill="url(#kh-cur-l)" opacity=".85" />
        <path d="M46 250C42 300 30 340 0 360" stroke="#f2c76b" strokeOpacity=".55" strokeWidth="1.5" fill="none" />
      </svg>
      {/* Valance with gold scallops */}
      <svg className="absolute inset-x-0 top-0 h-[26px] w-full" viewBox="0 0 400 26" preserveAspectRatio="none">
        <path d="M0 0H400V12C390 22 377 22 367 12C357 22 343 22 333 12C323 22 310 22 300 12C290 22 277 22 267 12C257 22 243 22 233 12C223 22 210 22 200 12C190 22 177 22 167 12C157 22 143 22 133 12C123 22 110 22 100 12C90 22 77 22 67 12C57 22 43 22 33 12C23 22 10 22 0 12Z" fill="#5c1656" opacity=".75" />
        <path d="M0 12C10 22 23 22 33 12C43 22 57 22 67 12C77 22 90 22 100 12C110 22 123 22 133 12C143 22 157 22 167 12C177 22 190 22 200 12C210 22 223 22 233 12C243 22 257 22 267 12C277 22 290 22 300 12C310 22 323 22 333 12C343 22 357 22 367 12C377 22 390 22 400 12" stroke="#f2c76b" strokeOpacity=".7" strokeWidth="1.4" fill="none" />
      </svg>
      {/* Gold dust */}
      {SPARKS.map(([x, y, d], i) => (
        <span
          key={i}
          className="absolute h-1.5 w-1.5 rounded-full bg-[#ffe7a8]"
          style={{ left: `${x}%`, top: `${y}%`, boxShadow: "0 0 8px 2px rgb(255 214 120 / 0.7)", animation: `kh-twinkle ${2.6 + (i % 4) * 0.5}s ease-in-out ${d}s infinite` }}
        />
      ))}
      {/* Bottom fade so the chat and bid card stay readable */}
      <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: "linear-gradient(180deg, transparent, #120824 85%)" }} />
    </div>
  );
}

/** The gavel's swing: 1.6 s, hitting the block at these points */
const SWING = 1.2;
const GAVEL_TIMES = [0, 0.5, 0.64, 0.76, 1];
const GAVEL_HITS = [0.64 * SWING];

/**
 * The deal moment: a gold sound block lands on the stage, the gavel winds up and comes
 * down once with motion blur, a gold ring and sparks, shakes the screen and stamps SOLD.
 */
function GavelStrike() {
  // Hit times as fractions of the swing, and in seconds
  const times = GAVEL_TIMES;
  // 0 deg is the artwork's own pose, head resting on the block; positive lifts the head
  const angles = [38, 55, -4, 3, 0];
  const hits = GAVEL_HITS;
  const last = hits[hits.length - 1];
  const sparks = Array.from({ length: 18 }, (_, i) => {
    const ang = (-160 + (i * 140) / 17) * (Math.PI / 180);
    const dist = 90 + (i % 4) * 22;
    return { x: Math.cos(ang) * dist, y: Math.sin(ang) * dist * 0.75, s: 4 + (i % 3) * 2 };
  });
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, x: [0, 0, -7, 6, -4, 2, 0] }}
      exit={{ opacity: 0, scale: 1.05 }}
      transition={{ opacity: { duration: 0.2 }, x: { delay: last, duration: 0.35, times: [0, 0.01, 0.2, 0.4, 0.6, 0.8, 1] } }}
      className="pointer-events-none absolute inset-0 z-50 grid place-items-center overflow-hidden"
      style={{ background: "radial-gradient(circle at 50% 55%, rgb(60 24 120 / 0.75), rgb(10 4 24 / 0.92) 70%)" }}
      aria-hidden
    >
      {/* Light rays behind the block, bursting on the last hit */}
      <motion.div
        className="absolute left-1/2 top-[58%] h-[700px] w-[700px] -translate-x-1/2 -translate-y-1/2"
        style={{ background: "repeating-conic-gradient(from 0deg, rgb(255 214 120 / 0.16) 0deg 6deg, transparent 6deg 18deg)", maskImage: "radial-gradient(closest-side, #000 20%, transparent 75%)" }}
        initial={{ opacity: 0.25, rotate: 0, scale: 0.8 }}
        animate={{ opacity: [0.25, 0.25, 1], rotate: 40, scale: [0.8, 0.8, 1.15] }}
        transition={{ duration: SWING + 0.4, times: [0, last / (SWING + 0.4), 1], ease: "easeOut" }}
      />
      <div className="relative h-[330px] w-[330px]">
        {/* The crown gavel set, laid out as in the artwork (320 x 267): block, impact marks, gavel */}
        <div className="absolute left-[5px] top-[56px] h-[267px] w-[320px]">
          <motion.img
            src="/art/auction/gavel-block.webp"
            alt=""
            className="absolute left-[17px] top-[187px] h-[72px] w-[169px] select-none drop-shadow-[0_16px_22px_rgb(0_0_0/0.6)]"
            draggable={false}
            initial={{ y: -300, scale: 0.8 }}
            animate={{ y: [-300, 0, 0, 5, 0], scale: [0.8, 1, 1, 0.97, 1] }}
            transition={{ duration: SWING, times: [0, 0.3, 0.63, 0.67, 0.75], ease: "easeOut" }}
          />
          {/* Gold rings, sparks and flash at the point of impact */}
          {hits.map((d, i) => (
            <motion.span
              key={`r${i}`}
              className="absolute left-[110px] top-[192px] h-12 w-40 -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-[3px] border-[#ffe28a] shadow-[0_0_18px_#ffd45c]"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: [0.3, 2.6], opacity: [0, 1, 0] }}
              transition={{ delay: d, duration: 0.7, ease: "easeOut" }}
            />
          ))}
          <motion.span
            className="absolute left-[110px] top-[186px] h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: "radial-gradient(closest-side, rgb(255 246 210 / 1), rgb(255 214 120 / 0.5) 45%, transparent)" }}
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: [0, 1, 0], scale: [0.3, 2] }}
            transition={{ delay: last, duration: 0.55 }}
          />
          {sparks.map((p, i) => (
            <motion.span
              key={`s${i}`}
              className="absolute left-[110px] top-[186px] rounded-full bg-[#fff1b8]"
              style={{ width: p.s, height: p.s, boxShadow: "0 0 10px 3px rgb(255 200 90 / 0.9)" }}
              initial={{ x: 0, y: 0, opacity: 0 }}
              animate={{ x: [0, p.x], y: [0, p.y, p.y + 40], opacity: [0, 1, 0] }}
              transition={{ delay: last, duration: 0.9, ease: "easeOut" }}
            />
          ))}
          {/* The artwork's own impact marks pop on the hit */}
          <motion.img
            src="/art/auction/gavel-hit.webp"
            alt=""
            className="absolute left-[25px] top-[131px] h-[58px] w-[163px] select-none"
            draggable={false}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [0.4, 1.15, 1], opacity: [0, 1, 1] }}
            transition={{ delay: last, duration: 0.3, ease: "easeOut" }}
          />
          {/* Motion-blur ghost, then the gavel; both pivot on the handle end */}
          {[0.06].map((lag) => (
            <motion.img
              key={lag}
              src="/art/auction/gavel.webp"
              alt=""
              className="absolute left-[55px] top-[8px] h-[216px] w-[259px] select-none opacity-25 blur-[3px]"
              draggable={false}
              style={{ transformOrigin: "92% 89%" }}
              initial={{ rotate: angles[0] }}
              animate={{ rotate: angles }}
              transition={{ duration: SWING, times, ease: "easeIn", delay: lag }}
            />
          ))}
          <motion.img
            src="/art/auction/gavel.webp"
            alt=""
            className="absolute left-[55px] top-[8px] h-[216px] w-[259px] select-none drop-shadow-[0_10px_14px_rgb(0_0_0/0.55)]"
            draggable={false}
            style={{ transformOrigin: "92% 89%" }}
            initial={{ rotate: angles[0], opacity: 0 }}
            animate={{ rotate: angles, opacity: 1 }}
            transition={{ rotate: { duration: SWING, times, ease: "easeIn" }, opacity: { duration: 0.15 } }}
          />
        </div>

        {/* SOLD stamp */}
        <motion.div className="absolute inset-x-0 top-[-72px] flex justify-center" initial={{ scale: 3, opacity: 0, rotate: -14 }} animate={{ scale: [3, 0.9, 1], opacity: [0, 1, 1], rotate: -8 }} transition={{ delay: last, duration: 0.4, ease: "easeOut" }}>
          <span
            className="rounded-2xl border-[4px] border-[#ffd45c] px-5 py-0.5 font-display text-[52px] font-black italic leading-tight tracking-wide"
            style={{ background: "linear-gradient(180deg, #fff7d1, #ffd45c 45%, #d18f1c)", WebkitBackgroundClip: "text", color: "transparent", boxShadow: "0 0 26px rgb(255 212 92 / 0.6), inset 0 0 18px rgb(255 212 92 / 0.35)", filter: "drop-shadow(0 3px 0 #6b3a05)" }}
          >
            SOLD!
          </span>
        </motion.div>
      </div>
    </motion.div>
  );
}

/**
 * Each bid raises the bidder's paddle: a hand in a purple cuff lifts a gold scalloped
 * paddle (public/art/auction/bid-paddle.webp) with the bidder's face and how many
 * starting-price gifts the bid was worth.
 */
function BidPaddle({ a }: { a: Auction }) {
  const person = usePeople();
  const [pop, setPop] = useState<null | { id: string; n: number; key: number }>(null);
  const seen = useRef<Map<string, number>>(new Map());
  const seq = useRef(0);
  useEffect(() => {
    if (a.phase !== "bidding") {
      seen.current = new Map();
      return;
    }
    // The bidder whose total went up the most since the last update
    let best: { id: string; delta: number } | null = null;
    for (const b of a.bids) {
      const delta = b.total - (seen.current.get(b.id) ?? 0);
      if (delta > 0 && (!best || delta > best.delta)) best = { id: b.id, delta };
    }
    seen.current = new Map(a.bids.map((b) => [b.id, b.total]));
    if (!best) return;
    const unit = a.startPrice > 0 ? a.startPrice : best.delta;
    const n = Math.min(999, Math.max(1, Math.round(best.delta / unit)));
    seq.current += 1;
    setPop({ id: best.id, n, key: seq.current });
    const t = window.setTimeout(() => setPop(null), 1500);
    return () => window.clearTimeout(t);
  }, [a.phase, a.bids, a.startPrice]);
  const who = pop ? person(pop.id) : null;
  return (
    <AnimatePresence>
      {pop && who ? (
        <motion.div
          key={pop.key}
          className="pointer-events-none absolute left-1/2 top-[262px] z-40 -ml-[80px] w-[160px]"
          // Swoops in from the bottom left, holds over the No.1 spot leaning a little, then flicks out to the right
          initial={{ x: -230, y: 240, rotate: -55, opacity: 0, filter: "blur(6px)" }}
          animate={{ x: 0, y: [240, -6, 0], rotate: [-55, 16, 8], opacity: 1, filter: "blur(0px)" }}
          exit={{ x: 260, y: -30, rotate: 40, opacity: 0, filter: "blur(5px)", transition: { duration: 0.22, ease: "easeIn" } }}
          transition={{ duration: 0.34, ease: "easeOut", times: [0, 0.75, 1] }}
          style={{ transformOrigin: "60% 90%" }}
          aria-live="polite"
        >
          <span className="sr-only">{who.name} bid +{pop.n}</span>
          {/* Sparkles */}
          {[[-8, 20], [140, 34], [-14, 92], [150, 104], [70, -14]].map(([x, y], i) => (
            <motion.span
              key={i}
              className="absolute text-[14px] text-[#fff3c4]"
              style={{ left: x, top: y, textShadow: "0 0 8px #ffd45c" }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.3, 0.8], opacity: [0, 1, 0] }}
              transition={{ delay: 0.25 + i * 0.08, duration: 0.9 }}
              aria-hidden
            >
              ✦
            </motion.span>
          ))}
          <div className="relative h-[307px] w-[160px] drop-shadow-[0_0_18px_rgb(255_214_92/0.6)]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a small static PNG-like overlay, no layout shift */}
            <img src="/art/auction/bid-paddle.webp" alt="" width={160} height={307} className="h-full w-full select-none" draggable={false} />
            {/* Bid count and the bidder's face on the paddle */}
            <div className="absolute left-[18px] top-[16px] flex h-[110px] w-[110px] flex-col items-center justify-center gap-1">
              <motion.span
                className="font-display text-[26px] font-black leading-none text-[#7a4a0c]"
                style={{ textShadow: "0 1px 0 #fff6cf" }}
                initial={{ scale: 0.4 }}
                animate={{ scale: [0.4, 1.3, 1] }}
                transition={{ delay: 0.3, duration: 0.4 }}
              >
                +{pop.n}
              </motion.span>
              <span className="rounded-full p-[2px] shadow" style={{ background: "linear-gradient(135deg,#fff3c4,#c98a1e)" }}>
                <PersonAvatar person={{ ...who, frame: "none" }} size={44} />
              </span>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** A big 3, 2, 1 when the bidding opens. */
function Countdown({ a }: { a: Auction }) {
  const [n, setN] = useState(0);
  const was = useRef(a.phase);
  useEffect(() => {
    const started = was.current !== "bidding" && a.phase === "bidding";
    was.current = a.phase;
    if (!started) return;
    setN(3);
    const t = [window.setTimeout(() => setN(2), 700), window.setTimeout(() => setN(1), 1400), window.setTimeout(() => setN(0), 2100)];
    return () => t.forEach(window.clearTimeout);
  }, [a.phase]);
  return (
    <AnimatePresence>
      {n > 0 ? (
        <motion.div key={n} initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 1.6, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 18 }} className="pointer-events-none absolute inset-x-0 top-[120px] z-40 grid place-items-center" aria-live="polite">
          <span
            className="grid h-28 w-28 place-items-center font-display text-[64px] font-black text-[#7a4a10]"
            style={{ clipPath: "polygon(50% 0,61% 9%,75% 6%,80% 20%,94% 25%,91% 39%,100% 50%,91% 61%,94% 75%,80% 80%,75% 94%,61% 91%,50% 100%,39% 91%,25% 94%,20% 80%,6% 75%,9% 61%,0 50%,9% 39%,6% 25%,20% 20%,25% 6%,39% 9%)", background: "radial-gradient(circle at 40% 35%, #fff6cf, #f6cf63 55%, #c98a1e)" }}
          >
            {n}
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** "Item Sold": both faces, the relationship, the winning bid and the token, over the whole room for a few seconds. */
function SoldOverlay({ a, wonTagTitle, sound = true }: { a: Auction; wonTagTitle: string | null; sound?: boolean }) {
  const person = usePeople();
  const reduceMotion = useReducedMotion();
  /** What was sold, kept for the whole animation even if the room moves on to the next round */
  const [snap, setSnap] = useState<null | { itemId: string; winner: NonNullable<Auction["winner"]>; relation: Auction["relation"]; mode: Auction["mode"]; offer: string; tagResult: Auction["tagResult"] }>(null);
  const [show, setShow] = useState(false);
  /** The gavel comes down on the gold block first, then Item Sold */
  const [strike, setStrike] = useState(false);
  // Play only for a round we watched live; the server can send "sold" and the winner in separate updates
  const sawBidding = useRef(a.phase === "bidding");
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);
  useEffect(() => {
    if (a.phase === "bidding") {
      sawBidding.current = true;
      return;
    }
    if (a.phase !== "sold" || !a.winner || !a.itemId || !sawBidding.current) {
      if (a.phase === "idle") sawBidding.current = false;
      return;
    }
    sawBidding.current = false;
    setSnap({ itemId: a.itemId, winner: a.winner, relation: a.relation, mode: a.mode, offer: a.offer, tagResult: a.tagResult });
    timers.current.forEach(window.clearTimeout);
    const strikeMs = reduceMotion ? 0 : 2100;
    if (strikeMs) {
      setStrike(true);
      // Knocks land when the gavel reaches the block (see GavelStrike's swing timing)
      if (sound) playGavel(GAVEL_HITS);
    }
    timers.current = [
      window.setTimeout(() => {
        setStrike(false);
        setShow(true);
        if (sound) playSoldFanfare();
      }, strikeMs),
      window.setTimeout(() => setShow(false), strikeMs + 6000),
    ];
  }, [a.phase, a.winner, a.itemId, a.relation, a.mode, a.offer, a.tagResult, sound, reduceMotion]);
  // The tag result can arrive a moment after the winner
  useEffect(() => {
    if (a.phase === "sold" && a.tagResult) setSnap((x) => (x && !x.tagResult ? { ...x, tagResult: a.tagResult } : x));
  }, [a.phase, a.tagResult]);
  const w = snap ? person(snap.winner.id) : null;
  const it = snap ? person(snap.itemId) : null;
  const rel = relationshipById(snap?.relation ?? a.relation);
  const token = snap?.tagResult ? tokenById(snap.tagResult.token) : null;
  const confetti = ["#ffd36e", "#ff7ad9", "#7fd6ff", "#c9b8ff", "#6fe0a6", "#fff3c4"];
  const soldAt = new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const gold = "linear-gradient(180deg, #fff7d1 0%, #ffd45c 40%, #e09a22 70%, #fff0b0 100%)";
  return (
    <AnimatePresence>
      {strike ? <GavelStrike key="strike" /> : null}
      {show && w && it ? (
        <motion.button
          key="sold"
          type="button"
          onClick={() => setShow(false)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04 }}
          className="absolute inset-0 z-50 flex flex-col items-center justify-center overflow-hidden px-6 text-center"
          style={{ background: "radial-gradient(120% 80% at 50% 38%, #b45cff 0%, #6d2fd6 32%, #34127a 62%, #12052e 100%)" }}
          aria-label="Item sold. Tap to close"
        >
          <style>{`
            @keyframes ks-shine { 0% { transform: translateX(-120%) skewX(-20deg) } 60%,100% { transform: translateX(260%) skewX(-20deg) } }
            @keyframes ks-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-14px) } }
          `}</style>
          {/* Gold ray burst */}
          <motion.div
            className="absolute left-1/2 top-[40%] h-[900px] w-[900px] -translate-x-1/2 -translate-y-1/2"
            style={{ background: "repeating-conic-gradient(from 0deg, rgb(255 222 140 / 0.16) 0deg 7deg, transparent 7deg 18deg)", maskImage: "radial-gradient(closest-side, #000 15%, transparent 70%)" }}
            animate={{ rotate: 360 }}
            transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
            aria-hidden
          />
          {/* Bokeh */}
          {[[12, 18, 70], [82, 14, 90], [8, 70, 60], [88, 64, 80], [50, 88, 110]].map(([x, y, s], i) => (
            <span key={`b${i}`} className="absolute rounded-full" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, background: "radial-gradient(circle, rgb(255 200 255 / 0.35), transparent 70%)", animation: `ks-float ${4 + i}s ease-in-out infinite` }} aria-hidden />
          ))}
          {/* Confetti: strips and circles that sway as they fall */}
          {Array.from({ length: 34 }, (_, i) => (
            <motion.span
              key={i}
              className={`absolute top-0 ${i % 3 === 0 ? "h-2 w-2 rounded-full" : "h-3 w-1.5 rounded-sm"}`}
              style={{ left: `${(i * 29 + 7) % 100}%`, background: confetti[i % confetti.length] }}
              initial={{ y: -30, x: 0, rotate: 0 }}
              animate={{ y: 920, x: [0, i % 2 ? 18 : -18, 0], rotate: 720 }}
              transition={{ duration: 3 + (i % 5) * 0.45, delay: (i % 9) * 0.12, repeat: Infinity, ease: "linear" }}
              aria-hidden
            />
          ))}

          {/* Title on a ribbon */}
          <motion.div className="relative" initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 15 }}>
            <svg viewBox="0 0 320 70" className="absolute left-1/2 top-1/2 w-[330px] -translate-x-1/2 -translate-y-[38%]" aria-hidden>
              <path d="M0 22h34l-10 18 10 18H0l12-18z" fill="#7a1d6e" />
              <path d="M320 22h-34l10 18-10 18h34l-12-18z" fill="#7a1d6e" />
              <path d="M26 10h268v46H26z" fill="url(#ks-rib)" />
              <path d="M26 10h268" stroke="#ffd45c" strokeWidth="2.5" />
              <path d="M26 56h268" stroke="#ffd45c" strokeWidth="2.5" />
              <defs>
                <linearGradient id="ks-rib" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="#e0459e" />
                  <stop offset="1" stopColor="#8a1f78" />
                </linearGradient>
              </defs>
            </svg>
            <p
              className="relative px-4 font-display text-[44px] font-black italic leading-none"
              style={{ background: gold, WebkitBackgroundClip: "text", color: "transparent", filter: "drop-shadow(0 3px 0 #5a1450) drop-shadow(0 0 14px rgb(255 214 120 / 0.55))" }}
            >
              Item Sold
            </p>
          </motion.div>

          {/* The pair: fly in from both sides and meet */}
          <div className="relative mt-10 flex items-center justify-center">
            <motion.div className="absolute h-[200px] w-[200px] rounded-full" style={{ background: "conic-gradient(from 0deg, #ffd45c, transparent 25%, #ff7ad9 50%, transparent 75%, #ffd45c)", maskImage: "radial-gradient(closest-side, transparent 78%, #000 80%, #000 86%, transparent 88%)" }} animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} aria-hidden />
            <motion.div className="relative flex flex-col items-center" initial={{ x: -180, opacity: 0, rotate: -20 }} animate={{ x: 12, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 160, damping: 14, delay: 0.2 }}>
              <span className="rounded-full p-[4px] shadow-[0_0_24px_rgb(255_212_92/0.6)]" style={{ background: "linear-gradient(135deg,#fff3c4,#d39a2c 50%,#fff3c4)" }}>
                <PersonAvatar person={{ ...it, frame: "none" }} size={96} />
              </span>
              <span className="-mt-3 max-w-[118px] truncate rounded-full bg-[#2a0f5c] px-3 py-0.5 text-[12px] font-extrabold text-white ring-1 ring-[#ffd45c]/70">{it.id === ME_ID ? "You" : it.name}</span>
            </motion.div>
            <motion.span className="relative z-10 grid h-11 w-11 place-items-center rounded-full text-[22px] shadow-[0_0_20px_rgb(255_122_217/0.9)]" style={{ background: "radial-gradient(circle at 35% 30%, #ff9be0, #e0459e)" }} initial={{ scale: 0 }} animate={{ scale: [0, 1.5, 1] }} transition={{ delay: 0.75, duration: 0.45 }} aria-hidden>
              {snap?.mode === "bff" ? <RelationIcon id={snap.relation} size={30} /> : "💞"}
            </motion.span>
            <motion.div className="relative flex flex-col items-center" initial={{ x: 180, opacity: 0, rotate: 20 }} animate={{ x: -12, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 160, damping: 14, delay: 0.2 }}>
              <Crown className="absolute -top-6 z-10 h-7 w-7 fill-[#ffd45c] text-[#b8780f] drop-shadow-[0_0_8px_rgb(255_212_92/0.9)]" aria-hidden />
              <span className="rounded-full p-[4px] shadow-[0_0_24px_rgb(255_212_92/0.6)]" style={{ background: "linear-gradient(135deg,#fff3c4,#d39a2c 50%,#fff3c4)" }}>
                <PersonAvatar person={{ ...w, frame: "none" }} size={96} />
              </span>
              <span className="-mt-3 max-w-[118px] truncate rounded-full px-3 py-0.5 text-[12px] font-extrabold text-[#3a2410]" style={{ background: gold }}>{w.id === ME_ID ? "You" : w.name}</span>
            </motion.div>
          </div>

          {/* The title won, with a shine sweep */}
          <motion.div className="relative mt-5 overflow-hidden rounded-full p-[2px]" style={{ background: gold }} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.9 }}>
            <span className="relative flex items-center gap-2 overflow-hidden rounded-full bg-gradient-to-b from-[#5a1fae] to-[#2e0f6a] px-4 py-1.5 text-[15px] font-black text-white">
              {snap?.mode === "bff" ? (
                <>
                  <RelationIcon id={snap.relation} size={24} /> {wonTagTitle ?? rel.label}
                </>
              ) : (
                <>“{snap?.offer}”</>
              )}
              <span className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-white/30 blur-[2px]" style={{ animation: "ks-shine 2.4s ease-in-out 1.2s infinite" }} aria-hidden />
            </span>
          </motion.div>

          {/* Details card */}
          <motion.div className="relative mt-4 w-full max-w-[300px] rounded-2xl bg-white/10 p-3 ring-1 ring-white/20 backdrop-blur" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 1.1 }}>
            <div className="flex items-stretch justify-around">
              <div className="flex flex-col items-center">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-white/60">Winning bid</span>
                <span className="mt-0.5 flex items-center gap-1 text-[18px] font-black text-[#ffe08a]">
                  <Coin className="h-4 w-4" /> {snap?.winner.total.toLocaleString("en-IN")}
                </span>
              </div>
              {token ? (
                <>
                  <span className="w-px bg-white/20" aria-hidden />
                  <div className="flex flex-col items-center">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-white/60">Token</span>
                    <span className="mt-0.5 flex items-center gap-1 text-[16px] font-black text-white">
                      <span className="text-[22px]">{token.emoji}</span> {token.label}
                    </span>
                  </div>
                </>
              ) : null}
            </div>
            {snap?.tagResult?.kind === "full" ? <p className="mt-2 text-[11.5px] text-white/75">An intimate space is full, so no tag was formed.</p> : null}
            {snap?.tagResult?.kind === "taken" ? <p className="mt-2 text-[11.5px] text-white/75">One of them already has this tag type, so no tag was formed.</p> : null}
          </motion.div>
          <motion.p className="relative mt-4 text-[11px] text-white/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4 }}>
            Sold {soldAt} · tap to close
          </motion.p>
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Kharidari settings, as in WePlay: Ordinary bidding or BFF, what's on offer
 * (Ordinary), and a starting price gift. The tag itself is declared by the person
 * on the auction seat.
 */
function KharidariSettings({ open, onClose, a }: { open: boolean; onClose: () => void; a: Auction }) {
  const [mode, setMode] = useState<AuctionMode>(a.mode);
  const [offer, setOffer] = useState(a.offer);
  const [startGift, setStartGift] = useState<GiftId | null>(a.startGift);
  const [picking, setPicking] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Reload the current settings each time the sheet opens
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMode(a.mode);
      setOffer(a.offer);
      setStartGift(a.startGift);
      setPicking(false);
    }
  }
  const g = startGift ? giftById(startGift) : null;
  const confirm = () => {
    a.configure({ mode, offer, startGift });
    onClose();
  };
  return (
    <BottomSheet open={open} onClose={onClose} title="Settings">
      <div className="px-5 pb-6">
        <div className="grid grid-cols-2 rounded-full bg-black/40 p-1" role="radiogroup" aria-label="Bidding mode">
          {(["ordinary", "bff"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`h-10 rounded-full text-[14px] font-extrabold ${mode === m ? "bg-white/20 text-white" : "text-cream/55"}`}>
              {m === "bff" ? "BFF" : "Ordinary bidding"}
            </button>
          ))}
        </div>

        {mode === "bff" ? (
          <p className="mt-3 rounded-2xl bg-white/[0.05] px-3 py-2.5 text-[12px] text-cream/75">
            The person on the auction seat picks the tag (Bro and sis, Besties, Bro, Confidant, Apprentice or Sibling) and writes a declaration. The winner and that person become a tag.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="On offer">
              {ORDINARY_OFFERS.map((o) => (
                <button key={o} type="button" role="radio" aria-checked={offer === o} onClick={() => setOffer(o)} className={`h-10 rounded-full px-3.5 text-[13px] font-bold ${offer === o ? "bg-white text-[#1c1b22]" : "bg-white/[0.08] text-cream/80"}`}>
                  {o}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11.5px] text-muted">Ordinary bidding doesn&apos;t form a tag. The winner gets what&apos;s on offer.</p>
          </>
        )}

        <p className="mt-5 flex items-center gap-1.5 font-display text-[16px] font-extrabold text-cream">
          Starting Price
          <span className="text-[11px] font-semibold text-muted">· bids must reach this gift&apos;s value</span>
        </p>
        <div className="mt-2 flex items-center gap-4">
          <button
            type="button"
            onClick={() => setPicking((p) => !p)}
            aria-label={g ? `Starting price: ${g.name}, ${g.cost} coins. Change` : "Pick a starting price gift"}
            className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-white/[0.06] ring-1 ring-white/15"
          >
            {g ? (
              <span className="flex flex-col items-center">
                <span className="h-10 w-10">
                  <GiftArt id={g.id} />
                </span>
                <span className="flex items-center gap-0.5 text-[11px] font-bold text-gold">
                  <Coin className="h-3 w-3" /> {g.cost}
                </span>
              </span>
            ) : (
              <Plus className="h-7 w-7 text-cream/70" />
            )}
          </button>
          {mode === "bff" ? (
            <div className="flex-1 text-center">
              <div className="flex justify-around text-[26px]" aria-hidden>
                {TOKENS.map((t) => (
                  <span key={t.id} title={t.label}>
                    {t.emoji}
                  </span>
                ))}
              </div>
              <p className="mt-1 text-[11.5px] font-semibold text-cream/75">You can unlock any token if the bidding succeeds.</p>
              <p className="text-[10.5px] text-muted">{TOKENS.map((t) => `${t.label} ${t.min ? `${t.min.toLocaleString("en-IN")}+` : "any"}`).join(" · ")}</p>
            </div>
          ) : null}
        </div>
        {picking ? (
          <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Starting price gift">
            {START_GIFTS.map((id) => {
              const x = giftById(id);
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={startGift === id}
                  onClick={() => {
                    setStartGift(id);
                    setPicking(false);
                  }}
                  className={`flex flex-col items-center rounded-xl py-2 ${startGift === id ? "bg-gold/20 ring-1 ring-gold" : "bg-white/[0.05]"}`}
                >
                  <span className="h-9 w-9">
                    <GiftArt id={id} />
                  </span>
                  <span className="text-[11px] font-semibold text-cream">{x.name}</span>
                  <span className="flex items-center gap-0.5 text-[10.5px] font-bold text-gold">
                    <Coin className="h-3 w-3" /> {x.cost}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        <button type="button" onClick={confirm} disabled={!startGift} className="mt-5 h-12 w-full rounded-full bg-gradient-to-r from-[#7b5cff] to-[#a98bff] text-[16px] font-extrabold text-white disabled:opacity-40">
          Confirm
        </button>
        <p className="mt-3 text-[11.5px] text-muted">
          Bids are gifts sent to the person on the auction seat. Each gift adds to your gift volume and isn&apos;t refunded. The biggest gift volume when the 45 second timer ends wins.
        </p>
      </div>
    </BottomSheet>
  );
}
