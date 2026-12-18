import { defaultConfig, type AmbienceMix } from "@ves/shared";
import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Background music + fire crackle, generated live with WebAudio: no audio files to
 * download, nothing to license. The music is an original music-box waltz built from
 * a seeded pattern over a simple I-vi-IV-V progression, with a soft bass and echo.
 *
 * The browser only allows sound after a click or key press, so `startAmbience()` is
 * called from the first user gesture. Volumes come from `ambienceMix()` (@ves/shared).
 */

interface AmbienceSettings {
  muted: boolean;
  toggleMuted: () => void;
}

export const useAmbienceStore = create<AmbienceSettings>()(
  persist((set) => ({ muted: false, toggleMuted: () => set((s) => ({ muted: !s.muted })) }), { name: "ves.music" }),
);

let ctx: AudioContext | null = null;
let musicGain: GainNode | null = null;
let fireGain: GainNode | null = null;
let echoIn: GainNode | null = null;
let schedTimer: ReturnType<typeof setInterval> | undefined;
let crackleTimer: ReturnType<typeof setTimeout> | undefined;
let target: AmbienceMix = { music: 0, fire: 0 };

// C major, as MIDI numbers. Chords: C, Am, F, G (one per bar, 3/4 time).
const CHORDS = [
  [60, 64, 67],
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
];
const BASS = [48, 45, 41, 43];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Seeded melody: for each bar, three beats picked from chord tones (+ an octave), sometimes a passing note. */
function buildMelody(bars: number, seed: number): (number | null)[][] {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out: (number | null)[][] = [];
  let prev = 72;
  for (let b = 0; b < bars; b++) {
    const chord = CHORDS[b % CHORDS.length]!;
    const tones = [...chord.map((n) => n + 12), chord[0]! + 24];
    const bar: (number | null)[] = [];
    for (let beat = 0; beat < 6; beat++) {
      // Eighth-note grid; play on most downbeats, fewer offbeats.
      const on = beat % 2 === 0 ? rnd() < 0.9 : rnd() < 0.35;
      if (!on) {
        bar.push(null);
        continue;
      }
      // Prefer the chord tone closest to the previous note (smooth, sing-able line).
      const sorted = [...tones].sort((a, c) => Math.abs(a - prev) - Math.abs(c - prev));
      let n = sorted[rnd() < 0.7 ? 0 : 1]!;
      if (beat % 2 === 1 && rnd() < 0.5) n += rnd() < 0.5 ? 2 : -1; // passing note
      bar.push(n);
      prev = n;
    }
    out.push(bar);
  }
  // Land the phrase on the tonic.
  out[bars - 1] = [72, null, 67, null, 72, null];
  return out;
}

const MELODY = [...buildMelody(8, 1225), ...buildMelody(8, 2512)];

function musicBox(time: number, freq: number, vol: number) {
  if (!ctx || !musicGain || !echoIn) return;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(vol, time + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 1.8);
  const o1 = ctx.createOscillator();
  o1.type = "sine";
  o1.frequency.value = freq;
  const o2 = ctx.createOscillator(); // bright "tine" overtone
  o2.type = "sine";
  o2.frequency.value = freq * 4.02;
  const g2 = ctx.createGain();
  g2.gain.value = 0.18;
  o1.connect(g);
  o2.connect(g2).connect(g);
  g.connect(musicGain);
  g.connect(echoIn);
  o1.start(time);
  o2.start(time);
  o1.stop(time + 1.9);
  o2.stop(time + 1.9);
}

function softBass(time: number, freq: number, length: number) {
  if (!ctx || !musicGain) return;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(0.22, time + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, time + length);
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.value = freq;
  o.connect(g).connect(musicGain);
  o.start(time);
  o.stop(time + length + 0.05);
}

let nextNoteTime = 0;
let step = 0; // eighth notes since start

function schedule() {
  if (!ctx) return;
  const eighth = 60 / defaultConfig.ambience.bpm / 2;
  // Schedule a little ahead so timing stays exact even if the timer is late.
  while (nextNoteTime < ctx.currentTime + 0.25) {
    const barIndex = Math.floor(step / 6) % MELODY.length;
    const inBar = step % 6;
    const n = MELODY[barIndex]![inBar];
    if (n != null) musicBox(nextNoteTime, hz(n), inBar === 0 ? 0.16 : 0.12);
    if (inBar === 0) softBass(nextNoteTime, hz(BASS[barIndex % BASS.length]!), eighth * 6);
    if (inBar === 2 || inBar === 4) {
      const chord = CHORDS[barIndex % CHORDS.length]!;
      musicBox(nextNoteTime, hz(chord[1]!), 0.045);
      musicBox(nextNoteTime, hz(chord[2]!), 0.04);
    }
    nextNoteTime += eighth;
    step++;
  }
}

function noiseBuffer(c: AudioContext, seconds: number, brown: boolean) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

function startFire(c: AudioContext, out: GainNode) {
  // Low rumble of the flames.
  const rumble = c.createBufferSource();
  rumble.buffer = noiseBuffer(c, 4, true);
  rumble.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 700;
  rumble.connect(lp).connect(out);
  rumble.start();
  // Random crackles and pops.
  const white = noiseBuffer(c, 0.5, false);
  const crackle = () => {
    if (!ctx) return;
    if (fireGain && fireGain.gain.value > 0.001) {
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = white;
      const hp = c.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.value = 1800 + Math.random() * 3500;
      hp.Q.value = 1.2;
      const g = c.createGain();
      const v = 0.5 + Math.random() * 1.2;
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.06);
      src.connect(hp).connect(g).connect(out);
      src.start(t, Math.random() * 0.4, 0.1);
    }
    crackleTimer = setTimeout(crackle, 60 + Math.random() * (Math.random() < 0.2 ? 900 : 260));
  };
  crackle();
}

/** Creates the audio graph (call from a click / key press). Safe to call again. */
export function startAmbience() {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  musicGain = ctx.createGain();
  fireGain = ctx.createGain();
  musicGain.gain.value = 0;
  fireGain.gain.value = 0;
  musicGain.connect(ctx.destination);
  fireGain.connect(ctx.destination);

  // Simple echo for a little "music box in a big room" feel.
  echoIn = ctx.createGain();
  echoIn.gain.value = 0.35;
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.31;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 2600;
  echoIn.connect(delay);
  delay.connect(tone).connect(fb).connect(delay);
  tone.connect(musicGain);

  startFire(ctx, fireGain);
  nextNoteTime = ctx.currentTime + 0.1;
  schedTimer = setInterval(schedule, 80);
  applyMix(target);
}

/** Fades music and fire to `mix` (works before start: applied once audio starts). */
export function applyMix(mix: AmbienceMix) {
  target = mix;
  if (!ctx || !musicGain || !fireGain) return;
  const tc = defaultConfig.ambience.fadeSeconds / 3;
  musicGain.gain.setTargetAtTime(mix.music, ctx.currentTime, tc);
  fireGain.gain.setTargetAtTime(mix.fire, ctx.currentTime, tc);
}

/** Stops everything (leaving the game screen). */
export function stopAmbience() {
  clearInterval(schedTimer);
  clearTimeout(crackleTimer);
  void ctx?.close();
  ctx = musicGain = fireGain = echoIn = null;
  step = 0;
}
