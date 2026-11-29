/**
 * CP Room Pass (the paid Couple Room for a CP couple):
 *   GET /api/v1/cp/room-plans        plans on sale, each with its rewards (all three home effect pairs)
 *   GET /api/v1/cp/me/subscription   my couple's pass: active, days left, rewards, the latest request
 * Buying goes through Munshi ji: manualTopupApi.requestCpRoom(planId), then the usual pay + proof steps.
 * Live: /user/queue/cp sends CP_ROOM_REQUEST_APPROVED | CP_ROOM_REQUEST_REJECTED | CP_ROOM_EXPIRING | CP_ROOM_EXPIRED.
 */
import { api } from "./client";

const opts = { auth: true } as const;

export type CpPairVariant = "GIRL_BOY" | "BOY_BOY" | "GIRL_GIRL";
export type CpRewardKind = "CHAT_BUBBLE" | "HOME_EFFECT" | "FRAME" | "ENTRY";
export type CpRewardFit = { frameScale?: number; frameY?: number; frameSize?: number; bubbleBox?: [number, number, number, number]; entryRatio?: string; entryText?: [string, string]; entryAvatarAt?: string; pageRatio?: string };
export type CpPlanReward = { kind: CpRewardKind; pairVariant: "ANY" | CpPairVariant; svgaUrl: string; previewUrl?: string; fit: CpRewardFit };
export type CpRoomPlan = { id: number; code: string; name: string; days: number; priceInr: number; tag?: string; rewards: CpPlanReward[] };
export type CpPassRequest = { id: string; reference: string; status: "REQUESTED" | "SUBMITTED" | "REJECTED"; amountInr: number; packName: string; rejectReason?: string; mine: boolean };
export type CpPass = {
  hasCp: boolean;
  active: boolean;
  partnerId?: string;
  pairVariant?: CpPairVariant;
  planName?: string;
  expiresAt?: string;
  daysLeft?: number;
  rewards: { slot: string; svgaUrl: string; fit: CpRewardFit; expiresAt?: string; equipped: boolean }[];
  pendingRequest?: CpPassRequest;
};

export const CP_PASS_EVENT = "panchayat:cp-room-pass";

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

function readFit(v: unknown): CpRewardFit {
  const o = obj(v) ?? {};
  const f: CpRewardFit = {};
  if (o.frameScale !== undefined) f.frameScale = num(o.frameScale, 1.25);
  if (o.frameY !== undefined) f.frameY = num(o.frameY, 0.5);
  if (o.frameSize !== undefined) f.frameSize = num(o.frameSize, 1.45);
  if (Array.isArray(o.bubbleBox) && o.bubbleBox.length === 4) f.bubbleBox = o.bubbleBox.map((x) => num(x)) as [number, number, number, number];
  if (str(o.entryRatio)) f.entryRatio = str(o.entryRatio);
  if (Array.isArray(o.entryText) && o.entryText.length === 2) f.entryText = [String(o.entryText[0]), String(o.entryText[1])];
  if (str(o.entryAvatarAt)) f.entryAvatarAt = str(o.entryAvatarAt);
  if (str(o.pageRatio)) f.pageRatio = str(o.pageRatio);
  return f;
}

export { readFit as readCpFit };

export const cpRoomPassApi = {
  async plans(): Promise<CpRoomPlan[]> {
    const raw = await api<unknown>("/api/v1/cp/room-plans", opts);
    return (Array.isArray(raw) ? raw : []).flatMap((x) => {
      const o = obj(x);
      if (!o) return [];
      return [
        {
          id: num(o.id),
          code: String(o.code ?? ""),
          name: String(o.name ?? ""),
          days: num(o.days),
          priceInr: num(o.priceInr),
          tag: str(o.tag),
          rewards: (Array.isArray(o.rewards) ? o.rewards : []).flatMap((r) => {
            const q = obj(r);
            const url = q ? str(q.svgaUrl) : undefined;
            return q && url ? [{ kind: q.kind as CpRewardKind, pairVariant: (q.pairVariant as CpPlanReward["pairVariant"]) ?? "ANY", svgaUrl: url, previewUrl: str(q.previewUrl), fit: readFit(q.fit) }] : [];
          }),
        },
      ];
    });
  },
  async mine(): Promise<CpPass> {
    const o = obj(await api<unknown>("/api/v1/cp/me/subscription", opts)) ?? {};
    const p = obj(o.pendingRequest);
    return {
      hasCp: o.hasCp === true,
      active: o.active === true,
      partnerId: str(o.partnerId),
      pairVariant: (str(o.pairVariant) as CpPairVariant | undefined) ?? "GIRL_BOY",
      planName: str(o.planName),
      expiresAt: str(o.expiresAt),
      daysLeft: o.daysLeft === undefined ? undefined : num(o.daysLeft),
      rewards: (Array.isArray(o.rewards) ? o.rewards : []).flatMap((r) => {
        const q = obj(r);
        return q ? [{ slot: String(q.slot ?? ""), svgaUrl: String(q.svgaUrl ?? ""), fit: readFit(q.fit), expiresAt: str(q.expiresAt), equipped: q.equipped === true }] : [];
      }),
      pendingRequest: p
        ? { id: String(p.id), reference: String(p.reference ?? ""), status: p.status as CpPassRequest["status"], amountInr: num(p.amountInr), packName: String(p.packName ?? ""), rejectReason: str(p.rejectReason), mine: p.mine === true }
        : undefined,
    };
  },
};

/** Tell every screen showing the pass to load it again (after a request, a payment or a live event). */
export function cpPassChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CP_PASS_EVENT));
}
