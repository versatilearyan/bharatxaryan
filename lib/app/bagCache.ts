"use client";

import { cpApi } from "@/lib/api/cp";
import { getMyShopItems } from "@/lib/api/shop";
import { treasureApi } from "@/lib/api/parivar";

/**
 * The Bag's lists kept in memory for this session: the Bag opens with what it showed last time (no empty wait) and
 * refreshes quietly. warmBag() fetches them ahead, a few seconds after the app opens.
 */
const mem = new Map<string, unknown>();

export function peekBag<T>(key: string): T | undefined {
  return mem.get(key) as T | undefined;
}

export async function loadBag<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const v = await fn();
  mem.set(key, v);
  return v;
}

export const bagLoaders = {
  shopItems: () => loadBag("shopItems", () => getMyShopItems()),
  cpBag: () => loadBag("cpBag", () => Promise.all([cpApi.bag(), cpApi.rings()])),
  chest: () => loadBag("chest", () => treasureApi.mine("0")),
};

let warmed = false;
export function warmBag() {
  if (warmed) return;
  warmed = true;
  void bagLoaders.shopItems().catch(() => undefined);
  void bagLoaders.cpBag().catch(() => undefined);
  void bagLoaders.chest().catch(() => undefined);
}
