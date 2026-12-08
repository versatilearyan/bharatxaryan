"use client";

import { cpApi, type CpCouple } from "@/lib/api/cp";
import { ProposeFromBagSheet } from "./ServerCp";
import { readToken } from "@/lib/auth/token";
import { useState, type ReactNode } from "react";
import { Clock, Loader2, RotateCcw, ShoppingBag } from "lucide-react";
import { GiftArt } from "@/components/art/GiftArt";
import { RingArt } from "@/components/art/RingArt";
import { SvgaAnim } from "@/components/effects/SvgaAnim";
import { VipBubbleArt, VipEntryBanner, VipFrame } from "@/components/effects/VipFx";
import { FindCpSheet } from "@/components/profile/UserProfile";
import { RedPacketArt } from "@/components/redpacket/RedPacket";
import { useBagServer, type BagEntry } from "./BagVip";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { ScreenHeader } from "@/components/ui/kit";
import { GIFTS_LIVE, GIFTS_SOON_TEXT, giftById } from "@/lib/app/data";
import { giftSetById, isGiftSetId, type EffectSet, type GiftSet } from "@/lib/app/effects";
import { bubbleById, timeLeft, type BubbleId, type Ring } from "@/lib/app/market";
import { useMarket } from "@/lib/app/market-store";
import { usePeople } from "@/lib/app/people";
import { RED_PACKETS, type RedPacketId } from "@/lib/app/redpacket";
import { useRedPackets } from "@/lib/app/redpacket-store";
import { ME_ID, useApp } from "@/lib/app/store";
import { useMe } from "@/lib/app/me-store";
import { useRewards } from "@/lib/app/rewards-store";
import { getMyShopItems, type OwnedShopItem } from "@/lib/api/shop";
import { type TreasureMine } from "@/lib/api/parivar";
import { bagLoaders, peekBag } from "@/lib/app/bagCache";
import { ShopProductAsset } from "./ShopProductAsset";
import { FrameCustomizeSheet } from "./RoyalPack";
import { CpRing } from "./CpRing";
import { useEffect as useEffectBag } from "react";
import { rewardTypeText } from "./RewardWon";
import { Gift as GiftIcon, Music } from "lucide-react";
import type { GiftId } from "@/lib/app/types";

/** One thing in the Bag, ready to draw as a tile and act on from its detail sheet. */
type Entry = BagEntry;

/** Where a thing sits in the Bag: each kind has one place, so the same kind never shows in two sections. */
type GroupId = "vip" | "frame" | "bubble" | "entry" | "profile" | "badge" | "title" | "ring" | "gift" | "packet" | "other";
const GROUPS: { id: GroupId; title: string; chip: string }[] = [
  { id: "vip", title: "VIP cosmetics", chip: "VIP" },
  { id: "frame", title: "Frames", chip: "Frames" },
  { id: "bubble", title: "Chat bubbles", chip: "Bubbles" },
  { id: "entry", title: "Entry effects", chip: "Entry" },
  { id: "profile", title: "Profile effects", chip: "Profile" },
  { id: "badge", title: "Badges", chip: "Badges" },
  { id: "title", title: "Titles", chip: "Titles" },
  { id: "ring", title: "Rings", chip: "Rings" },
  { id: "gift", title: "Gifts", chip: "Gifts" },
  { id: "packet", title: "Red packets", chip: "Packets" },
  { id: "other", title: "Other items", chip: "Other" },
];
type Grouped = Entry & { group: GroupId };
const tag = (group: GroupId, list: Entry[]): Grouped[] => list.map((e) => ({ ...e, group }));
/** A wear slot or item type (FRAME, CHAT_BUBBLE, ENTRY_EFFECT...) or a name ("Dragon chat bubble") to its place in the Bag. */
const groupOf = (...hints: (string | null | undefined)[]): GroupId => {
  const t = hints.filter(Boolean).join(" ").toLowerCase();
  if (/\brings?\b/.test(t)) return "ring";
  if (/bubble/.test(t)) return "bubble";
  if (/entr(y|ance)/.test(t)) return "entry";
  if (/\bprofile/.test(t)) return "profile";
  if (/frame/.test(t)) return "frame";
  if (/badge|medal/.test(t)) return "badge";
  if (/title/.test(t)) return "title";
  return "other";
};
/** The time left as a number to compare: permanent beats any date. */
const untilMs = (iso: string | null | undefined) => (iso ? Date.parse(iso) : Infinity);

