"use client";

/**
 * Keeps the site fresh by itself, quietly (owner, 2026-12-09, same as the app's lib/core/live_refresh.dart): live
 * updates come over the realtime connection, and this catches up on what it missed: when you come back to the tab
 * (after a few seconds away), when the internet comes back, and every minute while the tab is open. Only newer data is
 * swapped in where it's shown: no spinners, nothing jumps.
 */
import { useEffect, useRef } from "react";
import { useApp } from "@/lib/app/store";
import { useMe } from "@/lib/app/me-store";
import { useChat } from "@/lib/app/chat-store";

export function LiveRefresh() {
  const { signedIn, refreshCoins } = useApp();
  const me = useMe();
  const chat = useChat();
  const run = useRef<() => void>(() => undefined);
  run.current = () => {
    if (!signedIn) return;
    me.refresh();
    void refreshCoins();
    if (chat.enabled && chat.inbox.data) chat.loadInbox(true);
  };
  useEffect(() => {
    if (!signedIn) return;
    let last = Date.now();
    let hiddenAt = 0;
    const go = (force: boolean) => {
      const now = Date.now();
      if (!force && now - last < 8000) return;
      if (now - last < 2000) return;
      last = now;
      run.current();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") go(false);
    }, 60_000);
    const onVis = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 3000) go(true);
    };
    const onOnline = () => go(true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
    };
  }, [signedIn]);
  return null;
}
