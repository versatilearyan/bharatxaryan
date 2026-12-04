/**
 * Spy in the Village (rooms of its own, voice for whoever's turn it is).
 *   GET  /api/v1/spy/home                     switch, categories, gold per word pair, how many play, my room
 *   GET  /api/v1/spy/rooms?q=                 open rooms
 *   POST /api/v1/spy/rooms {mode,size,password,title} | /quick {mode} | /rooms/join {code|id,password}
 *   GET  /api/v1/spy/r/{id}                   the room as I see it (also keeps me in it)
 *   POST /api/v1/spy/r/{id}/{action}          leave sit stand ready start settings kick category done vote guess rate like chat emote throw
 * Live: /topic/spy/t/{id} sends {k:"ping"} (fetch again) and chat/emote/throw/like events.
 */
import { api } from "./client";

export type SpyMode = "CLASSIC" | "WORDLESS";
export type SpyPhase = "LOBBY" | "CATEGORY" | "REVEAL" | "DESCRIBE" | "VOTE" | "OUT" | "GUESS" | "RESULT";
export type SpyCategory = { key: string; name: string; icon: string; pairs?: number };
export type SpySeat = {
  index: number;
  id?: string;
  name?: string;
  avatarUrl?: string;
  ready?: boolean;
  alive?: boolean;
  quit?: boolean;
  voted?: boolean | null;
  votes?: number;
  likes?: number;
  away?: boolean;
  role?: "SPY" | "VILLAGER";
  catVote?: string | null;
};
export type SpyLine = { k: "bot" | "system" | "chat" | "throw"; name?: string; from?: string; seat?: number; text: string; t: number };
export type SpyRoom = {
  id: string;
  code: string;
  title: string;
  mode: SpyMode;
  size: number;
  owner: string;
  locked: boolean;
  password?: string | null;
  fixedCategory?: string | null;
  phase: SpyPhase;
  endsAt: number;
  serverTime: number;
  version: number;
  round: number;
  maxRounds: number;
  startAt: number;
  readyBy: number;
  category?: string | null;
  visitors: number;
  people: number;
  enabled: boolean;
  myWord?: string;
  noWord?: boolean;
  me: { id: string; seat: number; owner: boolean; alive: boolean; ready: boolean; voted: string | null; catVote: string | null; rated: boolean; canGuess: boolean; canSpeak: boolean };
  speakerSeat: number;
  seats: SpySeat[];
  outSeat?: number;
  guessBy?: number;
  categories?: SpyCategory[];
  result?: { winner: "VILLAGERS" | "SPIES"; villagerWord: string; spyWord?: string | null; guess?: string | null; guessRight?: boolean | null; exp: number };
  chat: SpyLine[];
};
export type SpyListRoom = { id: string; code: string; title: string; mode: SpyMode; size: number; seated: number; people: number; locked: boolean; playing: boolean; owner: string; ownerAvatar?: string; faces: string[] };
export type SpyHome = { enabled: boolean; categories: SpyCategory[]; reward: number; online: number; rooms: number; inPlay: number; myRoom: string | null };
export type SpyEvent =
  | { k: "ping"; v: number }
  | { k: "chat"; from: string; name: string; seat: number; text: string; t: number }
  | { k: "emote"; from: string; seat: number; e: string; result?: string }
  | { k: "throw"; from?: string; fromSeat?: number; to?: string; toSeat?: number; kind?: "TOMATO" | "FLOWER"; text?: string; t: number }
  | { k: "like"; from: string; to: string };
export type SpySubmission = { id: number; category: string; a: string; b: string; status: "PENDING" | "APPROVED" | "REJECTED"; reward: number; note?: string; createdAt: string };

const opts = { auth: true } as const;
const post = <T,>(path: string, body?: unknown) => api<T>(path, { ...opts, method: "POST", body: body ?? {} });
const r = (id: string) => `/api/v1/spy/r/${encodeURIComponent(id)}`;

export const spyTopic = (id: string) => `/topic/spy/t/${id}`;

export const spyApi = {
  home: () => api<SpyHome>("/api/v1/spy/home", opts),
  rooms: (q = "") => api<{ rooms: SpyListRoom[] }>(`/api/v1/spy/rooms${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`, opts).then((d) => d.rooms ?? []),
  create: (b: { mode: SpyMode; size: number; password?: string; title?: string }) => post<SpyRoom>("/api/v1/spy/rooms", b),
  quick: (mode: SpyMode) => post<SpyRoom>("/api/v1/spy/quick", { mode }),
  join: (b: { code?: string; id?: string; password?: string }) => post<SpyRoom>("/api/v1/spy/rooms/join", b),
  view: (id: string) => api<SpyRoom>(r(id), opts),
  people: (id: string) => api<{ people: { id: string; name: string; avatarUrl?: string; seat: number; owner: boolean }[] }>(`${r(id)}/people`, opts).then((d) => d.people ?? []),
  voice: (id: string) => api<{ url: string; room: string; token: string }>(`${r(id)}/voice`, opts),
  act: (id: string, action: string, body?: Record<string, unknown>) => post<SpyRoom>(`${r(id)}/${action}`, body),
  submit: (b: { category: string; a: string; b: string }) => post<{ ok: boolean; reward: number }>("/api/v1/spy/words", b),
  mine: () => api<{ items: SpySubmission[]; reward: number }>("/api/v1/spy/words/mine", opts),
};

/** A live event from the room's topic, or null. */
export function readSpyEvent(raw: unknown): SpyEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.k !== "string") return null;
  return o as unknown as SpyEvent;
}

export const MODE_INFO: Record<SpyMode, { name: string; line: string }> = {
  CLASSIC: { name: "Who's the Spy", line: "Spies have a different word from villagers" },
  WORDLESS: { name: "Wordless Spy", line: "The spy has no word at all" },
};
