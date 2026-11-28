"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Backpack, RefreshCw } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Coin, ScreenHeader, formatCoins } from "@/components/ui/kit";
import { packetById, type RedPacketId } from "@/lib/app/redpacket";
import { CheckoutSheet, type CheckoutItem } from "./CheckoutSheet";
import { RedPacketArt, RedPacketShop, WalletImage } from "@/components/redpacket/RedPacket";
import { useWalletCatalog } from "@/lib/app/use-wallet";
import { walletImageSrc, type WalletRedPacket } from "@/lib/api/wallet";
import { ShopProductAsset } from "./ShopProductAsset";
import { MyTitlesSheet } from "@/components/profile/ProfileTitles";
import { useApp, type ShopTab } from "@/lib/app/store";
import { ApiError } from "@/lib/api/client";
import { buyShopProduct, getShopCategories, getShopProduct, getShopProducts, type ShopCategory, type ShopProduct } from "@/lib/api/shop";
import { getPkMe } from "@/lib/api/pk-coins";
import { PkCoin, formatPk } from "./PkCoin";
import { giftById } from "@/lib/app/data";

/** What a Shop card shows: the item's own animation, else (for a Gift item) the gift's animation, else its picture. */
function cardArt(p: ShopProduct): { url?: string; type?: string; animated?: boolean } {
  if (p.animationUrl) return { url: p.animationUrl, animated: true };
  if (p.giftId) {
    const g = giftById(p.giftId);
    const anim = g.svga?.src ?? g.video?.src;
    if (anim) return { url: anim, animated: true };
  }
  return { url: p.assetUrl, type: p.assetType };
}

const RARITY_TINT: Record<string, string> = { common: "#aaa6b0", rare: "#7fdcff", epic: "#b48bff", legendary: "#e7bc72" };
/** What kind of item it is, shown on PK cards (their category, PK, says nothing about it). */
const TYPE_LABEL: Record<string, string> = { FRAME: "Frame", BUBBLE: "Chat bubble", ENTRY: "Entry", PROFILE: "Profile effect", BADGE: "Badge", RING: "Ring" };
/** A PK item left on automatic type whose name has the word "ring" is a CP ring too (same rule as the server). */
const isPkRing = (p: ShopProduct) => p.wearSlot === "RING" || (!p.wearSlot && !p.giftId && /ring/i.test(p.name));
const typeOf = (p: ShopProduct) => (p.giftId ? "Gift" : isPkRing(p) ? "Ring" : p.wearSlot ? TYPE_LABEL[p.wearSlot] : undefined);
const rarityTint = (r?: string) => (r ? RARITY_TINT[r.toLowerCase()] : undefined) ?? "#aaa6b0";

/** "all", "packets", or "cat:<category id>". */
type TabKey = string;
const ALL = "all";
const PACKETS = "packets";
/** Not a real tab: opens the titles you can buy with coins. */
const TITLES = "titles";
const catKey = (id: string) => `cat:${id}`;

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: T };

/**
 * The shop: products and categories come from the backend (lib/api/shop.ts),
 * and red packets are bought in rupees at checkout. Product prices are shown
 * in coins; buying them waits for a backend purchase endpoint.
 */
