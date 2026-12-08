/**
 * Animated SVGA effects that come with VIP: a seat frame, a chat bubble, a
 * room entry banner and a badge next to your name. Each set unlocks at a VIP
 * level and stays in your Bag. The badge is always on for VIPs; the frame,
 * bubble and entry can be taken off and worn again from the Bag.
 *
 * Every file has its own canvas, so each set says how to fit it:
 * - frameScale: frame width ÷ avatar width; frameY: where the avatar's centre
 *   sits in the frame, as a share of its height.
 * - bubbleBox: the art's inner text box (left, top, right, bottom as shares of the file).
 * - entryRatio and entryText: the banner's shape and where the name goes (left, right insets).
 */
import type { GiftId, GiftSetId } from "./types";

export type VipSetId = "vip1" | "vip2" | "vip3" | "vip4" | "vip5" | "vip6" | "vip7" | "vip8" | "vip9" | "vip10" | "vip11";
export type EffectSetId = VipSetId | GiftSetId;

/** What every wearable set has: an animated frame, a chat bubble and an entry banner, and how to fit each. */
export type EffectSet = {
  id: EffectSetId;
  frame: string;
  bubble: string;
  entry: string;
  /** Bag tile colours for this set. */
  tint: string;
  frameScale: number;
  frameY: number;
  /** How big the frame is drawn around a seat / profile picture (frame width ÷ spot width). VIP frames use 1.45. */
  frameSize?: number;
  bubbleBox: [number, number, number, number];
  entryRatio: string;
  entryText: [string, string];
  /** Where the avatar starts when the banner shows one (just after the left ornament). */
  entryAvatarAt: string;
  /** Show only the name on the entry banner, no avatar. */
  entryNoAvatar?: boolean;
  /** The picture and name go into the animation's own slots (its image keys): "" finds them by name, else the key to use. */
  entrySlot?: string;
  /** A name plate on the frame (name frames): where it sits, as a share of the frame picture, and how the name is drawn. */
  plate?: { name: string; font?: string; x: number; y: number; w: number; h: number; color: string; stroke: string };
};

export type VipSet = EffectSet & {
  id: VipSetId;
  level: number;
  /** Animated badge, and a still copy for long lists like room chat. Always on for VIPs. */
  badge: string;
  badgeStill: string;
  /** The badge file's square canvas size (px; 320 unless noted), and the band the art sits in (top, bottom px). */
  badgeCanvas?: number;
  badgeBand: [number, number];
};