const short = (expiresAt: number, now: number) => timeLeft(expiresAt, now).replace(" left", "");
const DECOR_TINT = "from-[#3a2d6b] to-[#211a3d]";
const ITEM_TINT = "from-[#12475a] to-[#0f2630]";
const GIFT_TINT = "from-[#5a3a12] to-[#2a1c0c]";

/** Everything you own: decorations to wear or take off, and items to use. */
export function BagScreen() {
  const { pop, push, activeRoomId, expandRoom, setTab, toast } = useApp();
  const m = useMarket();
  const { bag, now, wearAnimFrame, wearBubble, wearEntry, wearPage, equip, worn, vipSets, giftSets, giftSetUntil, ringsInBag, myCouple, giveRing, pkg } = m;
  const { owned, openSend } = useRedPackets();
  const [finding, setFinding] = useState(false);
  // Signed in: your CP (null = none) decides whether a shop ring offers "Add to CP" or "Propose"
  const [serverCp, setServerCp] = useState<CpCouple | null>(null);
  const [ringBusy, setRingBusy] = useState<string | null>(null);
  const [proposeRing, setProposeRing] = useState<{ id: string; name: string } | null>(null);

  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<GroupId | "all">("all");
  const [customizing, setCustomizing] = useState<import("@/lib/api/rewards").BagReward | null>(null);
  const person = usePeople();
  const me = person(ME_ID);
  // Signed in to the backend: VIP decorations and red packets come from the server
  const srv = useBagServer(true, me, now);
  // Spend rewards you won (server): effects to wear, gifts to send for free
  const rw = useRewards();
  // Shop items you bought with coins (GET /shop/me/items)
  const [bought, setBought] = useState<OwnedShopItem[]>(() => peekBag<OwnedShopItem[]>("shopItems") ?? []);
  useEffectBag(() => {
    if (!readToken()) return;
    cpApi.mine().then(setServerCp).catch(() => setServerCp(null));
  }, [bought]);
  useEffectBag(() => {
    let live = true;
    bagLoaders
      .shopItems()
      .then((list) => live && setBought(list))
      .catch(() => {
        /* the rest of the Bag still shows */
      });
    return () => {
      live = false;
    };
  }, []);
  // Rings won from Family chests live in the CP ring bag ("lib-<id>"): they offer "Add to CP" like a shop ring
  const ringsOf = (r: [Record<string, number>, { id: string; name: string }[]] | undefined) =>
    r
      ? Object.entries(r[0])
          .filter(([id, n]) => id.startsWith("lib-") && n > 0)
          .map(([id, n]) => ({ id, name: r[1].find((x) => x.id === id)?.name ?? "Ring", count: n }))
      : [];
  const [chestRings, setChestRings] = useState<{ id: string; name: string; count: number }[]>(() => ringsOf(peekBag("cpBag")));
  useEffectBag(() => {
    if (!readToken()) return;
    let live = true;
    bagLoaders
      .cpBag()
      .then((r) => {
        if (live) setChestRings(ringsOf(r as unknown as [Record<string, number>, { id: string; name: string }[]]));
      })
      .catch(() => {
        /* the rest of the Bag still shows */
      });
    return () => {
      live = false;
    };
  }, []);
  // What the Parivar chests gave you besides gift cards: badges, titles, animations and pictures (with how long they last)
  const [chestWon, setChestWon] = useState<TreasureMine["collection"]>(() => (peekBag<TreasureMine>("chest")?.collection ?? []).filter((c) => c.source === "TREASURE"));
  useEffectBag(() => {
    if (!readToken()) return;
    let live = true;
    bagLoaders
      .chest()
      .then((r) => live && setChestWon((r.collection ?? []).filter((c) => c.source === "TREASURE")))
      .catch(() => {
        /* the rest of the Bag still shows */
      });
    return () => {
      live = false;
    };
  }, []);
  const meStore = useMe();
  const rewardBadge = (expiresAt: string | null) => (expiresAt ? short(Date.parse(expiresAt), now) : "Permanent");
  const wearServer = (id: string, on: boolean, name: string) =>
    rw
      .wear(id, on)
      .then(() => {
        // One profile effect at a time: wearing a reward's takes the gift's one off
        if (on && rw.rewards.find((r) => r.id === id)?.slot === "PROFILE") wearPage(null);
        // Your profile and rooms read what you wear from the server
        meStore.refresh(true);
        toast(on ? `${name} is on. Everyone sees it in rooms and on your profile.` : `${name} taken off`, on ? "gold" : undefined);
      })
      .catch((e) => toast(e instanceof Error && e.message ? e.message : "That didn't work. Try again.", "error"));
  const rewardArt = (url: string | null, format: string | null) =>
    !url ? (
      <GiftIcon className="h-8 w-8 text-gold" aria-hidden />
    ) : format === "MP3" ? (
      <Music className="h-8 w-8 text-gold" aria-hidden />
    ) : (
      <span className="relative block h-[78px] w-[78px] overflow-hidden rounded-lg">
        <SvgaAnim src={url} className="absolute inset-0 h-full w-full" />
      </span>
    );
  const SLOT_NOTE: Record<string, string> = {
    FRAME: "Shows around your picture on your profile and on your seat in rooms.",
    BUBBLE: "Your chat messages in rooms use this bubble.",
    ENTRY: "Plays with your name when you enter a room. Everyone in the room sees it.",
    PROFILE: "Plays across the top of your profile for everyone who visits.",
    BADGE: "Shows next to your name on your profile and in rooms.",
  };
  const rewardEffects: Grouped[] = rw.rewards
    .filter((r) => r.itemType !== "GIFT")
    .map((r) => ({
      group: groupOf(r.slot, r.itemType),
      key: `reward-${r.id}`,
      name: r.itemName,
      kind: rewardTypeText(r.itemType),
      art: rewardArt(r.mediaUrl, r.mediaFormat),
      badge: rewardBadge(r.expiresAt),
      count: r.quantity > 1 ? r.quantity : undefined,
      inUse: r.equipped,
      source: `${r.ruleName} (spend reward)`,
      tint: "from-[#4a2a6b] to-[#1d1430]",
      note: r.slot ? SLOT_NOTE[r.slot] : "Kept in your Bag.",
      action: r.slot ? (r.equipped ? { label: "Take off", run: () => void wearServer(r.id, false, r.itemName), off: true } : { label: "Wear", run: () => void wearServer(r.id, true, r.itemName) }) : undefined,
      // Your own name frame (the Royal frame): change its name and font
      extra: r.customizable && r.frameFit ? { label: "Customize name & font", run: () => setCustomizing(r) } : undefined,
    }));
  const rewardGiftMap = Object.values(
    rw.rewards
      .filter((r) => r.itemType === "GIFT" && r.giftId && (r.remaining ?? 0) > 0)
      .reduce<Record<string, { giftId: string; count: number; expiresAt: string | null; from: string }>>((acc, r) => {
        const a = (acc[r.giftId!] ??= { giftId: r.giftId!, count: 0, expiresAt: r.expiresAt, from: r.ruleName });
        a.count += r.remaining ?? 0;
        // The soonest expiry shows
        if (r.expiresAt && (!a.expiresAt || Date.parse(r.expiresAt) < Date.parse(a.expiresAt))) a.expiresAt = r.expiresAt;
        return acc;
      }, {}),
  );
  // A package gift of the same kind joins the reward card: one card per gift, the counts added up
  const pkgLeft = { ...pkg } as Record<string, number | undefined>;
  const rewardGifts: Entry[] = rewardGiftMap.map((g) => {
    const extra = pkgLeft[g.giftId] ?? 0;
    delete pkgLeft[g.giftId];
    return { ...g, count: g.count + extra };
  }).map((g) => ({
    key: `reward-gift-${g.giftId}`,
    name: giftById(g.giftId).name,
    kind: "Reward gift",
    art: (
      <span className="h-12 w-12">
        <GiftArt id={g.giftId as GiftId} />
      </span>
    ),
    badge: rewardBadge(g.expiresAt),
    count: g.count,
    source: g.from === "Parivar Gacha" ? "Family chest / Gacha" : `${g.from} (spend reward)`,
    tint: GIFT_TINT,
    note: "Free to send: in a room, open Gifts and pick the Package tab.",
  }));

  /* ---- Decorations ---- */
  const bubbleEntry = (id: BubbleId, expiresAt: number, source: string): Entry => {
    const b = bubbleById(id);
    const on = !worn.bubble && equip.bubble === id;
    return {
      key: `bubble-${id}`,
      name: b.name,
      kind: "Chat bubble",
      art: <span className={`rounded-2xl px-2.5 py-1 text-[11px] font-semibold ${b.className}`}>Namaste!</span>,
      badge: short(expiresAt, now),
      inUse: on,
      source,
      tint: DECOR_TINT,
      action: on ? { label: "Take off", run: () => wearBubble(null), off: true } : { label: "Wear", run: () => wearBubble(id) },
    };
  };

  /**
   * A set's pieces you can wear or take off: frame, chat bubble and entry.
   * The VIP badge isn't here: it's always on while you're VIP.
   */
  const setEntries = (set: EffectSet, tag: string, source: string): Entry[] => {
    const tint = set.tint;
    const frameOn = worn.frame?.id === set.id;
    const bubbleOn = worn.bubble?.id === set.id;
    const entryOn = worn.entry?.id === set.id;
    const list: Entry[] = [
      {
        key: `${set.id}-frame`,
        name: `${tag} Frame`,
        kind: "Animated frame",
        art: (
          <VipFrame set={set} size={42} className="my-4">
            <PersonAvatar person={{ ...me, frame: "none" }} size={42} />
          </VipFrame>
        ),
        badge: "Permanent",
        inUse: frameOn,
        source,
        tint,
        action: frameOn ? { label: "Take off", run: () => wearAnimFrame(null), off: true } : { label: "Wear", run: () => wearAnimFrame(set.id) },
      },
      {
        key: `${set.id}-bubble`,
        name: `${tag} Bubble`,
        kind: "Chat bubble",
        art: (
          <span className="relative flex h-[30px] w-[86px] items-center justify-center text-[11px] font-semibold text-white">
            <VipBubbleArt set={set} />
            <span className="relative">Namaste!</span>
          </span>
        ),
        badge: "Permanent",
        inUse: bubbleOn,
        source,
        tint,
        action: bubbleOn ? { label: "Take off", run: () => wearBubble(null), off: true } : { label: "Wear", run: () => wearBubble(set.id) },
      },
      {
        key: `${set.id}-entry`,
        name: `${tag} Entry`,
        kind: "Entry effect",
        art: <VipEntryBanner set={set} className="w-[96px]" />,
        badge: "Permanent",
        inUse: entryOn,
        source,
        tint,
        note: "Plays with your name when you enter a room.",
        action: entryOn ? { label: "Take off", run: () => wearEntry(null), off: true } : { label: "Wear", run: () => wearEntry(set.id) },
      },
    ];
    return list;
  };

  /** A gift set has the three pieces plus a profile page effect. */
  const giftSetEntries = (set: GiftSet): Entry[] => {
    const source = `Sending ${set.name}`;
    const pageOn = worn.page?.id === set.id;
    return [
      ...(set.pageOnly ? [] : setEntries(set, set.name, source)),
      {
        key: `${set.id}-page`,
        name: `${set.name} Profile Effect`,
        kind: "Profile effect",
        art: (
          <span className="relative block h-[70px] w-[64px] overflow-hidden rounded-lg bg-black/30">
            <SvgaAnim src={set.page} className="absolute inset-x-0 top-0 w-full" style={{ aspectRatio: set.pageRatio }} />
          </span>
        ),
        badge: set.lastsMs ? short(giftSetUntil?.[set.id] ?? 0, now) : "Permanent",
        inUse: pageOn,
        source,
        tint: set.tint,
        note: "Plays across the top of your profile.",
        action: pageOn ? { label: "Take off", run: () => wearPage(null), off: true } : { label: "Wear", run: () => wearPage(set.id) },
      },
    ];
  };

  // The same bubble bought twice is one card that lasts until the later of the two
  const bubbleUntil = new Map<BubbleId, { expiresAt: number; source: string }>();
  bag.forEach((b) => {
    if (b.kind !== "bubble" || b.expiresAt <= now) return;
    const was = bubbleUntil.get(b.bubble);
    if (!was || b.expiresAt > was.expiresAt) bubbleUntil.set(b.bubble, { expiresAt: b.expiresAt, source: b.source });
  });
  const decorations: Grouped[] = [
    ...rewardEffects,
    ...tag("vip", srv.decorations),
    ...giftSets
      .filter(isGiftSetId)
      .map(giftSetById)
      .flatMap(giftSetEntries)
      .map((e) => ({ ...e, group: groupOf(e.kind) })),
    // On-device VIP sets only when not signed in; signed in, the server's slots replace them
    ...(srv.signedIn ? [] : tag("vip", vipSets.flatMap((s) => setEntries(s, `VIP ${s.level}`, `VIP ${s.level} reward`)))),
    ...tag("bubble", [...bubbleUntil].map(([id, b]) => bubbleEntry(id, b.expiresAt, b.source))),
  ];

  /* ---- Items ---- */
  const sendPacket = (id: RedPacketId) => {
    setOpen(null);
    if (!activeRoomId) {
      toast("Join a room first, then send your red packet there");
      pop();
      setTab("rooms");
      return;
    }
    expandRoom();
    openSend(id);
  };
  const ringAction = (ring: Ring) =>
    myCouple
      ? { label: `Give to ${person(myCouple.a === ME_ID ? myCouple.b : myCouple.a).name}`, run: () => giveRing(ring.id) }
      : { label: "💍 Propose", run: () => (setOpen(null), setFinding(true)) };

  // The server says which items are CP rings (incl. PK rings); older servers: by the category name
  const isRing = (b: OwnedShopItem) => b.ring ?? /ring/i.test(b.categoryName ?? "");
  const ringAct = (b: OwnedShopItem): Entry["action"] =>
    !srv.signedIn || !isRing(b)
      ? undefined
      : serverCp
        ? {
            label: ringBusy === b.id ? "Adding…" : "💍 Add to CP",
            disabled: ringBusy !== null,
            run: () => {
              setRingBusy(b.id);
              cpApi
                .addRing(`shop-${b.id}`, "BAG")
                .then(() => {
                  toast(`${b.name} added to your CP 💞`, "gold");
                  setBought((list) => list.map((x) => (x.id === b.id ? { ...x, quantity: x.quantity - 1 } : x)).filter((x) => x.quantity > 0));
                  setOpen(null);
                })
                .catch((e) => toast(e instanceof Error && e.message ? e.message : "Couldn't add the ring.", "error"))
                .finally(() => setRingBusy(null));
            },
          }
        : { label: "💍 Propose", run: () => (setOpen(null), setProposeRing({ id: `shop-${b.id}`, name: b.name })) };
  const boughtItems: Grouped[] = bought.map((b) => ({
    group: isRing(b) ? "ring" : groupOf(b.categoryName, b.name),
    key: `shop-${b.id}`,
    name: b.name,
    kind: isRing(b) ? "CP ring" : (b.categoryName ?? "Shop item"),
    action: ringAct(b),
    art: (
      <span className="block h-[70px] w-[70px] overflow-hidden rounded-lg">
        <ShopProductAsset url={b.assetUrl} type={b.assetType} name={b.name} className="h-full w-full" />
      </span>
    ),
    badge: "Permanent",
    count: b.quantity > 1 ? b.quantity : undefined,
    source: "Bought in the Shop",
    tint: ITEM_TINT,
    note: isRing(b) ? (serverCp ? "Add it to your CP's ring box. It only adds Charm when partners send each other gifts." : "Propose to someone with this ring.") : b.description,
  }));
  const chestRingAct = (id: string, name: string): Entry["action"] =>
    serverCp
      ? {
          label: ringBusy === id ? "Adding…" : "💍 Add to CP",
          disabled: ringBusy !== null,
          run: () => {
            setRingBusy(id);
            cpApi
              .addRing(id, "BAG")
              .then(() => {
                toast(`${name} added to your CP 💞`, "gold");
                setChestRings((list) => list.map((x) => (x.id === id ? { ...x, count: x.count - 1 } : x)).filter((x) => x.count > 0));
                setOpen(null);
              })
              .catch((e) => toast(e instanceof Error && e.message ? e.message : "Couldn't add the ring.", "error"))
              .finally(() => setRingBusy(null));
          },
        }
      : { label: "💍 Propose", run: () => (setOpen(null), setProposeRing({ id, name })) };
  const chestRingItems: Entry[] = chestRings.map((r) => ({
    key: `chest-ring-${r.id}`,
    name: r.name,
    kind: "CP ring",
    action: chestRingAct(r.id, r.name),
    art: <CpRing id={r.id} size={64} />,
    badge: "Permanent",
    count: r.count > 1 ? r.count : undefined,
    source: "Family chest",
    tint: ITEM_TINT,
    note: serverCp ? "Add it to your CP's ring box. It only adds Charm when partners send each other gifts." : "Propose to someone with this ring.",
  }));
  // The same badge or title won twice is one card: the count goes up and it lasts until the later expiry
  const chestSame = Object.values(
    chestWon.reduce<Record<string, { c: (typeof chestWon)[number]; count: number; expiresAt: string | null }>>((acc, c) => {
      const k = `${c.kind}|${c.label}|${c.imageUrl ?? ""}`;
      const a = (acc[k] ??= { c, count: 0, expiresAt: c.expiresAt || null });
      a.count += 1;
      if (untilMs(c.expiresAt || null) > untilMs(a.expiresAt)) a.expiresAt = c.expiresAt || null;
      return acc;
    }, {}),
  );
  const chestItems: Grouped[] = chestSame.map(({ c, count, expiresAt }) => ({
    group: c.kind === "TITLE" ? "title" : c.kind === "BADGE" ? "badge" : groupOf(c.kind, c.label),
    key: `chest-won-${c.kind}-${c.label}-${c.imageUrl ?? ""}`,
    count: count > 1 ? count : undefined,
    name: c.label,
    kind: c.kind === "TITLE" ? "Title" : c.kind === "BADGE" ? "Badge" : c.kind === "ITEM" ? "Chest reward" : c.kind.charAt(0) + c.kind.slice(1).toLowerCase(),
    art: c.imageUrl ? rewardArt(c.imageUrl, (c.imageUrl.split("?")[0].split(".").pop() ?? "").toUpperCase()) : <span className="text-[34px]" aria-hidden>{c.kind === "TITLE" ? "🏷️" : "🎖️"}</span>,
    badge: rewardBadge(expiresAt),
    source: "Family chest",
    tint: GIFT_TINT,
    note: "Won from a Family Treasure chest. It stays in your Bag until its time runs out.",
  }));
  const items: Grouped[] = [
    ...boughtItems,
    ...tag("gift", rewardGifts),
    ...tag("ring", chestRingItems),
    ...chestItems,
    ...tag("packet", srv.items),
    // Signed in, your red packets are the server's inventory
    ...RED_PACKETS.filter((p) => !srv.signedIn && (owned[p.id] ?? 0) > 0).map<Grouped>((p) => ({
      group: "packet",
      key: `packet-${p.id}`,
      name: `${p.label} ${p.name}`,
      kind: "Red packet",
      art: <RedPacketArt id={p.id} size={46} />,
      badge: "Permanent",
      count: owned[p.id],
      tint: "from-[#6b1a1a] to-[#2a0c0c]",
      note: `${p.amount.toLocaleString("en-IN")} coins for the room to loot. Pick a cover and when the rain starts when you send it.`,
      action: { label: "Send in a room", run: () => sendPacket(p.id) },
    })),
    ...ringsInBag.map<Grouped>(({ ring, count }) => ({
      group: "ring",
      key: `ring-${ring.id}`,
      name: ring.name,
      kind: "Wedding ring",
      art: <RingArt id={ring.id} size={58} />,
      badge: "Permanent",
      count,
      tint: ITEM_TINT,
      note: `Add it to your CP ring box.`,
      action: ringAction(ring),
    })),
    // Package gifts that had no reward card of their own
    ...(Object.keys(pkgLeft) as GiftId[])
      .filter((id) => (pkg[id] ?? 0) > 0)
      .map<Grouped>((id) => ({
        group: "gift",
        key: `gift-${id}`,
        name: giftById(id).name,
        kind: "Package gift",
        art: (
          <span className="h-12 w-12">
            <GiftArt id={id} />
          </span>
        ),
        badge: "Permanent",
        count: pkg[id],
        tint: GIFT_TINT,
        note: GIFTS_LIVE ? "Free to send: in a room, open Gifts and pick the Package tab. The receiver still gets the full charm and coins." : `Kept in your Bag. ${GIFTS_SOON_TEXT}.`,
      })),
  ];

  const all = [...decorations, ...items];
  const current = open ? all.find((e) => e.key === open) : undefined;
  // One place per kind; inside it, what you're using first, like a wardrobe
  const byGroup = GROUPS.map((g) => ({ ...g, entries: all.filter((e) => e.group === g.id).sort((a, b) => Number(Boolean(b.inUse)) - Number(Boolean(a.inUse))) })).filter((g) => g.entries.length);
  const shown = filter === "all" ? byGroup : byGroup.filter((g) => g.id === filter);
  const loading = srv.decorStatus.loading || srv.itemStatus.loading;
  const errors = [srv.decorStatus, srv.itemStatus].filter((x) => x.error);

  return (
    <div className="app-scroll h-full bg-ink pb-8">
      <ScreenHeader
        title="Bag"
        onBack={pop}
        right={
          <button type="button" onClick={() => push({ kind: "shop" })} className="flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-[12.5px] font-bold text-cream ring-1 ring-line">
            <ShoppingBag className="h-4 w-4" aria-hidden /> Shop
          </button>
        }
      />

      {srv.actionError ? (
        <p className="mx-4 mt-3 rounded-xl bg-coral/10 px-3 py-2 text-[12.5px] font-semibold text-coral ring-1 ring-coral/30" role="alert">
          {srv.actionError}
        </p>
      ) : null}
      {rw.goals.length ? (
        <section className="mt-4 px-4" aria-label="Spend rewards">
          <h2 className="font-display text-[19px] font-extrabold text-cream">Spend rewards</h2>
          <ul className="mt-2 space-y-2">
            {rw.goals.map((g) => (
              <li key={g.ruleId} className="rounded-2xl bg-surface px-3.5 py-2.5 ring-1 ring-line">
                <p className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-bold text-cream">{g.name}</span>
                  <span className="text-muted">{g.kind === "RANDOM" ? "Random prize" : "Guaranteed"}</span>
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cream/10" role="progressbar" aria-valuemin={0} aria-valuemax={g.coinThreshold} aria-valuenow={g.spent} aria-label={g.name}>
                  <div className="h-full rounded-full bg-gradient-to-r from-[#f6d899] to-[#c9954a]" style={{ width: `${Math.min(100, (g.spent / Math.max(1, g.coinThreshold)) * 100)}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-muted">Spend {g.remaining.toLocaleString("en-IN")} more coins on gifts to win</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {errors.map((st, i) => (
        <div key={i} className="mx-4 mt-3 flex items-center gap-3 rounded-2xl bg-surface p-3 text-[12.5px] text-cream/80 ring-1 ring-coral/30" role="alert">
          <span className="min-w-0 flex-1">{st.error}</span>
          {st.retry ? (
            <button type="button" onClick={st.retry} className="flex shrink-0 items-center gap-1 rounded-full bg-gold/15 px-3 py-1.5 text-[12px] font-bold text-gold">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Retry
            </button>
          ) : null}
        </div>
      ))}
      {byGroup.length > 1 ? (
        <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Bag sections">
          {[{ id: "all" as const, chip: "All", entries: all }, ...byGroup].map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={filter === g.id}
              onClick={() => setFilter(g.id)}
              className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12.5px] font-bold ring-1 ${filter === g.id ? "bg-gold text-ink ring-gold" : "bg-surface text-cream ring-line"}`}
            >
              {g.chip}
              <span className={filter === g.id ? "text-ink/60" : "text-muted"}>{g.entries.length}</span>
            </button>
          ))}
        </div>
      ) : null}
      {loading ? (
        <p className="mx-4 mt-3 flex items-center gap-1.5 text-[12px] text-muted" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" aria-hidden /> Loading your Bag…
        </p>
      ) : null}
      {shown.map((g) => (
        <Section key={g.id} title={g.title} entries={g.entries} onOpen={setOpen} />
      ))}
      {!byGroup.length && !loading ? (
        <div className="mx-4 mt-4 rounded-2xl bg-surface px-4 py-6 text-center ring-1 ring-line">
          <p className="text-[13px] text-muted">Your Bag is empty. Frames, bubbles, rings, gifts and red packets you buy or win land here.</p>
          <button type="button" onClick={() => push({ kind: "shop" })} className="mt-3 h-9 rounded-full bg-coral px-5 text-[13px] font-bold text-white">
            Go to Shop
          </button>
        </div>
      ) : null}

      <BottomSheet open={Boolean(current)} onClose={() => setOpen(null)} title={current?.name}>
        {current ? (
          <div className="px-5 pb-6">
            <div className={`grid h-[150px] place-items-center rounded-3xl bg-gradient-to-b ${current.tint}`}>
              <span className="scale-[1.5]">{current.art}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold text-muted">{current.kind}</span>
              {current.badge || current.count ? (
                <span className="flex items-center gap-1 rounded-full bg-cream/10 px-2 py-0.5 text-[11.5px] font-bold text-cream">
                  {current.badge ? (
                    <>
                      <Clock className="h-3 w-3" aria-hidden /> {current.badge}
                    </>
                  ) : null}
                  {current.count ? `${current.badge ? " · " : ""}×${current.count}` : ""}
                </span>
              ) : null}
              {current.inUse ? <span className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[#3ddc84] ring-1 ring-[#3ddc84]">In Use</span> : null}
            </div>
            {current.source ? <p className="mt-1.5 text-[12px] text-muted">From: {current.source}</p> : null}
            {current.note ? <p className="mt-1.5 text-[12.5px] text-cream/75">{current.note}</p> : null}
            {current.action ? (
              <button
                type="button"
                disabled={current.action.disabled}
                onClick={() => {
                  if (current.action?.disabled) return;
                  current.action?.run();
                  setOpen(null);
                }}
                className={`mt-4 h-11 w-full rounded-full text-[14px] font-bold disabled:opacity-50 ${current.action.off ? "bg-cream/10 text-cream" : "bg-gold text-ink"}`}
              >
                {current.action.label}
              </button>
            ) : null}
            {current.extra ? (
              <button type="button" onClick={() => { const run = current.extra!.run; setOpen(null); run(); }} className="mt-2 h-11 w-full rounded-full bg-cream/10 text-[14px] font-bold text-gold ring-1 ring-gold/40">
                {current.extra.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>
      <FindCpSheet open={finding} onClose={() => setFinding(false)} />
      <FrameCustomizeSheet reward={customizing} onClose={() => setCustomizing(null)} onSaved={() => void rw.refresh()} />
      {proposeRing ? <ProposeFromBagSheet open onClose={() => setProposeRing(null)} ringId={proposeRing.id} ringName={proposeRing.name} /> : null}
    </div>
  );
}

function Section({ title, entries, onOpen }: { title: string; entries: Entry[]; onOpen: (key: string) => void }) {
  return (
    <section className="mt-5 px-4" aria-label={title}>
      <h2 className="flex items-baseline gap-2 font-display text-[19px] font-extrabold text-cream">
        {title} <span className="text-[12.5px] font-bold text-muted">{entries.length}</span>
      </h2>
      <ul className="mt-3 grid grid-cols-3 gap-x-2.5 gap-y-4">
        {entries.map((e) => (
          <li key={e.key}>
            <button type="button" onClick={() => onOpen(e.key)} className="block w-full text-left" aria-label={`${e.name}${e.inUse ? ", in use" : ""}`}>
              <span className={`relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl bg-gradient-to-b ${e.tint} ring-1 ring-white/10`}>
                {e.art}
                <span className="absolute inset-x-1.5 bottom-1.5 flex justify-center">
                  {e.badge || e.count ? (
                    <span className="flex max-w-full items-center gap-1 truncate rounded-full bg-black/45 px-2 py-0.5 text-[10.5px] font-bold text-cream backdrop-blur">
                      {e.badge ? (
                        <>
                          <Clock className="h-3 w-3 shrink-0" aria-hidden /> {e.badge}
                        </>
                      ) : null}
                      {e.count ? <span className="text-[#7fe8dc]">×{e.count}</span> : null}
                    </span>
                  ) : null}
                </span>
              </span>
              <span className="mt-1.5 flex items-start gap-1">
                <span className="line-clamp-2 min-w-0 flex-1 text-[12.5px] font-bold leading-tight text-cream">{e.name}</span>
                {e.inUse ? <span className="shrink-0 rounded px-1 text-[9.5px] font-bold leading-[15px] text-[#3ddc84] ring-1 ring-[#3ddc84]">In Use</span> : null}
              </span>
              <span className="text-[11px] font-semibold text-muted">{e.kind}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
