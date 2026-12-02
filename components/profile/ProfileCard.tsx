"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/** One card on a profile: a coloured icon, a title, a count, and "See all" that opens its page. */
export function ProfileCard({ title, meta, onOpen, children, icon, tone = "#f6d899", action = "See all" }: { title: string; action?: string; meta?: ReactNode; onOpen: () => void; children: ReactNode; icon?: ReactNode; tone?: string }) {
  return (
    <section
      className="relative mx-4 mt-3 overflow-hidden rounded-[20px] bg-[#1c1118]/90 ring-1 ring-white/[0.07] shadow-[0_14px_30px_-20px_rgb(0_0_0/0.9)]"
      style={{ backgroundImage: `radial-gradient(130% 90% at 0% 0%, ${tone}1c, transparent 55%)` }}
    >
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-2.5 px-4 pt-3.5 text-left">
        {icon ? (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ background: `${tone}26`, color: tone }} aria-hidden>
            {icon}
          </span>
        ) : null}
        <h3 className="font-display text-[15.5px] font-bold text-cream">{title}</h3>
        {meta ? <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[11px] font-bold text-cream/70">{meta}</span> : null}
        <span className="ml-auto flex items-center text-[11.5px] font-semibold text-muted">
          {action} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </button>
      <div className="px-4 pb-4 pt-3">{children}</div>
    </section>
  );
}
