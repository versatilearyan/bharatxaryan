"use client";

import { BagIcon, RankingIcon, ShopIcon, VisitorsIcon } from "@/components/art/ProfileIcons";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight, Crown, Download, Eye, FileText, Gift, Sparkles, Info, MessageCircle, Pencil, RotateCw, LogOut, Gamepad2, Settings, Shield, Smartphone, Trash2, Volume2, Moon, Sun } from "lucide-react";
import { useLightAllowed, useTheme, type ThemeChoice } from "@/lib/app/theme";
import { ProfileCard } from "@/components/profile/ProfileCard";
import { api } from "@/lib/api/client";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { DeleteAccountSheet } from "@/components/profile/DeleteAccountSheet";
import { setNotifyPrefs, useNotifyPrefs, notify as ping } from "@/lib/app/notify";
import { getPrivacy, setShowOnline } from "@/lib/api/chat";
import { GameArt } from "@/components/art/GameArt";
import { Modal } from "@/components/ui/Modal";
import { ProfileHero, UserProfileBody } from "@/components/profile/UserProfile";
import { myUserIdFromToken } from "@/lib/auth/token";
import { Button, Coin, Toggle, formatCoins } from "@/components/ui/kit";
import { gameById } from "@/lib/app/data";
import { formatPoints, vipLevel } from "@/lib/app/levels";
import { useMarket } from "@/lib/app/market-store";
import { ME_ID, useApp } from "@/lib/app/store";
import { useVisitorStats } from "./ServerVisitors";
import { useMe } from "@/lib/app/me-store";
import { useIsNativeApp } from "@/components/system/AppDownloadBanner";
import { coinText, useReferralRates } from "@/lib/api/referral-rates";
import { setGraphicsMode, useGraphics, type GraphicsMode } from "@/lib/app/graphics";

