"use client";

/**
 * One shared STOMP connection for the whole app (private chat and voice-room
 * chat), over a plain WebSocket to CHAT_WS_URL_SETTING.
 *
 * - Auth: the signed-in user's JWT goes in the STOMP CONNECT frame as
 *   `Authorization: Bearer …` (never in the URL, never logged). The backend
 *   resolves the user from it, so no client-side sender id is ever sent.
 * - Connects only while something is subscribed, and only when signed in.
 *   Re-renders can subscribe and unsubscribe freely: subscriptions are counted
 *   here, so there's one connection and one STOMP subscription per destination
 *   callback.
 * - Reconnects after a dropped connection: the first retry within about a
 *   second, then capped exponential backoff (2 s, 4 s … up to 30 s). Right
 *   away when the browser comes back online or the app comes back to the
 *   front. Only a server restart (everyone drops at once) spreads the retries
 *   wide. A STOMP ERROR that looks like an auth refusal stops retrying until
 *   the token changes.
 * - Heartbeats every 10 s, and a connection with no frame for 25 s is treated
 *   as dead when the app comes back to the front (phones kill sockets silently).
 * - After a reconnect every subscription is made again, and useOnReconnect
 *   callbacks run so screens can reload what they may have missed.
 */
import { Client, type StompSubscription } from "@stomp/stompjs";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { authHeader, readToken } from "@/lib/auth/token";
import { freshToken } from "@/lib/api/client";
import { CHAT_WS_URL_SETTING } from "@/lib/config";

export type StompStatus = "idle" | "connecting" | "connected" | "reconnecting" | "auth-failed";

type Entry = { dest: string; cb: (body: unknown) => void; sub?: StompSubscription };

const subs = new Map<number, Entry>();
let nextId = 1;
let client: Client | null = null;
let status: StompStatus = "idle";
let attempts = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
/** When the last frame (message or heartbeat) arrived on the current connection. */
let lastFrameAt = 0;
/** Whether the server went away on purpose (restart, deploy): then every client drops at once. */
let serverRestart = false;
let everConnected = false;
const reconnectListeners = new Set<() => void>();
/** The token a STOMP auth refusal was for: no retries with it. */
let refusedToken: string | null = null;
const statusListeners = new Set<() => void>();

const dev = process.env.NODE_ENV !== "production";
const setStatus = (s: StompStatus) => {
  if (status === s) return;
  status = s;
  statusListeners.forEach((l) => l());
};

const AUTH_REFUSAL = /unauthori[sz]ed|forbidden|access.?denied|authenticat|\b40[13]\b|jwt|token/i;

function attach(e: Entry) {
  if (!client?.connected || e.sub) return;
  e.sub = client.subscribe(e.dest, (m) => {
    let body: unknown;
    try {
      body = m.body ? JSON.parse(m.body) : null;
    } catch {
      // Not JSON: ignored. The content isn't logged (it may be a private message).
      if (dev) console.warn(`[STOMP] Ignored a message on ${e.dest} that isn't JSON.`);
      return;
    }
    e.cb(body);
  });
}

function stop() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  const c = client;
  client = null;
  for (const e of subs.values()) e.sub = undefined;
  if (c) void c.deactivate();
}

function scheduleRetry() {
  if (retryTimer || subs.size === 0) return;
  // A phone that lost its network comes back fast: the first retry within about a second, then a short
  // backoff. After a server restart every open tab drops at once, so only then the retries are spread
  // wide (a narrow window would just move the stampede a second later).
  const base = attempts === 0 ? 300 : Math.min(30_000, 1000 * 2 ** attempts);
  const jitter = serverRestart ? 14_000 : attempts === 0 ? 1_200 : Math.min(5_000, base / 4);
  const delay = base + Math.floor(Math.random() * jitter);
  attempts += 1;
  setStatus("reconnecting");
  retryTimer = setTimeout(() => {
    retryTimer = null;
    ensure();
  }, delay);
}

