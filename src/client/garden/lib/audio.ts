// Tiny WebAudio synth (adapted from the 2D game), plus noise bursts for impacts and launches.
// Created on the first user gesture; muted state persists locally.

// Crate Rain on Reddit: storage and the mute switch are the host app's (src/client/audio.ts), so
// one mute choice covers the whole page.
// The AudioContext is the host's too (one context per page).
import { audioContext, isMuted, readStore, setMuted, unlockAudio as unlockHost, writeStore } from '../../audio';

export { isMuted, readStore, setMuted, writeStore };

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export const unlockAudio = (): void => {
  unlockHost();
  ctx = audioContext();
  if (ctx && !noise) {
    try {
      const len = ctx.sampleRate;
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      noise = null;
    }
  }
};

export const suspendAudio = (on: boolean): void => {
  if (!ctx) return;
  if (on) void ctx.suspend();
  else void ctx.resume();
};

const live = (): AudioContext | null => (isMuted() || !ctx || ctx.state !== 'running' ? null : ctx);

export const tone = (freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number): void => {
  const c = live();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
};

/** Filtered noise burst: low for crashes, swept band for whooshes. */
export const hiss = (dur: number, vol: number, f0: number, f1: number, type: BiquadFilterType = 'lowpass', delay = 0): void => {
  const c = live();
  if (!c || !noise) return;
  const t0 = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noise;
  const filt = c.createBiquadFilter();
  filt.type = type;
  filt.frequency.setValueAtTime(f0, t0);
  filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  filt.Q.value = type === 'bandpass' ? 2.5 : 0.7;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.03, dur * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filt).connect(gain).connect(c.destination);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.02);
};

export const sfx = {
  drop: () => tone(220, 0.06, 'triangle', 0.12),
  land: () => {
    tone(110, 0.09, 'sine', 0.16, 0, 70);
    hiss(0.08, 0.05, 900, 300);
  },
  /** Pitch climbs a whole step per chain step. */
  pop: (step: number) => {
    const f = 392 * Math.pow(2, ((step - 1) * 2) / 12);
    tone(f, 0.14, 'square', 0.06);
    tone(f * 1.5, 0.12, 'triangle', 0.06, 0.03);
    hiss(0.12, 0.05, 3000, 800, 'bandpass');
  },
  thump: (step: number) => tone(80, 0.18 + 0.03 * step, 'sine', 0.22, 0, 45),
  comboUp: (n: number) => tone(523 * Math.pow(2, (n * 4) / 12), 0.07, 'triangle', 0.08),
  leadUp: () => [523, 659, 784].forEach((f, i) => tone(f, 0.08, 'triangle', 0.09, i * 0.08)),
  leadDown: () => {
    tone(220, 0.12, 'square', 0.06);
    tone(165, 0.18, 'square', 0.06, 0.12);
  },
  heartbeat: () => tone(60, 0.12, 'sine', 0.25),
  reject: () => tone(120, 0.1, 'sawtooth', 0.06),
  rise: () => {
    tone(90, 0.3, 'sine', 0.18, 0, 60);
    hiss(0.35, 0.05, 400, 120);
  },
  incoming: () => {
    tone(660, 0.1, 'square', 0.05);
    tone(520, 0.14, 'square', 0.05, 0.12);
  },
  /** Trebuchet release: creak and a rising whoosh. */
  launch: () => {
    tone(140, 0.25, 'sawtooth', 0.04, 0, 90);
    hiss(0.7, 0.08, 300, 2400, 'bandpass', 0.05);
  },
  /** Your shot leaves the wall. */
  shoot: () => hiss(0.35, 0.05, 2400, 500, 'bandpass'),
  smash: () => {
    tone(300, 0.08, 'sawtooth', 0.06, 0, 120);
    hiss(0.25, 0.14, 2500, 300);
  },
  crash: (big: boolean) => {
    tone(60, big ? 0.6 : 0.4, 'sine', 0.3, 0, 32);
    hiss(big ? 0.9 : 0.55, big ? 0.3 : 0.2, 1800, 90);
  },
  /** Far-off impact on the rival fortress. */
  farHit: () => hiss(0.5, 0.07, 700, 80),
  fanfare: (win: boolean) => {
    const notes = win ? [523, 659, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((n, i) => tone(n, 0.22, 'triangle', 0.1, i * 0.14));
  },
};
