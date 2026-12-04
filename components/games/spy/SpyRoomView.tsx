"use client";

/**
 * A Spy in the Village room: chairs down both sides of the evening chaupal, the hanging board with the room name,
 * category and my word, a lantern timer, Jasoos Chacha's running commentary, and the popups for each step
 * (category vote, word reveal, who is out, the spy's last guess, the result). Free tomatoes and marigolds fly to a
 * player's face. Voice: everyone listens; the server opens only the speaker's mic while describing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Crown, HelpCircle, Loader2, Megaphone, Menu, Mic, MicOff, Send, ShieldCheck, Smile, ThumbsDown, ThumbsUp, UserPlus, Users, Volume2, VolumeX, X } from "lucide-react";
import { MODE_INFO, readSpyEvent, spyApi, spyTopic, type SpyEvent, type SpyLine, type SpyRoom, type SpySeat } from "@/lib/api/spy";
import { subscribe, useOnReconnect } from "@/lib/realtime/stomp";
import { useApp } from "@/lib/app/store";
import { useBackClose } from "@/lib/app/back";
import { useSpyVoice } from "@/lib/games/spy-voice";
import { sfx, wakeSound } from "@/lib/games/gaddarSound";
import { friendsApi } from "@/lib/api/social";
import { userPersonId } from "@/lib/app/server-rooms";
import { ANIMATED_EMOTES, EmoteBurst, GAME_EMOTES, STICKER_EMOTES, STICKER_MS, isSticker } from "@/components/rooms/Emotes";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { ChaupalBackdrop, JasoosChacha, Marigold, Tomato } from "./SpyArt";
import { FONT, Face, Glossy, PopCard, RulesPage, SpyPage } from "./SpyParts";
import { DetailsPage } from "./SpyRoomDetails";

const msgOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "That didn't work.");
type Burst = { key: number; e: string; result?: string };
type Flight = { key: number; kind: "TOMATO" | "FLOWER"; fromSeat: number; toSeat: number };
type Hit = { key: number; kind: "TOMATO" | "FLOWER" };

export function SpyRoomView({ initial, onLeft }: { initial: SpyRoom; onLeft: () => void }) {
  const { toast, setSheet } = useApp();
  const [room, setRoom] = useState<SpyRoom>(initial);
  const id = initial.id;
  const offset = useRef(initial.serverTime - Date.now());
  const [now, setNow] = useState(Date.now());
  const [chat, setChat] = useState<SpyLine[]>(initial.chat ?? []);
  const [bursts, setBursts] = useState<Record<number, Burst>>({});
  const [flights, setFlights] = useState<Flight[]>([]);
  const [hits, setHits] = useState<Record<number, Hit>>({});
  const [likes, setLikes] = useState<Record<string, number>>({});
  const [speakerOn, setSpeakerOn] = useState(true);
  const [micWanted, setMicWanted] = useState(false);
  const [page, setPage] = useState<"details" | "rules" | "people" | null>(null);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [seatMenu, setSeatMenu] = useState<number | null>(null);
  const [hideResult, setHideResult] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [text, setText] = useState("");
  const gone = useRef(false);
  const seatRefs = useRef<Record<number, HTMLElement | null>>({});
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Emotes and throws: each plays once, whether it came live, as the answer to my own tap, or in the room view
  const seenFx = useRef<Set<string>>(new Set());
  const playFx = useCallback((ev: SpyEvent | null | undefined) => {
    if (!ev || (ev.k !== "emote" && ev.k !== "throw")) return;
    if (ev.id) {
      if (seenFx.current.has(ev.id)) return;
      seenFx.current.add(ev.id);
      if (seenFx.current.size > 200) seenFx.current = new Set([...seenFx.current].slice(-100));
    }
    if (ev.k === "emote") {
      const key = Date.now() + Math.random();
      setBursts((b) => ({ ...b, [ev.seat]: { key, e: ev.e, result: ev.result } }));
      window.setTimeout(() => setBursts((b) => (b[ev.seat]?.key === key ? (({ [ev.seat]: _, ...rest }) => rest)(b) : b)), isSticker(ev.e) ? STICKER_MS : 2600);
    } else if (ev.kind && typeof ev.toSeat === "number") {
      const key = Date.now() + Math.random();
      setFlights((f) => [...f, { key, kind: ev.kind!, fromSeat: ev.fromSeat ?? -1, toSeat: ev.toSeat! }]);
    }
  }, []);

  const apply = useCallback(
    (r: SpyRoom) => {
      offset.current = r.serverTime - Date.now();
      setRoom((was) => (r.version >= was.version || r.phase !== was.phase ? r : was));
      setChat(r.chat ?? []);
      r.fx?.forEach(playFx);
    },
    [playFx],
  );

  const refresh = useCallback(async () => {
    if (gone.current) return;
    try {
      apply(await spyApi.view(id));
    } catch (e) {
      const status = (e as { status?: number })?.status;
      if (status === 404 || status === 410) {
        gone.current = true;
        toast(msgOf(e), "error");
        onLeft();
      }
    }
  }, [apply, id, onLeft, toast]);

  // Live: a ping means "fetch again"; chat, emotes and throws come as they happen
  useEffect(() => {
    let timer: number | null = null;
    const off = subscribe(spyTopic(id), (raw) => {
      const ev = readSpyEvent(raw);
      if (!ev) return;
      if (ev.k === "ping") {
        if (timer) return;
        timer = window.setTimeout(() => {
          timer = null;
          void refresh();
        }, 120);
      } else if (ev.k === "chat") {
        setChat((c) => [...c.slice(-59), { k: "chat", name: ev.name, from: ev.from, seat: ev.seat, text: ev.text, t: ev.t }]);
      } else if (ev.k === "emote") {
        playFx(ev);
      } else if (ev.k === "throw") {
        if (ev.text) setChat((c) => [...c.slice(-59), { k: "throw", text: ev.text!, t: ev.t }]);
        else playFx(ev);
      } else if (ev.k === "like") {
        setLikes((l) => ({ ...l, [ev.to]: (l[ev.to] ?? 0) + 1 }));
      }
    });
    return () => {
      off();
      if (timer) window.clearTimeout(timer);
    };
  }, [id, refresh, playFx]);
  useOnReconnect(() => void refresh());

  // Heartbeat (the server drops someone not seen for 45 s) and a ticking clock
  useEffect(() => {
    const hb = window.setInterval(() => void refresh(), 5000);
    const clock = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      window.clearInterval(hb);
      window.clearInterval(clock);
    };
  }, [refresh]);

  const leave = useCallback(async () => {
    gone.current = true;
    await spyApi.act(id, "leave").catch(() => undefined);
    onLeft();
  }, [id, onLeft]);
  useBackClose(!page && !emoteOpen && seatMenu === null && !confirmExit, () => setConfirmExit(true));

  const act = useCallback(
    async (action: string, body?: Record<string, unknown>) => {
      try {
        const r = await spyApi.act(id, action, body);
        if (r && typeof r === "object" && "phase" in r) apply(r);
        return true;
      } catch (e) {
        toast(msgOf(e), "error");
        return false;
      }
    },
    [apply, id, toast],
  );

  const me = room.me;
  const mySeat = me.seat;
  const serverNow = now + offset.current;
  const secs = (t: number) => Math.max(0, Math.ceil((t - serverNow) / 1000));
  const timer = room.phase === "LOBBY" ? (room.startAt ? secs(room.startAt) : room.readyBy ? secs(room.readyBy) : null) : secs(room.endsAt);
  const speaker = room.speakerSeat;
  const iSpeak = room.phase === "DESCRIBE" && speaker === mySeat && mySeat >= 0;
  const seats = room.seats;
  const half = Math.ceil(room.size / 2);

  // Voice: lobby/result = my mic button; describing = on for my turn; last guess = on for the spy
  const autoMic = iSpeak || (room.phase === "GUESS" && me.canGuess);
  const wantMic = (room.phase === "LOBBY" || room.phase === "RESULT" ? micWanted && mySeat >= 0 : autoMic) && me.canSpeak;
  const voice = useSpyVoice(id, wantMic, speakerOn);
  useEffect(() => {
    if (voice.micError) toast(voice.micError, "error");
  }, [voice.micError, toast]);
  const adv = room.advanced;
  const advOn = !!adv?.active;
  const [annOpen, setAnnOpen] = useState(true);
  useEffect(() => setAnnOpen(true), [adv?.announcement]);

  // Sounds on phase changes
  const lastPhase = useRef(room.phase);
  const lastSpeaker = useRef(speaker);
  useEffect(() => {
    if (lastPhase.current !== room.phase) {
      lastPhase.current = room.phase;
      setHideResult(false);
      if (room.phase === "REVEAL") sfx("reveal");
      else if (room.phase === "VOTE") sfx("voteOpen");
      else if (room.phase === "OUT") sfx("voteLock");
      else if (room.phase === "RESULT") {
        const mine = mySeat >= 0 ? seats[mySeat] : undefined;
        const won = room.result && mine?.role ? (room.result.winner === "SPIES") === (mine.role === "SPY") : null;
        sfx(won === false ? "lose" : "win");
      }
    }
    if (lastSpeaker.current !== speaker) {
      lastSpeaker.current = speaker;
      if (speaker >= 0) sfx(speaker === mySeat ? "myTurn" : "turn");
    }
  }, [room.phase, speaker, mySeat, seats, room.result]);

  // Flying tomatoes and flowers land on the target's face
  const onLanded = (f: Flight) => {
    setFlights((all) => all.filter((x) => x.key !== f.key));
    const key = Date.now() + Math.random();
    setHits((h) => ({ ...h, [f.toSeat]: { key, kind: f.kind } }));
    window.setTimeout(() => setHits((h) => (h[f.toSeat]?.key === key ? (({ [f.toSeat]: _, ...rest }) => rest)(h) : h)), 1800);
  };
  const pointOf = (seat: number) => {
    const stage = stageRef.current?.getBoundingClientRect();
    const el = seat >= 0 ? seatRefs.current[seat]?.getBoundingClientRect() : null;
    if (!stage) return { x: 0, y: 0 };
    if (!el) return { x: stage.width / 2, y: stage.height - 120 };
    return { x: el.left - stage.left + el.width / 2, y: el.top - stage.top + el.height / 2 };
  };

  const throwAt = async (seat: number, kind: "TOMATO" | "FLOWER") => {
    const target = seats[seat]?.id;
    if (!target) return;
    wakeSound();
    try {
      playFx((await spyApi.act(id, "throw", { target, kind })) as unknown as SpyEvent);
    } catch (e) {
      toast(msgOf(e), "error");
    }
  };

  const sendChat = async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    await act("chat", { text: t });
  };

  const invite = async () => {
    const line = `Join my Spy in the Village room "${room.title}" on Panchayat! Room ID: ${room.code}${room.locked && room.password ? ` (password ${room.password})` : ""}`;
    try {
      if (navigator.share) await navigator.share({ text: line });
      else {
        await navigator.clipboard.writeText(line);
        toast("Room ID copied. Send it to your friends!", "gold");
      }
    } catch {
      // cancelled
    }
  };

  const seatOf = (uid?: string) => seats.findIndex((s) => s.id && s.id === uid);
  const boardLine2 = room.phase === "LOBBY" ? `Room ID: ${room.code}` : room.category ? `Category: ${room.category}` : "Category: ...";
  const boardLine3 = room.phase === "LOBBY" ? MODE_INFO[room.mode].name : room.noWord ? "My word: (none) 🤫" : room.myWord ? `My word: ${room.myWord}` : mySeat < 0 ? "Watching" : "My word:";

  const centerText = useMemo(() => {
    switch (room.phase) {
      case "LOBBY": {
        const seated = seats.filter((s) => s.id).length;
        if (room.startAt) return `Starting in ${timer}...`;
        if (seated < room.size) return `Waiting for players ${seated}/${room.size}`;
        return "Room is full. Get ready!";
      }
      case "DESCRIBE":
        return speaker >= 0 ? (speaker === mySeat ? "Your turn! Describe your word" : `It's No.${speaker + 1}'s turn to describe`) : "";
      case "VOTE":
        return me.alive ? (me.voted ? "Vote sent. Waiting for others..." : "Who is the spy? Vote now!") : "Players are voting...";
      default:
        return "";
    }
  }, [room.phase, room.startAt, room.size, seats, timer, speaker, mySeat, me.alive, me.voted]);

  return (
    <div ref={stageRef} className="relative h-full select-none overflow-hidden bg-[#0d2a6b] text-white">
      {advOn && adv?.background === "PHOTO" && adv.photoUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={adv.photoUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#06102a]/55 via-[#06102a]/25 to-[#06102a]/70" />
        </>
      ) : (
        <ChaupalBackdrop dim={0.15} theme={advOn ? adv?.background : "CHAUPAL"} />
      )}

      {/* Top bar */}
      <header className="pt-safe relative z-20 flex items-start justify-between px-3 pt-2">
        <div className="flex w-[74px] flex-col items-start gap-2">
          <button type="button" onClick={() => setPage("details")} aria-label="Room details" className="grid h-10 w-10 place-items-center rounded-full bg-black/25 ring-1 ring-white/15">
            <Menu className="h-6 w-6" />
          </button>
          {timer !== null && timer > 0 ? (
            <span className="flex items-center gap-1 rounded-full bg-[#ffcf6b]/20 px-2.5 py-1 text-[15px] font-extrabold text-[#ffe29a] ring-1 ring-[#ffcf6b]/40">
              🏮 {timer}s
            </span>
          ) : null}
        </div>
        <Board title={room.title} l2={boardLine2} l3={boardLine3} highlight={!!room.myWord || !!room.noWord} advanced={advOn} />
        <div className="flex w-[74px] justify-end gap-2">
          <button type="button" onClick={() => setPage("rules")} aria-label="Rules" className="grid h-10 w-10 place-items-center rounded-full bg-black/25 ring-1 ring-white/15">
            <HelpCircle className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => setPage("people")} aria-label="People" className="relative grid h-10 w-10 place-items-center rounded-full bg-black/25 ring-1 ring-white/15">
            <Users className="h-5 w-5" />
            {room.visitors > 0 ? <span className="absolute -right-1 -top-1 rounded-full bg-[#ff7a12] px-1.5 text-[10px] font-black">{room.visitors}</span> : null}
          </button>
        </div>
      </header>

      {/* Pinned announcement (Advanced Room) */}
      <AnimatePresence>
        {advOn && adv?.announcement ? (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            onClick={() => setAnnOpen((v) => !v)}
            className="relative z-20 mx-3 mt-2 flex w-[calc(100%-1.5rem)] items-start gap-2 rounded-2xl bg-gradient-to-r from-[#ff9a1f]/90 to-[#ff5a4a]/90 px-3 py-2 text-left shadow-[0_6px_16px_-8px_rgba(0,0,0,0.6)] ring-1 ring-white/25"
          >
            <Megaphone className="mt-0.5 h-4 w-4 shrink-0" />
            <span className={`flex-1 text-[12.5px] font-semibold leading-snug ${annOpen ? "" : "line-clamp-1"}`}>{adv.announcement}</span>
            <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 transition-transform ${annOpen ? "rotate-180" : ""}`} />
          </motion.button>
        ) : null}
      </AnimatePresence>

      {/* Chairs and the middle of the square */}
      <div className="relative z-10 mt-2 flex justify-between px-2" style={{ height: "min(52vh, 460px)" }}>
        {[seats.slice(0, half), seats.slice(half)].map((col, side) => (
          <div key={side} className="flex w-[86px] flex-col justify-around">
            {col.map((s) => (
              <SeatView
                key={s.index}
                s={s}
                room={room}
                side={side === 0 ? "left" : "right"}
                talking={!!s.id && voice.talking.includes(s.id)}
                isAdmin={advOn && !!s.id && !!adv?.admins.includes(s.id)}
                burst={bursts[s.index]}
                hit={hits[s.index]}
                likes={(s.likes ?? 0) + (s.id ? (likes[s.id] ?? 0) : 0)}
                refCb={(el) => (seatRefs.current[s.index] = el)}
                onTap={() => {
                  if (!s.id) {
                    if (room.phase === "LOBBY") void act("sit", { seat: s.index });
                    return;
                  }
                  setSeatMenu(s.index);
                }}
                onVote={() => s.id && void act("vote", { target: s.id })}
              />
            ))}
          </div>
        ))}

        <div className="pointer-events-none absolute inset-x-[96px] top-0 bottom-0 flex flex-col items-center justify-center gap-3 text-center">
          <AnimatePresence mode="wait">
            {centerText ? (
              <motion.p key={centerText} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`${FONT} text-[17px] font-extrabold leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]`}>
                {centerText}
              </motion.p>
            ) : null}
          </AnimatePresence>
          <div className="pointer-events-auto flex w-full flex-col items-center gap-3">
            {room.phase === "LOBBY" ? (
              mySeat >= 0 ? (
                <>
                  <Glossy tone="sky" className="h-12 w-[78%] max-w-[200px]" onClick={() => void invite()}>
                    <span className={`${FONT} text-[18px] font-extrabold`}>Invite</span>
                  </Glossy>
                  <Glossy tone={me.ready ? "gold" : "green"} className="h-12 w-[78%] max-w-[200px]" onClick={() => void act("ready", { ready: !me.ready })}>
                    <span className={`${FONT} text-[18px] font-extrabold`}>{me.ready ? "Cancel" : "Ready"}</span>
                  </Glossy>
                  {me.manage && seats.filter((s) => s.id).length >= 4 && seats.filter((s) => s.id).every((s) => s.ready) && seats.some((s) => !s.id) ? (
                    <button type="button" onClick={() => void act("start")} className="rounded-full bg-black/30 px-4 py-1.5 text-[12.5px] font-bold ring-1 ring-white/25">
                      ▶ Start now with {seats.filter((s) => s.id).length}
                    </button>
                  ) : null}
                </>
              ) : seats.some((s) => !s.id) ? (
                <Glossy tone="green" className="h-12 w-[78%] max-w-[200px]" onClick={() => void act("sit")}>
                  <span className={`${FONT} text-[18px] font-extrabold`}>Take a seat</span>
                </Glossy>
              ) : (
                <p className="rounded-full bg-black/30 px-3 py-1 text-[12px] font-semibold">You are watching. A seat frees up after the game.</p>
              )
            ) : null}
            {iSpeak ? (
              <Glossy tone="orange" className="h-12 w-[78%] max-w-[200px]" onClick={() => void act("done")}>
                <span className={`${FONT} text-[17px] font-extrabold`}>✓ I'm done</span>
              </Glossy>
            ) : null}
            {room.phase === "DESCRIBE" && speaker >= 0 && speaker !== mySeat ? (
              <div className="flex gap-6">
                <ThrowButton kind="TOMATO" onClick={() => void throwAt(speaker, "TOMATO")} />
                <ThrowButton kind="FLOWER" onClick={() => void throwAt(speaker, "FLOWER")} />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Jasoos Chacha's commentary and the chat */}
      <ChatLog lines={chat} myId={me.id} top={advOn && adv?.announcement ? 52 : 0} />

      {/* Bottom bar */}
      <AnimatePresence>
        {voice.blocked ? (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            onClick={voice.unlock}
            className="absolute bottom-[70px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#ffd34d] px-4 py-2 text-[13.5px] font-extrabold text-[#3a2600] shadow-[0_6px_18px_-6px_rgba(0,0,0,0.6)]"
          >
            <Volume2 className="h-4 w-4" /> Tap to hear the room
          </motion.button>
        ) : null}
      </AnimatePresence>
      <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2">
        <RoundBtn
          label={speakerOn ? "Sound on" : "Sound off"}
          onClick={() => {
            voice.unlock();
            setSpeakerOn((v) => !v);
          }}
        >
          {speakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </RoundBtn>
        {mySeat >= 0 ? (
          <RoundBtn
            label={voice.micOn ? "Mic on" : "Mic off"}
            active={voice.micOn}
            onClick={() => {
              wakeSound();
              voice.unlock();
              if (!me.canSpeak && (room.phase === "LOBBY" || room.phase === "RESULT")) toast("Take a chair to talk.", "default");
              if (room.phase === "LOBBY" || room.phase === "RESULT") setMicWanted((v) => !v);
              else toast(iSpeak ? "Your mic is on for your turn." : "You can talk when it's your turn.", "default");
            }}
          >
            {voice.micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </RoundBtn>
        ) : null}
        <form
          className="flex h-11 min-w-0 flex-1 items-center rounded-full bg-black/30 pl-4 pr-1 ring-1 ring-white/15"
          onSubmit={(e) => {
            e.preventDefault();
            void sendChat();
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value.slice(0, 120))} placeholder="Say something..." aria-label="Chat" className="min-w-0 flex-1 bg-transparent text-[14px] placeholder:text-white/50 focus:outline-none" />
          {text.trim() ? (
            <button type="submit" aria-label="Send" className="grid h-9 w-9 place-items-center rounded-full bg-[#ff9a1f]">
              <Send className="h-4 w-4" />
            </button>
          ) : null}
        </form>
        <RoundBtn label="Emoji" onClick={() => setEmoteOpen(true)}>
          <Smile className="h-5 w-5" />
        </RoundBtn>
      </div>

      {/* Flying throws */}
      <div className="pointer-events-none absolute inset-0 z-30">
        {flights.map((f) => {
          const a = pointOf(f.fromSeat);
          const b = pointOf(f.toSeat);
          return (
            <motion.div
              key={f.key}
              className="absolute left-0 top-0"
              initial={{ x: a.x - 20, y: a.y - 20, rotate: 0, scale: 0.6 }}
              animate={{ x: [a.x - 20, (a.x + b.x) / 2 - 20, b.x - 20], y: [a.y - 20, Math.min(a.y, b.y) - 120, b.y - 20], rotate: 540, scale: [0.6, 1.3, 1] }}
              transition={{ duration: 0.75, ease: "easeIn" }}
              onAnimationComplete={() => onLanded(f)}
            >
              {f.kind === "TOMATO" ? <Tomato size={40} /> : <Marigold size={40} />}
            </motion.div>
          );
        })}
      </div>

      {/* Step popups */}
      <CategoryPop room={room} secs={timer ?? 0} onPick={(key) => void act("category", { key })} />
      <RevealPop room={room} />
      <OutPop room={room} />
      <GuessPop room={room} secs={timer ?? 0} onGuess={(word) => act("guess", { word })} />
      <ResultPop
        room={room}
        open={room.phase === "RESULT" && !hideResult}
        likes={likes}
        onClose={() => setHideResult(true)}
        onRate={(nice) => void act("rate", { nice })}
        onLike={(uid) => void act("like", { target: uid })}
        onFollow={(uid) =>
          void friendsApi
            .follow(uid)
            .then(() => toast("Followed!", "gold"))
            .catch((e) => toast(msgOf(e), "error"))
        }
      />

      {/* A player's menu */}
      <SeatMenu
        room={room}
        seat={seatMenu}
        onClose={() => setSeatMenu(null)}
        onThrow={(k) => {
          if (seatMenu !== null) void throwAt(seatMenu, k);
          setSeatMenu(null);
        }}
        onProfile={(uid) => {
          setSeatMenu(null);
          setSheet({ kind: "person", personId: userPersonId(uid) });
        }}
        onKick={(uid) => {
          setSeatMenu(null);
          void act("kick", { user: uid });
        }}
        onAdmin={(uid, on) => {
          setSeatMenu(null);
          void act("admin", { user: uid, on });
        }}
        onStand={() => {
          setSeatMenu(null);
          void act("stand");
        }}
      />

      <EmoteSheet
        open={emoteOpen}
        seated={mySeat >= 0}
        onClose={() => setEmoteOpen(false)}
        onPick={(e) => {
          setEmoteOpen(false);
          wakeSound();
          void spyApi
            .act(id, "emote", { e })
            .then((ev) => playFx(ev as unknown as SpyEvent))
            .catch((err) => toast(msgOf(err), "error"));
        }}
      />

      <DetailsPage open={page === "details"} room={room} onClose={() => setPage(null)} act={act} onExit={() => setConfirmExit(true)} onPeople={() => setPage("people")} onRoom={apply} />
      <PeoplePage open={page === "people"} room={room} onClose={() => setPage(null)} onKick={(uid) => void act("kick", { user: uid })} seatOf={seatOf} />
      <RulesPage open={page === "rules"} onClose={() => setPage(null)} />

      <PopCard open={confirmExit} onClose={() => setConfirmExit(false)}>
        <p className={`${FONT} text-center text-[18px] font-extrabold`}>Leave the room?</p>
        <p className="mt-1 text-center text-[13.5px] text-[#4a5670]">{room.phase !== "LOBBY" && mySeat >= 0 && me.alive ? "The game is on. If you leave now you are out." : "You can come back with the Room ID."}</p>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={() => setConfirmExit(false)} className="h-11 flex-1 rounded-full font-bold text-[#2b7cf0] ring-2 ring-[#9cc8ff]">
            Stay
          </button>
          <button type="button" onClick={() => void leave()} className="h-11 flex-1 rounded-full bg-[#f2483a] font-bold text-white">
            Leave
          </button>
        </div>
      </PopCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Board({ title, l2, l3, highlight, advanced = false }: { title: string; l2: string; l3: string; highlight: boolean; advanced?: boolean }) {
  return (
    <motion.div className="relative mx-1 mt-0 min-w-0 flex-1 origin-top" initial={{ rotate: -3 }} animate={{ rotate: [-3, 1.5, -0.6, 0] }} transition={{ duration: 1.2 }}>
      <span className="absolute -top-3 left-[18%] h-5 w-[2px] bg-[#3b2410]" />
      <span className="absolute -top-3 right-[18%] h-5 w-[2px] bg-[#3b2410]" />
      <div className="rounded-2xl bg-[#3b2410] p-[3px] shadow-[0_8px_18px_rgba(0,0,0,0.45)]">
        <div className="rounded-[13px] bg-gradient-to-b from-[#c07f40] via-[#a0632c] to-[#7d4819] px-3 pb-2 pt-1.5 text-center">
          <p className={`${FONT} flex items-center justify-center gap-1 truncate text-[16px] font-extrabold drop-shadow-[0_1px_0_#5a2a06] ${advanced ? "text-[#ffd34d]" : "text-[#fff4d6]"}`}>
            {advanced ? <Crown className="h-4 w-4 shrink-0 fill-[#ffd34d] text-[#c98a00]" /> : null}
            <span className="truncate">{title}</span>
          </p>
          <div className="mt-1 rounded-xl bg-[#5a3412]/55 px-2 py-1">
            <p className="truncate text-[12.5px] font-bold text-[#ffe9bf]">{l2}</p>
            <p className={`truncate text-[13px] font-extrabold ${highlight ? "text-[#ffd34d]" : "text-[#ffe9bf]/80"}`}>{l3}</p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function SeatView({
  s,
  room,
  side,
  talking,
  isAdmin = false,
  burst,
  hit,
  likes,
  refCb,
  onTap,
  onVote,
}: {
  s: SpySeat;
  room: SpyRoom;
  side: "left" | "right";
  talking: boolean;
  isAdmin?: boolean;
  burst?: Burst;
  hit?: Hit;
  likes: number;
  refCb: (el: HTMLElement | null) => void;
  onTap: () => void;
  onVote: () => void;
}) {
  const filled = !!s.id;
  const isOwner = filled && s.id === room.owner;
  const speaking = room.phase === "DESCRIBE" && room.speakerSeat === s.index;
  const me = room.me;
  const canVote = room.phase === "VOTE" && me.alive && !me.voted && filled && s.alive && !s.quit && s.index !== me.seat;
  const out = filled && room.phase !== "LOBBY" && (s.quit || s.alive === false);
  const stillVoting = room.phase === "VOTE" && filled && s.alive && !s.quit && s.voted === false;
  const iVotedThis = room.phase === "VOTE" && me.voted && me.voted === s.id;
  return (
    <div className="relative flex flex-col items-center">
      <button type="button" ref={refCb} onClick={onTap} className="relative" aria-label={filled ? `No.${s.index + 1} ${s.name}` : `Empty seat ${s.index + 1}`}>
        {/* number badge */}
        <span className={`absolute -left-1 -top-1 z-10 grid h-6 w-6 place-items-center rounded-full text-[12px] font-black ring-2 ring-white ${isOwner ? "bg-[#ff9a1f]" : "bg-[#2b7cf0]"}`}>{s.index + 1}</span>
        {filled ? (
          <motion.span className="relative block rounded-full" animate={speaking || talking ? { boxShadow: ["0 0 0 3px #ffd34d", "0 0 0 7px rgba(255,211,77,0.35)", "0 0 0 3px #ffd34d"] } : { boxShadow: "0 0 0 3px rgba(255,255,255,0.85)" }} transition={{ duration: 1.1, repeat: speaking || talking ? Infinity : 0 }}>
            <Face name={s.name} avatarUrl={s.avatarUrl} size={64} className={out ? "grayscale" : ""} />
            {out ? (
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/55 text-[11px] font-black">
                {s.quit ? "Quit" : <span className="text-[26px]">👻</span>}
              </span>
            ) : null}
            {stillVoting ? (
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-center text-[10px] font-bold leading-none">
                <span className="text-[20px]">✋</span>
                Voting
              </span>
            ) : null}
            {hit ? (
              <motion.span className="absolute inset-0 grid place-items-center" initial={{ scale: 0.3 }} animate={{ scale: [0.3, 1.25, 1] }} exit={{ opacity: 0 }}>
                {hit.kind === "TOMATO" ? <Tomato size={70} splat /> : <Marigold size={58} />}
              </motion.span>
            ) : null}
          </motion.span>
        ) : (
          <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-dashed border-white/50 bg-white/10 text-[26px] font-light text-white/70">+</span>
        )}
        {/* owner crown / admin shield */}
        {isOwner ? <Crown className="absolute -top-3.5 left-1/2 z-10 h-5 w-5 -translate-x-1/2 fill-[#ffd34d] text-[#c98a00] drop-shadow" /> : null}
        {isAdmin ? (
          <span className="absolute -bottom-1 -left-1 z-10 grid h-5 w-5 place-items-center rounded-full bg-[#2b7cf0] ring-2 ring-white">
            <ShieldCheck className="h-3 w-3" />
          </span>
        ) : null}
        {/* ready tick */}
        {filled && room.phase === "LOBBY" && s.ready ? <span className="absolute -right-1 -top-1 z-10 grid h-6 w-6 place-items-center rounded-full bg-[#2fbf68] text-[13px] font-black ring-2 ring-white">✓</span> : null}
        {/* role tag once out / at the end */}
        {s.role && (out || room.phase === "RESULT") ? (
          <span className={`absolute -right-2 -top-1 z-10 rounded-full px-1.5 py-px text-[10px] font-black ring-2 ring-white ${s.role === "SPY" ? "bg-[#f2483a]" : "bg-[#2fbf68]"}`}>{s.role === "SPY" ? "Spy" : "Villager"}</span>
        ) : null}
        {/* votes */}
        {(room.phase === "OUT" || room.phase === "GUESS") && (s.votes ?? 0) > 0 ? (
          <span className="absolute -bottom-1 -right-1 z-10 grid h-6 min-w-6 place-items-center rounded-full bg-[#f2483a] px-1 text-[12px] font-black ring-2 ring-white">{s.votes}</span>
        ) : null}
        {/* mic bubble */}
        {(speaking || talking) && filled ? (
          <motion.span className={`absolute top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-[#0b1f4d] ring-2 ring-[#ffd34d] ${side === "left" ? "-right-12" : "-left-12"}`} initial={{ scale: 0 }} animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 0.9 }}>
            <Mic className="h-5 w-5 text-[#ffd34d]" />
          </motion.span>
        ) : null}
        <AnimatePresence>{burst ? <EmoteBurst key={burst.key} emote={burst.e} result={burst.result} size={64} /> : null}</AnimatePresence>
      </button>
      <span className="mt-1 max-w-[84px] truncate text-[12px] font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">{filled ? s.name : ""}</span>
      {likes > 0 && room.phase === "RESULT" ? <span className="text-[10.5px] font-bold text-[#ffd34d]">👍 {likes}</span> : null}
      {canVote ? (
        <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={onVote} className="mt-1 h-7 w-[74px] rounded-full bg-gradient-to-b from-[#ffc24a] to-[#ff8a12] text-[13px] font-extrabold shadow-[0_3px_0_#9a4a06]">
          Vote
        </motion.button>
      ) : null}
      {iVotedThis ? <span className="mt-1 rotate-[-8deg] rounded-md border-2 border-[#f2483a] px-1.5 text-[11px] font-black text-[#ff8a7e]">SHAK!</span> : null}
    </div>
  );
}