/** Connect if something is subscribed, we're signed in, and not refused for this token. */
function ensure() {
  if (typeof window === "undefined" || subs.size === 0 || client) return;
  const t = readToken();
  if (!t) {
    setStatus("idle");
    return;
  }
  if (refusedToken === t.accessToken) {
    setStatus("auth-failed");
    return;
  }
  const c = new Client({
    brokerURL: CHAT_WS_URL_SETTING,
    // Reconnects are handled here (backoff, auth refusal), not by the library
    reconnectDelay: 0,
    // 10 s (was 20 s): a socket the phone dropped silently is noticed in about 20 s instead of 40 s
    heartbeatIncoming: 10_000,
    heartbeatOutgoing: 10_000,
    debug: () => {},
    beforeConnect: async () => {
      // Renew an expiring access token first, so a reconnect after a long time still signs in
      const now = await freshToken().catch(() => readToken());
      if (now) c.connectHeaders = authHeader(now);
    },
    onConnect: () => {
      if (client !== c) return;
      attempts = 0;
      serverRestart = false;
      lastFrameAt = Date.now();
      // Every frame (heartbeats too) proves the connection is alive
      (c.webSocket as unknown as WebSocket | undefined)?.addEventListener?.("message", () => {
        lastFrameAt = Date.now();
      });
      setStatus("connected");
      for (const e of subs.values()) {
        e.sub = undefined;
        attach(e);
      }
      // Changes sent while the connection was down were missed: let screens load them again
      if (everConnected) reconnectListeners.forEach((l) => l());
      everConnected = true;
    },
    onStompError: (frame) => {
      if (client !== c) return;
      const msg = `${frame.headers.message ?? ""} ${frame.body ?? ""}`;
      if (AUTH_REFUSAL.test(msg)) {
        refusedToken = readToken()?.accessToken ?? t.accessToken;
        stop();
        setStatus("auth-failed");
        if (dev) console.warn("[STOMP] The server refused the connection (sign-in). Not retrying until you sign in again.");
      }
    },
    onWebSocketClose: (ev) => {
      if (client !== c) return;
      // 1001 going away / 1012 service restart: the server restarted, everyone reconnects at once
      serverRestart = ev?.code === 1001 || ev?.code === 1012 || ev?.code === 1013;
      // Dropped: start over with a new client after a pause
      client = null;
      for (const e of subs.values()) e.sub = undefined;
      void c.deactivate();
      scheduleRetry();
    },
  });
  client = c;
  setStatus(attempts ? "reconnecting" : "connecting");
  c.activate();
}

/** Reconnect now: skip any waiting retry, and drop a connection that has gone quiet (dead socket). */
function wakeUp() {
  if (subs.size === 0) return;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
    attempts = 0;
    ensure();
    return;
  }
  if (!client) {
    ensure();
    return;
  }
  // No frame for 2.5 heartbeats: the phone killed the socket while the app was in the background
  if (client?.connected && Date.now() - lastFrameAt > 25_000) {
    const c = client;
    client = null;
    for (const e of subs.values()) e.sub = undefined;
    void c.deactivate();
    attempts = 0;
    ensure();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", wakeUp);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") wakeUp();
  });
}

/**
 * Runs `cb` each time the realtime connection comes back after a drop (not on the first connect), so a
 * screen can reload state it may have missed while it was down.
 */
export function useOnReconnect(cb: () => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    const l = () => ref.current();
    reconnectListeners.add(l);
    return () => {
      reconnectListeners.delete(l);
    };
  }, []);
}

/**
 * Listen on a STOMP destination. The callback gets each message's JSON body.
 * Returns the function that stops listening (safe to call more than once).
 */
export function subscribe(dest: string, cb: (body: unknown) => void): () => void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  const id = nextId++;
  const e: Entry = { dest, cb };
  subs.set(id, e);
  if (client?.connected) attach(e);
  else ensure();
  return () => {
    const cur = subs.get(id);
    if (!cur) return;
    subs.delete(id);
    try {
      cur.sub?.unsubscribe();
    } catch {
      /* connection already gone */
    }
    // Nothing left: close shortly (a re-render may subscribe again right away)
    if (subs.size === 0 && !idleTimer)
      idleTimer = setTimeout(() => {
        idleTimer = null;
        if (subs.size === 0) {
          stop();
          attempts = 0;
          setStatus("idle");
        }
      }, 1500);
  };
}

/** Send a JSON body to an /app/... destination. Throws when not connected, so the caller can show it failed. */
export function publish(dest: string, body: unknown) {
  if (!client?.connected) throw new Error("Not connected to chat right now. Try again in a moment.");
  client.publish({ destination: dest, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
}

/** Drop the connection and forget any auth refusal (sign-out, or a new sign-in). */
export function resetRealtime() {
  refusedToken = null;
  attempts = 0;
  stop();
  setStatus("idle");
  ensure();
}

export const stompStatus = () => status;

/** The connection's state, for showing "Connecting…" or "Reconnecting…". */
export function useStompStatus(): StompStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => status,
    () => "idle",
  );
}
