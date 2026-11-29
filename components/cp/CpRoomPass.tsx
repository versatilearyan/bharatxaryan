"use client";

/**
 * CP Room Pass in the app:
 *  - CpRoomPassSheet: the plans (per-month price, % saved), a preview of the 4 rewards in the couple's own pair,
 *    "Dono ko milega", and "Pay ₹X via UPI" (the Munshi ji top-up screens). Shows a waiting / turned-down request too.
 *  - CpPassChip: "CP Room Pass · 23 din baaki" + Extend (CP page, Couple Room).
 *  - CpRoomPassListener: /user/queue/cp — a hearts + gold celebration for both partners on approval (then
 *    "Open Couple Room"), and a note when it is about to end, has ended or was turned down.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Clock, Crown, Heart, Sparkles } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { SvgaAnim } from "@/components/effects/SvgaAnim";
import { VipFrame, frameFit } from "@/components/effects/VipFx";
import { bubbleFit, VIP_SETS, type EffectSet } from "@/lib/app/effects";
import { CP_PASS_EVENT, cpPassChanged, cpRoomPassApi, type CpPass, type CpPlanReward, type CpRoomPlan } from "@/lib/api/cp-room-sub";
import { manualTopupApi } from "@/lib/api/manual-topup";
import { openCoupleRoom } from "@/lib/api/voice-rooms";
import { formatInr } from "@/lib/app/redpacket";
import { usePeople } from "@/lib/app/people";
import { serverRoomAppId, useServerRooms } from "@/lib/app/server-rooms";
import { ME_ID, useApp } from "@/lib/app/store";
import { subscribe } from "@/lib/realtime/stomp";

/** The couple's pass, loaded again on every pass event. */
export function useCpPass(enabled = true) {
  const { session } = useApp();
  const [pass, setPass] = useState<CpPass | null>(null);
  const load = useCallback(() => {
    if (!session || !enabled) return;
    cpRoomPassApi
      .mine()
      .then(setPass)
      .catch(() => undefined);
  }, [session, enabled]);
  useEffect(() => {
    load();
    window.addEventListener(CP_PASS_EVENT, load);
    return () => window.removeEventListener(CP_PASS_EVENT, load);
  }, [load]);
  return pass;
}

const PAIR_LABEL = { GIRL_BOY: "Girl + Boy", BOY_BOY: "Boy + Boy", GIRL_GIRL: "Girl + Girl" } as const;