export function ShopScreen({ initialTab, initialPay }: { initialTab?: ShopTab; initialPay?: RedPacketId }) {
  const { pop, push, coins, setSheet, toast, refreshCoins } = useApp();
  /** The item waiting for "Buy X for N coins?" */
  const [confirm, setConfirm] = useState<ShopProduct | null>(null);
  const [titlesOpen, setTitlesOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  const [categories, setCategories] = useState<Load<ShopCategory[]>>({ status: "loading" });
  const [tab, setTab] = useState<TabKey | null>(initialTab === "packets" ? PACKETS : null);
  const wallet = useWalletCatalog(tab === PACKETS);
  const [checkout, setCheckout] = useState<CheckoutItem | null>(null);
  const buyPacket = (p: WalletRedPacket) => {
    if (!wallet.signedIn) return toast("Sign in to buy red packets.");
    setCheckout({
      id: `packet-${p.id}`,
      name: p.name,
      note: `${p.coinValue.toLocaleString("en-IN")} coins for the room to loot`,
      art: <WalletImage src={walletImageSrc(p.imageUrl)} alt="" className="h-12 w-12 object-contain" fallback={<RedPacketArt id="rp-10k" cover="red" size={44} label={false} />} />,
      inr: p.priceInRupees,
      purchase: { purpose: "RED_PACKET", productId: p.id, ownedBefore: wallet.inventory.data ? (wallet.inventory.data[p.id] ?? 0) : undefined },
    });
  };
  /** Products per tab, so going back to a tab shows it at once. */
  const [products, setProducts] = useState<Record<TabKey, Load<ShopProduct[]>>>({});
  /** PK Coins (the PK Shop's currency) and how many days a PK item lasts when it has none set. */
  const [pk, setPk] = useState<{ balance: number; itemDays: number } | null>(null);
  const loadPk = useCallback(() => {
    getPkMe().then(
      (m) => setPk({ balance: m.balance, itemDays: m.itemDays }),
      () => {},
    );
  }, []);
  useEffect(loadPk, [loadPk]);
  const [openId, setOpenId] = useState<string | null>(null);
  /** The red packet being paid for in rupees. */
  const [paying, setPaying] = useState<RedPacketId | null>(initialPay ?? null);
  const payFor = paying ? packetById(paying) : null;
  // Only the newest request for each tab may write its answer.
  const latest = useRef<Record<TabKey, number>>({});
  const seq = useRef(0);

  const loadCategories = useCallback(() => {
    setCategories({ status: "loading" });
    getShopCategories().then(
      (data) => setCategories({ status: "ok", data }),
      (e) => setCategories({ status: "error", message: errorText(e) }),
    );
  }, []);
  useEffect(loadCategories, [loadCategories]);

  // Once categories arrive, pick the first tab, or the one a link asked for (rings, bubbles).
  useEffect(() => {
    if (categories.status !== "ok" || tab) return;
    const want = initialTab === "rings" ? /ring/i : initialTab === "bubbles" ? /bubble/i : null;
    const match = want && categories.data.find((c) => want.test(c.name));
    setTab(match ? catKey(match.id) : ALL);
  }, [categories, tab, initialTab]);

  const loadProducts = useCallback((key: TabKey) => {
    const id = ++seq.current;
    latest.current[key] = id;
    setProducts((p) => ({ ...p, [key]: { status: "loading" } }));
    getShopProducts(key === ALL ? undefined : key.slice(4)).then(
      (data) => latest.current[key] === id && setProducts((p) => ({ ...p, [key]: { status: "ok", data } })),
      (e) => latest.current[key] === id && setProducts((p) => ({ ...p, [key]: { status: "error", message: errorText(e) } })),
    );
  }, []);

  useEffect(() => {
    if (tab && tab !== PACKETS && !products[tab]) loadProducts(tab);
  }, [tab, products, loadProducts]);

  const tabs: { key: TabKey; label: string }[] =
    categories.status === "ok" ? [{ key: PACKETS, label: "🧧 Red packets" }, { key: ALL, label: "All" }, ...categories.data.map((c) => ({ key: catKey(c.id), label: c.name })), { key: TITLES, label: "Titles" }] : [];
  const current = tab && tab !== PACKETS ? products[tab] : undefined;
  const pkTab = categories.status === "ok" && categories.data.some((c) => c.currency === "PK_COINS" && catKey(c.id) === tab);
  const isPk = (p: ShopProduct) => p.currency === "PK_COINS";
  /** PK items are never for ever: their own days, else the PK default. */
  const daysOf = (p: ShopProduct) => (isPk(p) ? p.validDays || pk?.itemDays || 7 : p.validDays);
  const buy = (p: ShopProduct) => {
    if (p.price === undefined) return toast("This item doesn't have a price yet.");
    if (isPk(p)) {
      if ((pk?.balance ?? 0) < p.price) return toast("Not enough PK Coins. Send gifts during a live PK to earn them.", "error");
      setOpenId(null);
      setConfirm(p);
      return;
    }
    if (coins < p.price) {
      toast("Not enough coins. Add coins to buy this.", "error");
      setSheet({ kind: "coins" });
      return;
    }
    setOpenId(null);
    setConfirm(p);
  };
  const confirmBuy = () => {
    const p = confirm;
    if (!p || buying) return;
    setBuying(true);
    buyShopProduct(p.id)
      .then((r) => {
        setConfirm(null);
        if (r.currency === "PK_COINS") {
          setPk((x) => ({ balance: r.pkCoins ?? Math.max(0, (x?.balance ?? 0) - (p.price ?? 0)), itemDays: x?.itemDays ?? 7 }));
          toast(isPkRing(p) ? `${p.name} is in your Bag. Use it to propose in CP.` : p.giftId ? `${p.name} is in your Package. Send it from the gift panel.` : `${p.name} is yours for ${r.validDays ?? daysOf(p)} days. Wear it from your Bag.`, "gold");
          return;
        }
        void refreshCoins();
        toast(`${p.name} is yours${r.owned > 1 ? ` (you have ${r.owned})` : ""}. Find it in your Bag.`, "gold");
      })
      .catch((e) => toast(e instanceof Error && e.message ? e.message : "The purchase didn't go through. Try again.", "error"))
      .finally(() => setBuying(false));
  };

  return (
    <div className="app-scroll h-full bg-ink pb-8">
      <MyTitlesSheet open={titlesOpen} onClose={() => setTitlesOpen(false)} />
      <ScreenHeader
        title="Shop"
        onBack={pop}
        right={
          <button type="button" onClick={() => push({ kind: "bag" })} className="flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-[12.5px] font-bold text-cream ring-1 ring-line">
            <Backpack className="h-4 w-4" aria-hidden /> Bag
          </button>
        }
      />
      {pkTab ? (
        <button type="button" onClick={() => push({ kind: "pkCoins" })} className="mx-4 flex w-[calc(100%-2rem)] items-center gap-2 rounded-2xl bg-gradient-to-r from-[#3a0f22] via-surface to-[#0f1f45] px-4 py-2.5 ring-1 ring-line">
          <PkCoin className="h-5 w-5" />
          <span className="font-display text-[17px] font-bold text-cream">{formatPk(pk?.balance ?? 0)}</span>
          <span className="ml-auto text-right text-[11.5px] font-semibold leading-tight text-gold">PK Coins · earn by gifting in a live PK</span>
        </button>
      ) : (
        <button type="button" onClick={() => setSheet({ kind: "coins" })} className="mx-4 flex w-[calc(100%-2rem)] items-center gap-2 rounded-2xl bg-surface px-4 py-2.5 ring-1 ring-line">
          <Coin className="h-5 w-5" />
          <span className="font-display text-[17px] font-bold text-cream">{formatCoins(coins)}</span>
          {pk && pk.balance > 0 ? (
            <span className="ml-2 flex items-center gap-1 text-[13px] font-bold text-cream/80">
              <PkCoin className="h-4 w-4" /> {formatPk(pk.balance)}
            </span>
          ) : null}
          <span className="ml-auto text-[12px] font-semibold text-gold">Add coins</span>
        </button>
      )}

      {categories.status === "loading" ? (
        <div className="mx-4 mt-3 flex gap-1 rounded-full bg-surface p-1 ring-1 ring-line" aria-busy="true" aria-label="Loading shop">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-9 flex-1 animate-pulse rounded-full bg-cream/5" />
          ))}
        </div>
      ) : (
        <div className="no-scrollbar mx-4 mt-3 flex gap-0.5 overflow-x-auto rounded-full bg-surface p-1 ring-1 ring-line" role="tablist">
          {(tabs.length ? tabs : [{ key: PACKETS, label: "🧧 Red packets" }]).map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => (t.key === TITLES ? setTitlesOpen(true) : setTab(t.key))} className={`h-9 min-w-fit flex-1 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-bold ${tab === t.key ? "bg-coral text-white" : "text-cream/65"}`}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {categories.status === "error" && tab !== PACKETS ? (
        <ErrorBox message={categories.message} onRetry={loadCategories} />
      ) : tab === PACKETS ? (
        <>
          <p className="mx-4 mt-3 text-[12px] text-muted">Buy red packets with UPI, card or net banking on PayU&apos;s secure page. They wait in your Bag once Panchayat confirms the payment: in any room, tap the red packet button to send one.</p>
          <div className="px-4">
            <RedPacketShop products={wallet.redPackets} inventory={wallet.inventory} signedIn={wallet.signedIn} onBuy={buyPacket} />
          </div>
        </>
      ) : categories.status === "ok" && categories.data.length === 0 ? (
        <Empty text="The shop has nothing on its shelves yet. Check back soon." />
      ) : !current || current.status === "loading" ? (
        <div className="mt-3 grid grid-cols-2 gap-3 px-4" aria-busy="true" aria-label="Loading products">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col items-center gap-2 rounded-3xl bg-surface p-3 ring-1 ring-line">
              <span className="h-3 w-12 animate-pulse rounded-full bg-cream/5" />
              <span className="aspect-square w-full animate-pulse rounded-2xl bg-cream/5" />
              <span className="h-4 w-20 animate-pulse rounded-full bg-cream/5" />
              <span className="h-9 w-full animate-pulse rounded-full bg-cream/5" />
            </div>
          ))}
        </div>
      ) : current.status === "error" ? (
        <ErrorBox message={current.message} onRetry={() => tab && loadProducts(tab)} />
      ) : current.data.length === 0 ? (
        <Empty text="Nothing in this category yet." />
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 px-4">
          {current.data.map((p) => (
            <div key={p.id} className="flex flex-col items-center rounded-3xl bg-surface p-3 ring-1 ring-line">
              <button type="button" onClick={() => setOpenId(p.id)} className="flex w-full flex-col items-center" aria-label={`See ${p.name}`}>
                {p.rarity || daysOf(p) ? (
                  <span className="text-center text-[10.5px] font-extrabold uppercase tracking-[0.14em]" style={{ color: p.rarity ? rarityTint(p.rarity) : "#f5c451" }}>
                    {p.rarity ?? ""}
                    {daysOf(p) ? `${p.rarity ? " · " : ""}${daysOf(p)} days` : ""}
                    {isPk(p) && typeOf(p) ? ` · ${typeOf(p)}` : ""}
                  </span>
                ) : (
                  <span className="h-[15px]" />
                )}
                <ShopProductAsset key={cardArt(p).url ?? "none"} {...cardArt(p)} name={p.name} className="my-1 max-w-[108px]" />
                <span className="line-clamp-1 font-display text-[15px] font-bold text-cream">{p.name}</span>
                {p.description && <span className="line-clamp-2 text-center text-[11px] text-muted">{p.description}</span>}
              </button>
              <PriceButton product={p} onBuy={buy} />
            </div>
          ))}
        </div>
      )}

      <BottomSheet open={Boolean(confirm)} onClose={() => !buying && setConfirm(null)} title="Buy this item?">
        {confirm ? (
          <div className="px-5 pb-6">
            <div className="flex items-center gap-3 rounded-2xl bg-surface p-3 ring-1 ring-line">
              <span className="block h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-black/20">
                <ShopProductAsset key={cardArt(confirm).url ?? "none"} {...cardArt(confirm)} name={confirm.name} className="h-full w-full" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold text-cream">{confirm.name}</span>
                <span className="mt-0.5 flex items-center gap-1 text-[13px] font-bold text-gold">
                  {isPk(confirm) ? <PkCoin className="h-4 w-4" /> : <Coin className="h-4 w-4" />} {(confirm.price ?? 0).toLocaleString("en-IN")}
                </span>
                {daysOf(confirm) ? <span className="mt-0.5 block text-[11.5px] font-semibold text-cream/70">Valid for {daysOf(confirm)} days</span> : null}
              </span>
            </div>
            <p className="mt-3 text-[12.5px] text-muted">
              {isPk(confirm)
                ? `You have ${formatPk(pk?.balance ?? 0)} PK Coins. After buying: ${formatPk(Math.max(0, (pk?.balance ?? 0) - (confirm.price ?? 0)))}. It goes to your Bag, where you can wear it or take it off.`
                : `You have ${formatCoins(coins)} coins. After buying: ${formatCoins(Math.max(0, coins - (confirm.price ?? 0)))}.`}
            </p>
            <button type="button" onClick={confirmBuy} disabled={buying} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gold text-[15px] font-bold text-ink disabled:opacity-60">
              {buying ? "Buying…" : <>Buy for {isPk(confirm) ? <PkCoin className="h-4 w-4" /> : <Coin className="h-4 w-4" />} {(confirm.price ?? 0).toLocaleString("en-IN")}</>}
            </button>
          </div>
        ) : null}
      </BottomSheet>
      <ProductSheet id={openId} preview={current?.status === "ok" ? current.data.find((p) => p.id === openId) : undefined} onClose={() => setOpenId(null)} onBuy={buy} />

      {/* Red packets are bought from the backend's catalogue (purpose RED_PACKET); a sample packet has no backend product and can't be bought online */}
      <CheckoutSheet item={checkout ?? (payFor ? { id: payFor.id, name: `${payFor.label} ${payFor.name}`, note: `${payFor.amount.toLocaleString("en-IN")} coins for the room to loot`, art: <RedPacketArt id={payFor.id} size={52} />, inr: payFor.inr } : null)} onClose={() => (setPaying(null), setCheckout(null))} />
    </div>
  );
}

