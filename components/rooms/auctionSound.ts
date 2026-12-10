"use client";

/**
 * Sounds for the Kharidari deal, made with the browser's own synthesiser (no files to download).
 * Browsers only allow sound after a tap in the page, which the Deal tap or any earlier tap gives.
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** A wooden gavel knock: a short low thump plus a bright click of filtered noise */
function knock(c: AudioContext, at: number, strength: number) {
  const out = c.createGain();
  out.gain.value = 0.55 * strength;
  out.connect(c.destination);

  const o = c.createOscillator();
  const og = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(190, at);
  o.frequency.exponentialRampToValueAtTime(70, at + 0.16);
  og.gain.setValueAtTime(1, at);
  og.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
  o.connect(og).connect(out);
  o.start(at);
  o.stop(at + 0.25);

  const len = Math.floor(c.sampleRate * 0.06);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const n = c.createBufferSource();
  n.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1400;
  bp.Q.value = 1.2;
  const ng = c.createGain();
  ng.gain.value = 0.9;
  n.connect(bp).connect(ng).connect(out);
  n.start(at);
}

/** A bright bell note with a soft tail */
function bell(c: AudioContext, at: number, freq: number, vol = 0.18, dur = 0.9) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(c.destination);
  for (const [mult, type] of [
    [1, "triangle"],
    [2.01, "sine"],
    [3.02, "sine"],
  ] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq * mult;
    const og = c.createGain();
    og.gain.value = mult === 1 ? 1 : 0.3 / mult;
    o.connect(og).connect(g);
    o.start(at);
    o.stop(at + dur + 0.05);
  }
}

/** Gavel knocks (the last one heavy) and a cha-ching on the last hit. `hits` are seconds from now. */
export function playGavel(hits: number[]) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.02;
  hits.forEach((h, i) => knock(c, t + h, i === hits.length - 1 ? 1.4 : 0.85));
  const last = t + hits[hits.length - 1];
  bell(c, last + 0.06, 1318.5, 0.16, 0.5);
  bell(c, last + 0.16, 1975.5, 0.18, 1.1);
}

/** A short rising celebration chime for the Item Sold screen */
export function playSoldFanfare() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.02;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bell(c, t + i * 0.11, f, 0.15, 0.7));
  [1046.5, 1318.5, 1568].forEach((f) => bell(c, t + 0.5, f, 0.1, 1.4));
}

/** A soft clock tick for the last seconds of a round; `urgent` is higher and louder */
export function playTick(urgent = false) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.01;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "square";
  o.frequency.value = urgent ? 1320 : 990;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(urgent ? 0.08 : 0.05, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.08);
}
