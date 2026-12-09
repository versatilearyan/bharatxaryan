"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Ban, Flag, MoreVertical, PencilLine, Plus, ShieldCheck, X } from "lucide-react";
import { REMARK_MAX, saveRemark, useRemarks } from "@/lib/app/remarks";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useApp } from "@/lib/app/store";
import { setUserBlocked } from "@/lib/api/chat";
import { PROOF_MAX_FILES, PROOF_MAX_MB, REPORT_REASONS, getBlockedIds, sendReport, uploadProof, type ReportTarget } from "@/lib/api/reports";

type Proof = { key: string; preview: string; kind: "image" | "video"; path?: string; failed?: boolean };

/* A report can be started from anywhere (a profile, a chat message, a room): openReport(target). ReportHost shows the sheet once, in the app shell. */
let current: ReportTarget | null = null;
const listeners = new Set<() => void>();
export function openReport(t: ReportTarget) {
  current = t;
  listeners.forEach((l) => l());
}
function closeReport() {
  current = null;
  listeners.forEach((l) => l());
}
const useTarget = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );

export function ReportHost() {
  const t = useTarget();
  const { toast } = useApp();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [proof, setProof] = useState<Proof[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setReason("");
    setNote("");
    setProof((old) => {
      old.forEach((p) => URL.revokeObjectURL(p.preview));
      return [];
    });
  }, [t]);
  const uploading = proof.some((p) => !p.path && !p.failed);
  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const room = PROOF_MAX_FILES - proof.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) toast(`Up to ${PROOF_MAX_FILES} files.`, "error");
    for (const file of list) {
      const video = file.type.startsWith("video/");
      if (!video && !file.type.startsWith("image/")) {
        toast("Only screenshots or videos.", "error");
        continue;
      }
      if (file.size > PROOF_MAX_MB * 1024 * 1024) {
        toast(`${file.name} is over ${PROOF_MAX_MB} MB.`, "error");
        continue;
      }
      const key = `${Date.now()}-${Math.random()}`;
      setProof((p) => [...p, { key, preview: URL.createObjectURL(file), kind: video ? "video" : "image" }]);
      uploadProof(file)
        .then((r) => setProof((p) => p.map((x) => (x.key === key ? { ...x, path: r.path } : x))))
        .catch((e) => {
          setProof((p) => p.map((x) => (x.key === key ? { ...x, failed: true } : x)));
          toast(e instanceof Error && e.message ? e.message : "Couldn't upload the file.", "error");
        });
    }
  };
  const removeProof = (key: string) =>
    setProof((p) => {
      const gone = p.find((x) => x.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return p.filter((x) => x.key !== key);
    });
  const send = async () => {
    if (!t || !reason || busy || uploading) return;
    setBusy(true);
    try {
      await sendReport(t, reason, note, proof.flatMap((p) => (p.path ? [p.path] : [])));
      toast("Thanks. Daroga ji got your report and will look at it.", "gold");
      closeReport();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't send the report. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet open={Boolean(t)} onClose={closeReport} title="Report">
      <div className="px-4 pb-6">
        <p className="text-[12.5px] text-cream/75">
          {t ? `Why are you reporting ${t.type === "MESSAGE" ? "this message" : t.type === "ROOM" ? "this room" : t.name}?` : ""} We keep your report private.
        </p>
        <div role="radiogroup" aria-label="Reason" className="mt-3 grid gap-1.5">
          {REPORT_REASONS.map((r) => (
            <button key={r.id} type="button" role="radio" aria-checked={reason === r.id} onClick={() => setReason(r.id)} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-semibold ring-1 ${reason === r.id ? "bg-gold/15 text-gold ring-gold/50" : "bg-white/[0.05] text-cream ring-white/10"}`}>
              <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ring-2 ${reason === r.id ? "ring-gold" : "ring-white/30"}`}>{reason === r.id ? <span className="h-2 w-2 rounded-full bg-gold" /> : null}</span>
              {r.label}
            </button>
          ))}
        </div>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="Tell us more (optional)" aria-label="More details" className="mt-3 w-full rounded-xl bg-black/30 px-3 py-2 text-[13.5px] text-cream ring-1 ring-white/10 placeholder:text-cream/35 focus:outline-none" />
        <p className="mt-3 text-[12px] font-extrabold uppercase tracking-wider text-cream/60">Proof (optional)</p>
        <p className="text-[11.5px] text-cream/45">Screenshots or a short video · up to {PROOF_MAX_FILES} files, {PROOF_MAX_MB} MB each.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {proof.map((p) => (
            <div key={p.key} className="relative h-20 w-20 overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10">
              {p.kind === "video" ? <video src={p.preview} muted playsInline className="h-full w-full object-cover" /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.preview} alt="" className="h-full w-full object-cover" />}
              {!p.path && !p.failed ? <span className="absolute inset-0 grid place-items-center bg-black/55 text-[10.5px] font-bold text-cream">Uploading…</span> : null}
              {p.failed ? <span className="absolute inset-0 grid place-items-center bg-red-900/70 text-[10.5px] font-bold text-cream">Failed</span> : null}
              {p.kind === "video" && p.path ? <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[9px] font-bold text-cream">VIDEO</span> : null}
              <button type="button" aria-label="Remove" onClick={() => removeProof(p.key)} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/75 text-cream">
                <X size={12} />
              </button>
            </div>
          ))}
          {proof.length < PROOF_MAX_FILES ? (
            <button type="button" onClick={() => picker.current?.click()} className="grid h-20 w-20 place-items-center rounded-xl border border-dashed border-white/20 text-cream/60">
              <span className="flex flex-col items-center gap-1 text-[11px] font-semibold">
                <Plus size={18} />
                Add file
              </span>
            </button>
          ) : null}
          <input
            ref={picker}
            type="file"
            accept="image/*,video/mp4,video/quicktime,video/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        <button type="button" disabled={!reason || busy || uploading} onClick={() => void send()} className="mt-3 h-12 w-full rounded-full bg-gradient-to-b from-[#ffe9a8] to-[#e0a93a] font-display text-[15px] font-black text-[#4a2600] disabled:opacity-45">
          {busy ? "Sending…" : uploading ? "Uploading proof…" : "Send report"}
        </button>
      </div>
    </BottomSheet>
  );
}

/** "Change name": a private name for someone. Only you see it (rooms, chat, tags); blank removes it. */
function ChangeNameSheet({ open, onClose, userId, ownName }: { open: boolean; onClose: () => void; userId: string; ownName: string }) {
  const { toast } = useApp();
  const remarks = useRemarks();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValue(remarks[userId] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId]);
  const save = async (next: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await saveRemark(userId, next);
      toast(saved ? `Saved. Only you see "${saved}".` : "Name removed");
      onClose();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't save the name.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet open={open} onClose={onClose} title="Change name">
      <div className="px-4 pb-6">
        <p className="text-[12.5px] text-cream/70">
          A name for <span className="font-bold text-cream">{ownName}</span> that only you see: in rooms, chats and when you tag them. You can still tag them by their own name too.
        </p>
        <input
          value={value}
          onChange={(e) => setValue([...e.target.value].slice(0, REMARK_MAX).join(""))}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save(value);
          }}
          autoFocus
          placeholder="Nickname"
          aria-label="Nickname"
          className="mt-3 h-12 w-full rounded-xl bg-black/30 px-3 text-[15px] text-cream ring-1 ring-white/10 placeholder:text-cream/35 focus:outline-none focus:ring-gold/50"
        />
        <p className="mt-1 text-right text-[11px] text-cream/40">
          {[...value].length}/{REMARK_MAX}
        </p>
        <div className="mt-2 flex gap-2">
          {remarks[userId] ? (
            <button type="button" disabled={busy} onClick={() => void save("")} className="h-12 flex-1 rounded-full bg-cream/[0.07] text-[14px] font-bold text-cream ring-1 ring-white/10 disabled:opacity-50">
              Remove
            </button>
          ) : null}
          <button type="button" disabled={busy || !value.trim()} onClick={() => void save(value)} className="h-12 flex-[2] rounded-full bg-gradient-to-b from-[#ffe9a8] to-[#e0a93a] font-display text-[15px] font-black text-[#4a2600] disabled:opacity-45">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

