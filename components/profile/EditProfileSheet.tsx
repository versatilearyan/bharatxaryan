"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PersonAvatar } from "@/components/ui/PersonAvatar";
import { Button } from "@/components/ui/kit";
import { GAMES } from "@/lib/app/data";
import { NAME_FONTS, nameFace } from "@/lib/app/fonts";
import { useApp } from "@/lib/app/store";
import { useMe } from "@/lib/app/me-store";
import { shrinkForUpload } from "@/lib/app/shrink-image";
import { ImageCropper } from "@/components/ui/ImageCropper";
import { ApiError } from "@/lib/api/client";
import { TAGS_MAX, TAG_LEN } from "@/lib/api/users";
import { countryList, flagOf } from "@/lib/app/countries";
import { EmailChange } from "@/components/profile/EmailChange";
import { API_GENDERS, MEDIA_MAX_MB, mediaFileError, type MediaKind, BIO_MAX, FAVORITE_GAMES_MAX, GENDER_LABELS, genderFromApi, validateProfileUpdate, type ApiGender, type UpdateProfileRequest } from "@/lib/api/users";
import { MIN_AGE, ageOn } from "@/components/auth/AuthFlow";
import type { GameId, Profile } from "@/lib/app/types";
import { lazySheet } from "@/components/ui/lazySheet";

const BGS = ["#3a2f55", "#7a2f45", "#2f4a63", "#2f5a49", "#7a5a2a", "#5a2f63"];
const OUTFITS = ["#f4515b", "#e7bc72", "#ff687c", "#8fa8ff", "#6fe0a6", "#fff1d5"];
const SKINS = ["#e8b597", "#d39a7c", "#b07a5e", "#9c6a52", "#8d5a44"];
const HAIR_STYLES = [0, 1, 2, 3] as const;

/** Read an image file and center-crop it to w×h on a canvas, returned as a JPEG data URL. */
export function cropImage(file: File, w: number, h: number, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const sw = w / scale;
      const sh = h / scale;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no canvas"));
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable image"));
    };
    img.src = url;
  });
}

/** Same crop as cropImage, as a JPEG Blob for IndexedDB. */
export function cropImageBlob(file: File, w: number, h: number, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const sw = w / scale;
      const sh = h / scale;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error("no canvas"));
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("couldn't encode image"))), "image/jpeg", quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable image"));
    };
    img.src = url;
  });
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sameList = (a: readonly string[] = [], b: readonly string[] = []) => a.length === b.length && a.every((x, i) => x === b[i]);
const handleFor = (name: string) => `@${name.toLowerCase().replace(/[^a-z0-9]+/g, "") || "you"}`;

