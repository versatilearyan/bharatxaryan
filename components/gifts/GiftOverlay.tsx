"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { GiftArt } from "@/components/art/GiftArt";
import { SvgaAnim, tightMemory, preloadSvga, releaseVideo } from "@/components/effects/SvgaAnim";
import { giftById, giftsOnSale } from "@/lib/app/data";
import { Coin } from "@/components/ui/kit";
import { COMBO_MS, useApp, type GiftCombo, type GiftFx } from "@/lib/app/store";
import { MotionOn } from "@/components/ui/MotionOn";
import { isLite } from "@/lib/app/graphics";
import { usePeople } from "@/lib/app/people";
import { CoupleHearts, COUPLE_HOLD_MS, isCoupleVideo } from "@/components/gifts/CoupleHearts";
import { prefetch } from "@/lib/app/svga-store";

/**
 * Plays the gift animation above everything in the app.
 * Ordinary gifts pop and float with sparkles; legendary gifts take over the
 * screen with golden rays, a burst of particles and a royal banner.
 */
function GiftOverlayInner() {
  const { giftFx: anyFx, clearGiftFx, giftCombo, clearCombo, roomOpen, activeRoomId } = useApp();
  // A gift sent in a voice room plays only while that room is open on screen (not on the tabs, other screens or when the room is minimised)
  const inRoom = roomOpen && !!activeRoomId;
  const giftFx = anyFx && anyFx.room && !inRoom ? null : anyFx;
  useEffect(() => {
    if (anyFx && anyFx.room && !inRoom) clearGiftFx();
  }, [anyFx, inRoom, clearGiftFx]);
  /** The gold coin burst shown when a gift's animation ends. */
  const [burst, setBurst] = useState<GiftFx | null>(null);
  const fxRef = useRef(giftFx);
  fxRef.current = giftFx;
  const finish = useCallback(() => {
    const fx = fxRef.current;
    if (fx && (fx.earned || fx.charm)) setBurst({ ...fx });
    clearGiftFx();
  }, [clearGiftFx]);

  useEffect(() => {
    if (!giftFx) return;
    const g = giftById(giftFx.giftId);
    // Video and SVGA gifts close when they end; this is only a safety net. SVGA gifts
    // time their own download and playback (SvgaGift), so a slow connection can't cut them short.
    const t = window.setTimeout(finish, g.svga ? 120000 : g.video ? 16000 : g.tier === "legendary" ? 3800 : 2400);
    return () => window.clearTimeout(t);
    // A combo updates the gift on screen; that mustn't restart the safety timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftFx?.id, finish]);

  return (
    <>
      <AnimatePresence>
        {giftFx ? (
          giftById(giftFx.giftId).svga ? (
            <SvgaGift key={giftFx.id} fx={giftFx} onDone={finish} />
          ) : giftById(giftFx.giftId).video ? (
            <VideoGift key={giftFx.id} fx={giftFx} onDone={finish} />
          ) : giftById(giftFx.giftId).tier === "legendary" ? (
            <Legendary key={giftFx.id} fx={giftFx} />
          ) : (
            <Ordinary key={giftFx.id} fx={giftFx} />
          )
        ) : null}
      </AnimatePresence>
      <AnimatePresence>{burst && !giftFx ? <CoinBurst key={burst.id} fx={burst} onDone={() => setBurst(null)} /> : null}</AnimatePresence>
      <AnimatePresence>{giftCombo && (inRoom || giftCombo.anywhere) ? <ComboButton key="combo" combo={giftCombo} onExpire={clearCombo} /> : null}</AnimatePresence>
    </>
  );
}

/** "COMBO ×2" over a gift that was sent again with the Combo button. */
function ComboTag({ fx }: { fx: GiftFx }) {
  if ((fx.combo ?? 1) < 2) return null;
  return (
    <motion.p
      key={fx.combo}
      className="pointer-events-none absolute inset-x-0 top-[22%] z-[2] text-center font-display text-[44px] font-extrabold italic leading-none text-gold [text-shadow:0_0_24px_rgb(231_188_114/0.85),0_3px_0_#7a4a12]"
      initial={{ scale: 2.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 18 }}
      aria-live="polite"
    >
      <span className="mr-2 align-middle text-[18px] tracking-[0.2em] text-cream">COMBO</span>×{fx.combo}
    </motion.p>
  );
}

/**
 * The Combo button after you send a gift with coins: tap it to send the same
 * gift again (to the same person, same amount). The ring runs down over
 * COMBO_MS; each tap starts it again. It sits above the gift animation so
 * you can keep tapping while it plays.
 */
function ComboButton({ combo, onExpire }: { combo: GiftCombo; onExpire: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onExpire, COMBO_MS);
    return () => window.clearTimeout(t);
  }, [combo.key, onExpire]);
  const R = 34;
  const C = 2 * Math.PI * R;
  return (
    <motion.div
      className="absolute bottom-[calc(var(--sb)+150px)] right-4 z-[70]"
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0, opacity: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 22 }}
    >
      <motion.button
        type="button"
        whileTap={{ scale: 0.86 }}
        onClick={() => {
          if (!combo.send()) onExpire();
        }}
        className="relative grid h-[84px] w-[84px] place-items-center rounded-full"
        aria-label={`Combo: send ${giftById(combo.giftId).name} again (×${combo.n + 1})`}
      >
        <svg viewBox="0 0 84 84" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="42" cy="42" r={R} fill="none" stroke="rgb(255 255 255 / 0.15)" strokeWidth="5" />
          <motion.circle
            key={combo.key}
            cx="42"
            cy="42"
            r={R}
            fill="none"
            stroke="#f6d899"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={C}
            initial={{ strokeDashoffset: 0 }}
            animate={{ strokeDashoffset: C }}
            transition={{ duration: COMBO_MS / 1000, ease: "linear" }}
          />
        </svg>
        <span className="grid h-[66px] w-[66px] place-items-center rounded-full bg-gradient-to-b from-[#ffcf6b] via-[#f29b38] to-[#e2552f] shadow-[0_6px_24px_rgb(242_155_56/0.6)]">
          <span className="flex flex-col items-center leading-none">
            <GiftArt id={combo.giftId} className="h-7 w-7" />
            <span className="mt-0.5 font-display text-[13px] font-extrabold italic text-white [text-shadow:0_1px_0_#8a3a12]">COMBO</span>
          </span>
        </span>
        <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-[#2a1205] px-2 py-0.5 font-display text-[12px] font-extrabold text-gold ring-1 ring-gold/60">×{combo.n}</span>
      </motion.button>
    </motion.div>
  );
}