function PriceButton({ product, onBuy, big }: { product: ShopProduct; onBuy: (p: ShopProduct) => void; big?: boolean }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.95 }} onClick={() => onBuy(product)} aria-label={product.price === undefined ? `${product.name}: price not set` : `Buy ${product.name} for ${product.price} ${product.currency === "PK_COINS" ? "PK Coins" : "coins"}`} className={`mt-auto flex w-full items-center justify-center gap-1 rounded-full font-bold ${product.currency === "PK_COINS" ? "bg-gradient-to-r from-[#e2324f] to-[#2f6bf0] text-white" : "bg-gold text-ink"} ${big ? "h-11 text-[14px]" : "mt-2 h-9 text-[13px]"}`}>
      {product.price === undefined ? (
        "Price not set"
      ) : (
        <>
          {product.currency === "PK_COINS" ? <PkCoin className="h-4 w-4" /> : <Coin className="h-4 w-4" />} {product.price.toLocaleString("en-IN")}
        </>
      )}
    </motion.button>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-4 mt-4 flex flex-col items-center rounded-3xl bg-surface px-4 py-6 text-center ring-1 ring-line" role="alert">
      <p className="text-[13px] font-semibold text-cream">Couldn&apos;t load the shop</p>
      <p className="mt-1 text-[12px] text-muted">{message}</p>
      <button type="button" onClick={onRetry} className="mt-3 flex h-9 items-center gap-1.5 rounded-full bg-gold px-4 text-[13px] font-bold text-ink">
        <RefreshCw className="h-4 w-4" aria-hidden /> Retry
      </button>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="mx-4 mt-6 rounded-3xl bg-surface px-4 py-8 text-center text-[13px] text-muted ring-1 ring-line">{text}</p>;
}

