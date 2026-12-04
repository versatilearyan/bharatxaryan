"use client";

/**
 * Art for Spy in the Village, all drawn here (no outside pictures): the evening chaupal backdrop, the mascot
 * Jasoos Chacha (flat cap, round shades, big moustache, checked gamchha, magnifier), the hanging wooden sign,
 * and the tomato / marigold that players throw.
 */
import { useId } from "react";

/** The village square at dusk: deep blue sky, moon, hills, a banyan tree, a hut and glowing lanterns. */
export function ChaupalBackdrop({ dim = 0 }: { dim?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`sky${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0d2a6b" />
            <stop offset="0.45" stopColor="#1d4aa8" />
            <stop offset="0.75" stopColor="#3b6fd0" />
            <stop offset="1" stopColor="#1a3f8f" />
          </linearGradient>
          <radialGradient id={`glow${id}`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#ffd77a" stopOpacity="0.85" />
            <stop offset="1" stopColor="#ffd77a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`moon${id}`} cx="0.4" cy="0.4" r="0.6">
            <stop offset="0" stopColor="#fffbe8" />
            <stop offset="1" stopColor="#f3d98f" />
          </radialGradient>
          <linearGradient id={`ground${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#173a7a" />
            <stop offset="1" stopColor="#0c2152" />
          </linearGradient>
        </defs>
        <rect width="400" height="800" fill={`url(#sky${id})`} />
        {/* stars */}
        {[
          [30, 60], [90, 30], [150, 80], [220, 40], [280, 70], [350, 30], [370, 110], [60, 140], [190, 130], [320, 160], [120, 190], [250, 200],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.6 : 1} fill="#fff" opacity={0.55 + (i % 4) * 0.1}>
            <animate attributeName="opacity" values="0.3;1;0.3" dur={`${2.5 + (i % 5) * 0.7}s`} repeatCount="indefinite" />
          </circle>
        ))}
        {/* moon */}
        <circle cx="318" cy="120" r="46" fill={`url(#glow${id})`} opacity="0.35" />
        <circle cx="318" cy="120" r="24" fill={`url(#moon${id})`} />
        <circle cx="309" cy="112" r="4" fill="#e9cf86" opacity="0.6" />
        <circle cx="326" cy="128" r="3" fill="#e9cf86" opacity="0.5" />
        {/* far hills */}
        <path d="M0 470 Q60 410 120 450 T240 430 T400 445 L400 800 L0 800Z" fill="#244f9e" opacity="0.8" />
        <path d="M0 520 Q80 470 160 505 T320 490 T400 500 L400 800 L0 800Z" fill="#1c4590" />
        {/* hut on the right */}
        <g transform="translate(300 470)">
          <rect x="0" y="40" width="80" height="50" fill="#163a7c" />
          <path d="M-10 44 L40 6 L90 44Z" fill="#0f2d66" />
          <rect x="30" y="58" width="20" height="32" fill="#ffcc66" opacity="0.85">
            <animate attributeName="opacity" values="0.7;0.95;0.7" dur="3s" repeatCount="indefinite" />
          </rect>
        </g>
        {/* banyan tree on the left */}
        <g transform="translate(-30 300)">
          <path d="M90 300 C88 230 80 190 96 150 L120 150 C128 200 122 240 126 300Z" fill="#0c2557" />
          <ellipse cx="110" cy="120" rx="140" ry="80" fill="#12306c" />
          <ellipse cx="60" cy="140" rx="80" ry="55" fill="#0f2a62" />
          <ellipse cx="170" cy="135" rx="90" ry="55" fill="#143573" />
          {[40, 70, 150, 185, 210].map((x, i) => (
            <path key={i} d={`M${x} 160 Q${x + 4} ${210 + i * 8} ${x - 2} ${250 + i * 6}`} stroke="#0c2557" strokeWidth="3" fill="none" />
          ))}
        </g>
        {/* ground */}
        <path d="M0 600 Q200 570 400 600 L400 800 L0 800Z" fill={`url(#ground${id})`} />
        {/* lanterns */}
        {[
          [70, 470],
          [255, 520],
        ].map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle r="34" fill={`url(#glow${id})`} opacity="0.55">
              <animate attributeName="r" values="30;36;30" dur={`${2.2 + i}s`} repeatCount="indefinite" />
            </circle>
            <line x1="0" y1="-26" x2="0" y2="-12" stroke="#0c2557" strokeWidth="2" />
            <rect x="-7" y="-12" width="14" height="18" rx="3" fill="#ffcf6b" stroke="#7a4a14" strokeWidth="2" />
          </g>
        ))}
        {/* a charpai in front of the hut */}
        <g transform="translate(250 600)" opacity="0.8">
          <rect x="0" y="0" width="90" height="12" rx="2" fill="#0e2860" />
          <rect x="4" y="12" width="5" height="16" fill="#0e2860" />
          <rect x="81" y="12" width="5" height="16" fill="#0e2860" />
        </g>
      </svg>
      {dim > 0 ? <div className="absolute inset-0 bg-[#06102a]" style={{ opacity: dim }} /> : null}
    </div>
  );
}

