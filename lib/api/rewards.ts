/**
 * Spend rewards and the server's gift catalog.
 *
 *   GET    /api/v1/rewards/me          → your Bag (effects and gifts you won) and goals
 *   POST   /api/v1/rewards/{id}/wear   → wear an effect (replaces that slot)
 *   DELETE /api/v1/rewards/{id}/wear   → take it off
 *   GET    /api/v1/gifts               → gifts on sale (public)
 *   /user/queue/rewards                → what you just won (live)
 *
 * Files the admins upload live on our own server ("/uploads/media/…"); mediaSrc
 * turns those paths into links the app can load (through the /backend proxy).
 */
import { api, API_BASE_URL } from "./client";
import { readCpFit, type CpRewardFit } from "./cp-room-sub";

export type RewardSlot = "FRAME" | "BUBBLE" | "ENTRY" | "PROFILE" | "BADGE";

export type BagReward = {
  id: string;
  ruleName: string;
  ruleKind: "RANDOM" | "GUARANTEED";
  itemName: string;
  itemType: string;
  giftId: string | null;
  quantity: number;
  /** Gifts left to send from the Bag; null for effects. */
  remaining: number | null;
  slot: RewardSlot | null;
  equipped: boolean;
  mediaUrl: string | null;
  mediaFormat: string | null;
  soundUrl: string | null;
  grantedAt: string;
  expiresAt: string | null;
  /** A name frame bought or given with a chosen name (the Royal frame): its name, font and fit; the owner can change name and font. */
  plateName?: string | null;
  plateFont?: string | null;
  customizable?: boolean;
  frameFit?: { scale: number; y: number; size: number; plateX: number; plateY: number; plateW: number; plateH: number; color: string; stroke: string } | null;
};

export type RewardGoal = { ruleId: string; name: string; kind: "RANDOM" | "GUARANTEED"; coinThreshold: number; spent: number; remaining: number };

/** One worn reward effect, as rooms and profiles send it. */
/** A name frame: a frame with a plate that shows the wearer's account name. */
export type NameFrameFx = { name: string; font?: string; scale: number; size?: number; y: number; plateX: number; plateY: number; plateW: number; plateH: number; color: string; stroke: string };
/** avatar (entries from the Shop): OVERLAY, SLOT, SLOT:<key> or NONE: how the wearer's picture shows. */
export type WornEffect = { url: string; format: string | null; soundUrl: string | null; name: string | null; nameFrame?: NameFrameFx; avatar?: string; layoutLevel: number; /** CP Room Pass rewards: their own fit (frame scale, bubble box, entry text, page ratio). */ fit?: CpRewardFit };
export type RewardEffects = Partial<Record<RewardSlot, WornEffect>>;

export type ServerGift = {
  id: string;
  name: string;
  price: number;
  category: string;
  sortOrder: number;
  imageUrl: string | null;
  animationUrl: string | null;
  animationFormat: "SVGA" | "MP4" | null;
  animationRatio?: string | null;
  soundUrl: string | null;
  /** Not on sale (the Newbie welcome reward gift): known so the room can show it, never listed to send. */
  offSale?: boolean;
  /** "Server notification" switched on in the admin panel: everyone sees a banner, with the sender's message. */
  announce?: boolean;
  /** The VIP level needed to send it (unlocks level by level), or none. */
  vipLevel?: number | null;
  /** Charm one gift gives the receiver, and the most lucky coins it can bring (null when lucky coins are off). */
  charm?: number | null;
  luckyMax?: number | null;
  /** Days of the Avatar Frame the sender gets (null = no frame), and an extra perk line like "VR Bullet Screen". */
  frameDays?: number | null;
  perk?: string | null;
};

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const SLOTS: RewardSlot[] = ["FRAME", "BUBBLE", "ENTRY", "PROFILE", "BADGE"];

/**
 * A link the app can load: https links as they are; our server's paths
 * ("/uploads/…") through the backend address; anything else is dropped.
 */
