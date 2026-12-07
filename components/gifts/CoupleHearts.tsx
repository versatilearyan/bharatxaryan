"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";

type CouplePerson = { name: string; photo?: string };

// The CP castle video (cp-castle-gift.mp4): its shape and length, and where its two hearts are (in % of the video)
const WIDTH = 750;
const HEIGHT = 1004;
const SECONDS = 4.03;
const HEARTS = [
  { left: "26.4%", top: "15.1%" },
  { left: "54.9%", top: "15.1%" },
];
const HEART_SIZE = { width: "18.3%", height: "12.6%" };
/** Seconds into the video when the hearts open, and how long the pictures take to fade in. */
const SHOW_AT = 2.5;
const FADE = 0.25;
/** The last frame stays this long, so the pictures can be seen. */
export const COUPLE_HOLD_MS = 1800;

/** Uploaded files get new names, so the CP castle video is known by its exact shape and length. */
export function isCoupleVideo(v: HTMLVideoElement) {
  return v.videoHeight > 0 && Math.abs(v.videoWidth / v.videoHeight - WIDTH / HEIGHT) < 0.002 && Math.abs(v.duration - SECONDS) < 0.12;
}

/** Both people's pictures inside the hearts of the CP castle video, following its time and its size on screen. */
export function CoupleHearts({ video, left, right }: { video: RefObject<HTMLVideoElement | null>; left: CouplePerson; right: CouplePerson }) {
  const clip = `cp${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = video.current;
      const b = box.current;
      if (v && b) {
        // The video covers its window (object-cover), so it can be bigger than the window: match it
        const k = Math.max(v.clientWidth / WIDTH, v.clientHeight / HEIGHT);
        b.style.width = `${WIDTH * k}px`;
        b.style.height = `${HEIGHT * k}px`;
        b.style.fontSize = `${52 * k}px`;
        b.style.opacity = String(Math.min(1, Math.max(0, (v.currentTime - SHOW_AT) / FADE)));
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [video]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg width="0" height="0" className="absolute" aria-hidden>
        <clipPath id={clip} clipPathUnits="objectBoundingBox">
          <path d="M.5,1 C.3,.93 0,.72 0,.42 C0,.15 .2,.02 .5,.04 C.8,.02 1,.15 1,.42 C1,.72 .7,.93 .5,1Z" />
        </clipPath>
      </svg>
      <div ref={box} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ opacity: 0 }}>
        {[left, right].map((p, i) => (
          <div key={i} className="absolute" style={{ ...HEARTS[i], ...HEART_SIZE, clipPath: `url(#${clip})` }}>
            <Picture key={p.photo} person={p} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The person's picture, or the first letter of their name when there's none. */
function Picture({ person }: { person: CouplePerson }) {
  const [failed, setFailed] = useState(false);
  if (person.photo && !failed)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.photo} alt={person.name} onError={() => setFailed(true)} className="block h-full w-full object-cover" />;
  return <div className="grid h-full w-full place-items-center bg-[#b76adf] font-extrabold text-white">{(person.name.trim()[0] ?? "?").toUpperCase()}</div>;
}