function ThrowButton({ kind, onClick }: { kind: "TOMATO" | "FLOWER"; onClick: () => void }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.8, rotate: -15 }} onClick={onClick} aria-label={kind === "TOMATO" ? "Throw a tomato" : "Give a flower"} className="grid h-14 w-14 place-items-center rounded-full bg-white/90 shadow-[0_4px_0_rgba(0,0,0,0.3)]">
      {kind === "TOMATO" ? <Tomato size={36} /> : <Marigold size={36} />}
    </motion.button>
  );
}

function RoundBtn({ label, onClick, children, active = false }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.88 }} onClick={onClick} aria-label={label} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ring-1 ${active ? "bg-[#2fbf68] ring-white/40" : "bg-black/30 ring-white/15"}`}>
      {children}
    </motion.button>
  );
}

function ChatLog({ lines, myId, top = 0 }: { lines: SpyLine[]; myId: string; top?: number }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [lines.length]);
  return (
    <div ref={box} className="no-scrollbar absolute inset-x-3 bottom-[72px] z-10 overflow-y-auto rounded-2xl bg-[#0a1d4a]/70 p-3 ring-1 ring-white/10 backdrop-blur-[2px]" style={{ top: `calc(min(52vh, 460px) + ${120 + top}px)` }}>
      {lines.map((l, i) => (
        <p key={`${l.t}-${i}`} className="mb-1.5 text-[13.5px] leading-snug">
          {l.k === "bot" ? (
            <>
              <span className="mr-1 inline-block align-middle">
                <JasoosChacha pose="peek" size={22} />
              </span>
              <span className="font-bold text-[#ffd34d]">{l.name ?? "Jasoos Chacha"}: </span>
              <span>{l.text}</span>
            </>
          ) : l.k === "system" ? (
            <span className="text-[#9fc4ff]">🔔 {l.text}</span>
          ) : l.k === "throw" ? (
            <span className="text-[#ffb3a8]">{l.text}</span>
          ) : (
            <span className={l.from === myId ? "inline rounded-lg bg-[#2b7cf0]/25 px-1.5 py-0.5" : ""}>
              {typeof l.seat === "number" && l.seat >= 0 ? <span className="mr-1 rounded bg-[#2b7cf0] px-1 text-[11px] font-black">{l.seat + 1}</span> : null}
              <span className={`font-semibold ${l.from === myId ? "text-[#ffe29a]" : "text-[#bcd6ff]"}`}>{l.name}: </span>
              <span className="break-words">{l.text}</span>
            </span>
          )}
        </p>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Popups for each step                                                */
/* ------------------------------------------------------------------ */

function CategoryPop({ room, secs, onPick }: { room: SpyRoom; secs: number; onPick: (key: string) => void }) {
  const open = room.phase === "CATEGORY";
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    if (open) setPick(room.me.catVote ?? null);
  }, [open, room.me.catVote]);
  const fixed = room.fixedCategory;
  const canVote = room.me.alive && room.me.seat >= 0 && !fixed;
  const cats = [...(room.categories ?? []), { key: "RANDOM", name: "Random", icon: "🎲" }];
  const votersOf = (key: string) => room.seats.filter((s) => s.catVote === key);
  return (
    <PopCard open={open} wide>
      {fixed ? (
        <div className="py-3 text-center">
          <p className="text-[16px] font-semibold text-[#4a5670]">Categories of this round</p>
          <p className={`${FONT} mx-auto mt-3 w-[80%] rounded-full bg-[#e6f1ff] py-3 text-[24px] font-black text-[#1d4aa8] ring-2 ring-[#9cc8ff]`}>{fixed === "RANDOM" ? "Random" : (cats.find((c) => c.key === fixed)?.name ?? "Random")}</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <p className={`${FONT} text-[18px] font-extrabold`}>Select a category</p>
            <span className="text-[16px] font-extrabold text-[#ff7a12]">{secs}s</span>
          </div>
          <div className="mt-3 grid max-h-[46vh] grid-cols-2 gap-2 overflow-y-auto pr-0.5">
            {cats.map((c) => {
              const voters = votersOf(c.key);
              return (
                <button key={c.key} type="button" disabled={!canVote} onClick={() => setPick(c.key)} className={`relative min-h-[46px] rounded-full px-2 text-[13.5px] font-semibold transition ${pick === c.key ? "bg-[#2b7cf0] text-white" : "bg-[#f1f4f9] text-[#3a4660]"}`}>
                  {c.icon} {c.name}
                  {voters.length ? (
                    <span className="absolute -top-2 right-1 flex -space-x-2">
                      {voters.slice(0, 4).map((v) => (
                        <Face key={v.index} name={v.name} avatarUrl={v.avatarUrl} size={20} className="ring-2 ring-white" />
                      ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {canVote ? (
            <button type="button" disabled={!pick || pick === room.me.catVote} onClick={() => pick && onPick(pick)} className="mx-auto mt-4 block h-12 w-[60%] rounded-full bg-[#2b7cf0] text-[17px] font-extrabold text-white disabled:bg-[#c5cbd6]">
              {room.me.catVote && pick === room.me.catVote ? "Voted ✓" : "Confirm"}
            </button>
          ) : (
            <p className="mt-3 text-center text-[13px] text-[#6a7690]">Players are choosing...</p>
          )}
        </>
      )}
    </PopCard>
  );
}

function RevealPop({ room }: { room: SpyRoom }) {
  const open = room.phase === "REVEAL" && room.me.seat >= 0 && room.me.alive;
  const [flip, setFlip] = useState(false);
  useEffect(() => {
    if (!open) return setFlip(false);
    const t = window.setTimeout(() => setFlip(true), 650);
    return () => window.clearTimeout(t);
  }, [open]);
  return (
    <PopCard open={open}>
      <p className="text-center text-[16px] font-semibold text-[#4a5670]">{room.category ? `Category: ${room.category}` : "Your word"}</p>
      <div className="relative mx-auto mt-3 h-[120px] w-[86%] [perspective:700px]">
        <motion.div className="relative h-full w-full [transform-style:preserve-3d]" animate={{ rotateY: flip ? 180 : 0 }} transition={{ type: "spring", stiffness: 120, damping: 14 }}>
          {/* sealed envelope */}
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-gradient-to-b from-[#e9c98a] to-[#c99a4e] ring-2 ring-[#8a5a2b] [backface-visibility:hidden]">
            <span className="absolute inset-x-0 top-0 h-1/2 rounded-t-2xl bg-[#d9b06a] [clip-path:polygon(0_0,100%_0,50%_100%)]" />
            <span className="relative grid h-12 w-12 place-items-center rounded-full bg-[#c9271c] text-[18px] font-black text-[#ffd9a8] ring-2 ring-[#7a120b]">?</span>
          </div>
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-[#e6f1ff] ring-2 ring-[#9cc8ff] [backface-visibility:hidden] [transform:rotateY(180deg)]">
            {room.noWord ? (
              <div className="px-3 text-center">
                <p className={`${FONT} text-[24px] font-black text-[#c9271c]`}>You are the SPY!</p>
                <p className="mt-1 text-[13px] font-semibold text-[#4a5670]">You have no word. Listen carefully and blend in.</p>
              </div>
            ) : (
              <p className={`${FONT} px-2 text-center text-[34px] font-black text-[#1d4aa8]`}>{room.myWord}</p>
            )}
          </div>
        </motion.div>
      </div>
      <p className="mt-3 text-center text-[12.5px] text-[#6a7690]">{room.noWord ? "Guess the villagers' word from their clues." : "Keep it secret! Describe it without saying it."}</p>
    </PopCard>
  );
}

function OutPop({ room }: { room: SpyRoom }) {
  const open = room.phase === "OUT";
  const s = typeof room.outSeat === "number" && room.outSeat >= 0 ? room.seats[room.outSeat] : null;
  return (
    <PopCard open={open} peek={false}>
      {s ? (
        <div className="text-center">
          <p className="text-[15px] font-semibold text-[#4a5670]">Voted out with {s.votes ?? 0} votes</p>
          <div className="relative mx-auto mt-3 w-fit">
            <Face name={s.name} avatarUrl={s.avatarUrl} size={96} className="ring-4 ring-[#cfe3ff]" />
            <motion.span
              className={`absolute left-1/2 top-1/2 rounded-lg border-[4px] px-2 py-0.5 text-[22px] font-black tracking-wider ${s.role === "SPY" ? "border-[#e0261a] text-[#e0261a]" : "border-[#2fbf68] text-[#1c9a4f]"}`}
              style={{ x: "-50%", y: "-50%", background: "rgba(255,255,255,0.85)" }}
              initial={{ scale: 3, rotate: -30, opacity: 0 }}
              animate={{ scale: 1, rotate: -14, opacity: 1 }}
              transition={{ delay: 0.5, type: "spring", stiffness: 260, damping: 14 }}
            >
              {s.role === "SPY" ? "CAUGHT!" : "VILLAGER"}
            </motion.span>
          </div>
          <p className={`${FONT} mt-3 text-[20px] font-extrabold`}>
            No.{s.index + 1} {s.name}
          </p>
          <p className={`mt-1 text-[14px] font-bold ${s.role === "SPY" ? "text-[#c9271c]" : "text-[#16713b]"}`}>{s.role === "SPY" ? "was a SPY! 🕵️" : "was an innocent villager 😢"}</p>
        </div>
      ) : (
        <div className="py-2 text-center">
          <JasoosChacha pose="question" size={100} className="mx-auto" />
          <p className={`${FONT} mt-2 text-[20px] font-extrabold`}>Nobody is out!</p>
          <p className="text-[13.5px] text-[#4a5670]">The votes were tied. Next round!</p>
        </div>
      )}
    </PopCard>
  );
}

function GuessPop({ room, secs, onGuess }: { room: SpyRoom; secs: number; onGuess: (w: string) => Promise<boolean> }) {
  const open = room.phase === "GUESS";
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setWord("");
  }, [open]);
  const s = typeof room.guessBy === "number" && room.guessBy >= 0 ? room.seats[room.guessBy] : null;
  return (
    <PopCard open={open}>
      <div className="flex items-center justify-between">
        <p className={`${FONT} text-[18px] font-extrabold`}>Spy&apos;s last chance</p>
        <span className="text-[16px] font-extrabold text-[#ff7a12]">{secs}s</span>
      </div>
      {room.me.canGuess ? (
        <>
          <p className="mt-1 text-[13.5px] text-[#4a5670]">Guess the villagers&apos; word. Right = you win!</p>
          <form
            className="mt-3 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!word.trim()) return;
              setBusy(true);
              await onGuess(word.trim());
              setBusy(false);
            }}
          >
            <input autoFocus value={word} onChange={(e) => setWord(e.target.value.slice(0, 40))} placeholder="Type the word" className="h-12 min-w-0 flex-1 rounded-xl bg-[#f1f4f9] px-3 text-[17px] font-bold focus:outline-none focus:ring-2 focus:ring-[#2b7cf0]" />
            <button type="submit" disabled={busy || !word.trim()} className="h-12 rounded-xl bg-[#ff8a12] px-4 font-extrabold text-white disabled:opacity-50">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Guess"}
            </button>
          </form>
        </>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          {s ? <Face name={s.name} avatarUrl={s.avatarUrl} size={52} /> : null}
          <p className="text-[14px] font-semibold text-[#4a5670]">{s ? `${s.name} is guessing your word...` : "The spy is guessing..."} 🤞</p>
        </div>
      )}
    </PopCard>
  );
}

function ResultPop({
  room,
  open,
  likes,
  onClose,
  onRate,
  onLike,
  onFollow,
}: {
  room: SpyRoom;
  open: boolean;
  likes: Record<string, number>;
  onClose: () => void;
  onRate: (nice: boolean) => void;
  onLike: (uid: string) => void;
  onFollow: (uid: string) => void;
}) {
  const res = room.result;
  useBackClose(open, onClose);
  if (!res) return null;
  const spiesWon = res.winner === "SPIES";
  const players = room.seats.filter((s) => s.id);
  const spies = players.filter((s) => s.role === "SPY");
  const villagers = players.filter((s) => s.role !== "SPY");
  const groups: { title: string; list: SpySeat[]; tone: string }[] = spiesWon
    ? [
        { title: "Spy", list: spies, tone: "#e0261a" },
        { title: "Villager", list: villagers, tone: "#2b7cf0" },
      ]
    : [
        { title: "Villager", list: villagers, tone: "#2b7cf0" },
        { title: "Spy", list: spies, tone: "#e0261a" },
      ];
  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="absolute inset-0 z-40 grid place-items-center bg-[#04102e]/55 px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Confetti />
          <motion.div className="relative w-full max-w-[360px]" initial={{ scale: 0.5, y: 60 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}>
            <button type="button" onClick={onClose} aria-label="Close" className="absolute -right-1 -top-12 z-20 grid h-10 w-10 place-items-center rounded-full bg-black/40 ring-2 ring-white/70">
              <X className="h-5 w-5" />
            </button>
            {/* ribbon with a crown */}
            <div className="absolute -top-9 left-1/2 z-10 w-[108%] -translate-x-1/2">
              <motion.div className="mx-auto w-fit" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }}>
                <Crown className="mx-auto -mb-1 h-9 w-9 fill-[#ffd34d] text-[#c98a00]" />
              </motion.div>
              <div className={`relative mx-auto rounded-lg py-2 text-center shadow-lg ${spiesWon ? "bg-gradient-to-b from-[#ff6b5e] to-[#d02b1e]" : "bg-gradient-to-b from-[#ff6b5e] to-[#d02b1e]"}`}>
                <p className={`${FONT} text-[22px] font-black text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.3)]`}>{spiesWon ? "Spies Won" : "Villagers Won"}</p>
              </div>
            </div>
            <div className="max-h-[78vh] overflow-y-auto rounded-[24px] bg-white px-4 pb-3 pt-10 text-[#1b2a4a] shadow-2xl">
              <div className="grid grid-cols-2 divide-x divide-[#eef1f6] text-center">
                <div>
                  <p className="text-[13px] font-bold text-[#e0261a]">Villager Word</p>
                  <p className={`${FONT} truncate text-[20px] font-black`}>{res.villagerWord}</p>
                </div>
                <div>
                  <p className="text-[13px] font-bold text-[#2b7cf0]">Spy Word</p>
                  <p className={`${FONT} truncate text-[20px] font-black`}>{res.spyWord ?? "--"}</p>
                </div>
              </div>
              {res.guess ? (
                <p className={`mt-2 rounded-xl px-3 py-1.5 text-center text-[13px] font-bold ${res.guessRight ? "bg-[#e3f8ea] text-[#16713b]" : "bg-[#ffe7e5] text-[#b3261e]"}`}>
                  Spy guessed &quot;{res.guess}&quot; {res.guessRight ? "✓ correct!" : "✗ wrong"}
                </p>
              ) : null}
              {groups.map((g) => (
                <div key={g.title} className="mt-3 rounded-2xl bg-[#f4f6fa] p-3">
                  <p className={`${FONT} text-center text-[18px] font-black`} style={{ color: g.tone }}>
                    {g.title}
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-y-3">
                    {g.list.map((s) => (
                      <div key={s.index} className="flex flex-col items-center">
                        <span className="relative">
                          <Face name={s.name} avatarUrl={s.avatarUrl} size={54} />
                          <span className="absolute -bottom-1 -left-1 grid h-5 w-5 place-items-center rounded-full bg-[#2b7cf0] text-[10px] font-black text-white ring-2 ring-white">{s.index + 1}</span>
                          {s.id !== room.me.id ? (
                            <button type="button" onClick={() => s.id && onFollow(s.id)} aria-label={`Follow ${s.name}`} className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-[#f2483a] text-white ring-2 ring-white">
                              <UserPlus className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          {s.alive === false && !s.quit ? <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded border-2 border-[#e0261a] bg-white/85 px-1 text-[10px] font-black text-[#e0261a]">OUT</span> : null}
                          {s.quit ? <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-black/60 px-1 text-[10px] font-black text-white">Quit</span> : null}
                        </span>
                        <span className="mt-1 max-w-[90px] truncate text-[12.5px] font-semibold">{s.name}</span>
                        {s.id !== room.me.id ? (
                          <button type="button" onClick={() => s.id && onLike(s.id)} className="mt-0.5 flex items-center gap-1 text-[12px] text-[#8a94a8]">
                            <ThumbsUp className="h-4 w-4" /> {(s.likes ?? 0) + (s.id ? (likes[s.id] ?? 0) : 0) || ""}
                          </button>
                        ) : (
                          <span className="mt-0.5 text-[11px] font-bold text-[#c98a00]">+{res.exp} EXP</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {room.me.seat >= 0 ? (
                <div className="mt-3 flex items-center justify-center gap-4 text-[14px] font-semibold">
                  {room.me.rated ? (
                    <span className="text-[#8a94a8]">Thanks for rating these words!</span>
                  ) : (
                    <>
                      <button type="button" onClick={() => onRate(true)} className="flex items-center gap-1.5 rounded-full bg-[#e3f8ea] px-4 py-2 text-[#16713b]">
                        <ThumbsUp className="h-4 w-4" /> Nice One
                      </button>
                      <button type="button" onClick={() => onRate(false)} className="flex items-center gap-1.5 rounded-full bg-[#ffe7e5] px-4 py-2 text-[#b3261e]">
                        <ThumbsDown className="h-4 w-4" /> Bad One
                      </button>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ i, x: Math.random() * 100, d: 1.8 + Math.random() * 1.6, c: ["#ffd34d", "#ff6b5e", "#4aa3ff", "#5be08a", "#ff9a1f"][i % 5], r: Math.random() * 360 })), []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {bits.map((b) => (
        <motion.span key={b.i} className="absolute top-0 h-3 w-2 rounded-sm" style={{ left: `${b.x}%`, background: b.c }} initial={{ y: -20, rotate: b.r }} animate={{ y: "105vh", rotate: b.r + 360 }} transition={{ duration: b.d, delay: b.i * 0.05, ease: "easeIn" }} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Seat menu, emotes, room details, people                             */
/* ------------------------------------------------------------------ */

function SeatMenu({
  room,
  seat,
  onClose,
  onThrow,
  onProfile,
  onKick,
  onAdmin,
  onStand,
}: {
  room: SpyRoom;
  seat: number | null;
  onClose: () => void;
  onThrow: (k: "TOMATO" | "FLOWER") => void;
  onProfile: (uid: string) => void;
  onKick: (uid: string) => void;
  onAdmin: (uid: string, on: boolean) => void;
  onStand: () => void;
}) {
  const s = seat !== null ? room.seats[seat] : null;
  const mine = s?.id === room.me.id;
  const admins = room.advanced?.active ? room.advanced.admins : [];
  const targetAdmin = !!s?.id && admins.includes(s.id);
  const targetOwner = s?.id === room.owner;
  const canKick = !!room.me.manage && !mine && !targetOwner && (room.me.owner || !targetAdmin);
  return (
    <BottomSheet open={!!s} onClose={onClose} title={s ? `No.${s.index + 1} ${s.name}` : ""}>
      {s?.id ? (
        <div className="space-y-3 px-5 pb-6">
          <div className="flex items-center gap-3">
            <Face name={s.name} avatarUrl={s.avatarUrl} size={60} />
            <button type="button" onClick={() => onProfile(s.id!)} className="rounded-full bg-white/10 px-4 py-2 text-[14px] font-bold">
              View profile
            </button>
          </div>
          {!mine ? (
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => onThrow("TOMATO")} className="flex items-center justify-center gap-2 rounded-2xl bg-[#3a1512] py-3 text-[15px] font-bold ring-1 ring-[#e8312a]/40">
                <Tomato size={30} /> Tomato
              </button>
              <button type="button" onClick={() => onThrow("FLOWER")} className="flex items-center justify-center gap-2 rounded-2xl bg-[#3a2a08] py-3 text-[15px] font-bold ring-1 ring-[#ffb21e]/40">
                <Marigold size={30} /> Flower
              </button>
            </div>
          ) : null}
          {mine && room.phase === "LOBBY" ? (
            <button type="button" onClick={onStand} className="w-full rounded-2xl bg-white/10 py-3 text-[15px] font-bold">
              Leave this chair
            </button>
          ) : null}
          {!mine && room.me.owner && room.advanced?.active ? (
            <button type="button" onClick={() => onAdmin(s.id!, !targetAdmin)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2b7cf0]/20 py-3 text-[15px] font-bold text-[#9cc8ff]">
              <ShieldCheck className="h-5 w-5" /> {targetAdmin ? "Remove admin" : "Make room admin"}
            </button>
          ) : null}
          {canKick && (room.phase === "LOBBY" || room.phase === "RESULT") ? (
            <button type="button" onClick={() => onKick(s.id!)} className="w-full rounded-2xl bg-[#f2483a]/20 py-3 text-[15px] font-bold text-[#ff8a7e]">
              Remove from room
            </button>
          ) : null}
          <p className="text-center text-[11.5px] text-white/50">Tomatoes and flowers are free. One every 3 seconds.</p>
        </div>
      ) : null}
    </BottomSheet>
  );
}

function EmoteSheet({ open, seated, onClose, onPick }: { open: boolean; seated: boolean; onClose: () => void; onPick: (e: string) => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Emoji">
      <div className="px-5 pb-6">
        {!seated ? <p className="mb-2 rounded-xl bg-white/10 px-3 py-2 text-[12.5px]">Take a chair to show emotes above your picture.</p> : null}
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">Emotes</p>
        <div className="mt-2 grid grid-cols-8 gap-1.5">
          {ANIMATED_EMOTES.map((e) => (
            <motion.button key={e} type="button" disabled={!seated} whileTap={{ scale: 0.75 }} onClick={() => onPick(e)} className="grid aspect-square place-items-center rounded-xl bg-white/[0.07] text-[22px] disabled:opacity-40">
              {e}
            </motion.button>
          ))}
        </div>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">Panda stickers</p>
        <div className="mt-2 grid grid-cols-5 gap-2">
          {STICKER_EMOTES.map((st) => (
            <motion.button key={st.id} type="button" disabled={!seated} whileTap={{ scale: 0.85 }} onClick={() => onPick(st.id)} className="flex flex-col items-center gap-1 disabled:opacity-40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/emotes/${st.id}.webp`} alt="" loading="lazy" className="aspect-square w-full rounded-2xl bg-white/[0.07] object-contain p-1" />
              <span className="w-full truncate text-center text-[9.5px] font-semibold text-white/70">{st.label}</span>
            </motion.button>
          ))}
        </div>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">Games</p>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {GAME_EMOTES.map((g) => (
            <motion.button key={g.id} type="button" disabled={!seated} whileTap={{ scale: 0.85 }} onClick={() => onPick(g.id)} className="flex flex-col items-center gap-1 rounded-2xl bg-white/[0.07] py-2.5 disabled:opacity-40">
              <span className="text-[24px]">{g.icon}</span>
              <span className="text-[10.5px] font-bold text-white/80">{g.label}</span>
            </motion.button>
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}

function PeoplePage({ open, room, onClose, onKick, seatOf }: { open: boolean; room: SpyRoom; onClose: () => void; onKick: (uid: string) => void; seatOf: (uid?: string) => number }) {
  const [people, setPeople] = useState<{ id: string; name: string; avatarUrl?: string; seat: number; owner: boolean; admin?: boolean; guest?: boolean }[]>([]);
  useEffect(() => {
    if (!open) return;
    void spyApi
      .people(room.id)
      .then(setPeople)
      .catch(() => undefined);
  }, [open, room.id, room.version]);
  return (
    <SpyPage open={open} title={`In this room (${people.length || room.people})`} onClose={onClose}>
      <ul className="divide-y divide-[#eef1f6] bg-white">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-5 py-3">
            <Face name={p.name} avatarUrl={p.avatarUrl} size={46} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{p.name}</span>
              <span className="flex items-center gap-1.5 text-[12px] text-[#8a94a8]">
                {p.owner ? <span className="rounded bg-[#fff1e0] px-1.5 font-bold text-[#c25a06]">Owner</span> : null}
                {p.admin ? <span className="rounded bg-[#e6f1ff] px-1.5 font-bold text-[#1d4aa8]">Admin</span> : null}
                {p.guest ? <span className="rounded bg-[#e3f8ea] px-1.5 font-bold text-[#16713b]">Guest</span> : null}
                {p.seat >= 0 || seatOf(p.id) >= 0 ? `Seat ${(p.seat >= 0 ? p.seat : seatOf(p.id)) + 1}` : "Visitor"}
              </span>
            </span>
            {room.me.manage && p.id !== room.me.id && !p.owner && (room.me.owner || !p.admin) && (room.phase === "LOBBY" || p.seat < 0) ? (
              <button type="button" onClick={() => onKick(p.id)} className="rounded-full bg-[#ffe7e5] px-3 py-1.5 text-[12.5px] font-bold text-[#b3261e]">
                Remove
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </SpyPage>
  );
}