export function mediaSrc(url: unknown): string | null {
  const u = str(url);
  if (!u) return null;
  if (/^https:\/\//i.test(u)) return u;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(u)) return u;
  if (u.startsWith("/uploads/")) return `${API_BASE_URL}${u}`;
  // A picture the website itself ships (the name frames)
  if (/^\/frames\/[\w.-]+$/.test(u)) return u;
  return null;
}

export function readRewardEffects(raw: unknown): RewardEffects {
  const o = obj(raw);
  const out: RewardEffects = {};
  if (!o) return out;
  for (const slot of SLOTS) {
    const e = obj(o[slot]);
    const url = mediaSrc(e?.url);
    if (e && url) {
      const nf = obj(e.nameFrame);
      const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
      out[slot] = {
        url,
        format: str(e.format)?.toUpperCase() ?? null,
        soundUrl: mediaSrc(e.soundUrl),
        name: str(e.name),
        ...(str(e.avatar) ? { avatar: str(e.avatar)! } : {}),
        nameFrame: nf ? { name: str(nf.name) ?? "", font: str(nf.font) ?? undefined, scale: n(nf.scale, 1.4), size: n(nf.size, 1.45), y: n(nf.y, 0.56), plateX: n(nf.plateX, 21), plateY: n(nf.plateY, 74), plateW: n(nf.plateW, 58), plateH: n(nf.plateH, 17), color: str(nf.color) ?? "#ffe9a8", stroke: str(nf.stroke) ?? "#0a2a80" } : undefined,
        layoutLevel: Math.min(Math.max(n(e.layoutLevel, 1), 1), 11),
        ...(e.fit && typeof e.fit === "object" ? { fit: readCpFit(e.fit) } : {}),
      };
    }
  }
  return out;
}

export function readBagReward(raw: unknown): BagReward | null {
  const o = obj(raw);
  const id = str(o?.id);
  if (!o || !id) return null;
  const slot = str(o.slot);
  return {
    id,
    ruleName: str(o.ruleName) ?? "",
    ruleKind: o.ruleKind === "GUARANTEED" ? "GUARANTEED" : "RANDOM",
    itemName: str(o.itemName) ?? "Reward",
    itemType: str(o.itemType) ?? "",
    giftId: str(o.giftId),
    quantity: num(o.quantity) ?? 1,
    remaining: num(o.remaining),
    slot: slot && (SLOTS as string[]).includes(slot) ? (slot as RewardSlot) : null,
    equipped: o.equipped === true,
    mediaUrl: mediaSrc(o.mediaUrl),
    mediaFormat: str(o.mediaFormat)?.toUpperCase() ?? null,
    soundUrl: mediaSrc(o.soundUrl),
    grantedAt: str(o.grantedAt) ?? "",
    expiresAt: str(o.expiresAt),
    plateName: str(o.plateName),
    plateFont: str(o.plateFont),
    customizable: o.customizable === true,
    frameFit: (() => {
      const f = obj(o.nameFrame);
      if (!f) return null;
      return { scale: num(f.scale) ?? 1.4, y: num(f.y) ?? 0.56, size: num(f.size) ?? 1.45, plateX: num(f.plateX) ?? 21, plateY: num(f.plateY) ?? 74, plateW: num(f.plateW) ?? 58, plateH: num(f.plateH) ?? 17, color: str(f.color) ?? "#ffe9a8", stroke: str(f.stroke) ?? "#0a2a80" };
    })(),
  };
}

const opts = { auth: true, forbiddenIsAccess: true } as const;

export async function getMyRewards(): Promise<{ rewards: BagReward[]; goals: RewardGoal[] }> {
  const d = obj(await api<unknown>("/api/v1/rewards/me", opts));
  const rewards = Array.isArray(d?.rewards) ? d.rewards.map(readBagReward).filter((x): x is BagReward => Boolean(x)) : [];
  const goals = Array.isArray(d?.goals)
    ? d.goals.flatMap((g) => {
        const o = obj(g);
        const ruleId = str(o?.ruleId);
        return o && ruleId
          ? [{ ruleId, name: str(o.name) ?? "", kind: o.kind === "GUARANTEED" ? ("GUARANTEED" as const) : ("RANDOM" as const), coinThreshold: num(o.coinThreshold) ?? 0, spent: num(o.spent) ?? 0, remaining: num(o.remaining) ?? 0 }]
          : [];
      })
    : [];
  return { rewards, goals };
}

/** Rename your custom name frame and pick its font. */
export async function customizeFrame(id: string, plateName: string, font: string): Promise<BagReward | null> {
  return readBagReward(await api<unknown>(`/api/v1/rewards/${encodeURIComponent(id)}/plate`, { ...opts, method: "PUT", body: { plateName, font } }));
}

export async function wearReward(id: string, on: boolean): Promise<BagReward | null> {
  return readBagReward(await api<unknown>(`/api/v1/rewards/${encodeURIComponent(id)}/wear`, { ...opts, method: on ? "POST" : "DELETE" }));
}

export async function getGiftCategories(): Promise<{ name: string; kind: "NORMAL" | "VIP" | "CP" }[]> {
  const d = await api<unknown>("/api/v1/gifts/categories", { auth: false });
  if (!Array.isArray(d)) return [];
  return d.flatMap((x) => {
    const o = obj(x);
    const name = str(o?.name);
    const kind = str(o?.kind);
    return o && name ? [{ name, kind: kind === "VIP" || kind === "CP" ? kind : ("NORMAL" as const) }] : [];
  });
}

export async function getGiftCatalog(): Promise<ServerGift[]> {
  const d = await api<unknown>("/api/v1/gifts", { auth: false });
  if (!Array.isArray(d)) return [];
  return d.flatMap((x) => {
    const o = obj(x);
    const id = str(o?.id);
    const price = num(o?.price);
    if (!o || !id || price === null) return [];
    const fmt = str(o.animationFormat)?.toUpperCase();
    return [
      {
        id,
        name: str(o.name) ?? id,
        price,
        category: str(o.category) ?? "Popular",
        sortOrder: num(o.sortOrder) ?? 0,
        imageUrl: mediaSrc(o.imageUrl),
        animationUrl: mediaSrc(o.animationUrl),
        animationFormat: fmt === "SVGA" || fmt === "MP4" ? fmt : null,
        animationRatio: str(o.animationRatio) ?? null,
        soundUrl: mediaSrc(o.soundUrl),
        offSale: o.offSale === true,
        ...(typeof o.announce === "boolean" ? { announce: o.announce } : {}),
        vipLevel: typeof o.vipLevel === "number" && o.vipLevel >= 1 ? o.vipLevel : null,
        charm: typeof o.charm === "number" ? o.charm : null,
        luckyMax: typeof o.luckyMax === "number" ? o.luckyMax : null,
        frameDays: typeof o.frameDays === "number" ? o.frameDays : null,
        perk: typeof o.perk === "string" && o.perk ? o.perk : null,
      },
    ];
  });
}

/** The live "you won" message: the rewards in it, or [] when it isn't one. */
export function readRewardPush(raw: unknown): BagReward[] {
  const o = obj(raw);
  return Array.isArray(o?.rewards) ? o.rewards.map(readBagReward).filter((x): x is BagReward => Boolean(x)) : [];
}
