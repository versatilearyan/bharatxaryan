"use client";

/**
 * Private chat with backend users (signed in): the inbox list and the
 * conversation view, in the same look as the demo chat screens. Data and
 * actions come from lib/app/chat-store.tsx.
 */
import { NameText } from "@/components/ui/NameText";
import { openReport } from "@/components/safety/Safety";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PhotoViewer, ViewerImage } from "@/components/ui/PhotoViewer";
import { AnimatePresence, motion } from "framer-motion";
import { getRoomById } from "@/lib/api/voice-rooms";
import { invitePreview, parseInvite } from "@/lib/api/invites";
import { InviteCard } from "@/components/social/Invites";
import { OfficialTick, SystemBubble } from "@/components/sarpanch/Sarpanch";
import { AlertCircle, BellOff, ChevronLeft, Copy, Eye, Flag, ImagePlus, Loader2, MoreVertical, RotateCcw, Send, ShieldCheck, Smile, Trash2, Undo2, Users, X } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { ChatMenuSheet, GroupInfoSheet, useGroupInfo } from "./ChatGroups";
import { useChatWallpaper } from "@/lib/app/chat-wallpaper";
import { manualTopupApi } from "@/lib/api/manual-topup";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { IconButton } from "@/components/ui/kit";
import { usePublicProfile } from "@/components/profile/usePublicProfile";
import { acceptChatRequest, checkChatImage, declineChatRequest, getActiveNow, hideMessage, unsendMessage, loadChatPhoto, openViewOnce, presenceText, type ActivePerson, CHAT_TEXT_MAX, type ChatConversation, type ChatMessage } from "@/lib/api/chat";
import { useChat, type Outgoing } from "@/lib/app/chat-store";
import { usePeople } from "@/lib/app/people";
import { SERVER_USER_PREFIX, serverRoomAppId, useServerPeople, useServerRooms } from "@/lib/app/server-rooms";
import { useApp } from "@/lib/app/store";
import { useStompStatus } from "@/lib/realtime/stomp";
import { vipName } from "@/lib/app/levels";
import { VipBadgeFor } from "@/components/profile/IdTags";

/** A conversation opened by id when the other person isn't known: "srv-conv:<id>". */
export const SERVER_CONV_PREFIX = "srv-conv:";
export const isServerChatTarget = (personId: string) => personId.startsWith(SERVER_USER_PREFIX) || personId.startsWith(SERVER_CONV_PREFIX);

const fmt = (at: number) => (Number.isFinite(at) ? new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");
function dayName(iso: number | string) {
  const d = new Date(iso);
  const t = new Date();
  const y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === t.getFullYear() ? undefined : "numeric" });
}

