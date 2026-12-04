"use client";

import { lazyScreen } from "@/lib/app/lazyScreen";

/**
 * The gift panel in its own chunk, so entering a room and connecting voice don't wait for it. A failed download is
 * retried, and if the app was left open across an update, an update bar shows instead of nothing happening.
 */
export const GiftPanel = lazyScreen(() => import("./GiftPanel").then((m) => m.GiftPanel), { quiet: true });