/** Gold coins burst out when a gift ends, with what the receiver got. */
function CoinBurst({ fx, onDone }: { fx: GiftFx; onDone: () => void }) {
  // This runs on every gift that earns coins/charm — one of the most common animations in the
  // app — so weaker phones and the native app (data-lite) skip the 22 coin particles too.
  const reduce = useReducedMotion() || (typeof document !== "undefined" && document.documentElement.hasAttribute("data-lite"));
  useEffect(() => {
    const t = window.setTimeout(onDone, 2200);
    return () => window.clearTimeout(t);
  }, [onDone]);
  return (
    <motion.div className="pointer-events-none absolute inset-0 z-[61] overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} role="status">
      {!reduce
        ? Array.from({ length: 22 }).map((_, i) => {
            const a = (i / 22) * Math.PI * 2;
            const d = 110 + (i % 4) * 34;
            return (
              <motion.span
                key={i}
                className="absolute left-1/2 top-[46%]"
                initial={{ x: -12, y: -12, scale: 0.4, opacity: 1, rotate: 0 }}
                animate={{ x: Math.cos(a) * d - 12, y: [Math.sin(a) * d * 0.6 - 12, Math.sin(a) * d - 12 + 260], scale: 1, opacity: [1, 1, 0], rotate: 360 }}
                transition={{ duration: 1.6, delay: (i % 5) * 0.04, ease: "easeOut" }}
              >
                <Coin className="h-6 w-6 drop-shadow-[0_0_8px_rgb(231_188_114/0.9)]" />
              </motion.span>
            );
          })
        : null}
      <motion.div
        className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-gradient-to-b from-[#4a3214]/95 to-[#1a1008]/95 px-5 py-3 text-center ring-1 ring-gold/60 shadow-[0_10px_40px_rgb(0_0_0/0.5)]"
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: [0.4, 1.12, 1], opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <p className="flex items-center justify-center gap-1.5 font-display text-[26px] font-extrabold text-gold">
          <Coin className="h-6 w-6" /> +{(fx.earned ?? 0).toLocaleString("en-IN")}
        </p>
        <p className="mt-0.5 text-[12px] font-semibold text-cream/85">
          {fx.toName} got {(fx.earned ?? 0).toLocaleString("en-IN")} coins · +{(fx.charm ?? 0).toLocaleString("en-IN")} charm
        </p>
      </motion.div>
    </motion.div>
  );
}

function Banner({ fx, legendary }: { fx: GiftFx; legendary?: boolean }) {
  const g = giftById(fx.giftId);
  return (
    <motion.div
      className={`absolute left-3 right-3 top-[calc(var(--st)+64px)] flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 shadow-xl ${
        legendary ? "bg-gradient-to-r from-[#5a1a28] via-[#3a1622] to-[#1a0b11] ring-1 ring-gold/60" : "bg-gradient-to-r from-coral/95 to-pink/80"
      }`}
      initial={{ x: "-110%" }}
      animate={{ x: 0 }}
      exit={{ x: "110%", opacity: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 28 }}
      role="status"
    >
      <span className={`grid h-9 w-9 place-items-center rounded-full ${legendary ? "bg-gold/20" : "bg-white/20"}`}>
        <GiftArt id={fx.giftId} className="h-7 w-7" />
      </span>
      <p className="min-w-0 text-[12.5px] leading-tight text-white">
        {legendary ? <span className="mr-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold">Legendary</span> : null}
        <span className="font-bold">{fx.fromName}</span> sent <span className="font-bold">{fx.toName}</span>
        <br />
        <span className={legendary ? "text-foil font-bold" : "font-semibold text-white/90"}>
          {g.name}
          {fx.count > 1 ? ` ×${fx.count}` : ""}
        </span>
      </p>
    </motion.div>
  );
}

function Ordinary({ fx }: { fx: GiftFx }) {
  // The most common gift animation of all — runs on every ordinary gift sent, so this is where
  // weaker phones and the native app (data-lite) feel gifting lag the most.
  const reduce = useReducedMotion() || (typeof document !== "undefined" && document.documentElement.hasAttribute("data-lite"));
  return (
    <motion.div className="pointer-events-none absolute inset-0 z-[60]" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} aria-hidden={false}>
      <Banner fx={fx} />
      <ComboTag fx={fx} />
      <div className="absolute inset-0 grid place-items-center">
        <motion.div
          className="relative h-36 w-36"
          initial={{ scale: 0.2, opacity: 0, y: 40 }}
          animate={reduce ? { scale: 1, opacity: 1, y: 0 } : { scale: [0.2, 1.2, 1], opacity: 1, y: [40, 0, -20] }}
          exit={{ opacity: 0, y: -80, scale: 0.8 }}
          transition={{ duration: 1.1, ease: "easeOut" }}
        >
          <div className="absolute inset-0 rounded-full bg-pink/30 blur-2xl" />
          <GiftArt id={fx.giftId} className="relative h-full w-full drop-shadow-[0_10px_30px_rgb(255_104_124/0.6)]" />
          {!reduce
            ? Array.from({ length: 10 }).map((_, i) => {
                const a = (i / 10) * Math.PI * 2;
                return (
                  <motion.span
                    key={i}
                    className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full"
                    style={{ background: i % 2 ? "#e7bc72" : "#ff687c" }}
                    initial={{ x: 0, y: 0, opacity: 1 }}
                    animate={{ x: Math.cos(a) * 110, y: Math.sin(a) * 110, opacity: 0, scale: 0.4 }}
                    transition={{ duration: 1, delay: 0.25, ease: "easeOut" }}
                  />
                );
              })
            : null}
        </motion.div>
      </div>
      {fx.count > 1 ? (
        <motion.p className="absolute inset-x-0 top-[62%] text-center font-display text-4xl font-extrabold italic text-gold drop-shadow" initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.4 }}>
          ×{fx.count}
        </motion.p>
      ) : null}
    </motion.div>
  );
}

