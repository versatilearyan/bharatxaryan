"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { bubbleFit, type EffectSet, type VipSet } from "@/lib/app/effects";
import { SvgaAnim } from "./SvgaAnim";
import { nameFace } from "@/lib/app/fonts";
import type { NameFont } from "@/lib/app/types";

/**
 * Fits a VIP frame to a spot of `box` px (a seat, a profile picture): every
 * frame is drawn about 1.45× the spot, the avatar is sized to that frame's
 * window, and `drop` is the room to leave below for art that hangs lower
 * (like the VIP 1 ribbon) so it doesn't cover the name.
 */
export function frameFit(set: EffectSet, box: number, kIn = 1.45) {
  // A name frame can say how big it is drawn (set in the admin panel); VIP frames use the usual size
  const k = set.frameSize ?? kIn;
  const w = box * k;
  return {
    avatar: Math.round((box * k) / set.frameScale),
    drop: Math.max(0, Math.round(w * (1 - set.frameY) - box / 2 - box * 0.12)),
    /** How far the frame's art reaches past the box: on each side, and below it. */
    side: Math.max(0, Math.round((w - box) / 2)),
    below: Math.max(0, Math.round(w * (1 - set.frameY) - box / 2)),
  };
}

/**
 * A VIP animated frame around an avatar. `size` is the avatar's size; the
 * frame is drawn bigger around it, with the avatar in the frame's window.
 */
export function VipFrame({ set, size, children, className = "", onError, still }: { set: EffectSet; size: number; children: ReactNode; className?: string; onError?: () => void; still?: boolean }) {
  const w = size * set.frameScale;
  return (
    <span className={`relative grid place-items-center ${className}`} style={{ width: size, height: size }}>
      {children}
      <SvgaAnim src={set.frame} className="pointer-events-none absolute left-1/2 top-1/2 z-[1] max-w-none" style={{ width: w, height: w, transform: `translate(-50%, -${set.frameY * 100}%)` }} onError={onError} still={still} />
      {set.plate ? <NamePlate plate={set.plate} frameWidth={w} frameY={set.frameY} /> : null}
    </span>
  );
}

/** The wearer's account name on a name frame's plate. The text shrinks for long names so it always fits the plate. */
function NamePlate({ plate, frameWidth, frameY }: { plate: NonNullable<EffectSet["plate"]>; frameWidth: number; frameY: number }) {
  const pw = (frameWidth * plate.w) / 100;
  const ph = (frameWidth * plate.h) / 100;
  const name = plate.name.trim() || " ";
  const fs = Math.max(6, Math.min(ph * 0.62, (pw / Math.max(3, name.length)) * 1.7));
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2 z-[2] max-w-none" style={{ width: frameWidth, height: frameWidth, transform: `translate(-50%, -${frameY * 100}%)` }} aria-hidden>
      <span
        className="absolute grid place-items-center overflow-hidden text-center font-display font-black leading-none"
        style={{ ...nameFace(plate.font as NameFont | undefined), left: `${plate.x}%`, top: `${plate.y}%`, width: `${plate.w}%`, height: `${plate.h}%`, color: plate.color, fontSize: fs, WebkitTextStroke: `${Math.max(0.5, fs * 0.08)}px ${plate.stroke}`, paintOrder: "stroke fill", textShadow: `0 ${Math.max(1, fs * 0.06)}px 0 ${plate.stroke}`, whiteSpace: "nowrap" }}
      >
        {name}
      </span>
    </span>
  );
}

/** The VIP chat bubble art stretched behind a box of text. */
export function VipBubbleArt({ set, onError, still }: { set: EffectSet; onError?: () => void; still?: boolean }) {
  return <SvgaAnim src={set.bubble} className="pointer-events-none absolute max-w-none" style={bubbleFit(set.bubbleBox)} onError={onError} still={still} />;
}

/**
 * The entry banner, with a line of text where the art leaves room for it.
 * The text shrinks to fit the bar (down to 60%), so long names still show in full.
 */