export function ProfileScreen() {
  const { profile, coins, setSheet, push, toast, signOut, session, vip: appVip } = useApp();
  const referral = useReferralRates(Boolean(session));
  const myServerId = session ? myUserIdFromToken() : null;
  const native = useIsNativeApp();
  const [deleteOpen, setDeleteOpen] = useState(false);
  // "Delete my account" shows only while the admin has it switched on (admin panel → Referrals → Fake accounts)
  const [canDelete, setCanDelete] = useState(false);
  useEffect(() => {
    if (!session) return;
    api<{ canDelete?: boolean }>("/api/v1/users/me/account", { auth: true })
      .then((r) => setCanDelete(r?.canDelete === true))
      .catch(() => setCanDelete(false));
  }, [session]);
  const [notify, setNotify] = useState(true);
  const [sounds, setSounds] = useState(true);
  const alerts = useNotifyPrefs();
  const [showOnline, setShowOnlineState] = useState<boolean | null>(null);
  useEffect(() => {
    let off = false;
    getPrivacy()
      .then((p) => !off && setShowOnlineState(p.showOnline))
      .catch(() => !off && setShowOnlineState(true));
    return () => {
      off = true;
    };
  }, []);
  const market = useMarket();
  // Signed in: the server's visitor numbers
  const srvVisits = useVisitorStats();
  const visitors = srvVisits ? { length: srvVisits.visitors } : market.visitors;
  const newVisitors = srvVisits ? srvVisits.newCount : market.newVisitors;
  const me = useMe();
  // Fresh profile and stats each time the tab opens (skipped if loaded in the last 30 s)
  const { refresh } = me;
  useEffect(() => refresh(), [refresh]);
  const loadError = me.profile.error || me.stats.error;
  const loading = me.profile.loading || me.stats.loading;
  // VIP points come from the server; the level is read off the app's VIP thresholds
  // Growth only counts while you're VIP; the server's vipPoints are growth points (1 per 100 coins)
  const serverVip = me.stats.data ? vipLevel(me.stats.data.vipPoints, appVip.level > 0 || me.stats.data.vipPoints > 0) : null;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const lightOk = useLightAllowed();

  /* Wallet, VIP and the four shortcuts */
  const account = (
    <section className="mt-5" aria-label="My account">
      <div className="mx-4 grid grid-cols-2 gap-3">
        <button type="button" onClick={() => setSheet({ kind: "coins" })} className="dk relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#3a2a12] to-[#1c140b] in-data-[theme=light]:from-[#1a1712] in-data-[theme=light]:to-[#0b0b0c] p-3.5 text-left ring-1 ring-gold/30 shadow-[0_14px_30px_-18px_rgb(0_0_0/0.9)]">
          <span className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gold/20 blur-2xl" aria-hidden />
          <span className="relative flex items-center gap-1.5 text-[11.5px] font-bold text-gold">
            <Coin className="h-4 w-4" /> Wallet
          </span>
          <span className="relative mt-1 block truncate font-display text-[24px] font-black leading-tight text-cream">{formatCoins(coins)}</span>
          <span className="relative mt-1.5 inline-flex items-center rounded-full bg-gradient-to-b from-[#f6d899] to-[#d9a84f] px-2.5 py-0.5 text-[11px] font-extrabold text-[#2a1a0c]">Top up</span>
        </button>
        <button type="button" onClick={() => push({ kind: "vip-benefits" })} className="dk relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#5a1a28] to-[#1a0b11] in-data-[theme=light]:from-[#141416] in-data-[theme=light]:to-[#0b0b0c] p-3.5 text-left ring-1 ring-gold/40 shadow-[0_14px_30px_-18px_rgb(0_0_0/0.9)]">
          <span className="foil-shimmer animate-shimmer pointer-events-none absolute inset-0 opacity-30" aria-hidden />
          <span className="relative flex items-center gap-1.5 text-[11.5px] font-bold text-gold">
            <Crown className="h-4 w-4" /> VIP
          </span>
          {serverVip ? (
            <>
              <span className="relative mt-1 block font-display text-[19px] font-extrabold leading-tight text-foil">{serverVip.level ? `VIP ${serverVip.level}` : "Not VIP yet"}</span>
              <span className="relative mt-2 block h-1.5 overflow-hidden rounded-full bg-cream/10">
                <span className="block h-full rounded-full bg-gradient-to-r from-[#f6d899] to-[#c9954a]" style={{ width: `${Math.round(serverVip.progress * 100)}%` }} />
              </span>
              <span className="relative mt-1 block text-[10.5px] font-semibold text-cream/60">{serverVip.next ? `${formatPoints(serverVip.points)} / ${formatPoints(serverVip.next)} pts` : `${formatPoints(serverVip.points)} pts`}</span>
            </>
          ) : (
            <span className="relative mt-1 block font-display text-[19px] font-extrabold text-foil/70">{me.stats.loading ? "…" : "See benefits"}</span>
          )}
        </button>
      </div>
      <div className="mx-4 mt-3 grid grid-cols-4 gap-2">
        {(
          [
            ["Visitors", <VisitorsIcon key="v" />, { kind: "visitors" }],
            ["Shop", <ShopIcon key="s" />, { kind: "shop" }],
            ["Bag", <BagIcon key="b" />, { kind: "bag" }],
            ["Ranking", <RankingIcon key="r" />, { kind: "ranking" }],
          ] as const
        ).map(([label, icon, screen]) => (
          <button key={label} type="button" onClick={() => push(screen)} className="relative flex flex-col items-center gap-1.5 rounded-[18px] bg-[#1c1118]/90 py-3 ring-1 ring-white/[0.07] active:scale-95">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/[0.05] [&>*]:max-h-9" aria-hidden>
              {icon}
            </span>
            <span className="text-[11.5px] font-bold text-cream/90">{label}</span>
            {label === "Visitors" && (newVisitors > 0 || visitors.length > 0) ? (
              <span className={`absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold ${newVisitors > 0 ? "bg-coral text-white" : "bg-white/10 text-cream/80"}`}>{newVisitors > 0 ? `+${newVisitors}` : visitors.length}</span>
            ) : null}
          </button>
        ))}
      </div>
    </section>
  );

  /* Favorite games, as one more card in the Activity section */
  const games = (
    <ProfileCard title="Favorite games" icon={<Gamepad2 className="h-4 w-4" />} tone="#8b9bff" action="Edit" onOpen={() => setSheet({ kind: "edit-profile" })}>
      <div className="flex flex-wrap gap-2">
        {profile.favoriteGames.map((id) => {
          const g = gameById(id);
          if (!g) return null;
          return (
            <button key={id} type="button" onClick={() => setSheet({ kind: "game", gameId: id })} className="flex items-center gap-2 rounded-full bg-black/25 py-1 pl-1 pr-3.5 ring-1 ring-white/10">
              <span className="h-7 w-7 overflow-hidden rounded-full">
                <GameArt id={id} />
              </span>
              <span className="text-[13px] font-semibold text-cream">{g.name}</span>
            </button>
          );
        })}
        {profile.favoriteGames.length === 0 ? <p className="text-[12px] text-muted">Pick your favorite games in Edit profile.</p> : null}
      </div>
    </ProfileCard>
  );

  return (
    <div className="app-scroll aurora h-full pb-[calc(96px+var(--mini,0px)+var(--sb))]">
      <ProfileHero
        personId="me"
        topLeft={
          <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Settings" className="grid h-9 w-9 place-items-center rounded-full bg-black/40 text-cream backdrop-blur">
            <Settings className="h-[18px] w-[18px]" aria-hidden />
          </button>
        }
        topRight={
          <button type="button" onClick={() => setSheet({ kind: "edit-profile" })} className="flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3.5 text-[12.5px] font-bold text-cream backdrop-blur">
            <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit profile
          </button>
        }
      />
      {loadError ? (
        <div role="alert" className="mx-4 mt-3 flex items-center gap-3 rounded-2xl bg-[#ff8a8f]/10 px-4 py-3 ring-1 ring-[#ff8a8f]/30">
          <p className="flex-1 text-[12.5px] font-semibold text-[#ff8a8f]">{loadError}</p>
          <button type="button" onClick={() => refresh(true)} disabled={loading} className="flex items-center gap-1 rounded-full bg-cream/[0.08] px-3 py-1.5 text-[12px] font-bold text-cream disabled:opacity-50">
            <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden /> {loading ? "Loading…" : "Retry"}
          </button>
        </div>
      ) : null}
      {!loadError && me.profile.data?.profileCompleted === false ? (
        <button type="button" onClick={() => setSheet({ kind: "edit-profile" })} className="mx-4 mt-3 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl bg-gold/10 px-4 py-3 text-left ring-1 ring-gold/30">
          <span className="flex-1 text-[12.5px] font-semibold text-cream">Your profile isn&apos;t complete yet. Add your details so people can find you.</span>
          <span className="shrink-0 rounded-full bg-gold/20 px-3 py-1.5 text-[12px] font-bold text-cream">Complete</span>
        </button>
      ) : null}

      <UserProfileBody personId="me" account={account} extra={games} />

      {/* More: refer, settings, log out (the full settings list opens in a sheet) */}
      <h2 className="mx-5 mb-0.5 mt-7 flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.16em] text-gold/80"><span className="h-3.5 w-1 rounded-full bg-gradient-to-b from-gold to-coral" aria-hidden />More</h2>
      <section className="mx-4 mt-3 overflow-hidden rounded-[20px] bg-[#1c1118]/90 ring-1 ring-white/[0.07]" aria-label="More">
        {session && referral?.enabled !== false ? <Row icon={<span className="text-[17px] leading-none">🧧</span>} label={referral && referral.reward > 0 ? `Refer & earn ${coinText(referral.reward)} coins` : "Refer & earn"} onClick={() => push({ kind: "refer" })} /> : null}
        <Row icon={<Settings className="h-4.5 w-4.5" />} label="Settings & privacy" onClick={() => setSettingsOpen(true)} />
        <Row icon={<LogOut className="h-4.5 w-4.5" />} label="Log out" danger onClick={signOut} />
      </section>
      <p className="px-6 pt-4 text-center text-[11px] text-muted/70">{session ? `Signed in with ${{ google: "Google", apple: "Apple", email: "email" }[session.method]} as ${session.email}.` : ""}</p>

      {/* Settings, grouped */}
      <BottomSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Settings & privacy" tall>
        <div className="px-4 pb-6">
          <Group title="Notifications & sound">
            <Row icon={<Bell className="h-4.5 w-4.5" />} label="Notifications" right={<Toggle checked={notify} onChange={(v) => (setNotify(v), toast(v ? "Notifications on" : "Notifications off"))} label="Notifications" />} />
            <Row icon={<Volume2 className="h-4.5 w-4.5" />} label="Room sounds" right={<Toggle checked={sounds} onChange={setSounds} label="Room sounds" />} />
            <Row
              icon={<MessageCircle className="h-4.5 w-4.5" />}
              label="Message sound"
              right={<Toggle checked={alerts.sound} onChange={(v) => { setNotifyPrefs({ sound: v }); if (v) ping("alert"); toast(v ? "Message sound on" : "Message sound off"); }} label="Message sound" />}
            />
            <Row
              icon={<Smartphone className="h-4.5 w-4.5" />}
              label="Vibration"
              right={<Toggle checked={alerts.vibrate} onChange={(v) => { setNotifyPrefs({ vibrate: v }); if (v) ping("alert"); toast(v ? "Vibration on" : "Vibration off"); }} label="Vibration" />}
            />
            <Row
              icon={<Gift className="h-4.5 w-4.5" />}
              label="Server gift notifications"
              right={<Toggle checked={alerts.giftNews} onChange={(v) => { setNotifyPrefs({ giftNews: v }); toast(v ? "Server gift notifications on" : "Server gift notifications off (only your own gifts show)"); }} label="Server gift notifications" />}
            />
          </Group>
          <Group title="Display">
            {lightOk ? <ThemeRow /> : null}
            <GraphicsRow />
          </Group>
          <Group title="Privacy & safety">
            <Row
              icon={<Eye className="h-4.5 w-4.5" />}
              label="Show my online status"
              right={
                <Toggle
                  checked={showOnline ?? true}
                  onChange={(v) => {
                    const was = showOnline;
                    setShowOnlineState(v);
                    setShowOnline(v)
                      .then((p) => { setShowOnlineState(p.showOnline); toast(p.showOnline ? "People can see when you're online" : "Your online status is hidden"); })
                      .catch(() => { setShowOnlineState(was); toast("Couldn't change that. Try again."); });
                  }}
                  label="Show my online status"
                />
              }
            />
            {/* Safe content only: there is no "mature" setting on Panchayat (and photos are checked before they show) */}
            <div className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-cream/[0.07] text-cream/85">
                <Shield className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-cream">Content: Safe Mode</span>
                <span className="block text-[11.5px] text-muted">Hamesha on. Galat photos aur videos dikhne se pehle hi rok di jaati hain.</span>
              </span>
              <span className="rounded-full bg-[#3ddc97]/15 px-2.5 py-1 text-[11px] font-bold text-[#3ddc97]">On</span>
            </div>
          </Group>
          <Group title="About">
            {!native ? <LinkRow href="/download" icon={<Download className="h-4.5 w-4.5" />} label="Get the app on Google Play" /> : null}
            <LinkRow href="/about" icon={<Info className="h-4.5 w-4.5" />} label="About Panchayat" />
            <LinkRow href="/privacy" icon={<Shield className="h-4.5 w-4.5" />} label="Privacy Policy" />
            <LinkRow href="/terms" icon={<FileText className="h-4.5 w-4.5" />} label="Terms of Service" />
            <LinkRow href="/child-safety" icon={<Shield className="h-4.5 w-4.5" />} label="Child Safety Standards" />
          </Group>
          <Group title="Account">
            <Row icon={<LogOut className="h-4.5 w-4.5" />} label="Log out" danger onClick={signOut} />
            {session && native && canDelete ? <Row icon={<Trash2 className="h-4.5 w-4.5" />} label="Delete my account" danger onClick={() => setDeleteOpen(true)} /> : null}
          </Group>
        </div>
      </BottomSheet>
      <DeleteAccountSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </div>
  );
}