function ago(iso?: string) {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return "";
  const m = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/* ------------------------------------------------------------------ */
/* Protected images                                                    */
/* ------------------------------------------------------------------ */

function ChatImage({ conversationId, messageId }: { conversationId: string; messageId: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [shown, setShown] = useState(false);
  const [zoom, setZoom] = useState(false);
  const closeZoom = useCallback(() => setZoom(false), []);
  // Only download when it's about to be seen
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let live = true;
    let made: string | null = null;
    setError("");
    loadChatPhoto(conversationId, messageId)
      .then((b) => {
        if (!live) return;
        setShown(false);
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch((e) => live && setError(e instanceof Error && e.message ? e.message : "Couldn't load the image."));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [near, conversationId, messageId, tick]);
  return (
    <span ref={box} className="relative grid min-h-[120px] w-[200px] max-w-full place-items-center overflow-hidden rounded-2xl bg-black/20">
      {url ? (
        <button type="button" onClick={() => setZoom(true)} className="block w-full" aria-label="Open photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Photo" onLoad={() => setShown(true)} className={`block max-h-[280px] w-full object-cover transition-opacity duration-300 ${shown ? "opacity-100" : "opacity-0"}`} />
        </button>
      ) : error ? (
        <button type="button" onClick={() => setTick((n) => n + 1)} className="flex flex-col items-center gap-1 p-3 text-[11.5px] text-cream/80">
          <AlertCircle className="h-5 w-5" aria-hidden />
          {error}
          <span className="font-bold underline">Try again</span>
        </button>
      ) : (
        <span className="absolute inset-0 animate-pulse bg-gradient-to-br from-white/[0.06] via-white/[0.12] to-white/[0.04]" aria-label="Loading image" />
      )}
      <PhotoViewer open={Boolean(zoom && url)} onClose={closeZoom}>
        {url ? <ViewerImage src={url} /> : null}
      </PhotoViewer>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Inbox                                                               */
/* ------------------------------------------------------------------ */

/** "Riya is typing…", "Riya and Dev are typing…", "3 people are typing…" */
export function typingLine(names: string[]) {
  if (!names.length) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}

function InboxRow({ c, onOpen }: { c: ChatConversation; onOpen: (personId: string) => void }) {
  const person = usePeople();
  const known = useServerPeople();
  const chat = useChat();
  const group = c.kind === "GROUP";
  const personId = !group && c.otherUserId ? `${SERVER_USER_PREFIX}${c.otherUserId}` : "";
  // Their public profile (name, photo, look), fetched right away so the picture shows in the list
  usePublicProfile(personId);
  const p = personId ? person(personId) : null;
  // The private name you gave them wins (only you see it)
  const name = (p?.realName ? p.name : undefined) ?? c.otherName ?? (personId && known[personId]?.name) ?? (c.otherUserId ? `User ${c.otherUserId}` : "Chat");
  const unread = c.unreadCount ?? 0;
  const online = !group && c.otherUserId ? (chat.presence[c.otherUserId]?.online ?? c.otherOnline) : false;
  const goToRoom = useGoToRoom();
  const typers = Object.values(chat.typing[c.id] ?? {});
  const lastFrom = group && c.lastSenderId ? (c.lastSenderId === chat.myId ? "You: " : `${(known[`${SERVER_USER_PREFIX}${c.lastSenderId}`]?.name ?? "").split(" ")[0] || "Someone"}: `) : c.lastSenderId && c.lastSenderId === chat.myId ? "You: " : "";
  return (
    <li>
      <motion.button type="button" whileTap={{ scale: 0.985 }} onClick={() => onOpen(personId || `${SERVER_CONV_PREFIX}${c.id}`)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream/[0.03] ${p?.vip ? "bg-gradient-to-r from-gold/[0.10] via-gold/[0.03] to-transparent" : ""}`} aria-label={`${group ? "Group" : "Chat with"} ${name}${unread ? `, ${unread} unread` : ""}`}>
        <span className="relative shrink-0">
          {group ? (
            <span className="grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#7b5cff] to-[#f4515b] text-white">
              {c.otherAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.otherAvatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Users className="h-6 w-6" aria-hidden />
              )}
            </span>
          ) : p ? (
            <span className={`flex rounded-full ${p.vip ? "p-[2px] bg-gradient-to-tr from-[#f2a516] via-[#ffe58a] to-[#f2a516]" : ""}`}>
              <PersonAvatar person={p} size={p.vip ? 48 : 52} />
            </span>
          ) : (
            <span className="block h-[52px] w-[52px] rounded-full bg-surface" />
          )}
          {online ? <span className="absolute bottom-0.5 right-0.5 h-3 w-3 rounded-full bg-speak ring-2 ring-ink" aria-label="Online" /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={`truncate text-[15px] ${p?.vip ? `font-bold ${vipName(p.vip)}` : unread ? "font-bold text-cream" : "font-semibold text-cream/90"}`}><NameText text={name} /></span>
            {p?.vip ? <VipBadgeFor personId={personId} vip={p.vip} size={16} /> : null}
            {c.official ? <OfficialTick className="h-4 w-4" /> : null}
            {c.pinned ? <span className="shrink-0 rounded-full bg-gold/15 px-1.5 py-px text-[9.5px] font-bold text-gold">PINNED</span> : null}
            {c.muted ? <BellOff className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Muted" /> : null}
            <span className="ml-auto shrink-0 text-[11px] text-muted">{ago(c.lastAt)}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className={`truncate text-[13px] ${typers.length ? "text-speak" : unread ? "text-cream/85" : "text-muted"}`}>
              {typers.length ? (group ? typingLine(typers) : "typing…") : c.blockedByMe ? "Blocked" : c.lastMessage ? `${lastFrom}${invitePreview(c.lastMessage)}` : group ? `${c.memberCount ?? ""} members` : ""}
            </span>
            {!typers.length && online && c.otherRoom ? (
              <span
                role="button"
                tabIndex={0}
                aria-label={`Join ${c.otherRoom.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void goToRoom(c.otherRoom!.roomId);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    void goToRoom(c.otherRoom!.roomId);
                  }
                }}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-speak/15 px-2 py-0.5 text-[10.5px] font-bold text-speak ring-1 ring-speak/30 hover:bg-speak/25"
              >
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-speak opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-speak" />
                </span>
                <span className="max-w-[90px] truncate">{c.otherRoom.game ? `🎮 ${c.otherRoom.game}` : `🎙 ${c.otherRoom.name}`}</span>
                <span aria-hidden>›</span>
              </span>
            ) : null}
            {unread ? <span className={`ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[10.5px] font-bold text-white ${c.muted ? "bg-muted/60" : "bg-coral"}`}>{unread}</span> : null}
          </span>
        </span>
      </motion.button>
    </li>
  );
}

/**
 * "Active now": people you chat with or follow who are online, in a row you
 * scroll sideways. Tap: open the chat. People in a room show the room and can
 * be joined straight from here.
 */
/** A face in Active now: their profile is fetched right away, so the real photo (or look) shows without a tap. */
function ActiveAvatar({ userId, avatarUrl }: { userId: string; avatarUrl?: string }) {
  const personId = `${SERVER_USER_PREFIX}${userId}`;
  usePublicProfile(personId);
  const person = usePeople();
  if (avatarUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatarUrl} alt="" className="h-[54px] w-[54px] rounded-full object-cover ring-2 ring-ink" />;
  return (
    <span className="block rounded-full ring-2 ring-ink">
      <PersonAvatar person={{ ...person(personId), frame: "none" }} size={54} />
    </span>
  );
}

function ActiveNow() {
  const { setSheet } = useApp();
  const person = usePeople();
  const chat = useChat();
  const [people, setPeople] = useState<ActivePerson[] | null>(null);
  const load = useCallback(() => {
    getActiveNow()
      .then(setPeople)
      .catch(() => setPeople((p) => p ?? []));
  }, []);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 45_000);
    return () => window.clearInterval(t);
  }, [load]);
  // Someone going offline leaves the row at once; someone coming online reloads it
  const presence = chat.presence;
  useEffect(() => {
    if (!people) return;
    const gone = people.some((p) => presence[p.userId] && presence[p.userId].online === false);
    if (gone) setPeople((list) => (list ?? []).filter((p) => presence[p.userId]?.online !== false));
  }, [presence, people]);
  // Hooks before the early return: called after it, React crashed when the first friend came online
  const goToRoom = useGoToRoom();
  if (!people || people.length === 0) return null;
  const join = (p: ActivePerson) => {
    if (p.room) void goToRoom(p.room.roomId);
  };
  return (
    <section aria-label="Active now" className="pb-2">
      <p className="px-4 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Friends online</p>
      <div className="no-scrollbar flex gap-3.5 overflow-x-auto px-4 pb-1">
        {people.map((p, i) => (
          <motion.div key={p.userId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="flex w-[64px] shrink-0 flex-col items-center gap-1">
            <button type="button" onClick={() => setSheet({ kind: "person", personId: `${SERVER_USER_PREFIX}${p.userId}` })} className="relative" aria-label={`${p.name}'s profile${p.room ? `, in ${p.room.name}` : ""}`}>
              <span className={`block rounded-full p-[2.5px] ${p.room ? "bg-gradient-to-tr from-speak via-[#4fd6a5] to-gold" : "bg-transparent"}`}>
                <ActiveAvatar userId={p.userId} avatarUrl={p.avatarUrl} />
              </span>
              <span className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-speak ring-2 ring-ink" />
            </button>
            <span className="max-w-full truncate text-[11px] text-cream/85">{p.name.split(" ")[0]}</span>
            {p.room ? (
              <button type="button" onClick={() => void join(p)} className="-mt-0.5 max-w-full truncate rounded-full bg-speak/15 px-1.5 py-0.5 text-[9.5px] font-bold text-speak" aria-label={`Join ${p.room.name}`}>
                {p.room.game ? `🎮 ${p.room.game}` : `🎙 ${p.room.name}`} ›
              </button>
            ) : null}
          </motion.div>
        ))}
      </div>
    </section>
  );
}