export function VipEntryBanner({ set, avatar: avatarIn, fill, children, className = "", style }: { set: EffectSet; avatar?: ReactNode; fill?: { photo?: string; name?: string }; children?: ReactNode; className?: string; style?: CSSProperties }) {
  // In the animation's own slot (the Shop's setting): the picture and name are part of the animation, nothing on top
  // A file without an avatar slot falls back to drawing the picture and name over it
  const [noSlot, setNoSlot] = useState("");
  const inSlot = set.entrySlot !== undefined && Boolean(fill) && noSlot !== set.entry;
  const avatar = set.entryNoAvatar || inSlot ? undefined : avatarIn;
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const b = box.current;
    const r = row.current;
    if (!b || !r) return;
    const fit = () => setScale(Math.max(0.6, Math.min(1, b.clientWidth / Math.max(1, r.scrollWidth))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => ro.disconnect();
  }, [children, avatar]);
  return (
    <div className={`relative @container ${className}`} style={{ aspectRatio: set.entryRatio, ...style }}>
      {/* Not paused off-screen: the banner slides in from outside the room and must already be playing */}
      <SvgaAnim src={set.entry} observe={false} className="absolute inset-0 h-full w-full" fill={inSlot ? { ...fill, slot: set.entrySlot, onMissing: () => setNoSlot(set.entry) } : undefined} />
      {children && !inSlot ? (
        // With an avatar the row starts right after the left ornament, so the bar has no empty start
        <div ref={box} className={`absolute top-1/2 flex -translate-y-1/2 ${avatar ? "justify-start" : "justify-center"}`} style={{ left: avatar ? set.entryAvatarAt : set.entryText[0], right: set.entryText[1] }}>
          <span ref={row} className="flex shrink-0 items-center gap-[2.5cqw]" style={{ transform: `scale(${scale})`, transformOrigin: avatar ? "left center" : "center" }}>
            {avatar ? (
              <span className="grid shrink-0 place-items-center overflow-hidden rounded-full ring-2 ring-[#ffe08a]/80" style={{ width: "12cqw", height: "12cqw" }}>
                {avatar}
              </span>
            ) : null}
            <span className="block whitespace-nowrap font-display font-extrabold text-white [filter:drop-shadow(0_1px_2px_rgb(60_20_0/0.9))]" style={{ fontSize: "clamp(11px, 5cqw, 17px)" }}>
              {children}
            </span>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The VIP badge next to a name, `size` px tall (the art is about 1.5× as wide).
 * Lists (room chat, cards) use the still image so dozens of lines don't each
 * run an animation; `animated` plays the SVGA. A badge with no still copy
 * (an SVGA badge from the server) always plays, and one with only a still copy
 * (a picture badge from the server) always shows the picture.
 */
export function VipBadge({ set, size = 18, animated = false, level, className = "" }: { set: VipSet; size?: number; animated?: boolean; level?: number; className?: string }) {
  // The badge file is a square canvas with the art in a band across the middle (set.badgeBand)
  const [top, bottom] = set.badgeBand;
  const k = size / (bottom - top);
  const canvas = (set.badgeCanvas ?? 320) * k;
  const play = set.badgeStill ? animated && Boolean(set.badge) : Boolean(set.badge);
  // A file that can't be loaded leaves no gap or broken picture next to the name
  const [failed, setFailed] = useState("");
  if ((!set.badge && !set.badgeStill) || failed === (play ? set.badge : set.badgeStill)) return null;
  return (
    <span className={`relative inline-flex shrink-0 items-center align-middle ${className}`} style={{ height: size, width: canvas }} title={level ? `VIP ${level}` : "VIP"} aria-label={level ? `VIP ${level}` : "VIP"} role="img">
      {play ? (
        <SvgaAnim src={set.badge} className="pointer-events-none absolute left-0 max-w-none" style={{ width: canvas, height: canvas, top: -top * k }} onError={() => setFailed(set.badge)} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={set.badgeStill} alt="" width={Math.round(canvas)} height={size} className="object-contain" style={{ width: canvas, height: size }} onError={() => setFailed(set.badgeStill)} />
      )}
    </span>
  );
}

/**
 * An avatar with an optional VIP frame, the same way everywhere (profile page,
 * profile popup). `render(avatarSize)` draws the avatar itself (picture or the
 * cartoon avatar, unchanged); with a frame it's drawn at the size of the frame's
 * window, centred, and the box keeps `size` so nothing around it moves. A frame
 * file that can't be played falls back to the plain avatar. `framedStyle` gets
 * the space the frame's art needs below the box (see frameFit).
 */
export function VipAvatar({ frame, size, render, className = "", framedStyle }: { frame?: EffectSet; size: number; render: (avatarSize: number, framed: boolean) => ReactNode; className?: string; framedStyle?: (drop: number, fit: ReturnType<typeof frameFit>) => CSSProperties }) {
  const [broken, setBroken] = useState("");
  const f = frame && frame.frame && frame.frame !== broken ? frame : undefined;
  if (!f) return <>{render(size, false)}</>;
  const fit = frameFit(f, size);
  return (
    <span className={`relative grid shrink-0 place-items-center ${className}`} style={{ width: size, height: size, ...framedStyle?.(fit.drop, fit) }}>
      <VipFrame set={f} size={fit.avatar} onError={() => setBroken(f.frame)}>
        {render(fit.avatar, true)}
      </VipFrame>
    </span>
  );
}