function EditProfileSheetImpl({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, updateProfile, toast } = useApp();
  const me = useMe();
  const [draft, setDraft] = useState<Profile>(profile);
  // The backend's four genders; the app's own profile only knows male/female (for the ♂/♀ icon)
  const savedGender: ApiGender | undefined = me.profile.data?.gender ?? (profile.gender === "male" ? "MALE" : profile.gender === "female" ? "FEMALE" : undefined);
  const [gender, setGender] = useState<ApiGender | undefined>(savedGender);
  const server0 = me.profile.data;
  const savedCountry = server0?.country ?? "";
  const savedTags = server0?.tags ?? [];
  const [country, setCountry] = useState(savedCountry);
  const [tags, setTags] = useState<string[]>(savedTags);
  const [tagText, setTagText] = useState("");
  /** Gender / age changed less than 48 hours ago: locked until then. */
  const lockLeft = (until?: string) => {
    const ms = until ? Date.parse(until) - Date.now() : 0;
    return ms > 0 ? Math.ceil(ms / 3_600_000) : 0;
  };
  const genderLock = lockLeft(server0?.genderLockedUntil);
  const ageLock = lockLeft(server0?.ageLockedUntil);
  const addTag = () => {
    const t = tagText.trim().replace(/\s+/g, " ").slice(0, TAG_LEN);
    if (!t) return;
    setTags((list) => (list.some((x) => x.toLowerCase() === t.toLowerCase()) || list.length >= TAGS_MAX ? list : [...list, t]));
    setTagText("");
  };
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  /** Picture and banner picked in this sheet, uploaded on Save. */
  const [pending, setPending] = useState<{ photo?: File; banner?: File }>({});
  /** Which saved image is waiting for "Remove?" confirmation, and which one is being removed. */
  const [confirmRemove, setConfirmRemove] = useState<"photo" | "banner" | null>(null);
  const [removing, setRemoving] = useState<"photo" | "banner" | null>(null);
  /** Autosave state shown at the top: waiting to save, saving, saved, or failed. */
  const [status, setStatus] = useState<"idle" | "pending" | "saving" | "saved" | "error">("idle");
  const [uploading, setUploading] = useState<"photo" | "banner" | null>(null);
  const previews = useRef<string[]>([]);
  const dropPreviews = () => {
    for (const u of previews.current) URL.revokeObjectURL(u);
    previews.current = [];
  };

  // Start from the saved profile each time the sheet opens (not while you're typing or saving)
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setDraft(profile);
      setGender(savedGender);
      setCountry(savedCountry);
      setTags(savedTags);
      setTagText("");
      setPending({});
      setConfirmRemove(null);
      setError("");
      setFieldErrors({});
      setStatus("idle");
    }
    if (!open && wasOpen.current) dropPreviews();
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile, savedGender]);
  useEffect(() => dropPreviews, []);

  const look = (patch: Partial<Profile["look"]>) => setDraft((d) => ({ ...d, look: { ...d.look, ...patch } }));
  const toggleGame = (id: GameId) =>
    setDraft((d) => ({ ...d, favoriteGames: d.favoriteGames.includes(id) ? d.favoriteGames.filter((g) => g !== id) : [...d.favoriteGames, id].slice(-FAVORITE_GAMES_MAX) }));

  const latestDob = (() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - MIN_AGE);
    return iso(d);
  })();
  const dob = draft.dob ?? "";
  const dobError = !dob ? "" : !/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(ageOn(dob)) || dob < "1920-01-01" ? "Check the date" : dob > iso(new Date()) ? "That date is in the future" : ageOn(dob) < MIN_AGE ? `You need to be ${MIN_AGE} or older` : "";
  const valid = draft.name.trim().length >= 2 && draft.bio.length <= BIO_MAX && !dobError;

  /** What changed in the form compared to what the server has, as a PATCH /users/me body. */
  const buildPatch = (): UpdateProfileRequest => {
    const name = draft.name.trim();
    const bio = draft.bio.trim();
    const server = me.profile.data;
    const patch: UpdateProfileRequest = {};
    if (name !== (server?.fullName ?? profile.name)) patch.fullName = name;
    if (bio !== (server?.bio ?? profile.bio)) patch.bio = bio;
    if (gender && gender !== savedGender) patch.gender = gender;
    if (draft.dob && draft.dob !== profile.dob) patch.dateOfBirth = draft.dob;
    if ((draft.nameFont ?? "default") !== (profile.nameFont ?? "default")) patch.nameFont = draft.nameFont ?? "default";
    if (!sameList(draft.favoriteGames, profile.favoriteGames)) patch.favoriteGames = draft.favoriteGames.slice(0, FAVORITE_GAMES_MAX);
    if (draft.look.bg !== profile.look.bg) patch.avatarBackground = draft.look.bg;
    if (draft.look.skin !== profile.look.skin) patch.avatarSkinTone = draft.look.skin;
    if (draft.look.outfit !== profile.look.outfit) patch.avatarOutfit = draft.look.outfit;
    if (draft.look.hairStyle !== profile.look.hairStyle) patch.avatarHair = String(draft.look.hairStyle);
    if (country !== (server?.country ?? "")) patch.country = country;
    if (!sameList(tags, server?.tags ?? [])) patch.tags = tags;
    return patch;
  };

  /**
   * Autosave: the fields go to PATCH /users/me a moment after you stop changing them (only what changed).
   * Fields the backend owns are applied from its answer (me.save); the rest stays on this device as before.
   */
  const saveFields = async () => {
    if (!valid) {
      setStatus("idle");
      return;
    }
    const patch = buildPatch();
    const invalid = validateProfileUpdate(patch);
    if (Object.keys(invalid).length) {
      setFieldErrors(invalid);
      setStatus("error");
      return;
    }
    const name = draft.name.trim();
    const { photo: _p, banner: _b, name: _n, bio: _bio, gender: _g, dob: _d, nameFont: _f, favoriteGames: _fg, look: _l, ...localOnly } = draft;
    void [_p, _b, _n, _bio, _g, _d, _f, _fg, _l];
    if (Object.keys(patch).length === 0) {
      updateProfile(localOnly);
      setStatus((st) => (st === "pending" ? "idle" : st));
      return;
    }
    setSaving(true);
    setStatus("saving");
    setError("");
    setFieldErrors({});
    try {
      updateProfile(localOnly);
      const saved = await me.save(patch);
      updateProfile({ handle: handleFor(saved.fullName ?? name) });
      setStatus("saved");
    } catch (e) {
      if (e instanceof ApiError) setFieldErrors(e.fields);
      setError(e instanceof Error && e.message ? e.message : "Couldn't save your profile. Try again.");
      setStatus("error");
    } finally {
      setSaving(false);
    }
  };

  // A change saves itself ~1 second after the last edit (typing a name or bio waits until you pause)
  const firstRun = useRef(true);
  const saveRef = useRef(saveFields);
  saveRef.current = saveFields;
  const dirtyTimer = useRef<number | null>(null);
  const { photo: _dp, banner: _db, ...fields } = draft;
  void [_dp, _db];
  const fieldsKey = JSON.stringify(fields) + (gender ?? "") + country + tags.join("\n");
  useEffect(() => {
    if (!open) {
      firstRun.current = true;
      return;
    }
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (dirtyTimer.current) window.clearTimeout(dirtyTimer.current);
    setStatus("pending");
    dirtyTimer.current = window.setTimeout(() => {
      dirtyTimer.current = null;
      void saveRef.current();
    }, 1000);
    return () => {
      if (dirtyTimer.current) window.clearTimeout(dirtyTimer.current);
    };
  }, [fieldsKey, open]);

  /** Closing saves anything still waiting. */
  const close = () => {
    if (dirtyTimer.current) {
      window.clearTimeout(dirtyTimer.current);
      dirtyTimer.current = null;
      void saveRef.current();
    }
    onClose();
  };

  /** A picture / banner uploads as soon as it is cropped; it shows once the server has it (or after its AI check). */
  const uploadNow = async (kind: "photo" | "banner", file: File) => {
    const label = kind === "photo" ? "Profile photo" : "Banner";
    setUploading(kind);
    setError("");
    try {
      const r = await me.uploadImage(mediaOf(kind), file);
      setPending((p) => ({ ...p, [kind]: undefined }));
      toast(r.checking ? `${label} check ho rahi hai, approve hote hi dikhegi` : `${label} lag gayi ✓`, "gold");
    } catch (e) {
      setPending((p) => ({ ...p, [kind]: undefined }));
      setDraft((d) => ({ ...d, [kind]: savedUrl(kind) }));
      setError(e instanceof Error && e.message ? e.message : `${label} abhi upload nahi hui. Phir se try karo.`);
    } finally {
      setUploading(null);
    }
  };
  const photoInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);

  const mediaOf = (kind: "photo" | "banner"): MediaKind => (kind === "photo" ? "avatar" : "banner");
  const savedUrl = (kind: "photo" | "banner") => (kind === "photo" ? me.profile.data?.avatarUrl : me.profile.data?.bannerUrl);

  /** A picked image waits here while it is being cropped (moved up / down, zoomed). */
  const [cropping, setCropping] = useState<{ kind: "photo" | "banner"; file: File } | null>(null);

  /** Check the file, then open the cropper; the cropped picture is made small and shown as a preview. */
  const pickImage = async (picked: File | undefined, kind: "photo" | "banner") => {
    if (!picked) return;
    const bad = mediaFileError(picked, mediaOf(kind));
    if (bad) {
      toast(bad, "error");
      return;
    }
    setCropping({ kind, file: picked });
  };

  /** After cropping: make it small (lib/app/shrink-image.ts) and show it as a preview; it's uploaded on Save. */
  const applyCropped = async (picked: File, kind: "photo" | "banner") => {
    setCropping(null);
    let file: File;
    try {
      file = await shrinkForUpload(picked, mediaOf(kind));
    } catch {
      toast("Yeh photo khul nahi rahi. Koi aur JPG, PNG ya WebP photo chuno.", "error");
      return;
    }
    const url = URL.createObjectURL(file);
    previews.current.push(url);
    setConfirmRemove(null);
    setDraft((d) => ({ ...d, [kind]: url }));
    setPending((p) => ({ ...p, [kind]: file }));
    void uploadNow(kind, file);
  };

  /** An unsaved pick is just dropped; a saved image needs confirmation, then DELETE. */
  const askRemove = (kind: "photo" | "banner") => {
    if (pending[kind]) {
      setPending((p) => ({ ...p, [kind]: undefined }));
      setDraft((d) => ({ ...d, [kind]: savedUrl(kind) }));
      return;
    }
    setConfirmRemove(kind);
  };
  const removeSaved = async (kind: "photo" | "banner") => {
    if (removing) return;
    setRemoving(kind);
    setError("");
    try {
      await me.removeImage(mediaOf(kind));
      setDraft((d) => ({ ...d, [kind]: undefined }));
      toast(kind === "photo" ? "Profile photo hata di" : "Banner hata diya");
      setConfirmRemove(null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : `${kind === "photo" ? "Profile photo" : "Banner"} abhi hat nahi payi. Phir se try karo.`);
    }
    setRemoving(null);
  };
  const busy = uploading !== null || removing !== null;

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Edit profile"
      tall
      headerRight={
        <span className="text-[11.5px] font-semibold" aria-live="polite">
          {status === "saving" || status === "pending" || uploading ? (
            <span className="flex items-center gap-1 text-cream/60">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {uploading ? "Uploading…" : "Saving…"}
            </span>
          ) : status === "saved" ? (
            <span className="flex items-center gap-1 text-[#7dff9a]">
              <Check className="h-3.5 w-3.5" aria-hidden /> Saved
            </span>
          ) : status === "error" ? (
            <span className="text-[#ff8a8f]">Not saved</span>
          ) : null}
        </span>
      }
    >
      <div className="space-y-5 px-5 pb-6">
        {/* Banner + profile picture */}
        <div>
          <div className="relative">
            <button type="button" disabled={busy} onClick={() => bannerInput.current?.click()} className="group relative block aspect-[3/1] w-full overflow-hidden rounded-2xl bg-gradient-to-br from-wine to-surface-2 ring-1 ring-line" aria-label={draft.banner ? "Change banner" : "Add banner"}>
              {draft.banner ? <img src={draft.banner} alt="" className="h-full w-full object-cover" /> : null}
              {uploading === "banner" ? (
                <span className="absolute inset-0 grid place-items-center bg-black/45">
                  <Loader2 className="h-6 w-6 animate-spin text-white" aria-label="Uploading banner" />
                </span>
              ) : null}
              <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-cream backdrop-blur">
                <ImagePlus className="h-3.5 w-3.5" aria-hidden /> {draft.banner ? "Change banner" : "Add banner"}
              </span>
            </button>
            <button type="button" disabled={busy} onClick={() => photoInput.current?.click()} className="absolute -bottom-10 left-4 rounded-full ring-4 ring-ink-2" aria-label={draft.photo ? "Change profile picture" : "Add profile picture"}>
              <PersonAvatar person={{ id: "me", look: draft.look, frame: draft.frame, photo: draft.photo }} size={84} />
              {uploading === "photo" ? (
                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50">
                  <Loader2 className="h-6 w-6 animate-spin text-white" aria-label="Uploading photo" />
                </span>
              ) : null}
              <span className="absolute bottom-0 right-0 grid h-7 w-7 place-items-center rounded-full bg-coral text-white ring-2 ring-ink-2">
                <Camera className="h-3.5 w-3.5" aria-hidden />
              </span>
            </button>
          </div>
          <div className="mt-2 flex min-h-8 justify-end gap-2 pl-28">
            {draft.photo ? (
              <button type="button" disabled={busy} onClick={() => askRemove("photo")} className="flex items-center gap-1 rounded-full bg-cream/[0.07] px-2.5 py-1 text-[11px] font-semibold text-cream/80 disabled:opacity-50">
                <Trash2 className="h-3 w-3" aria-hidden /> Remove photo
              </button>
            ) : null}
            {draft.banner ? (
              <button type="button" disabled={busy} onClick={() => askRemove("banner")} className="flex items-center gap-1 rounded-full bg-cream/[0.07] px-2.5 py-1 text-[11px] font-semibold text-cream/80 disabled:opacity-50">
                <Trash2 className="h-3 w-3" aria-hidden /> Remove banner
              </button>
            ) : null}
          </div>
          {confirmRemove ? (
            <div role="alertdialog" aria-label={confirmRemove === "photo" ? "Remove profile picture?" : "Remove banner?"} className="mt-2 rounded-2xl bg-[#3a1418] p-3 ring-1 ring-[#ff8a8f]/30">
              <p className="text-[12.5px] text-cream">{confirmRemove === "photo" ? "Remove your profile picture? Your cartoon avatar shows instead." : "Remove your banner? The default banner shows instead."}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="danger" disabled={removing !== null} onClick={() => void removeSaved(confirmRemove)}>
                  {removing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Removing…
                    </>
                  ) : (
                    "Remove"
                  )}
                </Button>
                <Button size="sm" variant="soft" disabled={removing !== null} onClick={() => setConfirmRemove(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
          <p className="mt-2 text-[11px] text-muted">Tap the picture or banner to choose an image. JPG, PNG or WebP: picture up to {MEDIA_MAX_MB.avatar} MB, banner up to {MEDIA_MAX_MB.banner} MB. Chunte hi apne aap lag jaati hai, aur baaki sab badlav bhi apne aap save hote hain.</p>
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Upload profile picture" data-testid="photo-input" onChange={(e) => { void pickImage(e.target.files?.[0], "photo"); e.target.value = ""; }} />
          <input ref={bannerInput} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Upload banner" data-testid="banner-input" onChange={(e) => { void pickImage(e.target.files?.[0], "banner"); e.target.value = ""; }} />
          <ImageCropper
            file={cropping?.file ?? null}
            aspect={cropping?.kind === "banner" ? 2.5 : 1}
            round={cropping?.kind === "photo"}
            maxOut={cropping?.kind === "banner" ? 1600 : 1024}
            title={cropping?.kind === "banner" ? "Banner adjust karo" : "Photo adjust karo"}
            onCancel={() => setCropping(null)}
            onDone={(f) => cropping && void applyCropped(f, cropping.kind)}
          />
        </div>

        <p className="!mt-6 text-[12px] font-bold text-cream">
          Cartoon avatar <span className="font-normal text-muted">{draft.photo ? "(shown if you remove your photo)" : "(used when you have no photo)"}</span>
        </p>
        <Swatches label="Background" colors={BGS} value={draft.look.bg} onPick={(c) => look({ bg: c })} />
        <Swatches label="Skin tone" colors={SKINS} value={draft.look.skin} onPick={(c) => look({ skin: c })} />
        <Swatches label="Outfit" colors={OUTFITS} value={draft.look.outfit} onPick={(c) => look({ outfit: c })} />
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Hair</p>
          <div className="flex gap-2">
            {HAIR_STYLES.map((h) => (
              <button key={h} type="button" aria-pressed={draft.look.hairStyle === h} onClick={() => look({ hairStyle: h })} className={`rounded-full p-0.5 ring-2 ${draft.look.hairStyle === h ? "ring-coral" : "ring-transparent"}`} aria-label={`Hair style ${h + 1}`}>
                <PersonAvatar person={{ id: `hair${h}`, look: { ...draft.look, hairStyle: h }, frame: "none" }} size={46} />
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Display name</span>
          <input
            value={draft.name}
            maxLength={20}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            className="h-11 w-full rounded-2xl border border-line bg-surface px-4 text-[15px] text-cream focus:border-gold/50 focus:outline-none"
          />
          {fieldErrors.fullName ? <span role="alert" className="mt-1 block text-[11.5px] font-semibold text-[#ff8a8f]">{fieldErrors.fullName}</span> : null}
        </label>
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
            Gender <span className="font-normal normal-case tracking-normal">{genderLock ? `· locked, can change again in ${genderLock}h` : "· locked for 48 hours after a change"}</span>
          </p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Gender">
            {API_GENDERS.map((id) => {
              const on = gender === id;
              return (
                <button key={id} type="button" role="radio" aria-checked={on} disabled={genderLock > 0 && !on && Boolean(savedGender)} onClick={() => { setGender(id); setDraft((d) => ({ ...d, gender: genderFromApi(id) })); }} className={`h-11 rounded-2xl text-[14px] font-semibold ring-1 ${on ? "bg-gold/15 text-cream ring-gold/60" : "bg-surface text-cream/75 ring-line"} disabled:opacity-40`}>
                  {GENDER_LABELS[id]}
                </button>
              );
            })}
          </div>
          {fieldErrors.gender ? <span role="alert" className="mt-1 block text-[11.5px] font-semibold text-[#ff8a8f]">{fieldErrors.gender}</span> : null}
        </div>
        <label className="block">
          <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
            Date of birth <span className="font-normal normal-case tracking-normal">· only you see it · {ageLock ? `locked, can change again in ${ageLock}h` : "locked for 48 hours after a change"}</span>
          </span>
          <input
            type="date"
            disabled={ageLock > 0 && Boolean(profile.dob)}
            value={dob}
            min="1920-01-01"
            max={latestDob}
            onChange={(e) => setDraft((d) => ({ ...d, dob: e.target.value || undefined }))}
            className="h-11 w-full rounded-2xl border border-line bg-surface px-4 text-[15px] text-cream [color-scheme:dark] focus:border-gold/50 focus:outline-none"
          />
          {dobError || fieldErrors.dateOfBirth ? <span role="alert" className="mt-1 block text-[11.5px] font-semibold text-[#ff8a8f]">{dobError || fieldErrors.dateOfBirth}</span> : null}
        </label>
        <label className="block">
          <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Country</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)} className="h-11 w-full rounded-2xl border border-line bg-surface px-3 text-[15px] text-cream [color-scheme:dark] focus:border-gold/50 focus:outline-none">
            <option value="">Not said</option>
            {countryList().map((c) => (
              <option key={c.code} value={c.code}>
                {flagOf(c.code)} {c.name}
              </option>
            ))}
          </select>
          {fieldErrors.country ? <span role="alert" className="mt-1 block text-[11.5px] font-semibold text-[#ff8a8f]">{fieldErrors.country}</span> : null}
        </label>
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
            Tags <span className="font-normal normal-case tracking-normal">{tags.length}/{TAGS_MAX}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {tags.map((t) => (
              <span key={t} className="flex h-8 items-center gap-1 rounded-full bg-surface pl-3 pr-1.5 text-[12.5px] font-semibold text-cream ring-1 ring-line">
                #{t}
                <button type="button" aria-label={`Remove ${t}`} onClick={() => setTags((l) => l.filter((x) => x !== t))} className="grid h-5 w-5 place-items-center rounded-full text-cream/60 hover:text-cream">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
            {tags.length < TAGS_MAX ? (
              <span className="flex h-8 items-center gap-1 rounded-full border border-dashed border-line pl-3 pr-1">
                <input
                  value={tagText}
                  maxLength={TAG_LEN}
                  onChange={(e) => setTagText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Add tag"
                  aria-label="New tag"
                  className="w-24 bg-transparent text-[12.5px] text-cream placeholder:text-cream/40 focus:outline-none"
                />
                <button type="button" aria-label="Add tag" onClick={addTag} className="grid h-6 w-6 place-items-center rounded-full text-cream/70">
                  <Plus className="h-4 w-4" />
                </button>
              </span>
            ) : null}
          </div>
          {fieldErrors.tags ? <span role="alert" className="mt-1 block text-[11.5px] font-semibold text-[#ff8a8f]">{fieldErrors.tags}</span> : null}
        </div>
        <EmailChange />
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Name font</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Name font">
            {NAME_FONTS.map((f) => {
              const on = (draft.nameFont ?? "default") === f.id;
              return (
                <button key={f.id} type="button" role="radio" aria-checked={on} aria-label={f.label} onClick={() => setDraft((d) => ({ ...d, nameFont: f.id }))} className={`flex h-14 flex-col items-center justify-center rounded-2xl px-2 ring-1 ${on ? "bg-gold/15 ring-gold/60" : "bg-surface ring-line"}`}>
                  <span className="max-w-full truncate font-display text-[17px] font-bold text-cream" style={nameFace(f.id)}>
                    {draft.name.trim() || "Your name"}
                  </span>
                  <span className="text-[10px] text-muted">{f.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-muted">From VIP 6 your name also shines gold in this font.</p>
        </div>
        <label className="block">
          <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Bio</span>
          <textarea
            value={draft.bio}
            maxLength={BIO_MAX}
            rows={3}
            onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
            className="w-full resize-none rounded-2xl border border-line bg-surface px-4 py-3 text-[14px] text-cream focus:border-gold/50 focus:outline-none"
          />
          <span className="mt-1 flex justify-between gap-2 text-[11px]">
            <span role={fieldErrors.bio ? "alert" : undefined} className="font-semibold text-[#ff8a8f]">{fieldErrors.bio}</span>
            <span className="text-muted">{draft.bio.length}/{BIO_MAX}</span>
          </span>
        </label>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Favorite games (up to 4)</p>
          {fieldErrors.favoriteGames ? <p role="alert" className="-mt-1 mb-2 text-[11.5px] font-semibold text-[#ff8a8f]">{fieldErrors.favoriteGames}</p> : null}
          <div className="flex flex-wrap gap-2">
            {GAMES.map((g) => {
              const on = draft.favoriteGames.includes(g.id);
              return (
                <button key={g.id} type="button" aria-pressed={on} onClick={() => toggleGame(g.id)} className={`flex h-8 items-center gap-1 rounded-full px-3 text-[12.5px] font-semibold ${on ? "bg-cream text-ink" : "bg-surface text-cream/75"}`}>
                  {on ? <Check className="h-3.5 w-3.5" /> : null}
                  {g.name}
                </button>
              );
            })}
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-center text-[12.5px] font-semibold text-[#ff8a8f]">
            {error}
          </p>
        ) : null}
        <Button size="lg" className="w-full" disabled={uploading !== null} onClick={close}>
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Uploading…
            </>
          ) : status === "saving" ? (
            "Saving…"
          ) : (
            "Done"
          )}
        </Button>
        <p className="-mt-3 text-center text-[11px] text-muted">Sab badlav apne aap save ho jaate hain.</p>
      </div>
    </BottomSheet>
  );
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">{label}</p>
      <div className="flex gap-2.5">
        {colors.map((c) => (
          <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} className={`h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-ink-2 ${value === c ? "ring-cream" : "ring-transparent"}`} style={{ background: c }} />
        ))}
      </div>
    </div>
  );
}
export const EditProfileSheet = lazySheet(EditProfileSheetImpl);
