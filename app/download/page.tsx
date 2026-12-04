import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Download, Gamepad2, Gift, Globe, MessageCircle, Mic, ShieldCheck, Sparkles, Star, Trophy, Users } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { BackButton } from "@/components/system/BackButton";
import { GooglePlayBadge } from "@/components/sections/GooglePlayBadge";
import { apkInfo } from "@/lib/apk";
import { PLAY_STORE_URL } from "@/lib/playStore";

export const metadata: Metadata = {
  title: "Get Panchayat on Google Play",
  description: "Voice rooms, games, chat and gifts with your people. Download Panchayat free from Google Play.",
};
export const dynamic = "force-dynamic";

const FEATURES = [
  { icon: Mic, title: "Voice rooms", text: "Baithak lagao, mic pe aao, dil se baat karo." },
  { icon: Gamepad2, title: "Games", text: "Ludo, Spy in the Village, Gaddaar aur bahut kuch." },
  { icon: MessageCircle, title: "Chat", text: "Doston se private chat, photos aur voice." },
  { icon: Gift, title: "Gifts & effects", text: "Animated gifts, frames, entries aur bubbles." },
  { icon: Users, title: "Parivar", text: "Apna parivar banao, chests kholo, saath badho." },
  { icon: Trophy, title: "Rankings", text: "Top par aao, rewards jeeto, sabko dikhao." },
];

const STEPS = [
  "Tap “Download APK” below.",
  "Open the file from your notifications or the Downloads folder.",
  "If Android asks, allow “Install unknown apps” for your browser, then tap Install.",
  "Open Panchayat and sign in. Your account, wallet and rooms are the same everywhere.",
];

export default async function DownloadPage() {
  const info = await apkInfo();
  const mb = info ? Math.max(1, Math.round(info.size / 1048576)) : 0;
  return (
    <main className="relative min-h-screen overflow-hidden bg-ink">
      {/* Background: soft gold and rose light, drawn once (no moving or blurred layers) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_50%_0%,rgb(231_188_114/0.22),transparent_70%),radial-gradient(45%_35%_at_100%_35%,rgb(190_60_120/0.18),transparent_70%),radial-gradient(45%_35%_at_0%_60%,rgb(120_60_200/0.16),transparent_70%)]" />

      <div className="relative mx-auto flex max-w-3xl flex-col px-5 pb-16 pt-6 sm:px-8 sm:pt-10">
        <div className="flex items-center justify-between gap-3">
          <BackButton />
          <Link href="/about" aria-label="Panchayat home" className="w-fit rounded-lg">
            <Logo size="2rem" />
          </Link>
        </div>

        {/* Hero */}
        <section className="mt-10 flex flex-col items-center text-center sm:mt-16">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gold/12 px-3.5 py-1.5 text-[12px] font-extrabold uppercase tracking-[0.18em] text-gold ring-1 ring-gold/35">
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> Now on Google Play
          </span>
          <div className="mt-6 grid h-24 w-36 place-items-center rounded-[28px] bg-gradient-to-b from-[#3d1424] to-[#140a10] shadow-[0_18px_50px_-12px_rgb(231_188_114/0.55)] ring-2 ring-gold/50">
            <Logo size="1.6rem" />
          </div>
          <h1 className="mt-7 font-display text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-cream sm:text-6xl">
            Apni Panchayat,
            <br />
            <span className="bg-gradient-to-b from-[#fff6cf] via-[#f6d899] to-[#c9954a] bg-clip-text text-transparent">ab aapke phone par</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">Voice rooms, games, chat aur gifts — apne logon ke saath. Free download, wahi account jo website par hai.</p>

          <div className="mt-8">
            <GooglePlayBadge height={76} />
          </div>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="inline-flex items-center gap-1">
              <Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden /> Free
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-gold" aria-hidden /> Safe, from Google Play
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-gold" aria-hidden /> Same account everywhere
            </span>
          </p>
        </section>

        {/* What's inside */}
        <section className="mt-14 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-3xl bg-surface/80 p-4 ring-1 ring-line">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-b from-gold/25 to-gold/5 text-gold ring-1 ring-gold/30">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <p className="mt-3 font-display text-[16px] font-bold text-cream">{title}</p>
              <p className="mt-1 text-[13px] leading-snug text-muted">{text}</p>
            </div>
          ))}
        </section>

        {/* Big call to action */}
        <section className="mt-10 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#4a1830] via-[#2a1020] to-[#160b12] p-6 text-center ring-1 ring-gold/40 sm:p-8">
          <p className="font-display text-2xl font-extrabold text-cream sm:text-3xl">Baithak shuru ho chuki hai.</p>
          <p className="mt-2 text-muted">Download karo, room join karo, aur sabse milo.</p>
          <a
            href={PLAY_STORE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mx-auto mt-6 flex h-14 w-full max-w-sm items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[17px] font-extrabold text-[#2a1a0c] shadow-[0_12px_30px_-10px_rgb(231_188_114/0.7)] transition hover:brightness-105 active:scale-[0.98]"
            data-testid="play-cta"
          >
            <Download className="h-5 w-5" aria-hidden /> Install from Google Play
          </a>
        </section>

        {/* Other ways: the APK file, and the browser */}
        <section className="mt-10 space-y-3">
          <details className="group rounded-3xl bg-surface/80 ring-1 ring-line">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/5 text-cream ring-1 ring-line">
                <Download className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-cream">Google Play nahi hai? Download the APK</span>
                <span className="block text-[12.5px] text-muted">{info ? `${mb} MB · updated ${info.updated.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}` : "Being uploaded, check back soon"}</span>
              </span>
              <ChevronDown className="h-5 w-5 text-muted transition group-open:rotate-180" aria-hidden />
            </summary>
            <div className="px-4 pb-5">
              {info ? (
                <a href="/download/apk" className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white/10 font-bold text-cream ring-1 ring-line" data-testid="download-apk">
                  <Download className="h-4.5 w-4.5" aria-hidden /> Download APK
                </a>
              ) : null}
              <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-muted">
                {STEPS.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          </details>

          <Link href="/" className="flex items-center gap-3 rounded-3xl bg-surface/80 p-4 ring-1 ring-line">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/5 text-cream ring-1 ring-line">
              <Globe className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-cream">iPhone ya computer? Open the web app</span>
              <span className="block text-[12.5px] text-muted">Seedha browser me chalao, kuch install nahi karna.</span>
            </span>
          </Link>
        </section>

        <p className="mt-10 flex items-start gap-2 text-[12.5px] leading-relaxed text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          The app only ever opens panchayat.world. Your account, coins and rooms are the same in the app and on the website.
        </p>
      </div>
    </main>
  );
}
