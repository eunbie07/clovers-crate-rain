// Tiny WebAudio synth. Created on the first user gesture; muted state persists locally.

const MUTE_KEY = 'toc-muted';

/** localStorage that never throws (strict webviews / disabled storage): misses read as null. */
export const readStore = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const writeStore = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the setting just won't persist.
  }
};

let ctx: AudioContext | null = null;
let muted = readStore(MUTE_KEY) === '1';

export const unlockAudio = (): void => {
  if (!ctx || ctx.state === 'closed') {
    try {
      ctx = new AudioContext();
    } catch {
      ctx = null;
    }
  }
  // 'suspended', or Safari's 'interrupted' (a call, another app took the audio session).
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
};

/** The page's one AudioContext (null until a gesture unlocked it); the garden synth plays on it too. */
export const audioContext = (): AudioContext | null => ctx;

export const isMuted = (): boolean => muted;

/** Called when sound may start again (unmuted, context resumed): the music re-arms its timer. */
let wake: (() => void) | null = null;
export const setAudioWake = (fn: () => void): void => {
  wake = fn;
};

export const setMuted = (m: boolean): void => {
  muted = m;
  writeStore(MUTE_KEY, m ? '1' : '0');
  wake?.();
};

// Hidden page: silence. Coming back, the garden view (or the next gesture's unlockAudio) resumes it,
// so a paused run stays quiet.
// (Guarded so node unit tests can import this module.)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (ctx && ctx.state === 'running' && document.hidden) void ctx.suspend();
  });
}

const tone = (freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number): void => {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
};

/** One shared second of white noise, made on first use (rock cracks filter it; no per-call allocation). */
let noiseBuf: AudioBuffer | null = null;

/** Filtered noise burst: a rock crack (high band) or rubble crunch (low band). */
const noise = (dur: number, freq: number, q: number, vol: number, delay = 0): void => {
  if (muted || !ctx || ctx.state !== 'running') return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, t0);
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.02);
};

export const sfx = {
  drop: () => tone(220, 0.06, 'triangle', 0.12),
  /** Pitch climbs a whole step per chain step. */
  pop: (step: number) => {
    const f = 392 * Math.pow(2, ((step - 1) * 2) / 12);
    tone(f, 0.14, 'square', 0.07);
    tone(f * 1.5, 0.12, 'triangle', 0.06, 0.03);
  },
  /** Low body hit under deep chain steps (3+). */
  thump: (step: number) => tone(80, 0.18 + 0.03 * step, 'sine', 0.22, 0, 45),
  /** Combo stack gained: a major third higher per stack. */
  comboUp: (n: number) => tone(523 * Math.pow(2, (n * 4) / 12), 0.07, 'triangle', 0.08),
  /** You took the lead: rising three notes. */
  leadUp: () => [523, 659, 784].forEach((f, i) => tone(f, 0.08, 'triangle', 0.09, i * 0.08)),
  /** The rival took the lead: a low two-note sting. */
  leadDown: () => {
    tone(220, 0.12, 'square', 0.06);
    tone(165, 0.18, 'square', 0.06, 0.12);
  },
  /** Last Stand heartbeat, once a second. */
  heartbeat: () => tone(60, 0.12, 'sine', 0.25),
  reject: () => tone(120, 0.1, 'sawtooth', 0.06),
  rise: () => tone(90, 0.25, 'sine', 0.18, 0, 60),
  incoming: () => {
    tone(660, 0.1, 'square', 0.06);
    tone(520, 0.14, 'square', 0.06, 0.12);
  },
  /** Your pops smash queued boulders: a sharp crack with a falling grind under it. */
  smash: () => {
    noise(0.09, 2400, 1.2, 0.22);
    noise(0.16, 700, 0.9, 0.12, 0.02);
    tone(300, 0.08, 'sawtooth', 0.05, 0, 120);
  },
  /** Boulders hit the wall: a low crunch (`heavy`) or a lighter crack. */
  rockCrack: (heavy: boolean) => {
    noise(heavy ? 0.22 : 0.1, heavy ? 420 : 1600, 0.8, heavy ? 0.3 : 0.18);
    if (heavy) tone(110, 0.12, 'triangle', 0.12, 0, 55);
  },
  stoneLand: () => tone(70, 0.3, 'sine', 0.25, 0, 40),
  fanfare: (win: boolean) => {
    const notes = win ? [523, 659, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((n, i) => tone(n, 0.22, 'triangle', 0.1, i * 0.14));
  },
};
