"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, X } from "lucide-react";
import { useBackClose } from "@/lib/app/back";
import { MotionOn } from "@/components/ui/MotionOn";

/**
 * Full-screen photo view used everywhere (room chat, messages, Moments). Always easy to leave: Back and Close buttons at
 * the bottom (easy to reach, never under the status bar), the phone's Back button, Esc, or a tap anywhere on the photo. Drawn on the page's
 * own layer (portal), so a parent that moves or scales can never trap it half-way on screen.
 */
function PhotoViewerInner({ open, onClose, children, label = "Photo" }: { open: boolean; onClose: () => void; children: ReactNode; label?: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useBackClose(open, onClose);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          {children}
          {/* Back and Close at the BOTTOM, above the phone's navigation bar: at the top they sat under the status bar in the app */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-black/80 to-transparent px-4 pt-10 pb-[calc(max(var(--sb,0px),var(--sab,0px))+18px)]">
            <button type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Back" className="pointer-events-auto flex h-12 items-center gap-2 rounded-full bg-white/20 pl-4 pr-5 text-[15px] font-bold text-white ring-1 ring-white/25 backdrop-blur active:bg-white/30">
              <ArrowLeft className="h-5 w-5" /> Back
            </button>
            <button type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Close" className="pointer-events-auto flex h-12 items-center gap-2 rounded-full bg-white/20 pl-4 pr-5 text-[15px] font-bold text-white ring-1 ring-white/25 backdrop-blur active:bg-white/30">
              <X className="h-5 w-5" /> Close
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/** A single photo, fitted to the screen, for PhotoViewer. */
export function ViewerImage({ src, alt = "Photo" }: { src: string; alt?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <motion.img src={src} alt={alt} draggable={false} initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="max-h-full max-w-full select-none object-contain" />
  );
}

/** Stays animated in Smooth graphics too (see MotionOn). */
export function PhotoViewer(props: Parameters<typeof PhotoViewerInner>[0]) {
  return (
    <MotionOn>
      <PhotoViewerInner {...props} />
    </MotionOn>
  );
}