/** "CP Room Pass · 23 din baaki" + Extend. Nothing when there's no pass. */
export function CpPassChip({ pass, className = "" }: { pass: CpPass | null; className?: string }) {
  const { setSheet } = useApp();
  if (!pass?.active) return null;
  const ending = (pass.daysLeft ?? 99) <= 3;
  return (
    <span className={`inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#f6d899] via-[#e7bc72] to-[#c9954a] py-1 pl-3 pr-1 text-[12px] font-extrabold text-[#2a1a0c] shadow-[0_4px_14px_rgba(231,188,114,0.4)] ${className}`}>
      <Crown className="h-3.5 w-3.5" /> CP Room Pass · {pass.daysLeft} din baaki
      <button type="button" onClick={() => setSheet({ kind: "cp-room-pass" })} className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${ending ? "bg-[#b3001b] text-white" : "bg-[#2a1a0c] text-[#f6d899]"}`}>
        {ending ? "Renew" : "Extend"}
      </button>
    </span>
  );
}

export function CpRoomPassSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setSheet, toast, profile } = useApp();
  const person = usePeople();
  const [plans, setPlans] = useState<CpRoomPlan[] | null>(null);
  const [pass, setPass] = useState<CpPass | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError("");
    Promise.all([cpRoomPassApi.plans(), cpRoomPassApi.mine()])
      .then(([p, m]) => {
        setPlans(p);
        setPass(m);
        setPick((x) => x ?? p.find((q) => q.code === "CP_3M")?.id ?? p[0]?.id ?? null);
      })
      .catch((e) => setError(e instanceof Error && e.message ? e.message : "Couldn't load. Try again."));
  }, []);
  useEffect(() => {
    if (!open) return;
    load();
    window.addEventListener(CP_PASS_EVENT, load);
    return () => window.removeEventListener(CP_PASS_EVENT, load);
  }, [open, load]);

  const plan = plans?.find((p) => p.id === pick) ?? null;
  // Per day of the 1-month plan: what "% saved" is measured against
  const monthDay = useMemo(() => {
    const m = plans?.find((p) => p.code === "CP_1M") ?? plans?.find((p) => p.days === 30);
    return m ? m.priceInr / m.days : null;
  }, [plans]);
  const variant = pass?.pairVariant ?? "GIRL_BOY";
  const rewardOf = (kind: CpPlanReward["kind"]) => {
    const list = plan?.rewards.filter((r) => r.kind === kind) ?? [];
    return list.find((r) => r.pairVariant === variant) ?? list.find((r) => r.pairVariant === "ANY") ?? list[0] ?? null;
  };
  const partner = pass?.partnerId ? person(`srv-user:${pass.partnerId}`) : null;
  const req = pass?.pendingRequest;

  const cancel = async () => {
    if (!req) return;
    setBusy(true);
    try {
      await manualTopupApi.cancel(req.id);
      cpPassChanged();
      toast("Request cancelled");
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't cancel.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="CP Room Pass" tall className="!bg-[radial-gradient(80%_40%_at_50%_0%,rgba(255,111,145,0.22),transparent_70%),linear-gradient(180deg,#2a0b22_0%,#140812_60%)]">
      <MotionConfig reducedMotion="never">
        <div className="px-4 pb-6">
          {error ? <p className="mb-3 rounded-xl bg-coral/15 px-3 py-2 text-[12.5px] font-semibold text-coral">{error}</p> : null}
          {pass && !pass.hasCp ? <p className="mb-3 rounded-xl bg-white/10 px-3 py-2 text-[12.5px] text-cream/80">CP Room Pass CP couples ke liye hai. Pehle kisi ko CP propose karo 💍</p> : null}
          {pass?.active ? (
            <div className="mb-3 flex justify-center">
              <CpPassChip pass={pass} />
            </div>
          ) : null}

          {req?.status === "SUBMITTED" ? (
            <div className="mb-3 rounded-2xl bg-white/[0.07] p-3 ring-1 ring-gold/30">
              <p className="flex items-center gap-1.5 text-[13px] font-bold text-gold">
                <Clock className="h-4 w-4" /> Munshi ji aapka payment check kar rahe hain
              </p>
              <p className="mt-0.5 text-[12px] text-cream/70">
                {req.packName} · {formatInr(req.amountInr)} · Ref {req.reference}
              </p>
            </div>
          ) : req?.status === "REQUESTED" ? (
            <div className="mb-3 rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/15">
              <p className="text-[13px] font-bold text-cream">Payment baaki hai · Ref {req.reference}</p>
              <p className="text-[12px] text-cream/70">{req.packName} · {formatInr(req.amountInr)}</p>
              {req.mine ? (
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => setSheet({ kind: "topup", requestId: req.id })} className="h-9 flex-1 rounded-full bg-gold text-[12.5px] font-extrabold text-ink">
                    Payment poora karo
                  </button>
                  <button type="button" disabled={busy} onClick={() => void cancel()} className="h-9 rounded-full bg-white/10 px-4 text-[12.5px] font-bold text-cream">
                    Cancel
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-[11.5px] text-cream/60">Aapke partner ne request ki hai.</p>
              )}
            </div>
          ) : req?.status === "REJECTED" ? (
            <div className="mb-3 rounded-2xl bg-coral/10 p-3 ring-1 ring-coral/30">
              <p className="text-[13px] font-bold text-coral">Payment verify nahi hua</p>
              <p className="text-[12px] text-cream/75">{req.rejectReason ?? "Munshi ji payment nahi dhoondh paaye."} Neeche se dobara try karo.</p>
            </div>
          ) : null}

          {/* Dono ko milega */}
          <div className="flex items-center justify-center gap-2 py-1">
            <PersonAvatar person={{ id: ME_ID, look: profile.look, photo: profile.photo, frame: "none" }} size={36} />
            <Heart className="h-4 w-4 fill-[#ff6f91] text-[#ff6f91]" />
            {partner ? <PersonAvatar person={{ ...partner, frame: "none" }} size={36} /> : <span className="h-9 w-9 rounded-full bg-white/10" />}
            <span className="ml-1 font-display text-[14px] font-extrabold text-white">Dono ko milega</span>
          </div>

          {/* Rewards preview */}
          {plan ? (
            <div className="no-scrollbar -mx-4 mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
              <PreviewCard title="Frame">{rewardOf("FRAME") ? <FramePreview r={rewardOf("FRAME")!} /> : <Soon />}</PreviewCard>
              <PreviewCard title="Chat bubble">{rewardOf("CHAT_BUBBLE") ? <BubblePreview r={rewardOf("CHAT_BUBBLE")!} /> : <Soon />}</PreviewCard>
              <PreviewCard title="Entry">{rewardOf("ENTRY") ? <EntryPreview r={rewardOf("ENTRY")!} /> : <Soon />}</PreviewCard>
              <PreviewCard title={`Home effect · ${PAIR_LABEL[variant]}`}>{rewardOf("HOME_EFFECT") ? <HomePreview r={rewardOf("HOME_EFFECT")!} /> : <Soon />}</PreviewCard>
            </div>
          ) : null}
          <p className="mt-1 text-center text-[11.5px] text-cream/60">Couple Room + frame, chat bubble, entry aur home page effect, dono partners ke liye.</p>

          {/* Plans */}
          {!plans ? (
            <div className="mt-4 h-40 animate-pulse rounded-2xl bg-white/5" />
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {plans.map((p) => {
                const perMonth = Math.round((p.priceInr / p.days) * 30);
                const saved = monthDay && p.days > 30 ? Math.round((1 - p.priceInr / p.days / monthDay) * 100) : 0;
                const on = p.id === pick;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPick(p.id)}
                    aria-pressed={on}
                    className={`relative rounded-2xl p-3 text-left ring-2 transition ${on ? "bg-gradient-to-b from-[#5a1236] to-[#2a0b22] ring-gold" : "bg-white/[0.06] ring-white/10"}`}
                  >
                    {p.tag ? <span className="absolute -top-2 right-2 rounded-full bg-gradient-to-r from-coral to-gold px-2 py-0.5 text-[10px] font-extrabold text-white">{p.tag}</span> : null}
                    <span className="block font-display text-[15px] font-extrabold text-white">{p.name}</span>
                    <span className="mt-0.5 block font-display text-[20px] font-black text-gold">{formatInr(p.priceInr)}</span>
                    <span className="block text-[11px] text-cream/65">
                      {formatInr(perMonth)}/mahina{saved > 0 ? <b className="ml-1 text-[#7dff9a]">{saved}% bachat</b> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            disabled={!plan || !pass?.hasCp || req?.status === "SUBMITTED" || (req?.status === "REQUESTED" && !req.mine)}
            onClick={() => plan && setSheet({ kind: "topup", cpPlanId: plan.id })}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#ffe9a8] to-[#e7a93a] font-display text-[15px] font-black text-[#5a1a00] shadow-[0_4px_0_#9a5a00] disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" /> {plan ? `Pay ${formatInr(plan.priceInr)} via UPI` : "Plan chuno"}
          </button>
          <p className="mt-2 text-center text-[11px] text-cream/55">Munshi ji ko UPI se pay karo, UTR aur screenshot bhejo. Check hote hi dono ke liye Couple Room khul jaayega. Pass khatam hone pe rewards bhi chale jaate hain.</p>
        </div>
      </MotionConfig>
    </BottomSheet>
  );
}

function PreviewCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex w-[160px] shrink-0 snap-center flex-col items-center rounded-2xl bg-black/30 p-2.5 ring-1 ring-white/10">
      <div className="grid h-[170px] w-full place-items-center overflow-hidden">{children}</div>
      <p className="mt-1.5 text-center text-[11.5px] font-bold text-cream/85">{title}</p>
    </div>
  );
}

function Soon() {
  return <span className="text-[11px] text-cream/50">Jald aa raha hai</span>;
}

const base = VIP_SETS[0];
const setOf = (r: CpPlanReward, patch: Partial<EffectSet>): EffectSet => ({ ...base, frame: "", bubble: "", entry: "", ...r.fit, ...patch }) as EffectSet;

function FramePreview({ r }: { r: CpPlanReward }) {
  const { profile } = useApp();
  const set = setOf(r, { frame: r.svgaUrl });
  const fit = frameFit(set, 70);
  return (
    <VipFrame set={set} size={fit.avatar}>
      <PersonAvatar person={{ id: ME_ID, look: profile.look, photo: profile.photo, frame: "none" }} size={fit.avatar} />
    </VipFrame>
  );
}

function BubblePreview({ r }: { r: CpPlanReward }) {
  const set = setOf(r, { bubble: r.svgaUrl });
  return (
    <span className="relative inline-block max-w-[130px] px-3 py-2 text-[12px] font-semibold text-white">
      <SvgaAnim src={r.svgaUrl} className="pointer-events-none absolute max-w-none" style={bubbleFit(set.bubbleBox)} />
      <span className="relative">Hello jaan 💞</span>
    </span>
  );
}

function EntryPreview({ r }: { r: CpPlanReward }) {
  const set = setOf(r, { entry: r.svgaUrl });
  return (
    <span className="relative block w-[150px]" style={{ aspectRatio: set.entryRatio }}>
      <SvgaAnim src={r.svgaUrl} className="absolute inset-0 h-full w-full" />
      <span className="absolute inset-y-0 flex items-center truncate text-[9px] font-extrabold text-white" style={{ left: set.entryText[0], right: set.entryText[1] }}>
        Aap aa gaye 💞
      </span>
    </span>
  );
}

function HomePreview({ r }: { r: CpPlanReward }) {
  return (
    <span className="relative block h-[168px] overflow-hidden rounded-xl bg-[#141018] ring-1 ring-white/15" style={{ aspectRatio: "1080 / 2340" }}>
      <SvgaAnim src={r.svgaUrl} className="absolute inset-x-0 top-0 w-full" style={{ aspectRatio: r.fit.pageRatio ?? "1080 / 2340" }} />
    </span>
  );
}

/**
 * Live CP Room Pass events for both partners: approved → hearts + gold celebration, then "Open Couple Room";
 * turned down / about to end / ended → a short note. Every event reloads the pass everywhere.
 */
export function CpRoomPassListener() {
  const { session, toast, setSheet, enterRoom } = useApp();
  const live = useServerRooms();
  const [party, setParty] = useState(false);
  useEffect(() => {
    if (!session) return;
    return subscribe("/user/queue/cp", (body) => {
      const b = body as { type?: string; expiresAt?: string };
      if (!b?.type?.startsWith("CP_ROOM_")) return;
      cpPassChanged();
      if (b.type === "CP_ROOM_REQUEST_APPROVED") setParty(true);
      else if (b.type === "CP_ROOM_REQUEST_REJECTED") toast("CP Room Pass ka payment verify nahi hua. CP page pe dobara try karo.", "error");
      else if (b.type === "CP_ROOM_EXPIRING") {
        const days = b.expiresAt ? Math.max(1, Math.ceil((Date.parse(b.expiresAt) - Date.now()) / 86400000)) : null;
        toast(`💞 CP Room Pass ${days ? `${days} din mein` : "jald"} khatam ho raha hai. Renew karke Couple Room khula rakho.`, "gold");
      } else if (b.type === "CP_ROOM_EXPIRED") toast("CP Room Pass khatam ho gaya. Couple Room band ho gaya, renew karke wapas kholo.", "error");
    });
  }, [session, toast]);

  const openRoom = async () => {
    setParty(false);
    try {
      const room = await openCoupleRoom();
      live.addCreated(room);
      enterRoom(serverRoomAppId(room.id));
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couple Room abhi nahi khula.", "error");
      setSheet({ kind: "cp-room-pass" });
    }
  };

  return (
    <MotionConfig reducedMotion="never">
      <AnimatePresence>
        {party ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[97] grid place-items-center overflow-hidden bg-black/75 px-6 backdrop-blur-sm" role="dialog" aria-label="CP Room Pass is on">
            {Array.from({ length: 22 }, (_, i) => {
              const a = (i / 22) * Math.PI * 2;
              const heart = i % 2 === 0;
              return (
                <motion.span
                  key={i}
                  className="pointer-events-none absolute left-1/2 top-1/2 text-[22px]"
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 1 }}
                  animate={{ x: Math.cos(a) * (140 + (i % 3) * 40), y: Math.sin(a) * (150 + (i % 4) * 30), scale: [0.3, 1.2, 0.9], opacity: [1, 1, 0] }}
                  transition={{ duration: 1.8, delay: (i % 5) * 0.06, repeat: 1, repeatDelay: 0.4 }}
                  aria-hidden
                >
                  {heart ? "💖" : "✨"}
                </motion.span>
              );
            })}
            <motion.div initial={{ scale: 0.6, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 240, damping: 16 }} className="relative w-full max-w-[320px] rounded-3xl bg-gradient-to-b from-[#5a1236] to-[#2a0b22] p-5 text-center ring-2 ring-gold/70">
              <p className="text-[40px]" aria-hidden>
                💞
              </p>
              <p className="font-display text-[22px] font-black text-gold">CP Room Pass on!</p>
              <p className="mt-1 text-[13px] text-cream/80">Payment verify ho gaya. Couple Room khul gaya, aur dono ko 4 rewards mile: frame, chat bubble, entry aur home effect.</p>
              <button type="button" onClick={() => void openRoom()} className="mt-4 h-12 w-full rounded-full bg-gradient-to-b from-[#ffe9a8] to-[#e7a93a] font-display text-[15px] font-black text-[#5a1a00]">
                Open Couple Room
              </button>
              <button type="button" onClick={() => setParty(false)} className="mt-2 h-10 w-full rounded-full text-[13px] font-semibold text-cream/70">
                Baad mein
              </button>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}
