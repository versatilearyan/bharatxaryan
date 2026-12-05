"use client";

import { useState } from "react";
import { Crown, Gift as GiftIcon } from "lucide-react";
import { SvgaAnim } from "@/components/effects/SvgaAnim";
import type { RewardItem } from "@/lib/api/dailyLogin";
import { daysText } from "@/lib/api/dailyLogin";

/** The picture of a reward item: its animation (SVGA / MP4), else its picture, else an icon. */
export function RewardItemArt({ item, className = "h-12 w-12" }: { item: RewardItem; className?: string }) {
  // A picture that fails to load shows the gift icon, not a broken image
  const [broken, setBroken] = useState(false);
  if (item.type === "VIP")
    return (
      <span className={`grid place-items-center rounded-full bg-gradient-to-b from-[#f6d899] to-[#b7791f] ${className}`}>
        <Crown className="h-1/2 w-1/2 text-[#3b1d05]" aria-hidden />
      </span>
    );
  if (item.animation)
    return (
      <span className={`relative block overflow-hidden ${className}`}>
        <SvgaAnim src={item.animation} className="absolute inset-0 h-full w-full" />
      </span>
    );
  if (item.image && !broken)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.image} alt="" loading="lazy" onError={() => setBroken(true)} className={`object-contain ${className}`} />;
  return (
    <span className={`grid place-items-center ${className}`}>
      <GiftIcon className="h-2/3 w-2/3 text-gold" aria-hidden />
    </span>
  );
}

/** One line under the picture: "Frame · 7 days", "Gift ×2", "VIP · 3 days". */
export function rewardItemLabel(i: RewardItem) {
  const qty = i.quantity && i.quantity > 1 ? ` ×${i.quantity}` : "";
  const d = daysText(i.days);
  return `${i.kind ?? "Item"}${qty}${d ? ` · ${d}` : ""}`;
}
