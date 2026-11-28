"use client";

/**
 * Rooms from the backend (/api/v1/voice-rooms), shown in the app next to the
 * sample rooms.
 *
 * - Loads the public room list (with loading, error and retry), maps each one
 *   to the app's Room shape and hands them to the app store, so the existing
 *   room cards, room screen and mini player work for them unchanged.
 * - The backend doesn't send participant counts, covers or categories. Counts
 *   stay at 0 and the cards show the capacity instead; cover, category and
 *   seat count you picked when creating a room are remembered on this device.
 * - Leaving a backend room calls POST /leave once (closing your own temporary
 *   room calls POST /close instead), then refreshes the list. The LiveKit
 *   connection itself is closed by the room screen (useLiveVoice).
 */
import { publicRoomId } from "./public-ids";
import { getPublicProfile, type VipProfileFields } from "@/lib/api/users";
import { ApiError } from "@/lib/api/client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { closeRoom, getPublicRooms, getRoomById, isOpenRoom, leaveRoom, roomErrorText, type VoiceRoom, type VoiceRoomType } from "@/lib/api/voice-rooms";
import { useMe } from "./me-store";
import { ME_ID, useApp } from "./store";
import type { Cover, CoverMotif, CoverTheme, Gender, NameFont, Room, RoomSettings, RoomType } from "./types";
import type { AvatarLook } from "@/components/mock/Avatar";

const PREFS_KEY = "panchayat-server-room-prefs-v1";
/** Room ids in the app are prefixed so they never clash with the sample rooms. */
export const SERVER_ROOM_PREFIX = "srv-";
/** Room.password for a backend room that has one: the real password stays on the server. */
export const SERVER_PASSWORD_MARK = "••••";
export const serverRoomAppId = (id: string) => `${SERVER_ROOM_PREFIX}${id}`;
/** The app's person id for a backend user, e.g. "srv-user:42". */
export const userPersonId = (userId: string) => `srv-user:${userId}`;
export const SERVER_USER_PREFIX = "srv-user:";
/** The person id for a room's owner, known only by backend id. */
export const ownerPersonId = (ownerId?: string) => userPersonId(ownerId ?? "unknown");
/**
 * The backend user id inside a LiveKit identity. The backend sets the identity
 * when it makes the token; both "42" and "user-42" are understood.
 */
export const identityUserId = (identity: string) => identity.replace(/^user[-_:]/i, "");

/** Names and pictures for backend users, from the participants API (or LiveKit), keyed by person id. */
/**
 * What the backend told us about a user: from room participants (name, picture)
 * and, once their profile is opened, GET /users/{id}/profile.
 */
export type ServerPerson = {
  name?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  nameFont?: NameFont;
  gender?: Gender;
  look?: Partial<AvatarLook>;
  /** Their Active Level from their public profile */
  level?: number;
  /** VIP status and cosmetics from their public profile (GET /users/{id}/profile). Replaced on every load. */
  vip?: Partial<VipProfileFields>;
};

/** Names of people seen before, kept on this device (names only: picture links expire). */
const NAME_CACHE_KEY = "panchayat-people-names-v1";
const NAME_CACHE_MAX = 3000;
function readNameCache(): Record<string, ServerPerson> {
  if (typeof window === "undefined") return {};
  try {
    const raw = JSON.parse(window.localStorage.getItem(NAME_CACHE_KEY) ?? "{}") as Record<string, { n?: unknown; g?: unknown }>;
    const out: Record<string, ServerPerson> = {};
    for (const [id, v] of Object.entries(raw)) {
      if (typeof v?.n === "string" && v.n) out[id] = { name: v.n, ...(v.g === "male" || v.g === "female" ? { gender: v.g as Gender } : {}) };
    }
    return out;
  } catch {
    return {};
  }
}
function writeNameCache(people: Record<string, ServerPerson>) {
  try {
    const entries = Object.entries(people).filter(([, p]) => p.name);
    const keep = entries.slice(-NAME_CACHE_MAX);
    const out: Record<string, { n: string; g?: string }> = {};
    for (const [id, p] of keep) out[id] = { n: p.name!, ...(p.gender ? { g: p.gender } : {}) };
    window.localStorage.setItem(NAME_CACHE_KEY, JSON.stringify(out));
  } catch {
    /* storage full or blocked: names load from the server as before */
  }
}