/** One product, fetched fresh from GET /shop/products/{id}. Shows the list's copy while that loads. */
function ProductSheet({ id, preview, onClose, onBuy }: { id: string | null; preview?: ShopProduct; onClose: () => void; onBuy: (p: ShopProduct) => void }) {
  const [state, setState] = useState<Load<ShopProduct | null>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    let stale = false;
    setState({ status: "loading" });
    getShopProduct(id).then(
      (data) => !stale && setState({ status: "ok", data }),
      (e) => !stale && setState({ status: "error", message: errorText(e) }),
    );
    return () => {
      stale = true;
    };
  }, [id, attempt]);

  const p = state.status === "ok" && state.data ? state.data : preview;
  return (
    <BottomSheet open={!!id} onClose={onClose} title={p?.name ?? "Product"}>
      {state.status === "ok" && !state.data ? (
        <p className="py-6 text-center text-[13px] text-muted">This product isn&apos;t available any more.</p>
      ) : !p ? (
        state.status === "error" ? (
          <div className="py-4 text-center">
            <p className="text-[12px] text-muted">{state.message}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-3 h-9 rounded-full bg-gold px-4 text-[13px] font-bold text-ink">
              Retry
            </button>
          </div>
        ) : (
          <div className="mx-auto my-6 h-40 w-40 animate-pulse rounded-3xl bg-cream/5" aria-busy="true" />
        )
      ) : (
        <div className="flex flex-col items-center pb-2">
          <ShopProductAsset key={cardArt(p).url ?? "none"} {...cardArt(p)} name={p.name} className="max-w-[200px]" />
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold">
            {p.rarity && (
              <span className="rounded-full bg-black/30 px-2.5 py-1 uppercase tracking-[0.12em]" style={{ color: rarityTint(p.rarity) }}>
                {p.rarity}
              </span>
            )}
            {p.categoryName && <span className="rounded-full bg-black/30 px-2.5 py-1 text-cream/70">{p.categoryName}</span>}
          </div>
          {p.description && <p className="mt-3 text-center text-[13px] leading-relaxed text-cream/80">{p.description}</p>}
          {state.status === "error" && <p className="mt-2 text-center text-[11px] text-muted">Showing saved details. {state.message}</p>}
          <div className="mt-4 w-full">
            <PriceButton product={p} onBuy={onBuy} big />
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
