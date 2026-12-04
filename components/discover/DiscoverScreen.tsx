"use client";

/**
 * Discover: four tabs.
 *  - Notice: only the notices written from the Sarpanch account (Read more / Show less on long ones)
 *  - Billboard: everyone who topped up today, Times Square style (BillboardFeed)
 *  - Moments: the Moments feed (a red dot while something new was posted since you last looked)
 *  - Parivar: the Parivar list and rankings
 */
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { lazyScreen } from "@/lib/app/lazyScreen";
import { momentsApi } from "@/lib/api/social";
import { readToken } from "@/lib/auth/token";
import { MomentsScreen } from "@/components/social/MomentsScreen";
import { NoticeFeed } from "./NoticeFeed";
import { BillboardFeed } from "./BillboardFeed";

const ParivarTab = lazyScreen(() => import("@/components/parivar/ParivarServer").then((m) => function ParivarTabInner() {
  return <m.ParivarListScreen embedded />;
}));

type DTab = "notice" | "billboard" | "moments" | "parivar";
const TAB_KEY = "panchayat.discover.tab";
const MOMENTS_SEEN_KEY = "panchayat-moments-seen";

/** A red dot on Moments while someone posted after you last opened it. */
function useMomentsDot(): [boolean, () => void] {
  const [dot, setDot] = useState(false);
  useEffect(() => {
    if (!readToken()) return;
    let live = true;
    momentsApi
      .feed("all", { limit: 1 })
      .then(({ items }) => {
        const m = items[0];
        if (!live || !m) return;
        let seen = 0;
        try {
          seen = Number(window.localStorage.getItem(MOMENTS_SEEN_KEY) ?? 0);
        } catch {
          /* private mode */
        }
        setDot(m.at > seen);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const seen = () => {
    try {
      window.localStorage.setItem(MOMENTS_SEEN_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
    setDot(false);
  };
  return [dot, seen];
}

const TABS: { key: DTab; label: string }[] = [
  { key: "notice", label: "Notice" },
  { key: "billboard", label: "Billboard" },
  { key: "moments", label: "Moments" },
  { key: "parivar", label: "Parivar" },
];

export function DiscoverScreen() {
  const [tab, setTabState] = useState<DTab>("notice");
  const [momentsDot, momentsSeen] = useMomentsDot();
  useEffect(() => {
    try {
      const t = window.sessionStorage.getItem(TAB_KEY);
      if (t === "moments" || t === "parivar" || t === "billboard") setTabState(t);
    } catch {
      /* private mode */
    }
  }, []);
  useEffect(() => {
    if (tab === "moments") momentsSeen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const pick = (t: DTab) => {
    setTabState(t);
    try {
      window.sessionStorage.setItem(TAB_KEY, t);
    } catch {
      /* private mode */
    }
  };

  return (
    <div className="aurora flex h-full flex-col">
      <header className="lt-head pt-safe relative z-20 shrink-0 bg-gradient-to-b from-[#0a0712]/80 to-[#0a0712]/40 backdrop-blur-xl">
        <div className="flex h-14 items-center px-4">
          <h1 className="bg-gradient-to-r from-[#fff1c9] via-gold to-[#ffb37a] in-data-[theme=light]:from-[#0b0b0c] in-data-[theme=light]:via-[#0b0b0c] in-data-[theme=light]:to-[#b3832c] bg-clip-text font-display text-[26px] font-extrabold text-transparent">Discover</h1>
        </div>
        <div role="tablist" aria-label="Discover" className="flex gap-5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => pick(t.key)} className={`relative shrink-0 pb-2 font-display text-[16px] font-extrabold transition-colors ${on ? "text-cream" : "text-cream/45"}`}>
                {t.label}
                {t.key === "moments" && momentsDot ? <span className="absolute -right-2.5 top-1 h-2 w-2 rounded-full bg-coral" aria-label="new" /> : null}
                {on ? <motion.span layoutId="discover-tab" className="absolute inset-x-1 bottom-0 h-[3px] rounded-full bg-gradient-to-r from-[#f6d899] to-coral" transition={{ type: "spring", stiffness: 500, damping: 36 }} /> : null}
              </button>
            );
          })}
        </div>
      </header>

      {tab === "moments" ? (
        <div className="min-h-0 flex-1">
          <MomentsScreen embedded />
        </div>
      ) : tab === "billboard" ? (
        <div className="app-scroll min-h-0 flex-1 pb-[calc(100px+var(--mini,0px)+var(--sb))]">
          <BillboardFeed />
        </div>
      ) : tab === "parivar" ? (
        <div className="min-h-0 flex-1">
          <ParivarTab />
        </div>
      ) : (
        <div className="app-scroll min-h-0 flex-1 pb-[calc(100px+var(--mini,0px)+var(--sb))]">
          <NoticeFeed />
        </div>
      )}
    </div>
  );
}