/** Ask for the names of people the app only knows by number. */
const LookupCtx = createContext<(ids: string[]) => void>(() => {});
export const useNameLookup = () => useContext(LookupCtx);
const PeopleCtx = createContext<Record<string, ServerPerson>>({});
/** Read-only lookup used by usePeople(). Empty outside the provider. */
export const useServerPeople = () => useContext(PeopleCtx);

/** What you picked on the create screen that the backend doesn't store. */
export type ServerRoomPrefs = { cover?: Cover; category?: string; seats?: number; permanent?: boolean };

const THEMES: CoverTheme[] = ["dusk", "rose", "gold", "night", "monsoon", "ember"];
const MOTIFS: CoverMotif[] = ["banyan", "lanterns", "temple", "river", "kites", "huts"];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const APP_TYPE: Record<VoiceRoomType, RoomType> = { VOICE: "voice", WATCH: "watch", KHARIDARI: "kharidari" };
export const SERVER_TYPE: Record<RoomType, VoiceRoomType> = { voice: "VOICE", watch: "WATCH", kharidari: "KHARIDARI" };

/** The app's Room for a backend room. `myId` is the signed-in user's backend id, used to spot rooms you own. */
export function toAppRoom(v: VoiceRoom, myId: string | undefined, prefs: ServerRoomPrefs = {}): Room {
  const mine = Boolean(myId && v.ownerId && v.ownerId === myId);
  const h = hash(v.id);
  const host = mine ? ME_ID : ownerPersonId(v.ownerId);
  // The room's 7-digit public ID (the one people share and search by), never the database id
  const numeric = /^\d+$/.test(v.id) ? publicRoomId(v.id) : String(1000000 + (h % 9000000));
  return {
    id: serverRoomAppId(v.id),
    code: numeric,
    name: v.name,
    topic: v.description ?? "",
    hostId: host,
    type: APP_TYPE[v.roomType],
    category: v.category ?? prefs.category ?? "Live",
    // The room's own cover (set by the owner or an admin), else the one picked on create, else a stable default
    cover:
      v.coverTheme && v.coverMotif
        ? { theme: v.coverTheme as CoverTheme, motif: v.coverMotif as CoverMotif }
        : (prefs.cover ?? { theme: THEMES[h % THEMES.length], motif: MOTIFS[(h >> 3) % MOTIFS.length] }),
    coverImage: v.coverImageUrl,
    announcement: v.announcement,
    // The server never sends the password: this marker only says the room is locked (checked by the server)
    password: v.hasPassword ? SERVER_PASSWORD_MARK : undefined,
    members: v.memberCount ?? 0,
    fans: v.fanCount,
    // Fixed by the room's mode: 12 in a YouTube room, 10 otherwise (the server decides the same way)
    seats: (v.roomType === "WATCH" ? 12 : 10) + ((v.newbie || v.official) && v.extraSeats ? 6 : 0),
    vip: false,
    live: true,
    isPrivate: v.isPrivate,
    permanent: prefs.permanent ?? true,
    // Room points from real gifts (the server adds them); the level comes from these
    basePoints: v.points ?? 0,
    exp: v.exp ?? 0,
    seated: [host],
    createdByMe: mine,
    newbie: v.newbie || undefined,
    extraSeats: v.extraSeats || undefined,
    newbieBackground: v.newbieBackground || undefined,
    official: v.official || undefined,
    officialPk: v.officialPk || undefined,
    officialPkTitle: v.officialPkTitle,
    // A server Couple Room: the couple, partners and scene in the same keys the Couple Room screens read
    settings: (v.roomKind === "COUPLE"
      ? { ...(v.settings ?? {}), cpRoom: true, cpCoupleId: v.coupleId, cpA: v.partners?.[0], cpB: v.partners?.[1], background: v.scene ?? "cp-moonlit" }
      : v.settings) as Partial<RoomSettings>,
    server: { id: v.id, ownerId: v.ownerId, mine, status: v.status, description: v.description, maxParticipants: v.maxParticipants },
  };
}

type ListState = { status: "idle" | "loading" | "ready" | "error"; error: string; rooms: VoiceRoom[]; loadedAt: number };