/** A titled group of rows in the settings sheet. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 first:mt-1">
      <h3 className="mb-1.5 px-1 text-[11.5px] font-extrabold uppercase tracking-[0.14em] text-gold/70">{title}</h3>
      <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#2c1622]/95 to-[#1b1622]/95 ring-1 ring-gold/15">{children}</div>
    </section>
  );
}

function Row({ icon, label, onClick, right, danger }: { icon: React.ReactNode; label: string; onClick?: () => void; right?: React.ReactNode; danger?: boolean }) {
  const content = (
    <>
      <span className={`grid h-8 w-8 place-items-center rounded-xl ${danger ? "bg-[#3a1418] text-[#ff8a8f]" : "bg-cream/[0.07] text-cream/85"}`}>{icon}</span>
      <span className={`flex-1 text-[14px] font-medium ${danger ? "text-[#ff8a8f]" : "text-cream"}`}>{label}</span>
      {right ?? <ChevronRight className="h-4 w-4 text-muted" aria-hidden />}
    </>
  );
  const cls = "flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left last:border-b-0";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} hover:bg-cream/[0.03]`}>
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}

function LinkRow({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link href={href} className="flex w-full items-center gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-cream/[0.03]">
      <span className="grid h-8 w-8 place-items-center rounded-xl bg-cream/[0.07] text-cream/85">{icon}</span>
      <span className="flex-1 text-[14px] font-medium text-cream">{label}</span>
      <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
    </Link>
  );
}

/** Graphics: Auto (the phone decides), HD, or Smooth (battery saver). Voice quality never changes with this. */
function ThemeRow() {
  const [theme, set] = useTheme();
  const opts: { id: ThemeChoice; label: string; icon: React.ReactNode }[] = [
    { id: "dark", label: "Dark", icon: <Moon className="h-3.5 w-3.5" /> },
    { id: "light", label: "Light", icon: <Sun className="h-3.5 w-3.5" /> },
    { id: "system", label: "System", icon: <Smartphone className="h-3.5 w-3.5" /> },
  ];
  return (
    <div className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-cream/[0.07] text-cream/85">
          {theme === "light" ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium text-cream">Theme</span>
          <span className="block text-[11.5px] text-muted">{theme === "dark" ? "Dark: raat jaisa, aankhon ko aaram" : theme === "light" ? "Light: saaf, safed aur roshan" : "Phone ki setting ke hisaab se"}</span>
        </span>
      </div>
      <div role="radiogroup" aria-label="Theme" className="mt-2.5 grid grid-cols-3 gap-1 rounded-full bg-cream/[0.06] p-1 ring-1 ring-gold/20">
        {opts.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={theme === o.id} onClick={() => set(o.id)} className={`flex h-8 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-bold transition-colors ${theme === o.id ? "bg-gradient-to-b from-[#f6d899] to-[#d9a84f] text-[#2a1a0c]" : "text-cream/70"}`}>
            {o.icon}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function GraphicsRow() {
  const { mode } = useGraphics();
  const opts: { id: GraphicsMode; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "hd", label: "HD" },
    { id: "smooth", label: "Smooth" },
  ];
  return (
    <div className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-cream/[0.07] text-cream/85">
          <Sparkles className="h-4.5 w-4.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium text-cream">Graphics</span>
          <span className="block text-[11.5px] text-muted">{mode === "auto" ? "Phone ke hisaab se, bina lag" : mode === "hd" ? "Har phone par full quality" : "Battery saver: chalti sajawat ruk jaati hai"}</span>
        </span>
      </div>
      <div role="radiogroup" aria-label="Graphics" className="mt-2.5 grid grid-cols-3 gap-1 rounded-full bg-cream/[0.06] p-1 ring-1 ring-gold/20">
        {opts.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={mode === o.id} onClick={() => setGraphicsMode(o.id)} className={`h-8 rounded-full text-[12.5px] font-bold transition-colors ${mode === o.id ? "bg-gradient-to-b from-[#f6d899] to-[#d9a84f] text-[#2a1a0c]" : "text-cream/70"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
