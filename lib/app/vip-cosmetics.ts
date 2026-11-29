/**
 * VIP cosmetics from the server (profile and voice-room participant responses)
 * as the Effects the existing VIP components draw (VipFrame, VipBadge,
 * VipBubbleArt, VipEntryBanner in components/effects/VipFx.tsx, which play
 * SVGA through SvgaAnim).
 *
 * The files' layout (where the avatar sits in a frame, the text box in a
 * bubble) comes from the bundled set for the person's VIP level. Only the
 * links come from the server; nothing is invented.
 */
import type { VipProfileFields } from "@/lib/api/users";
import type { RewardEffects } from "@/lib/api/rewards";
import type { CpRewardFit } from "@/lib/api/cp-room-sub";
import { VIP_SETS, giftSetById, isGiftSetId, type EffectSet, type GiftSet, type VipSet } from "./effects";
import type { GiftId, GiftSetId } from "./types";
import type { Effects } from "./market-store";

/** The cosmetic links and level, as both profile and participant responses send them. */
export type ServerVip = Pick<VipProfileFields, "vipLevel" | "badgeUrl" | "frameUrl" | "bubbleUrl" | "entryAnimationUrl" | "rewardEffects">;


/**
 * Whether a link is an SVGA animation or an ordinary picture. Cloudinary keeps
 * SVGA files as "raw" uploads, often with no extension, so anything that isn't
 * clearly a picture is treated as SVGA and handed to the SVGA player. If the
 * player can't read it, the cosmetic is left out (see onError in VipFx).
 */