type ServerRoomsValue = ListState & {
  refresh: () => Promise<void>;
  /** Remember create-screen choices for a room you just created. */
  rememberPrefs: (id: string, prefs: ServerRoomPrefs) => void;
  /** Add a room you just created without waiting for the next list load. */
  addCreated: (v: VoiceRoom) => void;
  /** Replace a room with a newer version from the server (live settings, counts). */
  applyRoom: (v: VoiceRoom) => void;
  /** A gift landed: the room's points are now `points`. */
  applyRoomPoints: (id: string, points: number) => void;
  /** The backend id of the signed-in user, when the profile has loaded. */
  myId?: string;
  /**
   * Owner only: POST /close for the room you're in, then leave it. Resolves
   * false (with an error toast) when the backend refused. This closes the room
   * in the backend; it does not by itself disconnect other people's LiveKit
   * calls, that depends on the backend.
   */
  closeActive: () => Promise<boolean>;
  closing: boolean;
  /** Remember names and pictures for backend users so every screen can show them. */
  rememberPeople: (people: Record<string, ServerPerson>) => void;
};

const Ctx = createContext<ServerRoomsValue | null>(null);

function readPrefs(): Record<string, ServerRoomPrefs> {
  try {
    const v = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, ServerRoomPrefs>) : {};
  } catch {
    return {};
  }
}

/**
 * The room you're in, for this tab only: a refresh, or Android reloading a
 * discarded tab, brings you back. Exit removes it, so you never come back to a
 * room you left, and a tab you closed doesn't have it. The mic stays off after a reload.
 */
const ACTIVE_ROOM_KEY = "panchayat.activeRoom";
/** Longer away than this and coming back into a live call would be a surprise. */
const RESUME_WITHIN_MS = 5 * 60_000;

function readActiveRoom(): { id: string; at: number } | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(ACTIVE_ROOM_KEY) ?? "null") as { id?: unknown; at?: unknown } | null;
    return saved && typeof saved.id === "string" && typeof saved.at === "number" ? { id: saved.id, at: saved.at } : null;
  } catch {
    return null;
  }
}
function writeActiveRoom(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(ACTIVE_ROOM_KEY, JSON.stringify({ id, at: Date.now() }));
    else window.sessionStorage.removeItem(ACTIVE_ROOM_KEY);
  } catch {
    /* storage unavailable: a refresh just doesn't bring you back */
  }
}

