"use client";

import { DarkZone } from "@/lib/app/darkZone";
import { ReferralCapture } from "@/components/rewards/ReferralCapture";
import { WelcomeGift } from "@/components/rewards/WelcomeGift";
import { DailyGift } from "@/components/rewards/DailyGift";
import { ParivarRedPacketPrompt } from "@/components/parivar/ParivarFamilyExtras";
import { PkCoinsScreen } from "@/components/market/PkCoinsScreen";
import { EventCenterScreen } from "@/components/events/EventCenter";
import dynamic from "next/dynamic";
import { lazyScreen, preloadScreens } from "@/lib/app/lazyScreen";
import { warmBag } from "@/lib/app/bagCache";
import { readToken } from "@/lib/auth/token";
import { Activity, useEffect } from "react";
import { ReportHost } from "@/components/safety/Safety";
import { SarpanchBanner } from "@/components/sarpanch/SarpanchBanner";
import { RewardWon } from "@/components/market/RewardWon";
import { PaymentReturn } from "@/components/market/PaymentReturn";
import { AnimatePresence, motion } from "framer-motion";
import { AppProvider, useApp, type Screen } from "@/lib/app/store";
import { NativeBridge } from "@/components/system/NativeBridge";
import { BackNavigation } from "@/components/system/BackNavigation";
import { MarketProvider } from "@/lib/app/market-store";
import { ParivarProvider } from "@/lib/app/parivar-store";
import { RedPacketProvider } from "@/lib/app/redpacket-store";
import { MusicProvider } from "@/lib/app/music-store";
import { GiftNewsProvider } from "@/lib/app/gift-news-store";
import { MeProvider } from "@/lib/app/me-store";
import { ServerRoomsProvider } from "@/lib/app/server-rooms";
import { ChatProvider } from "@/lib/app/chat-store";
import { LiveRefresh } from "@/components/system/LiveRefresh";
import { GiftBanner } from "@/components/gifts/GiftBanner";
import { RedPacketBanner } from "@/components/redpacket/RedPacket";
import { BottomNav } from "@/components/navigation/BottomNav";
import { PanchayatBackground } from "@/components/ui/PanchayatBackground";
import { HomeScreen } from "@/components/home/HomeScreen";
import { RoomsScreen } from "@/components/rooms/RoomsScreen";
import { ChatScreen } from "@/components/chat/ChatScreen";
import { ConversationView } from "@/components/chat/ConversationView";
import { DiscoverScreen } from "@/components/discover/DiscoverScreen";
import { ProfileScreen } from "@/components/profile/ProfileScreen";
import { MomentsScreen } from "@/components/social/MomentsScreen";
import { CpProposalPrompt } from "@/components/market/ServerCp";
import { AccountBans } from "@/components/safety/AccountBans";
import { VipLevelUpPrompt } from "@/components/vip/VipLevelUp";
import { VipRenewPrompt } from "@/components/vip/VipRenewPrompt";
import { DailyLoginPrompt } from "@/components/rewards/DailyLogin";
import { GlobalSheets } from "@/components/sheets/GlobalSheets";
import { GiftOverlay } from "@/components/gifts/GiftOverlay";
import { AppUpdatePrompt } from "@/components/system/AppUpdatePrompt";
import { Toasts } from "@/components/ui/Toasts";
import { AuthFlow } from "@/components/auth/AuthFlow";
import { FestivalBackground } from "@/components/festival/FestivalBackground";
import { FestivalPopup } from "@/components/festival/FestivalPopup";
import { MotionConfig } from "framer-motion";
import { useGraphics } from "@/lib/app/graphics";