export const VIP_SETS: VipSet[] = [
  {
    id: "vip1",
    level: 1,
    frame: "/effects/vip1/frame.svga",
    bubble: "/effects/vip1/bubble.svga",
    entry: "/effects/vip1/entry.svga",
    badge: "/effects/vip1/badge.svga",
    badgeStill: "/effects/vip1/badge.png",
    badgeBand: [69, 279],
    tint: "from-[#5a3a12] to-[#2a160c]",
    // 396×396 canvas: the photo circle inside the ring is 316 px wide, centred at (198, 198).
    // The crown sits on top of the ring and the horse and "VIP 1" plaque cover its bottom.
    frameScale: 1.25,
    frameY: 0.5,
    // 212×112 canvas: the plate inside the gold border
    bubbleBox: [0.12, 0.21, 0.89, 0.8],
    // 404×94 canvas: the bar runs from the horse emblem on the left to the fade on the right
    entryRatio: "404 / 94",
    entryText: ["14%", "9%"],
    entryAvatarAt: "12.5%",
  },
  {
    id: "vip2",
    level: 2,
    frame: "/effects/vip2/frame.svga",
    bubble: "/effects/vip2/bubble.svga",
    entry: "/effects/vip2/entry.svga",
    badge: "/effects/vip2/badge.svga",
    badgeStill: "/effects/vip2/badge.png",
    badgeBand: [81, 283],
    tint: "from-[#0f4a36] to-[#0a2219]",
    // Same 396×396 canvas as VIP 1: the photo circle inside the ring is 330 px wide,
    // centred at (198, 206). Crown on top, horse and "VIP 2" plaque below.
    frameScale: 1.2,
    frameY: 0.52,
    // Same 212×112 bubble and 404×94 entry canvases as VIP 1
    bubbleBox: [0.12, 0.21, 0.89, 0.8],
    entryRatio: "404 / 94",
    entryText: ["14%", "9%"],
    entryAvatarAt: "12.5%",
  },
  {
    id: "vip3",
    level: 3,
    frame: "/effects/vip3/frame.svga",
    bubble: "/effects/vip3/bubble.svga",
    entry: "/effects/vip3/entry.svga",
    badge: "/effects/vip3/badge.svga",
    badgeStill: "/effects/vip3/badge.png",
    badgeBand: [89, 259],
    tint: "from-[#1d2a7a] to-[#0d1338]",
    // 396×396 canvas, blue and gold eagle ring: the photo circle inside the ring is
    // 304 px wide, centred at (198, 202). Crown on top, eagle and "VIP 3" plaque below.
    frameScale: 1.3,
    frameY: 0.51,
    // Same 212×112 bubble and 404×94 entry canvases as VIP 1 and 2
    bubbleBox: [0.12, 0.21, 0.89, 0.8],
    entryRatio: "404 / 94",
    entryText: ["14%", "9%"],
    entryAvatarAt: "12.5%",
  },
  {
    id: "vip4",
    level: 4,
    frame: "/effects/vip4/frame.svga",
    bubble: "/effects/vip4/bubble.svga",
    entry: "/effects/vip4/entry.svga",
    badge: "/effects/vip4/badge.svga",
    badgeStill: "/effects/vip4/badge.png",
    // This badge is a smaller 230×230 canvas
    badgeCanvas: 230,
    badgeBand: [58, 176],
    tint: "from-[#7a3410] to-[#2e1206]",
    // 396×396 canvas, fiery gold eagle ring: the photo circle inside the ring is
    // 320 px wide, centred at (198, 205). Crown on top, eagle and "VIP 4" plaque below.
    frameScale: 1.24,
    frameY: 0.52,
    // 212×112 bubble: the amber plate inside the gold border
    bubbleBox: [0.12, 0.22, 0.88, 0.79],
    entryRatio: "404 / 94",
    entryText: ["14%", "9%"],
    entryAvatarAt: "12.5%",
  },
  {
    id: "vip5",
    level: 5,
    frame: "/effects/vip5/frame.svga",
    bubble: "/effects/vip5/bubble.svga",
    entry: "/effects/vip5/entry.svga",
    badge: "/effects/vip5/badge.svga",
    badgeStill: "/effects/vip5/badge.png",
    badgeBand: [98, 242],
    tint: "from-[#0d4a4a] to-[#06201f]",
    // 396×396 canvas, teal and gold leopard ring: inner opening about 272 px
    // wide, centred at (198, 198). Leopards on the sides, plaque below.
    frameScale: 1.4,
    frameY: 0.47,
    // 212×112 bubble: the teal plate inside the gold border
    bubbleBox: [0.12, 0.22, 0.88, 0.79],
    // This entry is a wider 440×112 canvas; the left ornament ends near 10%
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
  {
    id: "vip6",
    level: 6,
    frame: "/effects/vip6/frame.svga",
    bubble: "/effects/vip6/bubble.svga",
    entry: "/effects/vip6/entry.svga",
    badge: "/effects/vip6/badge.svga",
    badgeStill: "/effects/vip6/badge.png",
    badgeBand: [79, 255],
    tint: "from-[#0d3a6a] to-[#061a33]",
    // 396×396 canvas, blue and gold roaring-leopard ring: the photo circle inside the
    // ring is 310 px wide, centred at (198, 205). Crown on top, leopard and plaque below.
    frameScale: 1.28,
    frameY: 0.52,
    // 212×112 bubble: the blue plate inside the gold border
    bubbleBox: [0.13, 0.22, 0.88, 0.79],
    // Same 440×112 canvas as VIP 5; the left ornament ends near 10%
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
  {
    id: "vip7",
    level: 7,
    frame: "/effects/vip7/frame.svga",
    bubble: "/effects/vip7/bubble.svga",
    entry: "/effects/vip7/entry.svga",
    badge: "/effects/vip7/badge.svga",
    badgeStill: "/effects/vip7/badge.png",
    badgeBand: [79, 256],
    tint: "from-[#0f5a2a] to-[#062211]",
    // 396×396 canvas, green and gold leopard ring: inner opening about 264 px
    // wide, centred at (198, 194). Crown on top, leopard and plaque below.
    frameScale: 1.44,
    frameY: 0.47,
    // 212×112 bubble: the plate inside the gold border
    bubbleBox: [0.13, 0.22, 0.88, 0.79],
    // Same 440×112 canvas as VIP 5 and 6
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
  {
    id: "vip8",
    level: 8,
    frame: "/effects/vip8/frame.svga",
    bubble: "/effects/vip8/bubble.svga",
    entry: "/effects/vip8/entry.svga",
    badge: "/effects/vip8/badge.svga",
    badgeStill: "/effects/vip8/badge.png",
    badgeBand: [79, 256],
    tint: "from-[#6a0f5a] to-[#260622]",
    // No art uploaded yet for this level: same fit as VIP 7 until the real files are set from the admin panel.
    frameScale: 1.44,
    frameY: 0.47,
    bubbleBox: [0.13, 0.22, 0.88, 0.79],
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
  {
    id: "vip9",
    level: 9,
    frame: "/effects/vip9/frame.svga",
    bubble: "/effects/vip9/bubble.svga",
    entry: "/effects/vip9/entry.svga",
    badge: "/effects/vip9/badge.svga",
    badgeStill: "/effects/vip9/badge.png",
    badgeBand: [79, 256],
    tint: "from-[#8a2a0a] to-[#331004]",
    // No art uploaded yet for this level: same fit as VIP 7 until the real files are set from the admin panel.
    frameScale: 1.44,
    frameY: 0.47,
    bubbleBox: [0.13, 0.22, 0.88, 0.79],
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
  {
    id: "vip10",
    level: 10,
    frame: "/effects/vip10/frame.svga",
    bubble: "/effects/vip10/bubble.svga",
    entry: "/effects/vip10/entry.svga",
    badge: "/effects/vip10/badge.svga",
    badgeStill: "/effects/vip10/badge.png",
    badgeBand: [79, 256],
    tint: "from-[#1a1a6a] to-[#07072a]",
    // No art uploaded yet for this level: same fit as VIP 7 until the real files are set from the admin panel.
    frameScale: 1.44,
    frameY: 0.47,
    bubbleBox: [0.13, 0.22, 0.88, 0.79],
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
  {
    id: "vip11",
    level: 11,
    frame: "/effects/vip11/frame.svga",
    bubble: "/effects/vip11/bubble.svga",
    entry: "/effects/vip11/entry.svga",
    badge: "/effects/vip11/badge.svga",
    badgeStill: "/effects/vip11/badge.png",
    badgeBand: [79, 256],
    tint: "from-[#8a7a0a] to-[#332c04]",
    // No art uploaded yet for this level: same fit as VIP 7 until the real files are set from the admin panel.
    frameScale: 1.44,
    frameY: 0.47,
    bubbleBox: [0.13, 0.22, 0.88, 0.79],
    entryRatio: "440 / 112",
    entryText: ["13%", "8%"],
    entryAvatarAt: "11%",
  },
];

export const vipSetById = (id: VipSetId) => VIP_SETS.find((s) => s.id === id) ?? VIP_SETS[0];
/** Sets you've unlocked at this VIP level, best first. */
export const unlockedSets = (vipLevel: number) => VIP_SETS.filter((s) => vipLevel >= s.level).sort((a, b) => b.level - a.level);
/** The best set for a VIP level, or null below VIP 1. */
export const bestSet = (vipLevel: number) => unlockedSets(vipLevel)[0] ?? null;

/** CSS that stretches a bubble file so its inner box covers the text box exactly. */
export function bubbleFit([l, t, r, b]: EffectSet["bubbleBox"]) {
  const w = r - l;
  const h = b - t;
  return { left: `${(-l / w) * 100}%`, top: `${(-t / h) * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` };
}

/**
 * Sets unlocked by sending a gift. Besides the frame, bubble and entry they
 * have a profile page effect: a phone-shaped SVGA drawn across the top of your
 * profile, its width matching the screen.
 */
export type GiftSet = EffectSet & {
  id: GiftSetId;
  name: string;
  /** Sending this gift gives you the set. */
  giftId: GiftId;
  page: string;
  pageRatio: string;
  /** Only the profile page effect: no frame, bubble or entry. */
  pageOnly?: boolean;
  /** How long you keep it after sending the gift (not set: for good). */
  lastsMs?: number;
};

export const GIFT_SETS: GiftSet[] = [
  {
    id: "storm-guardian",
    name: "Storm Guardian",
    giftId: "storm-guardian",
    frame: "/gifts/storm-guardian/frame.svga?v=3",
    bubble: "/gifts/storm-guardian/bubble.svga?v=2",
    entry: "/gifts/storm-guardian/entry.svga?v=3",
    // 1080×2340 (aryan's new home page effect), 20 fps, 40 frames
    page: "/gifts/storm-guardian/page.svga?v=3",
    pageRatio: "1080 / 2340",
    tint: "from-[#16306b] to-[#0b1433]",
    // 260×260 canvas: the ring's opening is about 182 px wide, centred at (136, 126).
    // The guardian stands on the left of the ring and a platform sits under it.
    frameScale: 1.38,
    frameY: 0.47,
    // 750×240 canvas (aryan's new chat bubble): the dark screen inside the blue border runs 10–90% across and 26–63% down
    bubbleBox: [0.11, 0.27, 0.89, 0.63],
    // 660×132 canvas: the guardian's round emblem fills the left quarter, the bar fades out on the right
    entryRatio: "660 / 132",
    entryText: ["27%", "11%"],
    entryAvatarAt: "26%",
    entryNoAvatar: true,
  },
  {
    // Love Car: the sender's profile plays the car and balloons for 24 hours, worn or taken off in the Bag
    id: "love-car",
    name: "Love Car",
    giftId: "love-car" as GiftId,
    page: "/gifts/love-car/page.svga?v=1",
    pageRatio: "510 / 1104",
    pageOnly: true,
    lastsMs: 24 * 60 * 60 * 1000,
    tint: "from-[#6b2a5a] to-[#2a1030]",
    frame: "",
    bubble: "",
    entry: "",
    frameScale: 1,
    frameY: 0.5,
    bubbleBox: [0, 0, 1, 1],
    entryRatio: "1 / 1",
    entryText: ["0%", "0%"],
    entryAvatarAt: "0%",
  },
];

/**
 * The older gift sets give no cosmetics any more: sending Storm Guardian is just a gift
 * (no frame, bubble, entry or profile page effect for anyone).
 */
export const GIFT_SET_COSMETICS = false;
export const isGiftSetId = (v: unknown): v is GiftSetId => GIFT_SETS.some((s) => s.id === v && (GIFT_SET_COSMETICS || s.pageOnly));
export const giftSetById = (id: GiftSetId) => GIFT_SETS.find((s) => s.id === id) ?? GIFT_SETS[0];