/** The "⋯" button on someone else's profile: change the name you see for them, report them or block them. */
export function ProfileSafetyButton({ personId, name, ownName }: { personId: string; name: string; /** Their own name, when `name` is the one you gave them. */ ownName?: string }) {
  const { toast } = useApp();
  const remarks = useRemarks();
  const [naming, setNaming] = useState(false);
  const uid = personId.startsWith("srv-user:") ? personId.slice(9) : /^\d+$/.test(personId) ? personId : null;
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (uid) getBlockedIds().then((ids) => setBlocked(ids.includes(uid))).catch(() => setBlocked(false));
  }, [uid]);
  useEffect(() => {
    if (open) load();
  }, [open, load]);
  if (!uid) return null;
  const toggleBlock = async () => {
    if (busy) return;
    if (!blocked && !window.confirm(`Block ${name}? They won't be able to message you.`)) return;
    setBusy(true);
    try {
      await setUserBlocked(uid, !blocked);
      setBlocked(!blocked);
      toast(blocked ? `${name} is unblocked` : `${name} is blocked`);
      setOpen(false);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "That didn't work.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="More options" className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-cream backdrop-blur">
        <MoreVertical className="h-5 w-5" />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={name}>
        <div className="px-3 pb-6">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setNaming(true);
            }}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-cream hover:bg-cream/[0.04]"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gold/10 text-gold">
              <PencilLine className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold">Change name</span>
              <span className="block truncate text-[11.5px] text-muted">{remarks[uid] ? `"${remarks[uid]}" · only you see it` : "Give them a nickname only you see"}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openReport({ type: "USER", userId: uid, name });
            }}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-coral hover:bg-cream/[0.04]"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-coral/10">
              <Flag className="h-4 w-4" />
            </span>
            <span className="text-[14.5px] font-semibold">Report {name}</span>
          </button>
          <button type="button" disabled={busy || blocked === null} onClick={() => void toggleBlock()} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-cream hover:bg-cream/[0.04] disabled:opacity-60">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-cream/[0.07]">{blocked ? <ShieldCheck className="h-4 w-4" /> : <Ban className="h-4 w-4" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold">{blocked ? `Unblock ${name}` : `Block ${name}`}</span>
              <span className="block text-[11.5px] text-muted">{blocked ? "They can message you again." : "They can't message you."}</span>
            </span>
          </button>
        </div>
      </BottomSheet>
      <ChangeNameSheet open={naming} onClose={() => setNaming(false)} userId={uid} ownName={ownName ?? name} />
    </>
  );
}
