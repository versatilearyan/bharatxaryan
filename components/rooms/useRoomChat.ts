"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readRoomChat, readRoomChatDeleted, roomChatSend, roomChatTopic, sendRoomChatHttp, unsendRoomChat, type RoomChatMessage } from "@/lib/api/voice-room-chat";
import { SERVER_USER_PREFIX, useServerRooms } from "@/lib/app/server-rooms";
import { ME_ID } from "@/lib/app/store";
import type { RoomMessage } from "@/lib/app/types";
import { publish, subscribe, useStompStatus } from "@/lib/realtime/stomp";
import { sendRoomChatImage } from "@/lib/api/social";

/** Room chat lines from the server have ids starting with this. */
export const SERVER_CHAT_PREFIX = "srv-chat:";
/** A room chat line's id, from the server's message id (and back: undefined for lines the server gave no id). */
export const chatLineId = (messageId: string) => `${SERVER_CHAT_PREFIX}id:${messageId}`;
export const chatMessageId = (lineId: string) => (lineId.startsWith(`${SERVER_CHAT_PREFIX}id:`) ? lineId.slice(SERVER_CHAT_PREFIX.length + 3) : undefined);

/**
 * A backend room's text chat: only what's said after you join (no earlier
 * chat), live over STOMP, line by line. Each message is delivered once (by the
 * server's id, or sender + time + text when it has none), scoped to this room.
 * Sending goes to STOMP only; your line appears when the server broadcasts it.
 *
 * `ready`: your join has gone through (the voice call is up), so the room's
 * chat is yours to read. `deliver(list, history)` adds lines to the room's
 * message list (history goes before any live lines already shown).
 */
const REJECTED_TEXT = "Community rules ki wajah se yeh photo nahi bheji gayi.";

