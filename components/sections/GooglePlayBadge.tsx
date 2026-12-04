import { PLAY_STORE_URL } from "@/lib/playStore";

/**
 * Google's official "Get it on Google Play" badge (artwork unchanged, as Google's brand rules ask), linking to the
 * app's Play Store page. Server-rendered, no script needed.
 */
export function GooglePlayBadge({ className = "", height = 64 }: { className?: string; height?: number }) {
  return (
    <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" aria-label="Get it on Google Play" className={`inline-block rounded-xl transition hover:scale-[1.03] active:scale-95 ${className}`} data-testid="google-play">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/badges/google-play.png" alt="Get it on Google Play" style={{ height, width: "auto" }} />
    </a>
  );
}