function Legendary({ fx }: { fx: GiftFx }) {
  // Weaker phones and the native app (data-lite, set in layout.tsx) get the same simplified
  // version as reduced-motion: the rotating rays and 26 separate particle animations are the
  // heaviest thing a gift does, and it's exactly the kind of device gifting lag shows up on.
  const reduce = useReducedMotion() || (typeof document !== "undefined" && document.documentElement.hasAttribute("data-lite"));
  return (
    <motion.div className="pointer-events-none absolute inset-0 z-[60] overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgb(90_26_40/0.85),rgb(10_6_8/0.92)_70%)]" />
      {/* Rotating rays */}
      <motion.div
        className="absolute left-1/2 top-[45%] h-[760px] w-[760px] -translate-x-1/2 -translate-y-1/2 opacity-60"
        style={{ background: "repeating-conic-gradient(from 0deg, rgb(231 188 114 / 0.35) 0deg 6deg, transparent 6deg 18deg)", maskImage: "radial-gradient(circle, black 10%, transparent 60%)" }}
        animate={reduce ? undefined : { rotate: 360 }}
        transition={{ duration: 14, ease: "linear", repeat: Infinity }}
      />
      <Banner fx={fx} legendary />
      <ComboTag fx={fx} />
      <div className="absolute inset-x-0 top-[45%] flex -translate-y-1/2 flex-col items-center">
        <motion.div
          className="relative h-52 w-52"
          initial={{ scale: 0.2, opacity: 0, rotate: -12 }}
          animate={reduce ? { scale: 1, opacity: 1, rotate: 0 } : { scale: [0.2, 1.25, 1], opacity: 1, rotate: [-12, 6, 0] }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        >
          <div className="absolute inset-4 rounded-full bg-gold/40 blur-3xl" />
          <GiftArt id={fx.giftId} className="relative h-full w-full drop-shadow-[0_0_40px_rgb(231_188_114/0.9)]" />
        </motion.div>
        <motion.p
          className="mt-4 font-display text-[28px] font-extrabold text-foil"
          initial={{ opacity: 0, y: 14, letterSpacing: "0.3em" }}
          animate={{ opacity: 1, y: 0, letterSpacing: "0.02em" }}
          transition={{ delay: 0.6, duration: 0.6 }}
        >
          {giftById(fx.giftId).name}
        </motion.p>
        <motion.p className="mt-1 text-[13px] text-cream/80" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
          {fx.fromName} → {fx.toName}
          {fx.count > 1 ? ` ×${fx.count}` : ""}
        </motion.p>
      </div>
      {/* Gold particles */}
      {!reduce
        ? Array.from({ length: 26 }).map((_, i) => {
            const x = (i * 37) % 100;
            return (
              <motion.span
                key={i}
                className="absolute top-0 h-1.5 w-1.5 rounded-full"
                style={{ left: `${x}%`, background: i % 3 ? "#e7bc72" : "#fff1d5", boxShadow: "0 0 8px rgb(231 188 114 / 0.9)" }}
                initial={{ y: -20, opacity: 0 }}
                animate={{ y: 900, opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.6 + (i % 5) * 0.3, delay: (i % 7) * 0.18, ease: "easeIn" }}
              />
            );
          })
        : null}
    </motion.div>
  );
}

/** The sender (left) and the receiver (right) of a gift, with their pictures. */
function useCouple(fx: GiftFx) {
  const person = usePeople();
  return {
    left: { name: fx.fromName, photo: fx.fromId ? person(fx.fromId).photo : undefined },
    right: { name: fx.toName, photo: fx.toId ? person(fx.toId).photo : undefined },
  };
}

/**
 * Video gifts (Princess Flower) play their own full-screen animation inside the app
 * frame. Sound is on when the browser allows it (sending is a tap, so it usually
 * does); otherwise the video plays muted. Tap Skip to close early.
 */
function VideoGift({ fx, onDone }: { fx: GiftFx; onDone: () => void }) {
  const g = giftById(fx.giftId);
  const ref = useRef<HTMLVideoElement>(null);
  const reduce = useReducedMotion();
  const [muted, setMuted] = useState(false);
  // The CP castle video has two empty hearts: both people's pictures are drawn in them
  const [couple, setCouple] = useState(false);
  const couplePeople = useCouple(fx);
  const holdTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  // Gone from the screen: free the video's memory at once (iPhone Safari keeps it otherwise)
  const srcNow = g.video?.src ?? "";
  const srcRef = useRef(srcNow);
  srcRef.current = srcNow;
  useEffect(() => {
    const v = ref.current;
    // A remount of the same element (React development mode) puts the source back
    if (v && !v.getAttribute("src") && srcRef.current) v.src = srcRef.current;
    return () => releaseVideo(v);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (reduce) {
      // Reduced motion: show a still for a moment instead of the animation
      const t = window.setTimeout(onDone, 2500);
      return () => window.clearTimeout(t);
    }
    v.play().catch(() => {
      setMuted(true);
      v.muted = true;
      v.play().catch(onDone);
    });
  }, [reduce, onDone]);

  const { framed, floating, ratio } = g.video!;
  // Framed gifts play in a centred window with soft, blurred edges; the room stays visible around it.
  // Floating gifts fill the width at their own shape, fading out at the top and bottom into the room.
  const mask = framed
    ? "radial-gradient(ellipse 50% 50% at 50% 50%, black 55%, transparent 100%)"
    : floating
      ? "linear-gradient(to bottom, transparent 0, black 14%, black 86%, transparent 100%)"
      : "linear-gradient(to bottom, transparent 0, black 6%, black 92%, transparent 100%)";
  return (
    <motion.div className={`absolute inset-0 z-[60] overflow-hidden ${framed ? "bg-black/35" : floating ? "" : "bg-black"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
      <motion.div
        className={framed ? "absolute left-[12%] top-1/2 aspect-[3/4] w-[76%] -translate-y-1/2" : floating ? "absolute inset-x-0 top-1/2 w-full -translate-y-1/2" : "absolute inset-0"}
        style={floating ? { aspectRatio: ratio ?? "9 / 16" } : undefined}
        initial={framed ? { scale: 0.7, opacity: 0 } : floating ? { scale: 0.92, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 160, damping: 20 }}
      >
        <video
          ref={ref}
          src={g.video!.src}
          poster={g.video!.poster}
          playsInline
          preload="auto"
          muted={muted}
          onLoadedMetadata={(e) => setCouple(isCoupleVideo(e.currentTarget))}
          // The couple's pictures stay a moment longer on the last frame
          onEnded={(e) => {
            if (!isCoupleVideo(e.currentTarget)) return onDone();
            window.clearTimeout(holdTimer.current);
            holdTimer.current = window.setTimeout(onDone, COUPLE_HOLD_MS);
          }}
          className="h-full w-full object-cover"
          style={{ maskImage: mask, WebkitMaskImage: mask }}
          aria-label={`${g.name} gift animation`}
        />
        {couple ? <CoupleHearts video={ref} {...couplePeople} /> : null}
      </motion.div>
      {/* No banner here: the gift news ribbon (GiftBanner) announces big gifts */}
      <ComboTag fx={fx} />
      <button type="button" onClick={onDone} className="absolute right-3 top-[calc(var(--st)+16px)] rounded-full bg-black/45 px-3 py-1 text-[12px] font-bold text-white backdrop-blur">
        Skip
      </button>
    </motion.div>
  );
}

/**
 * SVGA gifts (Storm Guardian) play once across the whole app frame. The file is
 * phone-shaped (1080×2340), so it's drawn to cover the screen and only the
 * edges are trimmed on wider screens. Its sound is a separate file that starts
 * with the first frame; if the browser blocks sound, the animation plays
 * silently. With reduced motion, or if the file can't load, the gift's picture
 * shows for a moment instead.
 */
function SvgaGift({ fx, onDone }: { fx: GiftFx; onDone: () => void }) {
  const g = giftById(fx.giftId);
  const svga = g.svga!;
  const reduce = useReducedMotion();
  const [state, setState] = useState<"loading" | "playing" | "failed">("loading");
  const couplePeople = useCouple(fx);
  const sound = useRef<HTMLAudioElement | null>(null);
  const still = reduce || state === "failed";

  useEffect(() => {
    if (!still) return;
    const t = window.setTimeout(onDone, 2500);
    return () => window.clearTimeout(t);
  }, [still, onDone]);
  // Too slow to download: show the picture instead. Once playing, it ends by itself (safety net 20s).
  useEffect(() => {
    if (state === "failed") return;
    const t = window.setTimeout(() => (state === "loading" ? setState("failed") : onDone()), state === "loading" ? 45000 : 20000);
    return () => window.clearTimeout(t);
  }, [state, onDone]);
  // Stop the sound when the gift closes early (Skip) or ends
  useEffect(
    () => () => {
      sound.current?.pause();
      sound.current = null;
    },
    [],
  );
  const started = () => {
    setState("playing");
    if (!svga.sound) return;
    const a = new Audio(svga.sound);
    sound.current = a;
    a.play().catch(() => undefined);
  };

  return (
    <motion.div className="absolute inset-0 z-[60] overflow-hidden bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
      {still ? (
        <motion.div className="absolute inset-0 grid place-items-center" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={svga.still ?? svga.icon} alt={`${g.name} gift`} className="w-[72%] max-w-[340px] object-contain drop-shadow-[0_0_40px_rgb(110_160_255/0.7)]" />
        </motion.div>
      ) : (
        <>
          <SvgaAnim src={svga.src} loop={1} observe={false} couple={() => couplePeople} onReady={started} onEnd={onDone} onError={() => setState("failed")} className="absolute inset-0 h-full w-full object-cover" />
          {state === "loading" ? <span className="absolute left-1/2 top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-2 border-white/15 border-t-gold" aria-label="Loading gift" /> : null}
        </>
      )}
      {/* No banner here: the gift news ribbon (GiftBanner) announces big gifts */}
      <ComboTag fx={fx} />
      <button type="button" onClick={onDone} className="absolute right-3 top-[calc(var(--st)+16px)] rounded-full bg-black/45 px-3 py-1 text-[12px] font-bold text-white backdrop-blur">
        Skip
      </button>
    </motion.div>
  );
}

/** Stays animated in Smooth graphics too (see MotionOn). */
export function GiftOverlay() {
  return (
    <MotionOn>
      <GiftOverlayInner />
      <GiftWarmup />
    </MotionOn>
  );
}

/**
 * In a room, while the phone is idle: download and parse the big SVGA gifts ahead of time (one by one), so when
 * someone sends one it plays at once instead of stalling. Only on a fast connection (4G / Wi-Fi), never with Data Saver;
 * 8 gifts, 4 on weaker phones.
 */
function GiftWarmup() {
  const { activeRoomId } = useApp();
  useEffect(() => {
    if (!activeRoomId) return;
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (c?.saveData || (c?.effectiveType && c.effectiveType !== "4g")) return;
    let stop = false;
    const list = giftsOnSale()
      .filter((g) => g.svga?.src)
      .sort((a, b) => b.cost - a.cost)
      // These are the biggest, full-screen gifts, kept decoded in memory until sent: light pages (weak phones,
      // the app) keep the top 4; the rest load when sent (from the phone's own copy, so quickly). iPhones keep none:
      // four of them decoded took ~600 MB, and Safari closes the page ("A problem repeatedly occurred")
      .slice(0, tightMemory() ? 0 : isLite() ? 4 : 8)
      .map((g) => g.svga!.src);
    const idle = (f: () => void) => ((window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 400)))(f, { timeout: 3000 });
    // Then every other gift is downloaded onto the phone (download only, nothing decoded, so no memory), smallest
    // first: the next time anyone sends it, it plays at once, even after the app was closed
    let stopFetch = () => undefined as void;
    const rest = giftsOnSale()
      .filter((g) => g.svga?.src)
      .sort((a, b) => a.cost - b.cost)
      .map((g) => g.svga!.src)
      .filter((s) => !list.includes(s));
    const next = (i: number) => {
      if (stop) return;
      if (i >= list.length) {
        stopFetch = prefetch(rest);
        return;
      }
      idle(() => {
        if (stop) return;
        preloadSvga(list[i])
          .catch(() => undefined)
          .finally(() => next(i + 1));
      });
    };
    // let the room itself load first
    const t = window.setTimeout(() => next(0), 4000);
    return () => {
      stop = true;
      stopFetch();
      window.clearTimeout(t);
    };
  }, [activeRoomId]);
  return null;
}