export function useServerRoomChat(roomId: string | null, ready: boolean, myId: string | undefined, deliver: (list: RoomMessage[], history: boolean) => void, onSendError?: (message: string) => void, onDeleted?: (lineId: string) => void) {
  const deletedRef = useRef(onDeleted);
  deletedRef.current = onDeleted;
  const sendErrorRef = useRef(onSendError);
  sendErrorRef.current = onSendError;
  const { rememberPeople } = useServerRooms();
  const [historyError, setHistoryError] = useState("");
  const seen = useRef(new Set<string>());
  const status = useStompStatus();
  const deliverRef = useRef(deliver);
  deliverRef.current = deliver;
  const remember = useRef(rememberPeople);
  remember.current = rememberPeople;

  const toLines = useCallback(
    (list: RoomChatMessage[]): RoomMessage[] => {
      const out: RoomMessage[] = [];
      const names: Record<string, { name: string }> = {};
      for (const m of list) {
        if (seen.current.has(m.key)) continue;
        seen.current.add(m.key);
        const authorId = m.senderId && myId && m.senderId === myId ? ME_ID : `${SERVER_USER_PREFIX}${m.senderId ?? "unknown"}`;
        if (authorId !== ME_ID && m.senderName) names[authorId] = { name: m.senderName };
        out.push({ id: `${SERVER_CHAT_PREFIX}${m.key}`, kind: "text", authorId, text: m.text, imageUrl: m.imageUrl, official: m.official });
      }
      if (Object.keys(names).length) remember.current(names);
      return out;
    },
    [myId],
  );

  // A new room starts clean
  useEffect(() => {
    seen.current = new Set();
    setHistoryError("");
  }, [roomId]);

  // Live messages for this room only, while you're in it
  useEffect(() => {
    if (!roomId || !ready) return;
    return subscribe(roomChatTopic(roomId), (body) => {
      const gone = readRoomChatDeleted(body);
      if (gone) {
        deletedRef.current?.(chatLineId(gone));
        return;
      }
      const m = readRoomChat(body);
      if (!m || (m.roomId && m.roomId !== roomId)) return;
      const lines = toLines([m]);
      if (lines.length) deliverRef.current(lines, false);
    });
  }, [roomId, ready, toLines]);

  // No earlier chat: like a real room, you only see what's said after you walk in.
  // New lines arrive one by one, live, as people send them.

  /** Send a line. Resolves to an error message, or "" when it went out. */
  const send = useCallback(
    (text: string): string => {
      if (!roomId) return "Chat isn't available here.";
      if (!ready) return "Wait until you've joined the room.";
      try {
        publish(roomChatSend(roomId), { message: text });
        return "";
      } catch {
        // The live connection is reconnecting: send over plain HTTP instead, and show the line from the answer
        sendRoomChatHttp(roomId, text)
          .then((m) => {
            if (!m) return;
            const lines = toLines([m]);
            if (lines.length) deliverRef.current(lines, false);
          })
          .catch((e) => sendErrorRef.current?.(e instanceof Error && e.message ? e.message : "Couldn't send. Try again."));
        return "";
      }
    },
    [roomId, ready, toLines],
  );

  /**
   * Send a photo (JPG or PNG, up to 8 MB). Everyone sees it arrive on the room's chat topic.
   * With AI moderation on the server answers "being checked" first: this returns "pending", the photo reaches the room
   * only once it passes, and a rejected one is reported here (onSendError) and never shown to anyone.
   */
  const sendImage = useCallback(
    async (file: File, onProgress?: (p: number) => void): Promise<string> => {
      if (!roomId) return "Chat isn't available here.";
      if (!ready) return "Wait until you've joined the room.";
      if (!/^image\/(jpe?g|png)$/i.test(file.type) && !/\.(jpe?g|png)$/i.test(file.name)) return "Send a JPG or PNG photo.";
      try {
        const res = await sendRoomChatImage(roomId, file, onProgress);
        const mod = (res as { moderation?: { mediaId?: unknown; status?: unknown } } | null)?.moderation;
        if (mod) {
          const status = String(mod.status ?? "");
          if (status === "REJECTED") return REJECTED_TEXT;
          if (status === "APPROVED") return "";
          // Being checked: wait for the verdict (the approved photo itself arrives on the room's chat topic)
          const mediaId = String(mod.mediaId ?? "");
          let stop: (() => void) | null = null;
          const timer = window.setTimeout(() => stop?.(), 15 * 60_000);
          stop = subscribe("/user/queue/notify", (body) => {
            const b = body as { type?: string; mediaId?: string };
            if (!b?.type?.startsWith("MEDIA_") || String(b.mediaId) !== mediaId) return;
            if (b.type === "MEDIA_MANUAL_REVIEW") return;
            if (b.type === "MEDIA_REJECTED") sendErrorRef.current?.(REJECTED_TEXT);
            else if (b.type === "MEDIA_FAILED") sendErrorRef.current?.("Photo nahi bheji ja saki. Try again.");
            window.clearTimeout(timer);
            stop?.();
          });
          return "pending";
        }
        const m = readRoomChat(res);
        if (m) {
          const lines = toLines([m]);
          if (lines.length) deliverRef.current(lines, false);
        }
        return "";
      } catch (e) {
        return e instanceof Error && e.message ? e.message : "Couldn't send the photo.";
      }
    },
    [roomId, ready, toLines],
  );

  /** Unsend your own line. Resolves to an error message, or "" when it's gone for everyone. */
  const unsend = useCallback(
    async (lineId: string): Promise<string> => {
      const id = chatMessageId(lineId);
      if (!roomId || !id) return "This message can't be unsent.";
      try {
        await unsendRoomChat(roomId, id);
        deletedRef.current?.(lineId);
        return "";
      } catch (e) {
        return e instanceof Error && e.message ? e.message : "Couldn't unsend. Try again.";
      }
    },
    [roomId],
  );

  return { send, sendImage, unsend, historyError, retryHistory: () => undefined, connection: status };
}
