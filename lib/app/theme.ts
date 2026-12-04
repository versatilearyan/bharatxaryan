"use client";

import { useEffect, useState } from "react";

/**
 * Light or dark look, chosen in Profile → Theme ("system" follows the phone). Kept on this device. The page head
 * applies it before the first paint (THEME_HEAD_SCRIPT), so there is no flash.
 *
 * Light changes the app's everyday surfaces (Home, Chat, Discover, Profile, lists, sheets: everything marked
 * .lt). Voice rooms, games and celebration popups keep their dark stage on purpose.
 */
export type ThemeChoice = "dark" | "light" | "system";
import { THEME_KEY as KEY } from "./theme-head";

export { THEME_HEAD_SCRIPT } from "./theme-head";

function resolve(c: ThemeChoice) {
  return c === "light" || (c === "system" && window.matchMedia("(prefers-color-scheme: light)").matches) ? "light" : "dark";
}

function apply(c: ThemeChoice) {
  const t = resolve(c);
  document.documentElement.setAttribute("data-theme", t);
  // Phone status bar / browser bar colour
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#ecebe6" : "#050507");
}

export function readTheme(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

const listeners = new Set<(c: ThemeChoice) => void>();

export function setTheme(c: ThemeChoice) {
  try {
    window.localStorage.setItem(KEY, c);
  } catch {
    /* private mode: this visit only */
  }
  apply(c);
  listeners.forEach((l) => l(c));
}

export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [c, setC] = useState<ThemeChoice>("dark");
  useEffect(() => {
    setC(readTheme());
    listeners.add(setC);
    // "system": follow the phone when it switches
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => readTheme() === "system" && apply("system");
    mq.addEventListener("change", onChange);
    return () => {
      listeners.delete(setC);
      mq.removeEventListener("change", onChange);
    };
  }, []);
  return [c, setTheme];
}