export function assetKind(url: string): "svga" | "image" {
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (/\.svga$/.test(path) || /[_.-]svga$/.test(path)) return "svga";
  if (/\.(png|jpe?g|webp|gif|avif)$/.test(path) || /\/image\/upload\//.test(path)) return "image";
  return "svga";
}

/** The bundled layout (frame window, bubble text box, entry text row) for a VIP level. */
export const layoutFor = (level: number | null): VipSet => {
  const l = Math.min(Math.max(level ?? 1, 1), 11);
  return VIP_SETS.find((s) => s.level === l) ?? VIP_SETS[0];
};

/** The Effects for one person from their participants record. Pictures are only used where a picture works (the badge). */
export function serverEffects(v: ServerVip): Effects {
  const base = layoutFor(v.vipLevel);
  const svga = (url: string | null) => (url && assetKind(url) === "svga" ? url : null);
  const as = (patch: Partial<EffectSet>): EffectSet => ({ ...base, frame: "", bubble: "", entry: "", ...patch });
  const fx: Effects = {};
  // The frame needs both a VIP level and a frame
  const frame = v.vipLevel ? svga(v.frameUrl) : null;
  if (frame) fx.frame = as({ frame });
  const bubble = svga(v.bubbleUrl);
  if (bubble) fx.bubble = as({ bubble });
  const entry = svga(v.entryAnimationUrl);
  if (entry) fx.entry = as({ entry });
  Object.assign(fx, rewardFx(v.rewardEffects));
  if (v.badgeUrl && !v.rewardEffects?.BADGE) {
    // An SVGA badge plays; a picture badge shows as an <img>. `level` is the person's real VIP level (0 when the server sent none), for the label.
    const level = v.vipLevel ?? 0;
    fx.badge = assetKind(v.badgeUrl) === "svga" ? { ...base, level, badge: v.badgeUrl, badgeStill: "" } : { ...base, level, badge: "", badgeStill: v.badgeUrl };
  }
  return fx;
}


/**
 * Effects from a profile response (GET /users/me or /users/{id}/profile).
 * vipActive false: none at all, whatever links or level came with it.
 * undefined when the response didn't say whether the person is VIP.
 */
export function profileEffects(v: Partial<VipProfileFields> | null | undefined): Effects | undefined {
  if (!v || typeof v.vipActive !== "boolean") return undefined;
  // Not VIP: no VIP cosmetics, but rewards they won and wear still show
  const base = !v.vipActive
    ? rewardFx(v.rewardEffects)
    : serverEffects({ vipLevel: v.vipLevel ?? null, badgeUrl: v.badgeUrl ?? null, frameUrl: v.frameUrl ?? null, bubbleUrl: v.bubbleUrl ?? null, entryAnimationUrl: v.entryAnimationUrl ?? null, rewardEffects: v.rewardEffects });
  return withGiftSets(base, v.giftSetWear);
}

/** Gift-set pieces someone chose to wear (Storm Guardian frame, page effect, …) show over the rest. */
function withGiftSets(base: Effects | undefined, w: VipProfileFields["giftSetWear"]): Effects | undefined {
  if (!w) return base;
  const set = (id?: string) => (id && isGiftSetId(id) ? giftSetById(id) : undefined);
  const out: Effects = { ...(base ?? {}) };
  if (set(w.frame)) out.frame = set(w.frame);
  if (set(w.bubble)) out.bubble = set(w.bubble);
  if (set(w.entry)) out.entry = set(w.entry);
  if (set(w.page)) out.page = set(w.page);
  return out;
}

/** The VIP level to style a name with, or undefined when not VIP. undefined `vipActive`: not known. */
export const activeVipLevel = (v: Partial<VipProfileFields> | null | undefined) => (v?.vipActive ? (v.vipLevel ?? undefined) : undefined);

/**
 * Spend rewards someone wears, as Effects. They replace the VIP piece in the
 * same place (a worn reward frame shows instead of the VIP frame). Admin files
 * carry no layout themselves, so each one uses the fit of the VIP level the
 * admin picked for it (the item's "Fits like" setting; 1 if never set).
 * SvgaAnim plays SVGA, MP4 and pictures alike.
 */
export function rewardFx(r: RewardEffects | undefined): Effects {
  const fx: Effects = {};
  if (!r) return fx;
  const as = (level: number, patch: Partial<EffectSet>): EffectSet => {
    const base = layoutFor(level);
    return { ...base, frame: "", bubble: "", entry: "", ...patch };
  };
  // A CP Room Pass reward brings its own fit (set in the admin panel), over the VIP layout it would use
  const fitOf = (w?: { fit?: CpRewardFit }): Partial<EffectSet> => {
    const f = w?.fit;
    if (!f) return {};
    const out: Partial<EffectSet> = {};
    if (f.frameScale) out.frameScale = f.frameScale;
    if (f.frameY !== undefined) out.frameY = f.frameY;
    if (f.frameSize) out.frameSize = f.frameSize;
    if (f.bubbleBox) out.bubbleBox = f.bubbleBox;
    if (f.entryRatio) out.entryRatio = f.entryRatio;
    if (f.entryText) out.entryText = f.entryText;
    if (f.entryAvatarAt) out.entryAvatarAt = f.entryAvatarAt;
    return out;
  };
  if (r.FRAME) {
    const nf = r.FRAME.nameFrame;
    // A name frame brings its own fit and a plate for the wearer's name
    fx.frame = nf
      ? as(r.FRAME.layoutLevel, { frame: r.FRAME.url, frameScale: nf.scale, frameY: nf.y, frameSize: nf.size, plate: { name: nf.name, font: nf.font, x: nf.plateX, y: nf.plateY, w: nf.plateW, h: nf.plateH, color: nf.color, stroke: nf.stroke } })
      : as(r.FRAME.layoutLevel, { ...fitOf(r.FRAME), frame: r.FRAME.url });
  }
  if (r.BUBBLE) fx.bubble = as(r.BUBBLE.layoutLevel, { ...fitOf(r.BUBBLE), bubble: r.BUBBLE.url });
  if (r.ENTRY) {
    // The Shop's setting: the picture inside the animation (its avatar slot), over it, or none
    const a = (r.ENTRY.avatar ?? "").trim();
    const up = a.toUpperCase();
    fx.entry = as(r.ENTRY.layoutLevel, {
      ...fitOf(r.ENTRY),
      entry: r.ENTRY.url,
      ...(up === "NONE" ? { entryNoAvatar: true } : {}),
      ...(up === "SLOT" ? { entrySlot: "" } : up.startsWith("SLOT:") ? { entrySlot: a.slice(5) } : {}),
    });
  }
  // A badge the person chose to wear (SVGA plays, a picture shows still); it takes the place of the VIP badge
  if (r.BADGE) fx.badge = { ...layoutFor(r.BADGE.layoutLevel), level: 0, badge: assetKind(r.BADGE.url) === "svga" ? r.BADGE.url : "", badgeStill: assetKind(r.BADGE.url) === "svga" ? "" : r.BADGE.url };
  if (r.PROFILE) {
    const page: GiftSet = {
      ...as(r.PROFILE.layoutLevel, {}),
      id: "storm-guardian" as GiftSetId,
      name: r.PROFILE.name ?? "Profile effect",
      giftId: "storm-guardian" as GiftId,
      page: r.PROFILE.url,
      // A phone-shaped effect, like the bundled one (a CP Room Pass effect can say its own shape)
      pageRatio: r.PROFILE.fit?.pageRatio ?? "1080 / 2340",
    };
    fx.page = page;
  }
  return fx;
}
