"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { useApp } from "@/lib/app/store";
import { useMe } from "@/lib/app/me-store";
import { saveToken } from "@/lib/auth/token";
import { sendEmailChangeCode, verifyEmailChange } from "@/lib/api/users";

/** Your sign-in email, with Change: a code goes to the new email, and once it's entered the email changes. */
export function EmailChange() {
  const { toast, session, signIn, updateProfile } = useApp();
  const me = useMe();
  const email = me.profile.data?.email;
  const [step, setStep] = useState<"view" | "email" | "code">("view");
  const [next, setNext] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const sendCode = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await sendEmailChangeCode(next);
      setNext(r.email);
      setCode("");
      setStep("code");
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "Couldn't send the code. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await verifyEmailChange(next, code);
      if (r.accessToken) saveToken(r.accessToken, r.tokenType ?? "Bearer", r.refreshToken);
      // Same account, new email: keep everything on this device, just under the new email
      updateProfile({ email: next });
      if (session) signIn({ ...session, email: next, method: "email" });
      me.refresh(true);
      toast("Email changed", "gold");
      setStep("view");
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : "Couldn't change the email. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const input = "h-11 w-full rounded-2xl border border-line bg-surface px-4 text-[15px] text-cream focus:border-gold/50 focus:outline-none";
  return (
    <div>
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Email</p>
      {step === "view" ? (
        <div className="flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0 text-[#4ade80]" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[14px] text-cream">{email ?? "—"}</span>
          {me.profile.data?.email ? <span className="text-[11px] font-extrabold tracking-wider text-[#4ade80]">VERIFIED</span> : null}
          <button type="button" onClick={() => { setNext(""); setErr(""); setStep("email"); }} className="ml-2 text-[13px] font-bold text-[#a78bfa]">
            Change
          </button>
        </div>
      ) : step === "email" ? (
        <div className="space-y-2">
          <input type="email" inputMode="email" autoComplete="email" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New email address" className={input} />
          <div className="flex gap-2">
            <button type="button" disabled={busy || !next.includes("@")} onClick={() => void sendCode()} className="h-10 flex-1 rounded-full bg-gold text-[13.5px] font-extrabold text-ink disabled:opacity-45">
              {busy ? "Sending…" : "Send code"}
            </button>
            <button type="button" onClick={() => setStep("view")} className="h-10 rounded-full bg-surface px-4 text-[13px] font-bold text-cream/75">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[12px] text-cream/70">We sent a 6-digit code to <b className="text-cream">{next}</b>. Enter it to change your email.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" className={`${input} tracking-[0.3em]`} />
          <div className="flex gap-2">
            <button type="button" disabled={busy || code.length !== 6} onClick={() => void verify()} className="h-10 flex-1 rounded-full bg-gold text-[13.5px] font-extrabold text-ink disabled:opacity-45">
              {busy ? "Checking…" : "Change email"}
            </button>
            <button type="button" disabled={busy} onClick={() => void sendCode()} className="h-10 rounded-full bg-surface px-4 text-[13px] font-bold text-cream/75">
              Resend
            </button>
            <button type="button" onClick={() => setStep("view")} className="h-10 rounded-full bg-surface px-4 text-[13px] font-bold text-cream/75">
              Cancel
            </button>
          </div>
        </div>
      )}
      {err ? <p role="alert" className="mt-1 text-[11.5px] font-semibold text-[#ff8a8f]">{err}</p> : null}
    </div>
  );
}
