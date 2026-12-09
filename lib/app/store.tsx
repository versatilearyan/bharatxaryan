"use client";

/**
 * App-wide state for the Panchayat web app.
 *
 * Plain React context + reducer-style setters. Only harmless demo values are
 * saved to localStorage (profile edits, demo coins, rooms you created, claimed
 * tasks). The sign-in session (who you are and whether the profile is done) is
 * kept here too; the backend JWT itself lives in lib/auth/token.ts.
 */
import { signOutLocally, type AuthUser } from "@/lib/auth/auth";
import { api, freshToken, setUnauthorizedHandler, takeSuspensionNotice } from "@/lib/api/client";
import { getMyCoinBalance } from "@/lib/api/wallet";
import { subscribe } from "@/lib/realtime/stomp";
import { getMyRoomRelations, setRoomFollow, setRoomMembership } from "@/lib/api/voice-rooms";
import { msUntilExpiry, myUserIdFromToken, readToken } from "@/lib/auth/token";
import { isNativeApp } from "@/lib/native/bridge";
import { tagsApi, type ServerTag } from "@/lib/api/room-games";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CONVERSATIONS, INITIAL_COINS, INITIAL_PROFILE, NOTICES, PEOPLE, ROOMS } from "./data";
import { GOLD_NAME_VIP, POINTS_PER_COIN, growthFor, roomExpLevel, roomLevel, vipLevel } from "./levels";
import { EXP_SOURCES, FRIEND_EXP, TASK_EXP, charmFromCoins, charmInfo, giftEarnings, dayKey, expToNext, sampleCharm, type ExpSource } from "./progress";
import { GUARD_PER_DAY, MY_SAMPLE_RECEIVED, sampleGuardians, sampleReceived } from "./social";
import { friendsApi } from "@/lib/api/social";
import { coupleNames, coupleOfRoom, mayEnterCoupleRoom } from "./couple-room";
import { SAMPLE_TAGS, TAG_THEME_IDS, applyTagTypes, isRelationship, pairKey, relationshipById, useTagTypes, tagLevel, tokenFor, type RelationshipId, type Tag } from "./tags";
import type { RedPacketId } from "./redpacket";
import type { Conversation, Cover, GameId, GiftId, Notice, Profile, Room, RoomRole, RoomSettings, RoomType } from "./types";

export type Tab = "home" | "rooms" | "chat" | "discover" | "profile";

/** Where a link into the Shop wants to land: "packets", or a category whose name mentions rings or bubbles. */
export type ShopTab = "bubbles" | "rings" | "packets";

export type Screen =
  | { kind: "vip-entry"; roomId: string }
  | { kind: "vip-benefits" }
  | { kind: "create-room" }
  | { kind: "conversation"; personId: string }
  | { kind: "intimate-space"; personId: string }
  | { kind: "user-profile"; personId: string }
  | { kind: "guard"; personId: string }
  | { kind: "user-rooms"; personId: string }
  | { kind: "gift-wall"; personId: string }
  | { kind: "stats"; personId: string }
  | { kind: "ranking" }
  /** PK Coins: your balance, the PK ranking (week / month / overall) and your history. */
  | { kind: "pkCoins" }
  /** Event Center: the admins' events by section, with banners (switched on from the admin panel). */
  | { kind: "eventCenter" }
  /** pay: open checkout for this red packet straight away. */
  | { kind: "shop"; tab?: ShopTab; pay?: RedPacketId }
  | { kind: "bag" }
  | { kind: "love-home"; personId: string }
  | { kind: "visitors" }
  | { kind: "parivar-list" }
  | { kind: "parivar-create" }
  | { kind: "parivar"; id: string }
  | { kind: "parivar-chat"; id: string }
  | { kind: "chess" }
  /** personId: only that person's Moments ("me" for yours). */
  | { kind: "moments"; personId?: string }
  | { kind: "jackaroo"; roomId?: string }
  | { kind: "sarpanch" }
  | { kind: "nearby" }
  | { kind: "ludo"; roomId?: string }
  | { kind: "gaddar"; roomId?: string; table?: string }
  | { kind: "rmcs"; roomId?: string; table?: string }
  /** Spy in the Village. roomId: open that room (e.g. from an invite). */
  | { kind: "spy"; roomId?: string }
  /** Duo Dash. code = the game code (no code: the start screen). */
  | { kind: "coop"; code?: string }
  | { kind: "hill" }
  | { kind: "games" }
  | { kind: "refer" };

export type Sheet =
  | { kind: "person"; personId: string }
  | { kind: "notifications" }
  | { kind: "tasks" }
  | { kind: "friends"; tab?: "friends" | "requests" | "find" | "following" | "followers" }
  | { kind: "coins" }
  | { kind: "topup"; packId?: string; requestId?: string; royal?: boolean; vipPlanId?: number; cpPlanId?: number }
  | { kind: "cp-room-pass" }
  | { kind: "ticket"; ticketId?: string }
  | { kind: "game"; gameId: GameId }
  | { kind: "edit-profile" }
  | { kind: "find-user" }
  | { kind: "join-room" }
  | { kind: "room-password"; roomId: string }
  | null;

export type Toast = { id: number; text: string; tone: "default" | "gold" | "error" };

/**
 * A gift animation on screen. combo: how many times in a row it was sent with
 * the Combo button (1 = a single send). earned / charm: coins and charm the
 * receiver got, shown in the gold coin burst when the animation ends.
 */
/** `room`: the gift was sent in a voice room, so its animation only plays while that room is open on screen. */
export type GiftFx = { id: number; giftId: GiftId; fromName: string; toName: string; count: number; combo?: number; earned?: number; charm?: number; room?: boolean; /** Who sent it and who got it, for gifts that show both pictures (the CP castle). */ fromId?: string; toId?: string };

/** The Combo button after you send a gift: tap within COMBO_MS to send the same gift again. */
export type GiftCombo = { giftId: GiftId; n: number; key: number; send: () => boolean; /** Shown outside a room too (Parivar gifts). */ anywhere?: boolean };
export const COMBO_MS = 5000;

export type NewRoom = {
  name: string;
  type: RoomType;
  cover: Cover;
  isPrivate: boolean;
  seats: number;
  category: string;
  permanent: boolean;
};

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  // Rooms that haven't picked a background get one of the Panchayat defaults (see settingsOf)
  background: "chaupal",
  partnerSeat: "all",
  highQuality: true,
  banText: false,
  noImages: false,
  banRedPacket: false,
  event: false,
};
/** The default room backgrounds, for every user: a room that hasn't picked one gets one of these, always the same one for that room. */
export const DEFAULT_BACKGROUNDS = ["chaupal", "gaon-raat", "mela", "khet"] as const;
export const defaultBackgroundFor = (roomId: string) => {
  let h = 0;
  for (let i = 0; i < roomId.length; i++) h = (h * 31 + roomId.charCodeAt(i)) >>> 0;
  return DEFAULT_BACKGROUNDS[h % DEFAULT_BACKGROUNDS.length];
};

export const settingsOf = (room: Room): RoomSettings => {
  const st = { ...DEFAULT_ROOM_SETTINGS, ...room.settings };
  // No background picked (an older saved "cover" too: the cover is only the room's picture, never its background)
  const picked = room.settings?.background;
  // Only the four Panchayat backgrounds exist now; anything else saved earlier falls back to the room's default
  return picked && (DEFAULT_BACKGROUNDS as readonly string[]).includes(picked) ? st : { ...st, background: defaultBackgroundFor(room.id) };
};

/** Price of a permanent room in demo coins. Temporary rooms are free. */
export const PERMANENT_ROOM_COST = 1000;