/** The voice room (and the LiveKit voice library, about 560 KB) only downloads once someone joins a room, and is fetched quietly in the background a few seconds after the app opens. */
const loadRoomHost = () => import("@/components/rooms/ActiveRoomHost").then((m) => m.ActiveRoomHost);
const ActiveRoomHostLazy = dynamic(loadRoomHost, { ssr: false });
function ActiveRoomGate() {
  const { activeRoomId } = useApp();
  useEffect(() => {
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const t = window.setTimeout(() => (idle ? idle(() => void loadRoomHost(), { timeout: 8000 }) : void loadRoomHost()), 6000);
    return () => window.clearTimeout(t);
  }, []);
  return activeRoomId ? <ActiveRoomHostLazy /> : null;
}
const ReferScreen = lazyScreen(() => import("@/components/rewards/ReferScreen").then((m) => m.ReferScreen));
const LudoScreen = lazyScreen(() => import("@/components/games/ludo/LudoScreen").then((m) => m.LudoScreen));
const GamesHub = lazyScreen(() => import("@/components/games/GamesHub").then((m) => m.GamesHub));
const HillScreen = lazyScreen(() => import("@/components/games/hill/HillScreen").then((m) => m.HillScreen));
const CoopScreen = lazyScreen(() => import("@/components/games/coop/CoopScreen").then((m) => m.CoopScreen));
const SpyScreen = lazyScreen(() => import("@/components/games/spy/SpyScreen").then((m) => m.SpyScreen));
const RmcsScreen = lazyScreen(() => import("@/components/games/rmcs/RmcsScreen").then((m) => m.RmcsScreen));
const GaddarScreen = lazyScreen(() => import("@/components/games/gaddar/GaddarScreen").then((m) => m.GaddarScreen));
const NearbyScreen = lazyScreen(() => import("@/components/discover/NearbyScreen").then((m) => m.NearbyScreen));
const ChessHub = lazyScreen(() => import("@/components/games/ChessHub").then((m) => m.ChessHub));
const SarpanchScreen = lazyScreen(() => import("@/components/sarpanch/Sarpanch").then((m) => m.SarpanchScreen));
const ParivarCreateScreen = lazyScreen(() => import("@/components/parivar/ParivarServer").then((m) => m.ParivarCreateScreen));
const ParivarHome = lazyScreen(() => import("@/components/parivar/ParivarServer").then((m) => m.ParivarHome));
const ParivarChatScreen = lazyScreen(() => import("@/components/parivar/ParivarServer").then((m) => m.ParivarChatScreen));
const ParivarListScreen = lazyScreen(() => import("@/components/parivar/ParivarServer").then((m) => m.ParivarListScreen));
const RankingScreen = lazyScreen(() => import("@/components/market/RankingScreen").then((m) => m.RankingScreen));
const ShopScreen = lazyScreen(() => import("@/components/market/ShopScreen").then((m) => m.ShopScreen));
const BagScreen = lazyScreen(() => import("@/components/market/BagScreen").then((m) => m.BagScreen));
const LoveHome = lazyScreen(() => import("@/components/market/LoveHome").then((m) => m.LoveHome));
const JackarooScreen = lazyScreen(() => import("@/components/games/jackaroo/JackarooScreen").then((m) => m.JackarooScreen));
const IntimateSpace = lazyScreen(() => import("@/components/profile/IntimateSpace").then((m) => m.IntimateSpace));
const GiftWallScreen = lazyScreen(() => import("@/components/profile/UserProfile").then((m) => m.GiftWallScreen));
const GuardScreen = lazyScreen(() => import("@/components/profile/UserProfile").then((m) => m.GuardScreen));
const UserProfileScreen = lazyScreen(() => import("@/components/profile/UserProfile").then((m) => m.UserProfileScreen));
const UserRoomsScreen = lazyScreen(() => import("@/components/profile/UserProfile").then((m) => m.UserRoomsScreen));
const StatsScreen = lazyScreen(() => import("@/components/profile/StatsScreen").then((m) => m.StatsScreen));
const VisitorsScreen = lazyScreen(() => import("@/components/profile/VisitorsScreen").then((m) => m.VisitorsScreen));
const ChessScreen = lazyScreen(() => import("@/components/games/ChessScreen").then((m) => m.ChessScreen));
const CreateRoom = lazyScreen(() => import("@/components/rooms/CreateRoom").then((m) => m.CreateRoom));
const VipEntry = lazyScreen(() => import("@/components/vip/VipEntry").then((m) => m.VipEntry));
const VipBenefits = lazyScreen(() => import("@/components/vip/VipBenefits").then((m) => m.VipBenefits));