/** Your conversations from GET /api/v1/chat/conversations. */
export function ServerInbox({ query }: { query: string }) {
  const { inbox, loadInbox } = useChat();
  const { openConversation } = useApp();
  const { rememberPeople } = useServerRooms();
  const known = useServerPeople();
  const person = usePeople();
  // Each time the Chats tab opens
  useEffect(() => {
    loadInbox(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Names and pictures the list sent, for the conversation header and avatars
  useEffect(() => {
    const add: Record<string, { name?: string; avatarUrl?: string }> = {};
    for (const c of inbox.data ?? []) {
      const id = c.otherUserId ? `${SERVER_USER_PREFIX}${c.otherUserId}` : "";
      if (id && (c.otherName || c.otherAvatarUrl) && !known[id]?.name) add[id] = { name: c.otherName, avatarUrl: c.otherAvatarUrl };
    }
    if (Object.keys(add).length) rememberPeople(add);
  }, [inbox.data, known, rememberPeople]);

  const needle = query.trim().toLowerCase();
  const [showRequests, setShowRequests] = useState(false);
  const matches = useMemo(
    () => (inbox.data ?? []).filter((c) => !needle || [c.otherName ?? "", c.otherUserId ? person(`${SERVER_USER_PREFIX}${c.otherUserId}`).name : ""].join(" ").toLowerCase().includes(needle)),
    [inbox.data, needle, person],
  );
  // Message requests from people who aren't your friends live in their own folder
  const requests = matches.filter((c) => c.requestState === "PENDING");
  const list = showRequests ? requests : matches.filter((c) => c.requestState !== "PENDING");
  const requestUnread = requests.reduce((n, c) => n + (c.unreadCount ?? 0), 0);

  return (
    <section aria-label="Your chats">
      {inbox.error ? (
        <div className="mx-4 mb-2 flex items-center gap-3 rounded-2xl bg-surface p-3 text-[12.5px] text-cream/80 ring-1 ring-coral/30" role="alert">
          <span className="min-w-0 flex-1">{inbox.error}</span>
          <button type="button" onClick={() => loadInbox(true)} className="flex shrink-0 items-center gap-1 rounded-full bg-gold/15 px-3 py-1.5 text-[12px] font-bold text-gold">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Retry
          </button>
        </div>
      ) : null}
      {inbox.loading && !inbox.data ? (
        <div className="grid place-items-center py-10" role="status">
          <Loader2 className="h-5 w-5 animate-spin text-gold" aria-label="Loading chats" />
        </div>
      ) : null}
      {!showRequests && !needle ? <ActiveNow /> : null}
      {showRequests ? (
        <div className="flex items-center gap-2 px-4 pb-2">
          <button type="button" onClick={() => setShowRequests(false)} className="rounded-full bg-surface px-3 py-1.5 text-[12px] font-bold text-cream ring-1 ring-line">
            ← Chats
          </button>
          <span className="text-[12px] text-muted">People who aren&apos;t your friends. Reply or accept to move them to your chats.</span>
        </div>
      ) : requests.length ? (
        <button type="button" onClick={() => setShowRequests(true)} className="mx-4 mb-1 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl bg-gradient-to-r from-[#7b5cff]/20 to-coral/10 px-4 py-3 text-left ring-1 ring-[#7b5cff]/30">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-[#7b5cff]/30 text-[18px]" aria-hidden>
            ✉️
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold text-cream">Message requests</span>
            <span className="block text-[12px] text-muted">{requests.length} waiting for your answer</span>
          </span>
          {requestUnread ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-coral px-1.5 text-[10.5px] font-bold text-white">{requestUnread}</span> : null}
        </button>
      ) : null}
      <ul>
        {list.map((c) => (
          <InboxRow key={c.id} c={c} onOpen={openConversation} />
        ))}
      </ul>
      {showRequests && requests.length === 0 ? <p className="px-6 pt-8 text-center text-sm text-muted">No message requests.</p> : null}
      {inbox.data && inbox.data.length === 0 ? <p className="px-6 pt-10 text-center text-sm text-muted">No chats yet. Open someone&apos;s profile and tap Chat to start one.</p> : null}
      {inbox.data && inbox.data.length > 0 && list.length === 0 ? <p className="px-4 pt-10 text-center text-sm text-muted">No chats match “{query}”.</p> : null}
    </section>
  );
}

/** Opens a public room someone is in (from the chat list or Active now). */
function useGoToRoom() {
  const { openRoom, toast } = useApp();
  const { addCreated } = useServerRooms();
  return async (roomId: string) => {
    try {
      const v = await getRoomById(roomId);
      addCreated(v);
      openRoom(serverRoomAppId(v.id));
    } catch {
      toast("That room isn't open any more.", "error");
    }
  };
}

/* ------------------------------------------------------------------ */
/* Conversation                                                        */
/* ------------------------------------------------------------------ */

/**
 * A View Once photo. The recipient taps to open it full screen, once; closing it ends it for good. The sender sees
 * whether it was opened. (Screenshots can't be blocked on every phone, so nothing here promises that.)
 */
function ViewOnceBubble({ m, mine }: { m: ChatMessage; mine: boolean }) {
  const { toast } = useApp();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const state = gone ? "OPENED" : m.viewOnce ?? "SENT";
  const canOpen = !mine && state === "SENT";
  const open = async () => {
    if (!canOpen || busy) return;
    setBusy(true);
    try {
      const blob = await openViewOnce(m.conversationId, m.id);
      setUrl(URL.createObjectURL(blob));
      setGone(true);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Photo abhi nahi khuli. Phir try karo.", "error");
      setGone(true);
    } finally {
      setBusy(false);
    }
  };
  const close = useCallback(() => {
    setUrl((u) => {
      if (u) URL.revokeObjectURL(u);
      return null;
    });
  }, []);
  const label = mine
    ? state === "OPENED" ? "Khul gayi" : state === "EXPIRED" ? "Expire ho gayi" : "Bheji gayi · abhi nahi khuli"
    : state === "OPENED" ? "Dekh li" : state === "EXPIRED" ? "Expire ho gayi" : busy ? "Khul rahi hai…" : "Kholne ke liye tap karo";
  return (
    <>
      <button type="button" onClick={() => void open()} disabled={!canOpen || busy} className="flex items-center gap-2 px-2 py-1.5 text-left disabled:cursor-default">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ring-2 ${state === "SENT" ? "ring-current" : "ring-current/30 opacity-60"}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
        </span>
        <span className="leading-tight">
          <span className="block text-[13.5px] font-bold">View once photo</span>
          <span className="block text-[11.5px] opacity-70">{label}</span>
        </span>
      </button>
      <PhotoViewer open={Boolean(url)} onClose={close} label="View once photo">
        {url ? (
          <div className="relative flex h-full w-full items-center justify-center" onContextMenu={(e) => e.preventDefault()}>
            <ViewerImage src={url} alt="View once photo" />
            <span className="pointer-events-none absolute inset-x-0 z-10 bottom-[calc(max(var(--sb,0px),var(--sab,0px))+84px)] text-center text-[12px] font-semibold text-white/80">
              Band karte hi yeh photo hamesha ke liye chali jaayegi
            </span>
          </div>
        ) : null}
      </PhotoViewer>
    </>
  );
}

function Bubble({ m, mine, from, onHold }: { m: ChatMessage; mine: boolean; from?: string; onHold?: (m: ChatMessage) => void }) {
  if (m.type === "VIEW_ONCE")
    return (
      <div className={`flex ${mine ? "justify-end" : "justify-start"}`} data-message-id={m.id}>
        <div className={`max-w-[78%] rounded-3xl p-1.5 shadow-sm ${mine ? "rounded-br-md bg-gradient-to-br from-[#f2cf8c] to-[#d9a84f] text-[#2a1a0c]" : "rounded-bl-md bg-[#2c2530] text-cream ring-1 ring-white/5"}`}>
          {from ? <span className="block px-2 pt-1 text-[11.5px] font-bold text-gold">{from}</span> : null}
          <ViewOnceBubble m={m} mine={mine} />
          <span className={`block px-2 text-right text-[10px] ${mine ? "text-[#2a1a0c]/55" : "text-cream/40"}`}>{fmt(m.at)}</span>
        </div>
      </div>
    );
  const image = m.type === "IMAGE";
  const invite = image ? null : parseInvite(m.text);
  // Hold a message (phone) or right-click it (computer) for Unsend / Delete for me / Copy
  const timer = useRef<number | null>(null);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div
      className={`flex ${mine ? "justify-end" : "justify-start"} select-none`}
      data-message-id={m.id}
      onPointerDown={() => {
        cancel();
        timer.current = window.setTimeout(() => onHold?.(m), 450);
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onPointerMove={cancel}
      onContextMenu={(e) => {
        e.preventDefault();
        cancel();
        onHold?.(m);
      }}
    >
      <div className={`max-w-[78%] rounded-3xl ${image || invite ? "p-1.5" : "px-3.5 py-2"} text-[14px] leading-snug shadow-sm ${mine ? "rounded-br-md bg-gradient-to-br from-[#f2cf8c] to-[#d9a84f] text-[#2a1a0c]" : "rounded-bl-md bg-[#2c2530] text-cream ring-1 ring-white/5"}`}>
        {from ? <span className={`block text-[11.5px] font-bold text-gold ${image ? "px-2 pt-1" : ""}`}>{from}</span> : null}
        {image ? (
          <ChatImage conversationId={m.conversationId} messageId={m.id} />
        ) : invite ? (
          <InviteCard inv={invite} mine={mine} />
        ) : (
          <span className="whitespace-pre-wrap break-words">{m.text ?? ""}</span>
        )}
        <span className={`ml-2 inline-block translate-y-0.5 text-[10px] ${mine ? "text-[#2a1a0c]/55" : "text-cream/40"} ${image ? "px-2" : ""}`}>{fmt(m.at)}</span>
      </div>
    </div>
  );
}

/** Options for a message you hold: take it back for everyone (yours only), delete it for yourself, copy the text. */
function MessageSheet({ m, mine, onClose }: { m: ChatMessage | null; mine: boolean; onClose: () => void }) {
  const chat = useChat();
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  // Keep the message while the sheet slides away
  const last = useRef<ChatMessage | null>(null);
  if (m) last.current = m;
  const msg = m ?? last.current;
  if (!msg) return null;
  const act = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await f();
      chat.dropMessage(msg.conversationId, msg.id);
      toast(done);
      onClose();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "That didn't work.", "error");
    } finally {
      setBusy(false);
    }
  };
  const Row = ({ icon, label, sub, onClick, danger }: { icon: React.ReactNode; label: string; sub?: string; onClick: () => void; danger?: boolean }) => (
    <button type="button" disabled={busy} onClick={onClick} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left hover:bg-cream/[0.04] disabled:opacity-60 ${danger ? "text-coral" : "text-cream"}`}>
      <span className={`grid h-9 w-9 place-items-center rounded-full ${danger ? "bg-coral/10" : "bg-cream/[0.07]"}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold">{label}</span>
        {sub ? <span className="block text-[11.5px] text-muted">{sub}</span> : null}
      </span>
    </button>
  );
  return (
    <BottomSheet open={Boolean(m)} onClose={onClose} title="Message">
      <div className="px-3 pb-6">
        {msg.type === "TEXT" && msg.text ? (
          <Row
            icon={<Copy className="h-4 w-4" />}
            label="Copy"
            onClick={() => {
              void navigator.clipboard?.writeText(msg.text ?? "").catch(() => undefined);
              toast("Copied");
              onClose();
            }}
          />
        ) : null}
        {!mine && msg.senderId ? (
          <Row
            icon={<Flag className="h-4 w-4" />}
            label="Report"
            sub="Tell us if this message breaks the rules"
            danger
            onClick={() => {
              openReport({ type: "MESSAGE", userId: msg.senderId, ref: msg.id, name: "this message", snippet: msg.type === "TEXT" ? msg.text : "[photo]" });
              onClose();
            }}
          />
        ) : null}
        <Row icon={<Trash2 className="h-4 w-4" />} label="Delete for me" sub="Only removed from your screen" onClick={() => void act(() => hideMessage(msg.conversationId, msg.id), "Message deleted")} />
        {mine ? (
          <Row
            icon={<Undo2 className="h-4 w-4" />}
            label="Unsend"
            sub="Removed for everyone in this chat"
            danger
            onClick={() => window.confirm("Unsend this message? It will be removed for everyone in this chat.") && void act(() => unsendMessage(msg.conversationId, msg.id), "Message unsent")}
          />
        ) : null}
      </div>
    </BottomSheet>
  );
}

function PendingImage({ o, onRetry, onDiscard }: { o: Outgoing; onRetry: () => void; onDiscard: () => void }) {
  return (
    <div className="flex justify-end">
      <div className="relative max-w-[78%] rounded-3xl rounded-br-lg bg-coral/60 p-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {o.previewUrl ? <img src={o.previewUrl} alt="Photo being sent" className="block max-h-[280px] w-[200px] rounded-2xl object-cover opacity-70" /> : null}
        <span className="mt-1 flex items-center justify-end gap-2 px-2 text-[11px] text-white">
          {o.status === "sending" ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> {o.viewOnce ? "View once bhej rahe hain…" : "Sending…"}
            </>
          ) : o.status === "checking" ? (
            <>
              <ShieldCheck className="h-3 w-3" aria-hidden /> {o.review ? "Team check karegi, thoda time lagega" : "Check ho rahi hai…"}
            </>
          ) : (
            <>
              <span role="alert">{o.error ?? "Not sent"}</span>
              {o.final ? null : (
                <button type="button" onClick={onRetry} className="font-bold underline">
                  Retry
                </button>
              )}
              <button type="button" onClick={onDiscard} aria-label="Remove">
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

/** A conversation with a backend user (or by conversation id). */
export function ServerConversationView({ personId }: { personId: string }) {
  const { pop, setSheet, push } = useApp();
  const chat = useChat();
  const person = usePeople();
  const status = useStompStatus();
  const userId = personId.startsWith(SERVER_USER_PREFIX) ? personId.slice(SERVER_USER_PREFIX.length) : null;
  const [convId, setConvId] = useState<string | null>(personId.startsWith(SERVER_CONV_PREFIX) ? personId.slice(SERVER_CONV_PREFIX.length) : null);
  const [openError, setOpenError] = useState("");
  const [attempt, setAttempt] = useState(0);
  usePublicProfile(userId ? personId : "");
  const p = userId ? person(personId) : null;
  const name = p?.name ?? "Chat";

  // Find or create the conversation with this person
  useEffect(() => {
    if (!userId) return;
    let live = true;
    setOpenError("");
    chat
      .conversationWith(userId)
      .then((id) => live && setConvId(id))
      .catch((e) => live && setOpenError(e instanceof Error ? e.message : "Couldn't open this chat."));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, attempt]);

  const { openThread, closeThread } = chat;
  useEffect(() => {
    if (!convId) return;
    openThread(convId);
    return () => closeThread(convId);
  }, [convId, openThread, closeThread]);

  // The chat as the list knows it: group or direct, muted, blocked, who's online
  const conv = convId ? chat.inbox.data?.find((c) => c.id === convId) : undefined;
  const group = conv?.kind === "GROUP";
  // Sarpanch / Munshi ji: read-only. An Official ID (001, 002, ...) has the blue tick but is a normal chat: anyone can write
  const readOnly = Boolean(conv?.systemConversation);
  const official = readOnly || Boolean(conv?.official);
  const { info: groupInfo, setInfo: setGroupInfo } = useGroupInfo(convId, Boolean(group));
  const [infoOpen, setInfoOpen] = useState(false);
  const [sel, setSel] = useState<ChatMessage | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const otherId = userId ?? conv?.otherUserId ?? null;
  const { watchPresence, loadInbox } = chat;
  useEffect(() => {
    if (!chat.inbox.data) loadInbox();
  }, [chat.inbox.data, loadInbox]);
  useEffect(() => {
    if (otherId && !group) watchPresence([otherId]);
  }, [otherId, group, watchPresence]);
  const typers = convId ? Object.values(chat.typing[convId] ?? {}) : [];
  const memberName = (id?: string) => (id ? (groupInfo?.members.find((m) => m.userId === id)?.name ?? person(`${SERVER_USER_PREFIX}${id}`).name) : "");
  const blocked = conv?.blockedByMe ? "byMe" : conv?.blockedMe ? "me" : null;

  const thread = convId ? chat.threads[convId] : undefined;
  const messages = thread?.messages ?? [];
  const pending = chat.outgoing.filter((o) => o.conversationId === convId);
  const pendingImages = pending.filter((o) => o.kind === "image");
  const failedText = pending.find((o) => o.kind === "text" && o.status === "failed");

  const [draft, setDraft] = useState("");
  const [tray, setTray] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pickError, setPickError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const wallpaper = useChatWallpaper(convId);
  const keepFrom = useRef<{ height: number; top: number } | null>(null);
  const lastId = messages[messages.length - 1]?.id;

  // Older page loaded: keep what you were looking at in place
  useLayoutEffect(() => {
    const el = scroller.current;
    const k = keepFrom.current;
    if (el && k) {
      el.scrollTop = el.scrollHeight - k.height + k.top;
      keepFrom.current = null;
    }
  }, [messages.length]);
  // New newest message (or first load): to the bottom
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId, pendingImages.length]);

  const loadOlder = () => {
    const el = scroller.current;
    if (!convId || !el) return;
    keepFrom.current = { height: el.scrollHeight, top: el.scrollTop };
    void chat.loadOlder(convId);
  };

  const send = async () => {
    const t = draft.trim();
    if (!t || !convId || busy) return;
    if (failedText) chat.discard(failedText.tempId);
    setPickError("");
    setBusy(true);
    const ok = await chat.sendText(convId, t);
    setBusy(false);
    // The text stays in the box until the server has it
    if (ok) setDraft("");
  };

  // 1-to-1 chats: a picked photo waits in a little bar (send normally, or as View Once); groups send it straight away
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const clearPicked = () =>
    setPicked((p) => {
      if (p) URL.revokeObjectURL(p.url);
      return null;
    });
  const pick = (f: File | undefined) => {
    if (!f || !convId) return;
    const err = checkChatImage(f);
    setPickError(err);
    if (err) return;
    if (group) void chat.sendImage(convId, f);
    else setPicked({ file: f, url: URL.createObjectURL(f) });
  };
  const sendPicked = (viewOnce: boolean) => {
    if (!picked || !convId) return;
    void chat.sendImage(convId, picked.file, viewOnce);
    setPicked((p) => {
      if (p) URL.revokeObjectURL(p.url);
      return null;
    });
  };

  const live = status === "connected" ? "" : status === "connecting" || status === "reconnecting" ? "Connecting…" : status === "auth-failed" ? "Live updates off. Sign in again." : "";

  return (
    <div className="flex h-full flex-col bg-ink">
      <header className="pt-safe border-b border-line bg-ink/95">
        <div className="flex h-14 items-center gap-2 px-2">
          <IconButton label="Back" onClick={pop} className="!bg-transparent">
            <ChevronLeft className="h-6 w-6" />
          </IconButton>
          <button type="button" disabled={!userId && !group} onClick={() => (readOnly ? (conv?.systemKind === "MUNSHI" ? setSheet({ kind: "ticket" }) : push({ kind: "sarpanch" })) : group ? setInfoOpen(true) : setSheet({ kind: "person", personId }))} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
            {group ? (
              <span className="grid h-[38px] w-[38px] shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#7b5cff] to-[#f4515b] text-white">
                {(groupInfo?.imageUrl ?? conv?.otherAvatarUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={groupInfo?.imageUrl ?? conv?.otherAvatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Users className="h-5 w-5" aria-hidden />
                )}
              </span>
            ) : p ? (
              <span className="relative shrink-0">
                <PersonAvatar person={p} size={38} />
                {otherId && chat.presence[otherId]?.online ? <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-speak ring-2 ring-ink" /> : null}
              </span>
            ) : null}
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <span className={`truncate text-[15px] font-bold ${!group && p?.vip ? vipName(p.vip) : "text-cream"}`}>{group ? (groupInfo?.name ?? conv?.otherName ?? "Group") : <NameText text={name} />}</span>
                {!group && p?.vip ? <VipBadgeFor personId={personId} vip={p.vip} size={16} /> : null}
              </span>
              <span className={`block truncate text-[11px] ${typers.length ? "text-speak" : "text-muted"}`} role="status">
                {live ||
                  (typers.length
                    ? group
                      ? typingLine(typers)
                      : "typing…"
                    : group
                      ? `${groupInfo?.members.length ?? conv?.memberCount ?? ""} members${groupInfo ? ` · ${groupInfo.members.filter((m) => (chat.presence[m.userId] ?? m).online).length} online` : ""}`
                      : presenceText(otherId ? chat.presence[otherId] : undefined))}
              </span>
            </span>
          </button>
          {conv ? (
            <IconButton label={group ? "Group info" : "Chat options"} onClick={() => (group ? setInfoOpen(true) : setMenuOpen(true))} className="!bg-transparent">
              <MoreVertical className="h-5 w-5" />
            </IconButton>
          ) : null}
        </div>
      </header>

      <div
        ref={scroller}
        className="app-scroll min-h-0 flex-1 space-y-2 px-3 py-4"
        aria-live="polite"
        data-chat-bg={wallpaper ? "on" : undefined}
        style={wallpaper ? { backgroundImage: `linear-gradient(rgba(8,6,12,0.45), rgba(8,6,12,0.55)), url(${wallpaper})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
      >
        {openError ? (
          <div className="mx-auto flex max-w-[300px] flex-col items-center gap-2 pt-10 text-center text-[13px] text-cream/80" role="alert">
            {openError}
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-full bg-gold/15 px-4 py-1.5 text-[12px] font-bold text-gold">
              Try again
            </button>
          </div>
        ) : null}
        {thread && thread.nextPage !== null && thread.nextPage > 0 ? (
          <div className="flex justify-center">
            <button type="button" onClick={loadOlder} disabled={thread.loadingOlder} className="flex items-center gap-1.5 rounded-full bg-cream/[0.06] px-3 py-1 text-[11.5px] font-semibold text-cream/80">
              {thread.loadingOlder ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null} Load earlier messages
            </button>
          </div>
        ) : null}
        {(!convId && !openError) || (thread?.loading && messages.length === 0) ? (
          <div className="grid place-items-center pt-10" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-gold" aria-label="Loading messages" />
          </div>
        ) : null}
        {thread?.error ? (
          <p className="mx-auto w-fit rounded-full bg-coral/10 px-3 py-1 text-center text-[11.5px] text-coral" role="alert">
            {thread.error}{" "}
            <button type="button" onClick={() => convId && openThread(convId)} className="font-bold underline">
              Retry
            </button>
          </p>
        ) : null}
        {thread && !thread.loading && !thread.error && messages.length === 0 && pendingImages.length === 0 ? <p className="pt-10 text-center text-[13px] text-muted">No messages yet. Say hi 👋</p> : null}
        {messages.map((m, i) => {
          const mine = Boolean(chat.myId && m.senderId === chat.myId);
          // Groups: the sender's name over the first of their messages in a row
          const from = group && !mine && messages[i - 1]?.senderId !== m.senderId ? memberName(m.senderId) : undefined;
          const prevAt = messages[i - 1]?.at;
          const newDay = !prevAt || new Date(prevAt).toDateString() !== new Date(m.at).toDateString();
          const sep = newDay ? (
            <div key={`d${m.id}`} className="my-3 flex justify-center">
              <span className="rounded-full bg-black/40 px-3 py-1 text-[11px] font-semibold text-cream/70">{dayName(m.at)}</span>
            </div>
          ) : null;
          if (m.type === "SYSTEM") return <Fragment key={m.id}>{sep}<SystemBubble m={m} /></Fragment>;
          return <Fragment key={m.id}>{sep}<Bubble m={m} mine={mine} from={from} onHold={setSel} /></Fragment>;
        })}
        {typers.length ? (
          <div className="flex justify-start" aria-live="polite">
            <span className="flex items-center gap-1.5 rounded-3xl rounded-bl-lg bg-surface px-3.5 py-2.5 text-[12px] text-muted">
              <span className="flex gap-0.5" aria-hidden>
                {[0, 1, 2].map((d) => (
                  <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-cream/60" animate={{ y: [0, -3, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: d * 0.15 }} />
                ))}
              </span>
              {group ? typingLine(typers) : `${name} is typing`}
            </span>
          </div>
        ) : null}
        {pendingImages.map((o) => (
          <PendingImage key={o.tempId} o={o} onRetry={() => chat.retry(o.tempId)} onDiscard={() => chat.discard(o.tempId)} />
        ))}
      </div>

      {!blocked && !group && conv?.requestState === "PENDING" && convId ? (
        <div className="border-t border-line bg-[#7b5cff]/10 px-4 py-3" role="status">
          <p className="text-center text-[12.5px] text-cream/85">
            <b>{name}</b> isn&apos;t your friend yet and sent you a message request. Reply or accept to chat.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void declineChatRequest(convId).then(() => (loadInbox(true), pop())).catch(() => undefined)} className="h-9 rounded-full bg-white/10 text-[13px] font-bold text-cream">
              Delete
            </button>
            <button type="button" onClick={() => void acceptChatRequest(convId).then(() => loadInbox(true)).catch(() => undefined)} className="h-9 rounded-full bg-gradient-to-r from-[#7b5cff] to-coral text-[13px] font-bold text-white">
              Accept
            </button>
          </div>
        </div>
      ) : null}
      {!blocked && !group && conv && conv.requestState !== "PENDING" && conv.theirRequestState && conv.theirRequestState !== "ACCEPTED" && messages.some((m) => m.senderId === chat.myId) ? (
        <div className="border-t border-line bg-cream/[0.04] px-4 py-2.5 text-center text-[12px] text-muted" role="status">
          ✉️ Message request sent. You can send more once {name} accepts it or you become friends.
        </div>
      ) : null}
      {blocked ? (
        <div className="border-t border-line bg-cream/[0.04] px-4 py-2.5 text-center text-[12.5px] text-muted" role="status">
          {blocked === "byMe" ? (
            <>
              You blocked {name}.{" "}
              <button type="button" onClick={() => setMenuOpen(true)} className="font-bold text-gold underline">
                Unblock
              </button>
            </>
          ) : (
            "You can't reply to this chat."
          )}
        </div>
      ) : null}
      {convId && group ? <GroupInfoSheet open={infoOpen} onClose={() => setInfoOpen(false)} conversationId={convId} group={groupInfo} onChanged={setGroupInfo} /> : null}
      <MessageSheet m={sel} mine={Boolean(sel && chat.myId && sel.senderId === chat.myId)} onClose={() => setSel(null)} />
      {!group ? <ChatMenuSheet open={menuOpen} onClose={() => setMenuOpen(false)} c={conv} name={name} personId={personId} /> : null}
      {failedText || pickError ? (
        <p className="border-t border-line bg-coral/10 px-4 py-2 text-[12px] font-semibold text-coral" role="alert">
          {failedText?.error ?? pickError}
        </p>
      ) : null}
      {readOnly ? (
        <div className="pb-safe border-t border-line bg-ink/95 px-4 py-3 text-center text-[12px] text-muted" role="status">
          <span className="inline-flex items-center gap-1">
            <OfficialTick className="h-3.5 w-3.5" /> Official messages from Panchayat. You can&apos;t reply here.
          </span>
          {conv?.systemKind === "MUNSHI" ? <MunshiDesk /> : null}
        </div>
      ) : (
      <form
        className="pb-safe border-t border-white/10 bg-black/45 backdrop-blur-md"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {tray ? (
          <div className="grid grid-cols-8 gap-1 border-b border-white/10 px-3 py-2">
            {["🙏", "😂", "👍", "🔥", "❤️", "😍", "🎉", "👏", "😎", "🤝", "🪔", "🏏", "☕", "🎶", "😅", "🥳"].map((e) => (
              <button key={e} type="button" onClick={() => setDraft((d) => d + e)} className="grid h-9 place-items-center rounded-xl text-[22px] active:bg-white/10">
                {e}
              </button>
            ))}
          </div>
        ) : null}
        {picked ? (
          // The picked photo as a card: a big preview (X to drop it), then the two ways to send, each a full half-width button,
          // so nothing squeezes or wraps on a narrow phone
          <div className="border-b border-white/5 px-3 pb-3 pt-2.5">
            <div className="relative mx-auto w-fit max-w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={picked.url} alt="Photo to send" className="block max-h-44 max-w-full rounded-2xl object-contain ring-1 ring-white/10" />
              <button type="button" onClick={clearPicked} aria-label="Cancel" className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => sendPicked(true)} className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 text-[13px] font-bold text-cream ring-1 ring-gold/30 active:bg-white/15">
                <Eye className="h-4 w-4 shrink-0" /> <span className="truncate">View once</span>
              </button>
              <button type="button" onClick={() => sendPicked(false)} className="flex h-11 min-w-0 items-center justify-center rounded-full bg-gradient-to-b from-[#f2cf8c] to-[#d9a84f] px-3 text-[13px] font-extrabold text-[#2a1a0c] active:brightness-95">
                <span className="truncate">Photo bhejo</span>
              </button>
            </div>
            <p className="mt-1.5 text-center text-[11px] text-cream/50">View once: saamne wala sirf ek baar dekh paayega</p>
          </div>
        ) : null}
        <div className="flex items-center gap-2 px-3 py-2.5">
          <IconButton label="Send a photo" onClick={() => fileInput.current?.click()}>
            <ImagePlus className="h-5 w-5" />
          </IconButton>
          <IconButton label="Emoji" onClick={() => setTray((v) => !v)}>
            <Smile className="h-5 w-5" />
          </IconButton>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            aria-label="Photo to send"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (convId) chat.setTyping(convId, e.target.value.trim().length > 0);
            }}
            onBlur={() => convId && chat.setTyping(convId, false)}
            placeholder={`Message ${group ? (groupInfo?.name ?? conv?.otherName ?? "the group") : name}`}
            aria-label={`Message ${group ? (groupInfo?.name ?? "the group") : name}`}
            maxLength={CHAT_TEXT_MAX}
            disabled={busy || !convId || Boolean(blocked)}
            className="h-11 min-w-0 flex-1 rounded-full bg-white/10 px-4 text-[14.5px] text-cream placeholder:text-cream/40 focus:ring-1 focus:ring-gold/50 focus:outline-none disabled:opacity-60"
          />
          <motion.button whileTap={{ scale: 0.9 }} type="submit" disabled={!draft.trim() || busy || !convId || Boolean(blocked)} aria-label="Send" className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-[#f2cf8c] to-[#d9a84f] text-[#2a1a0c] disabled:opacity-40">
            {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Send className="h-[18px] w-[18px]" />}
          </motion.button>
        </div>
      </form>
      )}
    </div>
  );
}

/** Munshi ji's chat (the payments desk): start a UPI top-up or a payment ticket; every step comes back here as an automated message. */
function MunshiDesk() {
  const { setSheet } = useApp();
  const [on, setOn] = useState(false);
  const [who, setWho] = useState("Munshi ji");
  useEffect(() => {
    let live = true;
    manualTopupApi
      .info()
      .then((i) => {
        if (!live) return;
        setWho(i.name);
        setOn(i.enabled);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="mt-2 grid gap-2">
      {on ? (
        <button type="button" onClick={() => setSheet({ kind: "topup" })} className="block w-full rounded-full bg-emerald-500/15 py-2.5 text-[13px] font-bold text-emerald-200 ring-1 ring-emerald-400/30">
          💰 Top up coins with {who} (UPI)
        </button>
      ) : null}
      <button type="button" onClick={() => setSheet({ kind: "ticket" })} className="block w-full rounded-full bg-cream/10 py-2.5 text-[13px] font-bold text-cream ring-1 ring-white/10">
        🎫 Payment problem? Raise a ticket
      </button>
    </div>
  );
}
