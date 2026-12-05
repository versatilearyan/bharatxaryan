/**
 * Daily login rewards: a 7-day calendar set in the admin panel.
 * - GET  /api/v1/daily-login        this week, today's day, claimed / missed days
 * - POST /api/v1/daily-login/claim  claim today's reward
 */
import { api } from "./client";

/** An item that comes with a reward or a coin pack (as the server describes it). */
export type RewardItem = {
  type: "PRODUCT" | "GIFT" | "VIP";
  name?: string;
  kind?: string;
  quantity?: number;
  days?: number | null;
  image?: string | null;
  animation?: string | null;
  animationFormat?: string | null;
};

export type DailyLoginDay = { day: number; coins: number; items: RewardItem[]; state: "CLAIMED" | "MISSED" | "TODAY" | "UPCOMING" };

export type DailyLoginState = {
  enabled: boolean;
  today?: number;
  claimedToday?: boolean;
  days?: DailyLoginDay[];
  nextDayAt?: number;
  claimed?: { day: number; coins: number; items: RewardItem[] };
};

export const getDailyLogin = () => api<DailyLoginState>("/api/v1/daily-login", { auth: true });
export const claimDailyLogin = () => api<DailyLoginState>("/api/v1/daily-login/claim", { method: "POST", auth: true });

/** "7 days", "Forever", or nothing. */
export function daysText(d?: number | null) {
  if (d === null || d === undefined) return "";
  return d === 0 ? "Forever" : d === 1 ? "1 day" : `${d} days`;
}