/** The screens people open most: their code is fetched quietly a few seconds after the app opens, so they slide in ready. */
function ScreenPreloader() {
  // The Bag's lists too (signed in only), so the Bag opens filled
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (readToken()) warmBag();
    }, 12000);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => preloadScreens([UserProfileScreen, RankingScreen, ShopScreen, BagScreen, VisitorsScreen, StatsScreen, GiftWallScreen, GuardScreen, UserRoomsScreen, LoveHome, IntimateSpace, VipBenefits, VipEntry, CreateRoom, ReferScreen, NearbyScreen, GamesHub]), []);
  return null;
}

/**
 * Desktop: a ~420px mobile app centered on a neutral backdrop with a soft shadow.
 * Phones: the app fills the screen edge to edge and respects safe-area insets.
 */
export function AppShell() {
  return (
    <AppProvider>
      <MeProvider>
      <ServerRoomsProvider>
      <ChatProvider>
      <MarketProvider>
        <ParivarProvider>
          <RedPacketProvider>
            <MusicProvider>
              <GiftNewsProvider>
                <NativeBridge />
                <LiveRefresh />
                <ScreenPreloader />
                <BackNavigation />
                <Frame />
              </GiftNewsProvider>
            </MusicProvider>
          </RedPacketProvider>
        </ParivarProvider>
      </MarketProvider>
      </ChatProvider>
      </ServerRoomsProvider>
      </MeProvider>
    </AppProvider>
  );
}

function Frame() {
  const { activeRoomId, roomOpen, signedIn, setTab } = useApp();
  // Smooth graphics (chosen by the person): moving / scaling loops stop; gifts, sheets and photos opt back in
  const { calm } = useGraphics();
  // Screens add this to their bottom padding so the mini player never covers content
  const mini = activeRoomId && !roomOpen ? "64px" : "0px";
  return (
    <>
      <MotionConfig reducedMotion={calm ? "always" : "user"}>
      <div className="app-frame flex h-[100dvh] w-full justify-center overflow-clip bg-ink min-[480px]:bg-[radial-gradient(circle_at_50%_0%,#2a2a30,#18181b_70%)]">
        <div
          id="main"
          style={{ "--mini": mini } as React.CSSProperties}
          className="relative h-full w-full overflow-clip bg-ink min-[480px]:max-w-[420px] min-[480px]:shadow-[0_0_0_1px_rgb(255_255_255/0.04),0_30px_80px_-10px_rgb(0_0_0/0.75)]"
        >
          <FestivalBackground />
          {signedIn ? (
            <>
              <FestivalPopup onCta={() => setTab("rooms")} />
              {/* While a room fills the screen, the screens behind it stop drawing (React keeps their state and picks them up again after) */}
              <Activity mode={roomOpen && activeRoomId ? "hidden" : "visible"}>
                <Tabs />
              </Activity>
              <BottomNav />
              <Activity mode={roomOpen && activeRoomId ? "hidden" : "visible"}>
                <Stack />
              </Activity>
              <ActiveRoomGate />
              <GlobalSheets />
              <CpProposalPrompt />
              <VipLevelUpPrompt />
              <VipRenewPrompt />
              <DailyLoginPrompt />
              <SarpanchBanner />
              <WelcomeGift />
              <DailyGift />
              <ParivarRedPacketPrompt />
              <ReportHost />
              <ReferralCapture />
              <PaymentReturn />
              <GiftOverlay />
              <RedPacketBanner />
              <GiftBanner />
              <AccountBans />
              <RewardWon />
              <AppUpdatePrompt />
            </>
          ) : signedIn === false ? (
            <AuthFlow />
          ) : null}
          <Toasts />
        </div>
      </div>
      </MotionConfig>
    </>
  );
}