// v3: the sample people, rooms, chats and coins were removed; older saves held them
const STORAGE_KEY = "panchayat-app-v3";
/** v3: sessions from the real backend. Older mock sessions have no token and are dropped. */
const SESSION_KEY = "panchayat-session-v3";
/** The room you're in, for the Android app to put you back after its web view was restarted. */
const RESUME_KEY = "panchayat-resume-room";

type Saved = {
  profile: Profile;
  coins: number;
  myRooms: Room[];
  claimed: string[];
  giftsSent: number;
  /** Coins spent while VIP (growth is 1 point per COINS_PER_GROWTH). */
  vipCoins?: number;
  /** Which VIP reset the saved VIP data comes from (see VIP_RESET). */
  vipReset?: number;
  /** When the VIP subscription ends (ms), or 0 when you're not subscribed. */
  vipUntil?: number;
  /** Room points earned from gifts on this device, per room. */
  roomPoints: Record<string, number>;
  /** Coins you gifted per room (for the Contribution board). */
  myContrib: Record<string, number>;
  roomMeta: RoomMeta;
  tags: Tag[];
  charm: Record<string, number>;
  exp: ExpLog;
  received: Record<string, Partial<Record<GiftId, number>>>;
  guards: Record<string, Record<string, number>>;
  lastProtect: Record<string, string>;
};

/** EXP earned per source: today (for daily caps) and in total. */
type ExpLog = { day: string; today: Partial<Record<ExpSource, number>>; total: Partial<Record<ExpSource, number>> };
const EMPTY_EXP: ExpLog = { day: "", today: {}, total: {} };
/** Charm you'd already received before this demo (Star 2). */
const MY_BASE_CHARM = 0;
/**
 * Everyone starts as a non-VIP and buys VIP 1 from VIP Benefits. Bump this to
 * reset VIP on devices that saved a higher level. 2: growth became 1 point per 100 coins.
 */
const VIP_RESET = 2;
/** VIP is a subscription: each purchase lasts this many days. */
export const VIP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Your relationship with rooms, plus changes owners made on this device. */
type RoomMeta = {
  /** Admin lists edited by the owner, per room. */
  admins: Record<string, string[]>;
  announcements: Record<string, string>;
  /** Rooms you joined as a member. */
  joined: string[];
  /** Rooms you follow (you're a fan). */
  followed: string[];
  /** Changes admins made to sample rooms (title, cover, settings, password). */
  overrides: Record<string, Partial<Room>>;
  /** Rooms you entered on this device, newest first. */
  recent?: string[];
};
// You start as an admin of "Sunday chai adda", so you've joined and followed it
const EMPTY_META: RoomMeta = { admins: {}, announcements: {}, joined: ["r-chai"], followed: ["r-chai"], overrides: {} };

/** Stable 0–1 number from a string, used for sample people's room membership. */
function hash01(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

function load(): Partial<Saved> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<Saved>) : {};
  } catch {
    return {};
  }
}

const CANNED_REPLIES = ["Haha, sure! 😄", "See you in the room 🎉", "Sounds good 👍", "Arre wah! Let's do it", "Give me 5 minutes ☕", "😂😂"];

let seq = 1;
const uid = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