export function ServerRoomsProvider({ children }: { children: ReactNode }) {
  const { session, setServerRooms, activeRoomId, roomById, toast, enterRoom, leaveRoom: exitRoom } = useApp();
  const me = useMe();
  const myId = me.profile.data?.id !== undefined ? String(me.profile.data.id) : undefined;
  const [list, setList] = useState<ListState>({ status: "idle", error: "", rooms: [], loadedAt: 0 });
  const [prefs, setPrefs] = useState<Record<string, ServerRoomPrefs>>({});
  const signedIn = Boolean(session?.profileCompleted);

  useEffect(() => setPrefs(readPrefs()), []);

  // Only the newest answer is used, so a slow older list can't bring back a room that closed
  const listSeq = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++listSeq.current;
    setList((l) => ({ ...l, status: "loading", error: "" }));
    try {
      const rooms = await getPublicRooms();
      if (mine !== listSeq.current) return;
      setList({ status: "ready", error: "", rooms, loadedAt: Date.now() });
    } catch (e) {
      if (mine !== listSeq.current) return;
      setList((l) => ({ ...l, status: "error", error: roomErrorText(e, "load") }));
    }
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    void refresh();
    // Opens the connection to the voice server ahead of time, so the first room connects sooner
    void import("@/components/rooms/useLiveVoice").then((m) => m.warmVoiceConnection()).catch(() => undefined);
  }, [signedIn, refresh]);

  const rememberPrefs = useCallback((id: string, p: ServerRoomPrefs) => {
    setPrefs((all) => {
      const next = { ...all, [id]: p };
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: the room still works, it just looks default */
      }
      return next;
    });
  }, []);

  // Rooms kept even when the public list doesn't include them: ones you created
  // (private rooms never appear in it) and the room you're in, so a refresh
  // never pulls the room out from under you mid-call.
  const [pinned, setPinned] = useState<Record<string, VoiceRoom>>({});
  /** A newer version of a room (live settings update): replace it wherever it's shown. */
  const applyRoom = useCallback((v: VoiceRoom) => {
    setPinned((p) => (v.id in p ? { ...p, [v.id]: v } : p));
    setList((l) => (l.rooms.some((r) => r.id === v.id) ? { ...l, rooms: l.rooms.map((r) => (r.id === v.id ? v : r)) } : l));
  }, []);
  const applyRoomPoints = useCallback((id: string, points: number) => {
    const bump = (r: VoiceRoom) => (r.id === id && (r.points ?? 0) < points ? { ...r, points } : r);
    setPinned((p) => (id in p ? { ...p, [id]: bump(p[id]) } : p));
    setList((l) => (l.rooms.some((r) => r.id === id) ? { ...l, rooms: l.rooms.map(bump) } : l));
  }, []);
  const addCreated = useCallback((v: VoiceRoom) => {
    setPinned((p) => ({ ...p, [v.id]: v }));
    setList((l) => ({ ...l, status: l.status === "idle" ? "ready" : l.status, rooms: [v, ...l.rooms.filter((r) => r.id !== v.id)] }));
  }, []);
  const activeServerId = activeRoomId?.startsWith(SERVER_ROOM_PREFIX) ? activeRoomId.slice(SERVER_ROOM_PREFIX.length) : null;
  useEffect(() => {
    if (!activeServerId) return;
    const v = list.rooms.find((r) => r.id === activeServerId);
    if (v) setPinned((p) => (p[v.id] === v ? p : { ...p, [v.id]: v }));
  }, [activeServerId, list.rooms]);
  const unpin = useCallback((id: string) => {
    setPinned((p) => {
      if (!(id in p)) return p;
      const next = { ...p };
      delete next[id];
      return next;
    });
  }, []);

  // Hand the mapped rooms to the app store
  const mapped = useMemo(() => {
    const extra = Object.values(pinned).filter((v) => !list.rooms.some((r) => r.id === v.id));
    return [...list.rooms, ...extra].map((v) => toAppRoom(v, myId, prefs[v.id]));
  }, [list.rooms, pinned, myId, prefs]);
  useEffect(() => setServerRooms(mapped), [mapped, setServerRooms]);

  // When you leave a backend room (the active room changes away from it), tell the backend once
  const prevActive = useRef<string | null>(null);
  const leaving = useRef(new Set<string>());
  /** Rooms just closed with closeActive: leaving them needs no /leave call. */
  const closed = useRef(new Set<string>());
  useEffect(() => {
    const prev = prevActive.current;
    prevActive.current = activeRoomId;
    if (!prev || prev === activeRoomId || !prev.startsWith(SERVER_ROOM_PREFIX)) return;
    const room = roomById(prev);
    const serverId = room?.server?.id ?? prev.slice(SERVER_ROOM_PREFIX.length);
    if (closed.current.delete(serverId)) {
      unpin(serverId);
      void refresh();
      return;
    }
    if (leaving.current.has(serverId)) return;
    leaving.current.add(serverId);
    // Your own temporary room closes when you leave it, as on the create screen
    const close = Boolean(room?.server?.mine && room.permanent === false && !room.newbie);
    (close ? closeRoom(serverId) : leaveRoom(serverId))
      .then(() => {
        if (close) toast("Room closed");
        if (close || !room?.server?.mine) unpin(serverId);
      })
      .catch((e) => {
        // Already out of the room (kicked, banned, or the server dropped you): nothing to report
        if (!close && e instanceof ApiError && e.status === 404) {
          if (!room?.server?.mine) unpin(serverId);
          return;
        }
        toast(roomErrorText(e, close ? "close" : "leave"), "error");
      })
      .finally(() => {
        leaving.current.delete(serverId);
        void refresh();
      });
  }, [activeRoomId, roomById, refresh, toast, unpin]);

  // Back after a refresh: enter the room you were in, once the room list has answered (or failed)
  const resumeChecked = useRef(false);
  useEffect(() => {
    if (resumeChecked.current || !signedIn || list.status === "idle" || list.status === "loading") return;
    resumeChecked.current = true;
    const saved = readActiveRoom();
    if (!saved || activeServerId) return;
    if (Date.now() - saved.at > RESUME_WITHIN_MS) {
      writeActiveRoom(null);
      return;
    }
    const enter = () => enterRoom(`${SERVER_ROOM_PREFIX}${saved.id}`);
    if (list.rooms.some((r) => r.id === saved.id)) {
      enter();
      return;
    }
    // Private rooms aren't in the public list
    getRoomById(saved.id)
      .then((v) => {
        if (!isOpenRoom(v)) throw new Error("closed");
        setPinned((p) => ({ ...p, [v.id]: v }));
        enter();
      })
      .catch(() => writeActiveRoom(null));
  }, [signedIn, list.status, list.rooms, activeServerId, enterRoom]);

  // Kept up to date, including the moment you go to another app or lock the phone
  useEffect(() => {
    if (!resumeChecked.current) return;
    writeActiveRoom(activeServerId);
    if (!activeServerId) return;
    const stamp = () => {
      if (document.visibilityState === "hidden") writeActiveRoom(activeServerId);
    };
    document.addEventListener("visibilitychange", stamp);
    window.addEventListener("pagehide", stamp);
    return () => {
      document.removeEventListener("visibilitychange", stamp);
      window.removeEventListener("pagehide", stamp);
    };
  }, [activeServerId]);

  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeActive = useCallback(async () => {
    if (!activeServerId || closingRef.current) return false;
    closingRef.current = true;
    setClosing(true);
    try {
      await closeRoom(activeServerId);
      closed.current.add(activeServerId);
      toast("Room closed");
      exitRoom();
      return true;
    } catch (e) {
      toast(roomErrorText(e, "close"), "error");
      return false;
    } finally {
      closingRef.current = false;
      setClosing(false);
    }
  }, [activeServerId, toast, exitRoom]);

  // Names seen before come back at once (saved on this device), so no one shows as "User 1234" while loading
  const [people, setPeople] = useState<Record<string, ServerPerson>>({});
  // Loaded after the first render (the server has no device storage), names already known win
  const cacheLoaded = useRef(false);
  useEffect(() => {
    const cached = readNameCache();
    cacheLoaded.current = true;
    if (Object.keys(cached).length) setPeople((all) => {
      const next = { ...cached };
      for (const [id, p] of Object.entries(all)) next[id] = { ...cached[id], ...p };
      return next;
    });
  }, []);
  useEffect(() => {
    if (!cacheLoaded.current) return;
    const t = window.setTimeout(() => writeNameCache(people), 800);
    return () => window.clearTimeout(t);
  }, [people]);
  // Anyone still without a name is looked up once (their public profile), a few at a time
  const asked = useRef(new Set<string>());
  const lookup = useCallback((ids: string[]) => {
    const want = ids.filter((id) => id.startsWith(SERVER_USER_PREFIX) && /^\d+$/.test(id.slice(SERVER_USER_PREFIX.length)) && !asked.current.has(id));
    if (!want.length) return;
    want.forEach((id) => asked.current.add(id));
    void (async () => {
      for (let i = 0; i < want.length; i += 4) {
        const part = want.slice(i, i + 4);
        const found = await Promise.all(
          part.map((id) =>
            getPublicProfile(id.slice(SERVER_USER_PREFIX.length)).then(
              (p) => [id, p] as const,
              () => null,
            ),
          ),
        );
        const add: Record<string, ServerPerson> = {};
        for (const f of found) {
          if (!f) continue;
          const [id, p] = f;
          if (p.fullName) add[id] = { name: p.fullName, avatarUrl: p.avatarUrl ?? undefined };
        }
        if (Object.keys(add).length) setPeople((all) => {
          const next = { ...all };
          for (const [id, v] of Object.entries(add)) next[id] = { ...all[id], name: v.name, avatarUrl: all[id]?.avatarUrl ?? v.avatarUrl };
          return next;
        });
      }
    })();
  }, []);
  const rememberPeople = useCallback((add: Record<string, ServerPerson>) => {
    setPeople((all) => {
      let changed = false;
      const next = { ...all };
      for (const [id, p] of Object.entries(add)) {
        const old = all[id];
        // Keep what's known when a later source doesn't have it
        const merged: ServerPerson = { ...old };
        for (const [k, v] of Object.entries(p)) if (v !== undefined) (merged as Record<string, unknown>)[k] = v;
        if (JSON.stringify(old ?? {}) !== JSON.stringify(merged)) {
          next[id] = merged;
          changed = true;
        }
      }
      return changed ? next : all;
    });
  }, []);

  const value = useMemo<ServerRoomsValue>(
    () => ({ ...list, refresh, rememberPrefs, addCreated, applyRoom, applyRoomPoints, myId, closeActive, closing, rememberPeople }),
    [list, refresh, rememberPrefs, addCreated, applyRoom, applyRoomPoints, myId, closeActive, closing, rememberPeople],
  );
  return (
    <Ctx.Provider value={value}>
      <LookupCtx.Provider value={lookup}>
        <PeopleCtx.Provider value={people}>{children}</PeopleCtx.Provider>
      </LookupCtx.Provider>
    </Ctx.Provider>
  );
}

export function useServerRooms() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useServerRooms must be used inside <ServerRoomsProvider>");
  return v;
}