function Tabs() {
  const { tab } = useApp();
  return (
    <>
    <PanchayatBackground variant={tab} />
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tab}
        className="lt absolute inset-0 z-[1]"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      >
        {tab === "home" ? <HomeScreen /> : tab === "rooms" ? <RoomsScreen /> : tab === "chat" ? <ChatScreen /> : tab === "discover" ? <DiscoverScreen /> : <ProfileScreen />}
      </motion.div>
    </AnimatePresence>
    </>
  );
}

function screenKey(s: Screen, i: number) {
  return `${i}-${s.kind}-${"roomId" in s ? s.roomId : "personId" in s ? s.personId : ""}`;
}

function Stack() {
  const { stack } = useApp();
  return (
    <AnimatePresence initial={false}>
      {stack.map((s, i) => (
        <motion.section
          key={screenKey(s, i)}
          className="absolute inset-0 z-40 bg-ink"
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ type: "spring", stiffness: 360, damping: 40 }}
        >
          <ScreenView screen={s} />
        </motion.section>
      ))}
    </AnimatePresence>
  );
}

function ScreenView({ screen }: { screen: Screen }) {
  switch (screen.kind) {
    case "vip-entry":
      return <VipEntry roomId={screen.roomId} />;
    case "vip-benefits":
      return <VipBenefits />;
    case "create-room":
      return <CreateRoom />;
    case "conversation":
      return <ConversationView personId={screen.personId} />;
    case "intimate-space":
      return <IntimateSpace personId={screen.personId} />;
    case "user-profile":
      return <UserProfileScreen personId={screen.personId} />;
    case "guard":
      return <GuardScreen personId={screen.personId} />;
    case "user-rooms":
      return <UserRoomsScreen personId={screen.personId} />;
    case "gift-wall":
      return <GiftWallScreen personId={screen.personId} />;
    case "stats":
      return <StatsScreen personId={screen.personId} />;
    case "ranking":
      return <RankingScreen />;
    case "pkCoins":
      return <PkCoinsScreen />;
    case "eventCenter":
      return <EventCenterScreen />;
    case "shop":
      return <ShopScreen initialTab={screen.tab} initialPay={screen.pay} />;
    case "bag":
      return <BagScreen />;
    case "love-home":
      return <LoveHome personId={screen.personId} />;
    case "visitors":
      return <VisitorsScreen />;
    case "parivar-list":
      return <ParivarListScreen />;
    case "parivar-create":
      return <ParivarCreateScreen />;
    case "parivar":
      return <ParivarHome id={screen.id} />;
    case "parivar-chat":
      return <ParivarChatScreen id={screen.id} />;
    case "chess":
      return <ChessHub />;
    case "moments":
      return <MomentsScreen personId={screen.personId} />;
    case "jackaroo":
      return <DarkStage><JackarooScreen roomId={screen.roomId} /></DarkStage>;
    case "sarpanch":
      return <SarpanchScreen />;
    case "nearby":
      return <NearbyScreen />;
    case "ludo":
      return <DarkStage><LudoScreen roomId={screen.roomId} /></DarkStage>;
    case "games":
      return <GamesHub />;
    case "hill":
      return <DarkStage><HillScreen /></DarkStage>;
    case "spy":
      return <DarkStage><SpyScreen roomId={screen.roomId} /></DarkStage>;
    case "rmcs":
      return <DarkStage><RmcsScreen roomId={screen.roomId} table={screen.table} /></DarkStage>;
    case "coop":
      return <DarkStage><CoopScreen code={screen.code} /></DarkStage>;
    case "gaddar":
      return <DarkStage><GaddarScreen roomId={screen.roomId} table={screen.table} /></DarkStage>;
    case "refer":
      return <ReferScreen />;
  }
}

/** A game table keeps its own dark look in the light theme, sheets included. */
function DarkStage({ children }: { children: React.ReactNode }) {
  return (
    <DarkZone.Provider value={true}>
      <div className="dk contents">{children}</div>
    </DarkZone.Provider>
  );
}
