"use client";

/**
 * Makes the phone's back button and back gesture (and the browser's Back) go back one step inside the app instead of leaving it:
 *   1. the top open sheet or dialog closes,
 *   2. else an open room asks "Leave this room?" first, and only actually leaves (disconnecting the voice call) once you confirm,
 *   3. else a running game asks "Leave the game?" first, and only closes it once you confirm,
 *   4. else the top screen closes (profile, chat, ...),
 *   5. else you go to the Home tab,
 *   6. on Home, the first Back shows "Press back again to exit Panchayat." and a second Back within 2 seconds exits
 *      (the Android app closes; the website goes back to the page before it). Waiting longer, or any other back step, resets it.
 * It keeps one extra browser-history entry above the page, so a Back press comes to us (popstate) instead of closing the page.
 */
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/lib/app/store";
import { runTopBack, useBackClose } from "@/lib/app/back";
import { isNativeApp, nativeEmit } from "@/lib/native/bridge";
import { Modal } from "@/components/ui/Modal";

export function BackNavigation() {
  const { tab, stack, sheet, roomOpen, setSheet, leaveRoom, pop, setTab, toast } = useApp();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmLeaveGame, setConfirmLeaveGame] = useState(false);
  const view = useRef({ tab, stack, sheet, roomOpen });
  view.current = { tab, stack, sheet, roomOpen };
  const act = useRef({ setSheet, leaveRoom, pop, setTab, toast, setConfirmLeave, setConfirmLeaveGame });
  act.current = { setSheet, leaveRoom, pop, setTab, toast, setConfirmLeave, setConfirmLeaveGame };
  const armedUntil = useRef(0);
  const exitingUntil = useRef(0);
  // A back press while either dialog is open closes just that dialog (asks nothing twice)
  useBackClose(confirmLeave, () => setConfirmLeave(false));
  useBackClose(confirmLeaveGame, () => setConfirmLeaveGame(false));

  useEffect(() => {
    // Chrome skips history entries that were added without a tap or key press, so a Back press would leave the page.
    // So the entry is added again on the next tap after it was added without one.
    const byGesture = { current: false };
    const keep = (gesture = false) => {
      try {
        // Keep the state Next.js put there (it reloads the page on a Back to a state it doesn't know)
        window.history.pushState({ ...(window.history.state ?? {}), pvBack: true }, "", window.location.href);
        byGesture.current = gesture;
      } catch {
        /* history is not available */
      }
    };
    keep();
    const onGesture = () => {
      if (!byGesture.current) keep(true);
    };

    /** True when it did something. */
    const handle = (): boolean => {
      if (runTopBack()) return true;
      const v = view.current;
      if (v.sheet) {
        act.current.setSheet(null);
        return true;
      }
      if (v.roomOpen) {
        // Never leave the room on a single back press: ask first, and only actually leave once confirmed
        act.current.setConfirmLeave(true);
        return true;
      }
      if (v.stack.length) {
        // Inside a game, a back gesture never throws you out of it by itself: it asks "Leave the game?" first
        const top = v.stack[v.stack.length - 1] as { kind: string; roomId?: string; table?: string; code?: string };
        const inGame = top.kind === "hill" || top.kind === "chess" || ((top.kind === "ludo" || top.kind === "jackaroo" || top.kind === "gaddar" || top.kind === "rmcs") && Boolean(top.roomId || top.table)) || (top.kind === "coop" && Boolean(top.code));
        if (inGame) {
          act.current.setConfirmLeaveGame(true);
          return true;
        }
        act.current.pop();
        return true;
      }
      if (v.tab !== "home") {
        act.current.setTab("home");
        return true;
      }
      return false;
    };

    /** One back step. From the app's back button (native) or the browser's Back (popstate). */
    const back = (fromHistory: boolean) => {
      const rearm = () => {
        if (fromHistory) keep();
      };
      if (handle()) {
        armedUntil.current = 0;
        rearm();
        return;
      }
      // On Home: the second Back within 2 seconds exits, the first one only says so
      if (Date.now() < armedUntil.current) {
        armedUntil.current = 0;
        if (isNativeApp()) {
          nativeEmit("exitApp");
          rearm();
          return;
        }
        // Website: step back past all of our own entries (there can be more than one) to the page before Panchayat
        exitingUntil.current = Date.now() + 1500;
        window.history.back();
        return;
      }
      armedUntil.current = Date.now() + 2000;
      act.current.toast("Press back again to exit Panchayat.");
      rearm();
    };
    const onPop = () => {
      // Leaving the website: keep stepping back through our own entries until the browser leaves the page
      if (Date.now() < exitingUntil.current) {
        window.history.back();
        return;
      }
      back(true);
    };
    // The Android app sends its back button and back gesture here, so it never depends on the web view's own history
    (window as unknown as { __panchayatBack?: () => boolean }).__panchayatBack = () => {
      back(false);
      return true;
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      delete (window as unknown as { __panchayatBack?: () => boolean }).__panchayatBack;
    };
  }, []);

  return (
    <>
      <Modal open={confirmLeave} onClose={() => setConfirmLeave(false)} title="Leave this room?" className="max-w-[300px] text-center">
        <p className="text-[13px] leading-relaxed text-cream/80">You'll be taken off the mic and out of the room. You can always join again.</p>
        <button
          type="button"
          onClick={() => {
            setConfirmLeave(false);
            leaveRoom();
          }}
          className="mt-4 h-11 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[14px] font-extrabold text-[#2a1a0c]"
        >
          Exit
        </button>
        <button type="button" onClick={() => setConfirmLeave(false)} className="mt-2 h-10 w-full rounded-full text-[13px] font-semibold text-cream/60">
          Stay in the room
        </button>
      </Modal>
      <Modal open={confirmLeaveGame} onClose={() => setConfirmLeaveGame(false)} title="Leave the game?" className="max-w-[300px] text-center">
        <p className="text-[13px] leading-relaxed text-cream/80">If a match is running, leaving now may count as a loss or forfeit.</p>
        <button
          type="button"
          onClick={() => {
            setConfirmLeaveGame(false);
            pop();
          }}
          className="mt-4 h-11 w-full rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] font-display text-[14px] font-extrabold text-[#2a1a0c]"
        >
          Exit
        </button>
        <button type="button" onClick={() => setConfirmLeaveGame(false)} className="mt-2 h-10 w-full rounded-full text-[13px] font-semibold text-cream/60">
          Stay in the game
        </button>
      </Modal>
    </>
  );
}