/** Jasoos Chacha, the game's detective. pose: magnifier (looking), question (a card with "?"), wave, peek (head and hands only). */
export function JasoosChacha({ pose = "magnifier", className = "", size = 120 }: { pose?: "magnifier" | "question" | "wave" | "peek"; className?: string; size?: number }) {
  const id = useId().replace(/:/g, "");
  const peek = pose === "peek";
  return (
    <svg viewBox={peek ? "0 0 200 150" : "0 0 200 220"} width={size} height={peek ? (size * 150) / 200 : (size * 220) / 200} className={className} aria-label="Jasoos Chacha" role="img">
      <defs>
        <linearGradient id={`coat${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a5a2b" />
          <stop offset="1" stopColor="#5b3816" />
        </linearGradient>
        <linearGradient id={`cap${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a3a2c" />
          <stop offset="1" stopColor="#2a1f16" />
        </linearGradient>
        <pattern id={`check${id}`} width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="#d8352a" />
          <rect width="5" height="5" fill="#f4efe2" />
          <rect x="5" y="5" width="5" height="5" fill="#f4efe2" />
        </pattern>
      </defs>
      {!peek ? (
        <>
          {/* body: coat */}
          <path d="M48 220 C46 170 60 140 100 136 C140 140 154 170 152 220Z" fill={`url(#coat${id})`} stroke="#3b2410" strokeWidth="3" />
          <path d="M100 140 L92 220 M100 140 L108 220" stroke="#3b2410" strokeWidth="2" opacity="0.5" />
          <circle cx="100" cy="176" r="3" fill="#e8c26a" />
          <circle cx="100" cy="196" r="3" fill="#e8c26a" />
        </>
      ) : null}
      {/* gamchha round the neck */}
      <path d={peek ? "M62 128 Q100 150 138 128 L134 144 Q100 160 66 144Z" : "M62 138 Q100 160 138 138 L134 154 Q100 170 66 154Z"} fill={`url(#check${id})`} stroke="#8e1d16" strokeWidth="2" />
      {!peek ? <path d="M124 150 L136 186 L120 184Z" fill={`url(#check${id})`} stroke="#8e1d16" strokeWidth="2" /> : null}
      {/* head */}
      <g transform={peek ? "translate(0 -10)" : ""}>
        <ellipse cx="100" cy="92" rx="44" ry="46" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
        <ellipse cx="57" cy="96" rx="7" ry="10" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
        <ellipse cx="143" cy="96" rx="7" ry="10" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
        {/* flat cap */}
        <path d="M54 76 C56 40 144 36 148 74 C130 66 72 66 54 76Z" fill={`url(#cap${id})`} stroke="#1a120c" strokeWidth="3" />
        <path d="M60 74 C80 64 150 66 160 80 C140 84 90 82 60 78Z" fill="#3a2d22" stroke="#1a120c" strokeWidth="3" />
        <circle cx="101" cy="44" r="4" fill="#1a120c" />
        {/* round shades */}
        <circle cx="82" cy="94" r="13" fill="#141a2e" stroke="#1a120c" strokeWidth="3" />
        <circle cx="118" cy="94" r="13" fill="#141a2e" stroke="#1a120c" strokeWidth="3" />
        <path d="M95 93 L105 93" stroke="#1a120c" strokeWidth="3" />
        <path d="M75 88 L80 86" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
        <path d="M111 88 L116 86" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
        {/* nose and the big moustache */}
        <path d="M100 100 Q106 110 100 114" stroke="#8a4f22" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M100 118 C90 112 72 114 64 124 C74 122 80 128 90 126 C96 125 99 122 100 120 C101 122 104 125 110 126 C120 128 126 122 136 124 C128 114 110 112 100 118Z" fill="#1d140e" />
        <path d="M90 132 Q100 137 110 132" stroke="#7a3b1a" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      {/* hands and props */}
      {pose === "magnifier" || pose === "peek" ? (
        <g transform={peek ? "translate(18 -40)" : ""}>
          <line x1="150" y1="178" x2="168" y2="200" stroke="#5b3816" strokeWidth="8" strokeLinecap="round" />
          <circle cx="140" cy="166" r="18" fill="#bfe6ff" fillOpacity="0.55" stroke="#c9952e" strokeWidth="6" />
          <path d="M132 158 Q138 154 144 156" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="160" cy="190" r="9" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
        </g>
      ) : null}
      {pose === "question" ? (
        <g>
          <rect x="70" y="150" width="60" height="62" rx="6" fill="#fffdf4" stroke="#3b2410" strokeWidth="3" transform="rotate(-6 100 180)" />
          <text x="100" y="196" textAnchor="middle" fontSize="44" fontWeight="900" fill="#1d4aa8" transform="rotate(-6 100 180)">
            ?
          </text>
          <circle cx="70" cy="190" r="9" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
          <circle cx="130" cy="184" r="9" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
        </g>
      ) : null}
      {pose === "wave" ? (
        <g>
          <path d="M150 170 Q172 150 168 124" stroke={`url(#coat${id})`} strokeWidth="16" strokeLinecap="round" fill="none" />
          <circle cx="168" cy="118" r="10" fill="#e7a46a" stroke="#8a4f22" strokeWidth="3" />
        </g>
      ) : null}
    </svg>
  );
}

/** "Spy in the Village" on a wooden board hanging by two ropes. */
export function SpyLogo({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 320 170" className={className} role="img" aria-label="Spy in the Village">
      <defs>
        <linearGradient id={`wood${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b9773a" />
          <stop offset="0.5" stopColor="#9a5f2a" />
          <stop offset="1" stopColor="#7a4619" />
        </linearGradient>
        <linearGradient id={`spy${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd24a" />
          <stop offset="1" stopColor="#ff7a1a" />
        </linearGradient>
      </defs>
      <line x1="70" y1="0" x2="80" y2="34" stroke="#3b2410" strokeWidth="4" />
      <line x1="250" y1="0" x2="240" y2="34" stroke="#3b2410" strokeWidth="4" />
      <rect x="20" y="30" width="280" height="130" rx="18" fill="#3b2410" />
      <rect x="26" y="34" width="268" height="120" rx="14" fill={`url(#wood${id})`} />
      {[60, 92, 124].map((y) => (
        <path key={y} d={`M34 ${y} Q160 ${y - 6} 286 ${y}`} stroke="#6b3d14" strokeWidth="2" opacity="0.45" fill="none" />
      ))}
      <circle cx="80" cy="40" r="5" fill="#d9b27a" stroke="#3b2410" strokeWidth="2" />
      <circle cx="240" cy="40" r="5" fill="#d9b27a" stroke="#3b2410" strokeWidth="2" />
      <text x="160" y="110" textAnchor="middle" fontSize="70" fontWeight="900" fill={`url(#spy${id})`} stroke="#5a2a06" strokeWidth="5" paintOrder="stroke" fontFamily="'Baloo 2', 'Arial Black', system-ui, sans-serif" letterSpacing="4">
        SPY
      </text>
      <text x="160" y="142" textAnchor="middle" fontSize="20" fontWeight="900" fill="#fff4d6" stroke="#5a2a06" strokeWidth="4" paintOrder="stroke" fontFamily="'Baloo 2', 'Arial Black', system-ui, sans-serif" letterSpacing="2">
        IN THE VILLAGE
      </text>
    </svg>
  );
}

export function Tomato({ size = 36, splat = false }: { size?: number; splat?: boolean }) {
  if (splat) {
    return (
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
        <path d="M50 18 C62 30 80 14 82 34 C98 40 86 56 92 66 C84 80 70 72 62 88 C50 80 40 94 32 80 C14 82 20 64 10 56 C16 44 6 30 22 28 C26 12 42 24 50 18Z" fill="#e8312a" />
        <circle cx="50" cy="52" r="16" fill="#ff5a3d" />
        {[
          [18, 14], [86, 20], [8, 84], [90, 88], [54, 6],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={3 + (i % 3)} fill="#e8312a" />
        ))}
        <circle cx="44" cy="46" r="3" fill="#ffd2c4" />
        <circle cx="58" cy="58" r="2.5" fill="#ffd2c4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <circle cx="50" cy="56" r="36" fill="#e8312a" stroke="#8e1712" strokeWidth="4" />
      <ellipse cx="38" cy="44" rx="9" ry="6" fill="#ff8a78" opacity="0.8" />
      <path d="M50 22 L40 14 M50 22 L60 13 M50 22 L50 10 M50 22 L36 24 M50 22 L64 24" stroke="#2f8f2f" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function Marigold({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      {Array.from({ length: 12 }).map((_, i) => (
        <ellipse key={i} cx="50" cy="26" rx="10" ry="18" fill={i % 2 ? "#ffb21e" : "#ff8c00"} stroke="#c25e00" strokeWidth="2" transform={`rotate(${i * 30} 50 50)`} />
      ))}
      {Array.from({ length: 8 }).map((_, i) => (
        <ellipse key={`in${i}`} cx="50" cy="36" rx="7" ry="12" fill="#ffc83d" transform={`rotate(${i * 45 + 20} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="10" fill="#e07800" />
    </svg>
  );
}

/** The small game tile (drawn inside the 120x120 tile picture): night sky, the detective's cap, shades and magnifier. */
export function SpyTileArt() {
  return (
    <>
      <defs>
        <linearGradient id="spyTileSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d2a6b" />
          <stop offset="1" stopColor="#3b6fd0" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" fill="url(#spyTileSky)" />
      <circle cx="96" cy="22" r="9" fill="#fff3c4" />
      <path d="M0 92 Q30 76 60 88 T120 84 L120 120 L0 120Z" fill="#173a7a" />
      <ellipse cx="60" cy="66" rx="26" ry="27" fill="#e7a46a" stroke="#1a120c" strokeWidth="2.5" />
      <path d="M33 56 C34 34 86 32 88 54 C76 49 46 49 33 56Z" fill="#3a2d22" stroke="#1a120c" strokeWidth="2.5" />
      <path d="M36 55 C50 48 92 50 98 58 C84 61 54 60 36 58Z" fill="#2a1f16" stroke="#1a120c" strokeWidth="2.5" />
      <circle cx="50" cy="66" r="7.5" fill="#141a2e" />
      <circle cx="70" cy="66" r="7.5" fill="#141a2e" />
      <path d="M57 66 L63 66" stroke="#141a2e" strokeWidth="2.5" />
      <path d="M60 78 C54 74 44 75 39 81 C45 80 49 83 54 82 C58 81 59 80 60 79 C61 80 62 81 66 82 C71 83 75 80 81 81 C76 75 66 74 60 78Z" fill="#1d140e" />
      <circle cx="92" cy="92" r="12" fill="#bfe6ff" fillOpacity="0.6" stroke="#c9952e" strokeWidth="4" />
      <line x1="100" y1="101" x2="110" y2="112" stroke="#5b3816" strokeWidth="5" strokeLinecap="round" />
      <text x="18" y="34" fontSize="22" fontWeight="900" fill="#ffd24a" stroke="#5a2a06" strokeWidth="1.5">?</text>
    </>
  );
}

/** The wide hero card on the games screen. */
export function SpyHeroArt() {
  return (
    <span className="absolute inset-0 block overflow-hidden">
      <ChaupalBackdrop />
      <span className="absolute -bottom-2 right-3 block">
        <JasoosChacha pose="magnifier" size={128} />
      </span>
      <span className="absolute left-3 top-3 block w-[52%] max-w-[230px]">
        <SpyLogo className="w-full drop-shadow-[0_6px_12px_rgba(0,0,0,0.5)]" />
      </span>
    </span>
  );
}