function useAppState() {
  const [tab, setTabState] = useState<Tab>("home");
  const [stack, setStack] = useState<Screen[]>([]);
  const [sheet, setSheetState] = useState<Sheet>(null);
  const [profile, setProfile] = useState<Profile>(INITIAL_PROFILE);
  const [coins, setCoins] = useState(INITIAL_COINS);
  const [myRooms, setMyRooms] = useState<Room[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>(CONVERSATIONS);
  const [typing, setTyping] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>(NOTICES);
  const [claimed, setClaimed] = useState<string[]>([]);
  const [giftsSent, setGiftsSent] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [giftFx, setGiftFx] = useState<GiftFx | null>(null);
  const [giftCombo, setGiftCombo] = useState<GiftCombo | null>(null);
  /** Coins spent while VIP. Growth points = growthFor(vipCoins). */
  const [vipCoins, setVipCoins] = useState(0);
  const [vipUntil, setVipUntil] = useState(0);
  const [roomPoints, setRoomPoints] = useState<Record<string, number>>({});
  const [myContrib, setMyContrib] = useState<Record<string, number>>({});
  const [roomMeta, setRoomMeta] = useState<RoomMeta>(EMPTY_META);
  const [tags, setTags] = useState<Tag[]>(SAMPLE_TAGS);
  /** Charm points received on this device, per person (on top of their sample charm). */
  const [charm, setCharm] = useState<Record<string, number>>({});
  const [exp, setExp] = useState<ExpLog>(EMPTY_EXP);
  /** Gifts received on this device, per person and gift. */
  const [received, setReceived] = useState<Record<string, Partial<Record<GiftId, number>>>>({});
  /** Guard value added on this device: target → guardian → value. */
  const [guards, setGuards] = useState<Record<string, Record<string, number>>>({});
  /** The day you last protected each person. */
  const [lastProtect, setLastProtect] = useState<Record<string, string>>({});
  /** The room you're in. It keeps running while minimised. */
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomOpen, setRoomOpen] = useState(false);
  /** True once saved data has been read. State, not a ref, so React running effects twice in development can't save the defaults over your data first. */
  const [hydrated, setHydrated] = useState(false);
  /**
   * The signed-in session: how you signed in, with which email, and whether the
   * backend says the profile is complete. undefined until we've read it, so the
   * login page doesn't flash. It only counts while a valid backend JWT is stored.
   */
  const [session, setSession] = useState<AuthUser | null | undefined>(undefined);
  /** Bumped by Reset demo data so other stores (shop, bag, couples) can reset too. */
  const [resetCount, setResetCount] = useState(0);
  /** Called for every gift between two people (couple love listens here). */
  const giftHook = useRef<((from: string, to: string, coins: number) => void) | null>(null);
  /** Parivar listens to gifts too (the sender's Parivar earns EXP). */
  const parivarHook = useRef<((from: string, coins: number) => void) | null>(null);

  // Restore demo data saved on this device
  useEffect(() => {
    const s = load();
    if (s.profile) {
      const saved = s.profile;
      // Everyone starts at Lv.1 (older saves started at 0)
      setProfile({ ...INITIAL_PROFILE, ...saved, ...(saved.level < 1 ? { level: 1, xpNext: expToNext(1) } : {}) });
    }
    if (typeof s.coins === "number") setCoins(s.coins);
    if (Array.isArray(s.myRooms)) setMyRooms(s.myRooms);
    if (Array.isArray(s.claimed)) setClaimed(s.claimed);
    if (typeof s.giftsSent === "number") setGiftsSent(s.giftsSent);
    if (s.vipReset === VIP_RESET) {
      if (typeof s.vipCoins === "number") setVipCoins(s.vipCoins);
      if (typeof s.vipUntil === "number") setVipUntil(s.vipUntil);
    }
    if (s.roomPoints) setRoomPoints(s.roomPoints);
    if (s.myContrib) setMyContrib(s.myContrib);
    if (s.roomMeta) setRoomMeta({ ...EMPTY_META, ...s.roomMeta });
    if (Array.isArray(s.tags)) setTags(s.tags);
    if (s.charm) setCharm(s.charm);
    if (s.exp) setExp({ ...EMPTY_EXP, ...s.exp });
    if (s.received) setReceived(s.received);
    if (s.guards) setGuards(s.guards);
    if (s.lastProtect) setLastProtect(s.lastProtect);
    try {
      const raw = JSON.parse(window.localStorage.getItem(SESSION_KEY) ?? "null") as AuthUser | null;
      const ok = raw && typeof raw.email === "string" && ["google", "apple", "email"].includes(raw.method) && readToken();
      if (ok) setSession({ ...raw, profileCompleted: raw.profileCompleted === true });
      else {
        setSession(null);
        window.localStorage.removeItem(SESSION_KEY);
        signOutLocally();
      }
    } catch {
      setSession(null);
    }
    setHydrated(true);
  }, []);

  /** Called by the login screens once the backend accepted Google or the email code (the JWT is already stored). */
  const signIn = useCallback((user: AuthUser) => {
    setSession(user);
    // A different account on this device starts clean: no gender, birthday or pictures from the last one
    setProfile((p) => (p.email === user.email ? p : { ...p, email: user.email, ...(user.name ? { name: user.name.slice(0, 24) } : {}), gender: undefined, dob: undefined, photo: undefined, banner: undefined }));
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    } catch {
      /* storage unavailable: signed in for this visit only */
    }
  }, []);
  /** The last sign-up step, after the backend saved name, gender and date of birth. */
  const completeProfile = useCallback((details: Required<Pick<Profile, "name" | "gender" | "dob">>) => {
    setProfile((p) => ({ ...p, ...details, name: details.name.trim() }));
    setSession((s) => {
      if (!s) return s;
      const next = { ...s, name: details.name.trim(), profileCompleted: true };
      try {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  const signOut = useCallback(() => {
    setActiveRoomId(null);
    setRoomOpen(false);
    setSession(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
    signOutLocally();
  }, []);
  /** Signed in, and the backend says the profile is done for this account. */
  const signedIn = session === undefined ? null : Boolean(session && session.profileCompleted);

  useEffect(() => {
    if (!hydrated) return;
    try {
      // Temporary rooms end with the session, so only permanent rooms are saved
      const data: Saved = { profile, coins, myRooms: myRooms.filter((r) => r.permanent), claimed, giftsSent, vipCoins, vipReset: VIP_RESET, vipUntil, roomPoints, myContrib, roomMeta, tags, charm, exp, received, guards, lastProtect };
      // The picture and banner are the backend's URLs (lib/app/me-store.tsx), never saved in localStorage
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, profile: { ...profile, photo: undefined, banner: undefined } }));
    } catch {
      /* storage full or unavailable (private mode): the demo still works for this session */
    }
  }, [hydrated, profile, coins, myRooms, claimed, giftsSent, vipCoins, vipUntil, roomPoints, myContrib, roomMeta, tags, charm, exp, received, guards, lastProtect]);

  /**
   * VIP only counts while the subscription runs. When it ends, the level and
   * growth go back to 0, so the badge, frame, bubble, entry and name shine all
   * disappear (they all follow vip.level).
   */
  const vipActive = vipUntil > 0;
  /** VIP growth points: 1 per 100 coins spent while VIP. */
  const vipPoints = growthFor(vipCoins);
  const vip = useMemo(() => vipLevel(vipPoints, vipActive), [vipActive, vipPoints]);
  const roomPointsOf = useCallback((room: Room) => room.basePoints + (roomPoints[room.id] ?? 0), [roomPoints]);
  // Backend rooms: the level comes from the room's EXP; sample rooms keep the points rule
  const roomLevelOf = useCallback((room: Room) => (room.server ? roomExpLevel(room.exp ?? 0) : roomLevel(roomPointsOf(room))), [roomPointsOf]);

  // From VIP 6 your own rooms become VIP rooms
  /** Rooms from the backend (/api/v1/voice-rooms), set by ServerRoomsProvider. */
  const [serverRooms, setServerRooms] = useState<Room[]>([]);
  const withOverride = useCallback((r: Room) => (roomMeta.overrides[r.id] ? { ...r, ...roomMeta.overrides[r.id] } : r), [roomMeta.overrides]);
  const rooms = useMemo(
    () => [...serverRooms.map(withOverride), ...myRooms.map((r) => (vip.level >= GOLD_NAME_VIP ? { ...r, vip: true } : r)), ...ROOMS.map(withOverride)],
    [serverRooms, myRooms, withOverride, vip.level],
  );
  /** Rooms you own: backend rooms you created and the local ones. */
  const ownedRooms = useMemo(() => [...serverRooms.filter((r) => r.createdByMe).map(withOverride), ...myRooms], [serverRooms, myRooms, withOverride]);
  const roomById = useCallback((id: string) => rooms.find((r) => r.id === id), [rooms]);
  /** Owner edits to a room you created (title, cover, settings, password). */
  /** Owner or admin edits to a room: saved on the room if you created it, otherwise as an override. */
  const updateMyRoom = useCallback(
    (id: string, patch: Partial<Room>) => {
      if (myRooms.some((r) => r.id === id)) setMyRooms((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      else setRoomMeta((m) => ({ ...m, overrides: { ...m.overrides, [id]: { ...m.overrides[id], ...patch } } }));
    },
    [myRooms],
  );
  /** Password rooms you unlocked for your current visit (cleared when you leave). */
  const [unlocked, setUnlocked] = useState<string[]>([]);
  const unlockRoom = useCallback((id: string) => setUnlocked((u) => [...new Set([...u, id])]), []);

  const toast = useCallback((text: string, tone: Toast["tone"] = "default") => {
    const id = seq++;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  // The backend rejected the JWT (401/403) or it expired: back to the sign-in screen, once
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!sessionRef.current) return;
      signOut();
      toast(takeSuspensionNotice() ?? "Your session ended. Please sign in again.");
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut, toast]);
  // Keep the session alive: renew the access token about a minute before it runs out,
  // even if nothing calls the API. Signs out only when the session has really ended.
  const [tokenTick, setTokenTick] = useState(0);
  useEffect(() => {
    if (!session) return;
    const left = msUntilExpiry();
    if (left === null) return;
    const t = window.setTimeout(() => {
      freshToken(true)
        .then((fresh) => {
          if (fresh) setTokenTick((n) => n + 1);
          else {
            signOut();
            toast("Your session ended. Please sign in again.");
          }
        })
        // Offline: try again shortly instead of signing out
        .catch(() => window.setTimeout(() => setTokenTick((n) => n + 1), 30_000));
    }, Math.max(0, Math.min(left - 60_000, 2 ** 31 - 1)));
    return () => window.clearTimeout(t);
  }, [session, signOut, toast, tokenTick]);

  /* ---- Active Level: EXP with a daily cap per source ---- */
  const expRef = useRef(exp);
  expRef.current = exp;
  const addExp = useCallback(
    (amount: number, source: ExpSource) => {
      const today = dayKey();
      const log = expRef.current.day === today ? expRef.current : { ...expRef.current, day: today, today: {} };
      const used = log.today[source] ?? 0;
      const gained = Math.max(0, Math.min(amount, EXP_SOURCES[source].cap - used));
      if (gained <= 0) return 0;
      const next: ExpLog = { day: today, today: { ...log.today, [source]: used + gained }, total: { ...log.total, [source]: (log.total[source] ?? 0) + gained } };
      expRef.current = next;
      setExp(next);
      setProfile((p) => {
        let level = p.level;
        let xp = p.xp + gained;
        while (xp >= expToNext(level)) {
          xp -= expToNext(level);
          level += 1;
        }
        if (level > p.level) window.setTimeout(() => toast(`Level up! You're now Lv.${level}`, "gold"), 400);
        return { ...p, level, xp, xpNext: expToNext(level) };
      });
      return gained;
    },
    [toast],
  );
  // Signed in: the server keeps your Active Level (voice time, games, friends, tasks, coin packs)
  const syncLevel = useCallback(() => {
    api<unknown>("/api/v1/users/me/level", { auth: true, forbiddenIsAccess: true })
      .then((raw) => {
        const d = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
        const level = Number(d?.level);
        if (!d || !Number.isFinite(level) || level < 1) return;
        const xp = Number(d.intoLevel) || 0;
        const xpNext = Number(d.toNext) || expToNext(level);
        setProfile((p) => {
          if (level > p.level && p.level > 0) window.setTimeout(() => toast(`Level up! You're now Lv.${level}`, "gold"), 300);
          return { ...p, level, xp, xpNext };
        });
        const t = d.today && typeof d.today === "object" ? (d.today as Record<string, { got?: number }>) : {};
        const today: Partial<Record<ExpSource, number>> = {};
        (["game", "voice", "task", "friend", "purchase"] as ExpSource[]).forEach((k) => {
          const got = Number(t[k]?.got);
          if (Number.isFinite(got)) today[k] = got;
        });
        const next: ExpLog = { day: dayKey(), today, total: expRef.current.total };
        expRef.current = next;
        setExp(next);
      })
      .catch(() => undefined);
  }, [toast]);
  const levelEmail = session?.email;
  useEffect(() => {
    if (!hydrated || !levelEmail) return;
    syncLevel();
    const t = window.setInterval(syncLevel, 60_000);
    const un = subscribe("/user/queue/notify", (body) => {
      const b = body && typeof body === "object" ? (body as { type?: unknown; byName?: unknown }) : null;
      if (b?.type === "LEVEL_UP") syncLevel();
      const who = typeof b?.byName === "string" ? b.byName : "Someone";
      if (b?.type === "FOLLOWED") toast(`${who} ne friend request bheji 🤝`);
      if (b?.type === "FRIEND_NEW") toast(`${who} ne aapki friend request accept ki 🎉`, "gold");
    });
    return () => {
      window.clearInterval(t);
      un();
    };
  }, [hydrated, levelEmail, syncLevel]);

  const expToday = useCallback((source: ExpSource) => (exp.day === dayKey() ? (exp.today[source] ?? 0) : 0), [exp]);

  /* ---- Charm: received gifts only, coins ÷ 5 ---- */
  const charmOf = useCallback(
    (personId: string) => {
      const base = personId === "me" ? MY_BASE_CHARM : sampleCharm(PEOPLE.find((x) => x.id === personId) ?? { followers: 0 });
      return charmInfo(base + (charm[personId] ?? 0));
    },
    [charm],
  );
  const charmRef = useRef(charm);
  charmRef.current = charm;
  const addCharm = useCallback(
    (toId: string, coins: number, exactCharm?: number) => {
      // The server's real Charm for this gift when we have it (it follows the admin's gift settings), else an estimate
      const pts = exactCharm !== undefined ? exactCharm : charmFromCoins(coins);
      if (toId === "me") {
        const before = charmInfo(MY_BASE_CHARM + (charmRef.current.me ?? 0)).tier?.name;
        const after = charmInfo(MY_BASE_CHARM + (charmRef.current.me ?? 0) + pts).tier;
        if (after && after.name !== before) window.setTimeout(() => toast(`Your charm reached ${after.name}!`, "gold"), 1200);
      }
      setCharm((c) => ({ ...c, [toId]: (c[toId] ?? 0) + pts }));
      // Every gift you receive also pays you back a share of its value in coins
      if (toId === "me") setCoins((c) => c + giftEarnings(coins));
    },
    [toast],
  );

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    setStack([]);
    setSheetState(null);
    setRoomOpen(false);
  }, []);

  const push = useCallback((s: Screen) => {
    setSheetState(null);
    setRoomOpen(false);
    setStack((st) => [...st, s]);
  }, []);
  /** Profiles open as a full page (WePlay style); your own is the Profile tab. */
  const setSheet = useCallback(
    (s: Sheet) => {
      if (s?.kind === "person") {
        if (s.personId === "me") {
          setTabState("profile");
          setStack([]);
          setSheetState(null);
          setRoomOpen(false);
        } else push({ kind: "user-profile", personId: s.personId });
        return;
      }
      setSheetState(s);
    },
    [push],
  );
  const openProfile = useCallback((personId: string) => setSheet({ kind: "person", personId }), [setSheet]);
  const pop = useCallback(() => setStack((st) => st.slice(0, -1)), []);
  const replaceTop = useCallback((s: Screen) => setStack((st) => [...st.slice(0, -1), s]), []);

  /** Enter a room. Any other room you were in is left first. */
  const enterRoom = useCallback(
    (roomId: string) => {
      setActiveRoomId((prev) => {
        if (prev && prev !== roomId) {
          // Leaving a temporary room you created closes it
          setMyRooms((list) => list.filter((r) => r.id !== prev || r.permanent));
        }
        return roomId;
      });
      setRoomMeta((m) => ({ ...m, recent: [roomId, ...(m.recent ?? []).filter((x) => x !== roomId)].slice(0, 30) }));
      setSheet(null);
      setStack((st) => st.filter((x) => x.kind !== "vip-entry"));
      setRoomOpen(true);
    },
    [],
  );

  const openRoom = useCallback(
    (roomId: string) => {
      const room = roomById(roomId);
      if (!room) return;
      if (roomId === activeRoomId) {
        setSheet(null);
        setRoomOpen(true);
        return;
      }
      // A Couple Room is only for its two partners: anyone else sees whose it is, on the couple's Love Home
      if (!mayEnterCoupleRoom(room, myUserIdFromToken())) {
        const cp = coupleOfRoom(room);
        toast(`💞 ${coupleNames(room)}'s Couple Room is only for the two of them`);
        if (cp?.a) push({ kind: "love-home", personId: `srv-user:${cp.a}` });
        return;
      }
      // Only the owner walks into a locked room. Admins, co-owners and staff type the password like everyone else
      const myId = myUserIdFromToken();
      const iOwnIt = room.hostId === "me" || Boolean(myId && room.hostId === `srv-user:${myId}`);
      const needsPassword = room.password && !iOwnIt && !unlocked.includes(roomId);
      if (needsPassword) setSheet({ kind: "room-password", roomId });
      else if (room.vip && vip.level < 1) push({ kind: "vip-entry", roomId });
      else enterRoom(roomId);
    },
    [roomById, push, enterRoom, activeRoomId, vip.level, unlocked, toast],
  );

  const minimizeRoom = useCallback(() => setRoomOpen(false), []);
  const expandRoom = useCallback(() => setRoomOpen(true), []);

  const leaveRoom = useCallback(() => {
    const room = activeRoomId ? roomById(activeRoomId) : undefined;
    setRoomOpen(false);
    setActiveRoomId(null);
    if (room?.createdByMe && !room.permanent && !room.server) {
      setMyRooms((list) => list.filter((r) => r.id !== room.id));
      toast("Temporary room closed");
    } else if (room && !room.server) toast(`You left ${room.name}`);
    // Backend rooms: ServerRoomsProvider tells the backend and shows the result
  }, [activeRoomId, roomById, toast]);

  /**
   * The password lets you in once: when you leave a locked room (or are removed, or go to another room), you type it
   * again next time. Minimising the room keeps you in it, so it doesn't count.
   */
  const lastRoomId = useRef<string | null>(null);
  useEffect(() => {
    const left = lastRoomId.current;
    lastRoomId.current = activeRoomId;
    if (left && left !== activeRoomId) setUnlocked((u) => (u.includes(left) ? u.filter((x) => x !== left) : u));
  }, [activeRoomId]);

  /*
   * The Android app's web view can be closed by Android when the phone runs low on memory; the app opens the page
   * again at once. Remember the room you're in, so after such a restart you're put straight back into it instead of
   * landing on Home (a restart within 2 minutes; leaving a room on purpose forgets it).
   */
  useEffect(() => {
    if (typeof window === "undefined" || !isNativeApp()) return;
    const save = () => {
      try {
        if (activeRoomId) window.localStorage.setItem(RESUME_KEY, JSON.stringify({ id: activeRoomId, at: Date.now() }));
        else window.localStorage.removeItem(RESUME_KEY);
      } catch {
        /* storage full or blocked */
      }
    };
    save();
    if (!activeRoomId) return;
    const t = window.setInterval(save, 20_000);
    return () => window.clearInterval(t);
  }, [activeRoomId]);
  const resumeTried = useRef(false);
  useEffect(() => {
    if (resumeTried.current || typeof window === "undefined" || !isNativeApp() || !session?.profileCompleted) return;
    let saved: { id?: string; at?: number } | null = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(RESUME_KEY) ?? "null");
    } catch {
      saved = null;
    }
    if (!saved?.id || !saved.at || Date.now() - saved.at > 120_000) {
      resumeTried.current = true;
      return;
    }
    // Wait for the room list to come in (it loads after the page opens)
    if (!roomById(saved.id)) return;
    resumeTried.current = true;
    openRoom(saved.id);
  }, [session?.profileCompleted, roomById, openRoom]);

  const myPermanentRoom = ownedRooms.find((r) => r.permanent && !coupleOfRoom(r)); // a Couple Room is extra: it never takes the permanent room's place

  /** Pay for a permanent room (local demo coins). False when you can't. */
  const payForPermanentRoom = useCallback((): boolean => {
    if (myPermanentRoom) {
      toast("You already own a permanent room", "error");
      return false;
    }
    if (coins < PERMANENT_ROOM_COST) {
      toast(`A permanent room costs ${PERMANENT_ROOM_COST.toLocaleString("en-IN")} coins`, "error");
      return false;
    }
    setCoins((c) => c - PERMANENT_ROOM_COST);
    if (vipActive) setVipCoins((c) => c + PERMANENT_ROOM_COST);
    return true;
  }, [myPermanentRoom, coins, toast, vipActive]);

  const createRoom = useCallback(
    (input: NewRoom): boolean => {
      if (input.permanent) {
        if (myPermanentRoom) {
          toast("You already own a permanent room", "error");
          return false;
        }
        if (coins < PERMANENT_ROOM_COST) {
          toast(`A permanent room costs ${PERMANENT_ROOM_COST.toLocaleString("en-IN")} coins`, "error");
          return false;
        }
        setCoins((c) => c - PERMANENT_ROOM_COST);
        if (vipActive) setVipCoins((c) => c + PERMANENT_ROOM_COST);
      }
      const id = `my-${uid()}`;
      const room: Room = {
        id,
        code: String(Math.floor(100000 + Math.random() * 899999)),
        name: input.name.trim(),
        topic: input.isPrivate ? "Private room · invite only" : "Just created · say hi!",
        hostId: "me",
        type: input.type,
        category: input.category,
        cover: input.cover,
        members: 1,
        seats: input.seats,
        vip: false,
        live: true,
        isPrivate: input.isPrivate,
        permanent: input.permanent,
        basePoints: 0,
        settings: {},
        seated: ["me"],
        createdByMe: true,
      };
      setMyRooms((r) => [room, ...r]);
      setStack((st) => st.filter((x) => x.kind !== "create-room"));
      enterRoom(id);
      toast(input.permanent ? `Permanent room created · −${PERMANENT_ROOM_COST} coins` : "Temporary room created");
      return true;
    },
    [toast, coins, myPermanentRoom, enterRoom, vipActive],
  );

  const deleteMyRoom = useCallback((id: string) => setMyRooms((r) => r.filter((x) => x.id !== id)), []);

  /** Spend coins. While you're VIP, every 100 coins spent adds 1 VIP growth point. */
  const spend = useCallback(
    (amount: number) => {
      if (amount > coins) return false;
      setCoins((c) => c - amount);
      if (!vipActive) return true;
      const before = vipLevel(growthFor(vipCoins)).level;
      const after = vipLevel(growthFor(vipCoins + amount)).level;
      setVipCoins((c) => c + amount);
      if (after > before) window.setTimeout(() => toast(`You reached VIP ${after}!`, "gold"), 2600);
      return true;
    },
    [coins, vipCoins, vipActive, toast],
  );

  /**
   * The monthly VIP subscription was paid (₹VIP_PRICE_INR at checkout): become
   * VIP 1, or renew while you're VIP, for VIP_DAYS more. Paying doesn't add
   * growth; higher levels come only from spending coins while you're VIP.
   * Returns your VIP level.
   */
  const buyVip = useCallback(() => {
    if (!vipActive) setVipCoins(0);
    setVipUntil(Math.max(Date.now(), vipUntil) + VIP_DAYS * DAY_MS);
    return vipLevel(vipActive ? vipPoints : 0).level;
  }, [vipActive, vipUntil, vipPoints]);
  /** Demo only: end the subscription now, to see the VIP rewards removed. */
  const endVip = useCallback(() => setVipUntil(Date.now()), []);
  // When the subscription runs out, VIP ends and everything it gave goes away
  useEffect(() => {
    if (!vipUntil) return;
    const end = () => {
      setVipUntil(0);
      setVipCoins(0);
      toast("Your VIP subscription ended. The badge, frame, chat bubble and entry were removed.", "error");
    };
    const left = vipUntil - Date.now();
    if (left <= 0) return end();
    // setTimeout can't wait longer than ~24.8 days; after that the effect runs again on the next load
    const t = window.setTimeout(end, Math.min(left, 2 ** 31 - 1));
    return () => window.clearTimeout(t);
  }, [vipUntil, toast]);

  /** Coins gifted inside a room raise its level (permanent rooms) and your contribution. */
  const addRoomGift = useCallback(
    (room: Room, coinsGifted: number) => {
      setMyContrib((m) => ({ ...m, [room.id]: (m[room.id] ?? 0) + coinsGifted }));
      if (!room.permanent) return;
      const before = roomLevel(roomPointsOf(room)).level;
      const after = roomLevel(roomPointsOf(room) + coinsGifted * POINTS_PER_COIN).level;
      setRoomPoints((r) => ({ ...r, [room.id]: (r[room.id] ?? 0) + coinsGifted * POINTS_PER_COIN }));
      if (after > before) window.setTimeout(() => toast(`${room.name} reached room level ${after}!`, "gold"), 3000);
    },
    [roomPointsOf, toast],
  );
  const addCoins = useCallback((amount: number) => setCoins((c) => c + amount), []);
  /**
   * Signed in: show the real coin balance from the backend (coins bought with
   * PayU live there). Returns the balance, or null when it couldn't be read
   * (then the coins shown stay as they were).
   */
  const refreshCoins = useCallback(async (): Promise<number | null> => {
    if (!readToken()) return null;
    try {
      const balance = await getMyCoinBalance();
      setCoins(balance);
      return balance;
    } catch {
      return null;
    }
  }, []);
  // Load it whenever a signed-in session starts (opening the app, or signing in)
  const sessionEmail = session?.email;
  useEffect(() => {
    if (hydrated && sessionEmail) void refreshCoins();
  }, [hydrated, sessionEmail, refreshCoins]);
  // Live balance: the server pushes your new balance after gifts (sent or received) and purchases, to every device
  useEffect(() => {
    if (!hydrated || !sessionEmail) return;
    return subscribe("/user/queue/wallet", (body) => {
      const o = (body && typeof body === "object" ? body : {}) as { balance?: unknown; type?: unknown; kind?: unknown; change?: unknown };
      // PK Coins are their own currency: never touch the coin balance; say what was earned or granted
      if (o.type === "PK_COINS") {
        const c = typeof o.change === "number" ? o.change : 0;
        if (c > 0 && (o.kind === "EARN" || o.kind === "GRANT")) toast(`+${c.toLocaleString("en-IN")} PK Coins${o.kind === "GRANT" ? " from Panchayat" : ""}`, "gold");
        return;
      }
      const b = o.balance;
      if (typeof b === "number" && Number.isFinite(b)) setCoins(Math.max(0, Math.floor(b)));
    });
  }, [hydrated, sessionEmail, toast]);

  const updateProfile = useCallback((patch: Partial<Profile>) => setProfile((p) => ({ ...p, ...patch })), []);

  // Signed in: who you follow comes from the server (backend people are "srv-user:<id>")
  useEffect(() => {
    if (!hydrated || !sessionEmail) return;
    let off = false;
    friendsApi
      .list("following")
      .then((l) => {
        if (off) return;
        const ids = l.people.map((x) => `srv-user:${x.userId}`);
        setProfile((p) => ({ ...p, following: [...p.following.filter((x) => !x.startsWith("srv-user:")), ...ids] }));
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [hydrated, sessionEmail]);

  const toggleFollow = useCallback(
    (personId: string) => {
      // Backend people: follow on the server; two people who follow each other are friends
      if (personId.startsWith("srv-user:")) {
        const uid = personId.slice(9);
        let was = false;
        setProfile((p) => {
          was = p.following.includes(personId);
          return { ...p, following: was ? p.following.filter((x) => x !== personId) : [...p.following, personId] };
        });
        window.setTimeout(() => {
          (was ? friendsApi.unfollow(uid) : friendsApi.follow(uid))
            .then((st) => {
              if (!was) {
                toast(st.friends ? "You're friends now 🤝" : "Following");
                addExp(FRIEND_EXP, "friend");
              } else toast("Unfollowed");
            })
            .catch((e) => {
              // Put it back as it was
              setProfile((p) => ({ ...p, following: was ? [...p.following, personId] : p.following.filter((x) => x !== personId) }));
              toast(e instanceof Error && e.message ? e.message : "Couldn't do that. Try again.", "error");
            });
        }, 0);
        return;
      }
      setProfile((p) => {
        const on = p.following.includes(personId);
        const name = PEOPLE.find((x) => x.id === personId)?.name ?? "them";
        toast(on ? `Unfollowed ${name}` : `Following ${name}`);
        // Adding a friend earns a little EXP (capped per day)
        if (!on) window.setTimeout(() => addExp(FRIEND_EXP, "friend"), 0);
        return { ...p, following: on ? p.following.filter((x) => x !== personId) : [...p.following, personId] };
      });
    },
    [toast, addExp],
  );

  const openConversation = useCallback(
    (personId: string) => {
      setConversations((cs) =>
        cs.some((c) => c.personId === personId)
          ? cs.map((c) => (c.personId === personId ? { ...c, unread: 0 } : c))
          : [{ id: `c-${personId}`, personId, messages: [], unread: 0 }, ...cs],
      );
      push({ kind: "conversation", personId });
    },
    [push],
  );

  const sendMessage = useCallback((personId: string, text: string) => {
    const msg = { id: uid(), from: "me" as const, text, at: Date.now() };
    setConversations((cs) => {
      const rest = cs.filter((c) => c.personId !== personId);
      const conv = cs.find((c) => c.personId === personId) ?? { id: `c-${personId}`, personId, messages: [], unread: 0 };
      return [{ ...conv, messages: [...conv.messages, msg] }, ...rest];
    });
    // Simulated reply so the demo feels alive. Nothing is sent anywhere.
    window.setTimeout(() => setTyping(personId), 700);
    window.setTimeout(() => {
      setTyping((t) => (t === personId ? null : t));
      const reply = { id: uid(), from: "them" as const, text: CANNED_REPLIES[Math.floor(Math.random() * CANNED_REPLIES.length)], at: Date.now() };
      setConversations((cs) => cs.map((c) => (c.personId === personId ? { ...c, messages: [...c.messages, reply] } : c)));
    }, 2200);
  }, []);

  const markNoticesRead = useCallback(() => setNotices((n) => n.map((x) => ({ ...x, read: true }))), []);

  const claimTask = useCallback(
    (taskId: string, reward: number) => {
      if (claimed.includes(taskId)) return;
      setClaimed((c) => [...c, taskId]);
      setCoins((c) => c + reward);
      const xp = addExp(TASK_EXP, "task");
      // Signed in: the server counts it too (each task once a day)
      if (session) void api<unknown>("/api/v1/users/me/exp/task", { method: "POST", auth: true, forbiddenIsAccess: true, body: { taskId: String(taskId).toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40) } }).then(() => syncLevel()).catch(() => undefined);
      toast(`+${reward} demo coins${xp ? ` · +${xp} EXP` : ""}`, "gold");
    },
    [claimed, toast, addExp, session, syncLevel],
  );

  /**
   * Show a gift. A combo send of the gift that's still playing doesn't restart
   * it: the animation keeps going and its combo count (×2, ×3, ...) goes up.
   */
  const playGift = useCallback((fx: Omit<GiftFx, "id">) => {
    setGiftsSent((n) => n + fx.count);
    setGiftFx((cur) =>
      (fx.combo ?? 1) > 1 && cur && cur.giftId === fx.giftId && cur.toName === fx.toName
        ? { ...cur, combo: fx.combo, earned: (cur.earned ?? 0) + (fx.earned ?? 0), charm: (cur.charm ?? 0) + (fx.charm ?? 0) }
        : { ...fx, id: seq++ },
    );
  }, []);
  // A gift someone sends you inside the Parivar plays its animation for you too
  useEffect(() => {
    if (!levelEmail) return;
    return subscribe("/user/queue/notify", (body) => {
      const b = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
      if (!b || b.type !== "GIFT" || typeof b.context !== "string" || !b.context.startsWith("PARIVAR") || typeof b.giftId !== "string") return;
      const count = Number(b.count) > 0 ? Number(b.count) : 1;
      playGift({ giftId: b.giftId as GiftFx["giftId"], fromName: typeof b.fromName === "string" ? b.fromName : "Someone", toName: "You", count, combo: 1, charm: Math.floor(Number(b.coins ?? 0) / 5), earned: Number(b.earned ?? 0) });
    });
  }, [levelEmail, playGift]);
  /** Offer the Combo button for the gift just sent (n = sends so far in this combo). */
  const armCombo = useCallback((c: Omit<GiftCombo, "key">) => setGiftCombo({ ...c, key: seq++ }), []);
  const clearCombo = useCallback(() => setGiftCombo(null), []);
  const clearGiftFx = useCallback(() => setGiftFx(null), []);

  const resetDemo = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setProfile(INITIAL_PROFILE);
    setCoins(INITIAL_COINS);
    setMyRooms([]);
    setClaimed([]);
    setGiftsSent(0);
    setVipCoins(0);
    setVipUntil(0);
    setRoomPoints({});
    setMyContrib({});
    setRoomMeta(EMPTY_META);
    setTags(SAMPLE_TAGS);
    setCharm({});
    setExp(EMPTY_EXP);
    setReceived({});
    setGuards({});
    setLastProtect({});
    setActiveRoomId(null);
    setRoomOpen(false);
    setConversations(CONVERSATIONS);
    setNotices(NOTICES);
    setResetCount((n) => n + 1);
    toast("Demo data reset");
  }, [toast]);

  /* ---- Room roles, membership and follows ---- */
  const adminsOf = useCallback(
    (room: Room) => roomMeta.admins[room.id] ?? room.admins ?? room.seated.filter((id) => id !== room.hostId).slice(0, 1),
    [roomMeta.admins],
  );
  const roleIn = useCallback(
    (room: Room, personId: string = "me"): RoomRole =>
      room.hostId === personId ? "owner" : adminsOf(room).includes(personId) ? "admin" : personId === "me" && !roomMeta.joined.includes(room.id) ? "guest" : "member",
    [adminsOf, roomMeta.joined],
  );
  const setRoomAdmin = useCallback(
    (room: Room, personId: string, on: boolean) => {
      const current = adminsOf(room);
      const next = on ? [...new Set([...current, personId])] : current.filter((id) => id !== personId);
      setRoomMeta((m) => ({ ...m, admins: { ...m.admins, [room.id]: next } }));
    },
    [adminsOf],
  );
  const isJoined = useCallback((roomId: string) => roomMeta.joined.includes(roomId), [roomMeta.joined]);
  const isFollowingRoom = useCallback((roomId: string) => roomMeta.followed.includes(roomId), [roomMeta.followed]);
  const recentRoomIds = useMemo(() => roomMeta.recent ?? [], [roomMeta.recent]);
  /** Admins must have joined and followed the room. Leaving either one removes your admin role. */
  const dropMyAdmin = useCallback(
    (room: Room) => {
      if (!adminsOf(room).includes("me")) return;
      setRoomMeta((m) => ({ ...m, admins: { ...m.admins, [room.id]: adminsOf(room).filter((x) => x !== "me") } }));
      toast("You're no longer an admin here. Admins must join and follow the room.");
    },
    [adminsOf, toast],
  );
  /** Backend rooms: the heart / Join button changes at once, and goes back if the server says no. */
  const serverRelation = useCallback(
    (room: Room, kind: "joined" | "followed", on: boolean) => {
      const serverId = room.server?.id;
      if (!serverId) return;
      const apply = (v: boolean) => setRoomMeta((m) => ({ ...m, [kind]: v ? [...new Set([...m[kind], room.id])] : m[kind].filter((x) => x !== room.id) }));
      apply(on);
      (kind === "joined" ? setRoomMembership : setRoomFollow)(serverId, on)
        .then(() => {
          toast(kind === "joined" ? (on ? `You're now a member of ${room.name}` : `You left ${room.name} membership`) : on ? `Following ${room.name}` : `Unfollowed ${room.name}`);
        })
        .catch((e) => {
          apply(!on);
          toast(e instanceof Error && e.message ? e.message : "That didn't work. Try again.", "error");
        });
    },
    [toast],
  );
  const toggleJoinRoom = useCallback(
    (room: Room) => {
      const on = !roomMeta.joined.includes(room.id);
      if (room.server) {
        // The server also ends an admin role when someone leaves
        serverRelation(room, "joined", on);
        return;
      }
      setRoomMeta((m) => ({ ...m, joined: on ? [...m.joined, room.id] : m.joined.filter((x) => x !== room.id) }));
      toast(on ? `You're now a member of ${room.name}` : `You left ${room.name} membership`);
      if (!on) dropMyAdmin(room);
    },
    [roomMeta.joined, toast, dropMyAdmin, serverRelation],
  );
  const toggleFollowRoom = useCallback(
    (room: Room) => {
      const on = !roomMeta.followed.includes(room.id);
      if (room.server) {
        serverRelation(room, "followed", on);
        return;
      }
      setRoomMeta((m) => ({ ...m, followed: on ? [...m.followed, room.id] : m.followed.filter((x) => x !== room.id) }));
      toast(on ? `Following ${room.name}` : `Unfollowed ${room.name}`);
      if (!on) dropMyAdmin(room);
    },
    [roomMeta.followed, toast, dropMyAdmin, serverRelation],
  );
  // Signed in: which backend rooms you joined and follow come from the server (other devices included)
  const relationsFor = session?.email;
  useEffect(() => {
    if (!hydrated || !relationsFor) return;
    let off = false;
    getMyRoomRelations()
      .then((r) => {
        if (off) return;
        // Backend room ids in the app are "srv-<id>" (lib/app/server-rooms.tsx)
        const local = (list: string[]) => list.filter((id) => !id.startsWith("srv-"));
        setRoomMeta((m) => ({
          ...m,
          joined: [...local(m.joined), ...r.joined.map((id) => `srv-${id}`)],
          followed: [...local(m.followed), ...r.followed.map((id) => `srv-${id}`)],
        }));
      })
      .catch(() => {
        /* keeps what this device knew; tried again next sign-in */
      });
    return () => {
      off = true;
    };
  }, [hydrated, relationsFor]);
  /** Has this person joined and followed the room? Sample people get a stable made-up answer. */
  const membershipOf = useCallback(
    (room: Room, personId: string) => {
      if (personId === "me") return { joined: roomMeta.joined.includes(room.id), followed: roomMeta.followed.includes(room.id) };
      // Backend rooms: the server knows and checks it when making an admin
      if (room.server) return { joined: true, followed: true };
      if (personId === room.hostId || adminsOf(room).includes(personId)) return { joined: true, followed: true };
      return { joined: hash01(`${room.id}:join:${personId}`) < 0.7, followed: hash01(`${room.id}:fan:${personId}`) < 0.55 };
    },
    [roomMeta.joined, roomMeta.followed, adminsOf],
  );
  const announcementOf = useCallback((room: Room) => (room.server ? (room.announcement ?? "") : (roomMeta.announcements[room.id] ?? room.announcement ?? "")), [roomMeta.announcements]);
  const setAnnouncement = useCallback((room: Room, text: string) => setRoomMeta((m) => ({ ...m, announcements: { ...m.announcements, [room.id]: text } })), []);

  /* ---- Gift wall, wealth and guard ---- */
  const trackReceived = useCallback((toId: string, giftId: GiftId, count: number) => {
    setReceived((r) => ({ ...r, [toId]: { ...r[toId], [giftId]: (r[toId]?.[giftId] ?? 0) + count } }));
  }, []);
  const receivedOf = useCallback(
    (personId: string) => {
      const base = personId === "me" ? MY_SAMPLE_RECEIVED : sampleReceived(personId);
      const mine = received[personId] ?? {};
      const out: Partial<Record<GiftId, number>> = { ...base };
      (Object.keys(mine) as GiftId[]).forEach((k) => (out[k] = (out[k] ?? 0) + (mine[k] ?? 0)));
      return out;
    },
    [received],
  );
  const guardiansOf = useCallback(
    (personId: string) => {
      // A new account has no guardians until friends protect it
      const all: Record<string, number> = personId === "me" ? {} : { ...sampleGuardians(personId) };
      Object.entries(guards[personId] ?? {}).forEach(([g, v]) => (all[g] = (all[g] ?? 0) + v));
      return Object.entries(all)
        .map(([id, value]) => ({ id, value }))
        .sort((a, b) => b.value - a.value);
    },
    [guards],
  );
  const protectedToday = useCallback((personId: string) => lastProtect[personId] === dayKey(), [lastProtect]);
  /** Protect someone: +30 guard value, free, once per person per day. It never adds charm. */
  const protect = useCallback(
    (personId: string) => {
      if (personId === "me") return;
      if (lastProtect[personId] === dayKey()) {
        toast("You already protected them today. Come back tomorrow!");
        return;
      }
      setGuards((g) => ({ ...g, [personId]: { ...g[personId], me: (g[personId]?.me ?? 0) + GUARD_PER_DAY } }));
      setLastProtect((l) => ({ ...l, [personId]: dayKey() }));
      toast(`You protected ${PEOPLE.find((x) => x.id === personId)?.name ?? "them"} · +${GUARD_PER_DAY} guard`, "gold");
    },
    [lastProtect, toast],
  );

  /* ---- Tags and intimacy ---- */
  const tagReload = useRef<number | null>(null);
  const loadServerTagsRef = useRef<((personId?: string) => Promise<void>) | null>(null);
  const tagsOf = useCallback((personId: string) => tags.filter((t) => t.a === personId || t.b === personId), [tags]);
  const tagBetween = useCallback((x: string, y: string) => tags.find((t) => pairKey(t.a, t.b) === pairKey(x, y)) ?? null, [tags]);
  const nameOf = (id: string) => (id === "me" ? "You" : PEOPLE.find((x) => x.id === id)?.name ?? "Someone");
  /** Gifts between a tagged pair add intimacy (1 point per coin). */
  const addIntimacy = useCallback(
    (x: string, y: string, amount: number) => {
      giftHook.current?.(x, y, amount);
      parivarHook.current?.(x, amount);
      const tag = tagBetween(x, y);
      if (!tag || amount <= 0) return;
      const before = tagLevel(tag.intimacy).level;
      const after = tagLevel(tag.intimacy + amount).level;
      setTags((list) => list.map((t) => (t.id === tag.id ? { ...t, intimacy: t.intimacy + amount } : t)));
      // Server tags: the server's count is the truth; reload it once the gift has gone through
      if (tag.id.startsWith("srv-tag:")) {
        if (tagReload.current) window.clearTimeout(tagReload.current);
        tagReload.current = window.setTimeout(() => void loadServerTagsRef.current?.("me"), 2500);
      }
      if (after > before && (x === "me" || y === "me")) window.setTimeout(() => toast(`Your ${relationshipById(tag.relation).label} tag with ${nameOf(x === "me" ? y : x)} reached Lv ${after}!`, "gold"), 2600);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tagBetween, toast],
  );
  /**
   * A BFF Kharidari win. The winner and the person on the auction seat become a tag.
   * If they're already tagged, nothing new is formed: the gifts already counted as intimacy.
   */
  const formTag = useCallback(
    (winner: string, item: string, relation: RelationshipId, giftVolume: number, roomName: string, declaration?: string): "new" | "existing" | "full" => {
      const existing = tagBetween(winner, item);
      if (existing) return "existing";
      // BFF tags have no limit (the server decides the same way)
      // The winning bid picks the token and counts as the first intimacy (same as the server)
      const tag: Tag = { id: `t-${uid()}`, a: winner, b: item, relation, token: tokenFor(giftVolume), intimacy: Math.max(0, giftVolume), createdAt: Date.now(), roomName, declaration };
      setTags((list) => [tag, ...list]);
      return "new";
    },
    [tagBetween, tagsOf],
  );
  /**
   * BFF tags from the server (backend users): yours, or another person's
   * ("srv-user:<id>"). They replace what this device had for that person.
   */
  const loadServerTags = useCallback(async (personId: string = "me") => {
    const myUid = myUserIdFromToken();
    const uid = personId === "me" ? myUid : personId.startsWith("srv-user:") ? personId.slice(9) : null;
    if (!uid) return;
    try {
      const list: ServerTag[] = personId === "me" ? await tagsApi.mine() : await tagsApi.of(uid);
      const pid = (u: string) => (u === myUid ? "me" : `srv-user:${u}`);
      const loaded: Tag[] = list.map((t) => ({
        id: `srv-tag:${t.id}`,
        a: pid(t.a),
        b: pid(t.b),
        relation: (isRelationship(t.relation) ? t.relation : "besties") as RelationshipId,
        token: (["bicycle", "scooter", "cottage"].includes(t.token) ? t.token : "bicycle") as Tag["token"],
        intimacy: t.intimacy,
        createdAt: t.createdAt ? Date.parse(t.createdAt) || Date.now() : Date.now(),
        roomName: t.roomName ?? "",
        declaration: t.declaration,
        nickname: t.nickname,
        theme: t.theme && TAG_THEME_IDS.includes(t.theme) ? (t.theme as Tag["theme"]) : undefined,
      }));
      const who = pid(uid);
      setTags((cur) => [...loaded, ...cur.filter((t) => !(t.id.startsWith("srv-tag:") && (t.a === who || t.b === who)) && !loaded.some((n) => n.id === t.id))]);
    } catch {
      /* keeps what this device shows; tried again next time */
    }
  }, []);
  loadServerTagsRef.current = loadServerTags;
  /** Change a server tag's type, pet name or theme (either person). */
  const customizeTag = useCallback(
    async (id: string, patch: { relation?: RelationshipId; nickname?: string; theme?: string }) => {
      if (!id.startsWith("srv-tag:")) {
        setTags((list) => list.map((t) => (t.id === id ? { ...t, ...(patch.relation ? { relation: patch.relation } : {}), ...(patch.nickname !== undefined ? { nickname: patch.nickname || undefined } : {}), ...(patch.theme !== undefined ? { theme: (patch.theme || undefined) as Tag["theme"] } : {}) } : t)));
        return;
      }
      const saved = await tagsApi.customize(id.slice(8), patch);
      setTags((list) =>
        list.map((t) =>
          t.id === id
            ? {
                ...t,
                relation: (saved && isRelationship(saved.relation) ? saved.relation : t.relation) as RelationshipId,
                nickname: saved?.nickname,
                theme: saved?.theme && TAG_THEME_IDS.includes(saved.theme) ? (saved.theme as Tag["theme"]) : undefined,
              }
            : t,
        ),
      );
    },
    [],
  );
  const breakTag = useCallback(
    (id: string) => {
      if (id.startsWith("srv-tag:")) {
        tagsApi
          .remove(id.slice(8))
          .then(() => {
            setTags((list) => list.filter((t) => t.id !== id));
            toast("Tag removed from your intimate space");
          })
          .catch((e) => toast(e instanceof Error && e.message ? e.message : "Couldn't remove the tag.", "error"));
        return;
      }
      setTags((list) => list.filter((t) => t.id !== id));
      toast("Tag removed from your intimate space");
    },
    [toast],
  );
  // Signed in: your BFF tags from the server
  const tagsFor = session?.email;
  useEffect(() => {
    if (hydrated && tagsFor) void loadServerTags("me");
  }, [hydrated, tagsFor, loadServerTags]);
  const openIntimateSpace = useCallback((personId: string = "me") => push({ kind: "intimate-space", personId }), [push]);

  return {
    charmOf, addCharm, addExp, expToday, exp,
    openProfile, trackReceived, receivedOf, guardiansOf, protect, protectedToday,
    tags, tagsOf, tagBetween, addIntimacy, formTag, breakTag, customizeTag, loadServerTags, openIntimateSpace,
    adminsOf, roleIn, setRoomAdmin, membershipOf, isJoined, isFollowingRoom, recentRoomIds, toggleJoinRoom, toggleFollowRoom, announcementOf, setAnnouncement,
    tab, setTab, stack, push, pop, replaceTop, sheet, setSheet,
    profile, updateProfile, toggleFollow,
    coins, spend, addCoins, refreshCoins,
    rooms, myRooms: ownedRooms, serverRooms, setServerRooms, payForPermanentRoom, roomById, updateMyRoom, unlockRoom, openRoom, enterRoom, createRoom, deleteMyRoom, myPermanentRoom,
    activeRoomId, roomOpen, minimizeRoom, expandRoom, leaveRoom,
    vipPoints, vip, vipUntil, buyVip, endVip, roomPointsOf, roomLevelOf, addRoomGift, myContrib,
    conversations, openConversation, sendMessage, typing,
    notices, markNoticesRead,
    claimed, claimTask,
    giftsSent, giftFx, playGift, clearGiftFx, giftCombo, armCombo, clearCombo,
    toasts, toast,
    resetDemo, resetCount, giftHook, parivarHook, session, signedIn, signIn, completeProfile, signOut,
  };
}

export type AppState = ReturnType<typeof useAppState>;

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  useTagTypes(); // the tag catalog is edited in the admin panel: re-render everyone when it loads
  useEffect(() => {
    if (!state.signedIn) return;
    tagsApi.types().then(applyTagTypes).catch(() => undefined);
  }, [state.signedIn]);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppProvider>");
  return v;
}

/** The signed-in demo user rendered as a Person, so it can sit in rooms. */
export const ME_ID = "me";
