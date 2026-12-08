// Background music: an original, fully synthesized garden loop (no files, no samples).
// G major, 108 BPM, 8 bars of 4/4 on a 16th-note grid. Parts: plucky triangle lead with a touch of
// vibrato, soft triangle bass on roots and fifths, a quiet filtered-noise shaker/woodblock tick, and
// (Sundown only) a rising sine counter-line. Everything runs through one bus -> gentle low-pass,
// with a dotted-eighth feedback delay on the lead and counter.
//
// A look-ahead scheduler (25 ms timer, 120 ms horizon against AudioContext.currentTime) reads the
// precomputed step tables below. Scene changes land on the next bar (Sundown: the next beat) with
// short gain crossfades. Every note's nodes are stopped at their end and disconnected by the sweep.
//
// The engine takes its AudioContext and flags through `MusicDeps` so the unit tests can drive it with
// a fake context; the module-level API wires it to the host audio module (one context, one mute).

import { audioContext, isMuted, readStore, setAudioWake, unlockAudio, writeStore } from './audio.ts';

export type MusicScene = 'menu' | 'run' | 'sundown' | 'result' | 'off';
type Texture = 'menu' | 'run' | 'sundown' | 'result';
export type Part = 'lead' | 'bass' | 'counter' | 'tick' | 'chord';

// --- Composition -------------------------------------------------------------------------------

export const BPM = 108;
/** Sundown plays the same tune 8% faster. */
export const SUNDOWN_RATE = 1.08;
export const STEPS_PER_BAR = 16;
export const LOOP_BARS = 8;
export const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;
/** G major pitch classes (G A B C D E F#). */
export const SCALE_PCS: readonly number[] = [7, 9, 11, 0, 2, 4, 6];

/** One note: [step within the bar (0-15), MIDI note, length in 16th steps]. */
export type Note = readonly [number, number, number];

// Chords, one per bar: G | C | Em | D | G | C | D | G.
export const LEAD_BARS: readonly (readonly Note[])[] = [
  [[0, 74, 2], [2, 71, 1], [3, 74, 1], [4, 79, 3], [8, 78, 2], [10, 76, 2], [12, 74, 4]],
  [[0, 72, 2], [2, 76, 1], [3, 72, 1], [4, 67, 3], [8, 69, 2], [10, 71, 2], [12, 72, 4]],
  [[0, 71, 2], [2, 67, 1], [3, 71, 1], [4, 76, 3], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 69, 2]],
  [[0, 66, 2], [2, 69, 2], [4, 74, 4], [8, 72, 2], [10, 71, 2], [12, 69, 4]],
  [[0, 74, 2], [2, 71, 1], [3, 74, 1], [4, 79, 3], [8, 81, 2], [10, 79, 2], [12, 76, 2], [14, 74, 2]],
  [[0, 76, 2], [2, 72, 1], [3, 76, 1], [4, 79, 2], [6, 76, 2], [8, 72, 2], [10, 69, 2], [12, 67, 4]],
  [[0, 69, 2], [2, 71, 2], [4, 72, 2], [6, 74, 2], [8, 78, 3], [12, 76, 2], [14, 78, 2]],
  [[0, 79, 6], [8, 74, 2], [10, 71, 2], [12, 67, 4]],
];

const bassBar = (root: number, fifth: number, last = root): Note[] => [
  [0, root, 3],
  [6, fifth, 2],
  [8, root, 3],
  [12, last, 3],
];
export const BASS_BARS: readonly (readonly Note[])[] = [
  bassBar(43, 50, 50),
  bassBar(48, 43, 43),
  bassBar(40, 47, 47),
  bassBar(38, 45, 45),
  bassBar(43, 50, 50),
  bassBar(48, 43, 43),
  bassBar(38, 45, 45),
  bassBar(43, 50, 38),
];

/** Sundown's rising counter-line: chord tones climbing in eighths. */
const climb = (a: number, b: number, c: number, d: number, e: number): Note[] => [
  [0, a, 2],
  [2, b, 2],
  [4, c, 2],
  [6, d, 2],
  [8, b, 2],
  [10, c, 2],
  [12, d, 2],
  [14, e, 2],
];
export const COUNTER_BARS: readonly (readonly Note[])[] = [
  climb(55, 59, 62, 67, 71),
  climb(55, 60, 64, 67, 72),
  climb(55, 59, 64, 67, 71),
  climb(54, 57, 62, 66, 69),
  climb(55, 59, 62, 67, 71),
  climb(55, 60, 64, 67, 72),
  climb(54, 57, 62, 66, 69),
  climb(55, 59, 62, 67, 71),
];

/** Tick, one bar repeated: [step, kind (1 shaker, 2 woodblock), velocity 0-1]. */
export const TICK_BAR: readonly (readonly [number, number, number])[] = [
  [0, 1, 0.5],
  [2, 1, 1],
  [4, 2, 1],
  [6, 1, 1],
  [8, 1, 0.5],
  [10, 1, 1],
  [12, 2, 1],
  [14, 1, 1],
  [15, 1, 0.4],
];

/** The result card's soft resolving chord (G major, open voicing). */
export const RESULT_CHORD: readonly number[] = [43, 55, 59, 62, 67];

/** Per-scene part gains (0 = the part is not scheduled at all). */
export const ARRANGEMENT: Readonly<Record<Texture, Readonly<Record<Part, number>>>> = {
  menu: { lead: 0.7, bass: 0.7, counter: 0, tick: 0, chord: 0 },
  run: { lead: 1, bass: 1, counter: 0, tick: 1, chord: 0 },
  sundown: { lead: 1, bass: 1, counter: 1, tick: 1.15, chord: 0 },
  result: { lead: 0, bass: 0, counter: 0, tick: 0, chord: 1 },
};

// --- Sound design constants (shared with docs/shots-garden/music-render.mjs) ---------------------

/** Bus level: keeps the music roughly 18 dB under the effects' typical 0.1-0.25 peaks. */
export const MUSIC_LEVEL = 0.16;
export const LEAD_PEAK = 0.3;
export const BASS_PEAK = 0.34;
export const COUNTER_PEAK = 0.12;
export const SHAKER_PEAK = 0.08;
export const WOOD_PEAK = 0.1;
export const CHORD_PEAK = 0.08;
export const PLUCK = { attack: 0.006, sustain: 0.3, decay: 0.16, release: 0.06 };
export const BASS_ENV = { attack: 0.012, sustain: 0.6, release: 0.05 };
export const SHAKER = { freq: 3200, q: 1.4, dur: 0.05 };
export const WOOD = { freq: 1250, q: 8, dur: 0.035 };
export const LOWPASS = { freq: 4200, q: 0.6 };
/** Delay: a dotted eighth (3 steps), fed by lead and counter. */
export const DELAY = { steps: 3, send: 0.22, feedback: 0.3 };
export const CHORD_ENV = { attack: 0.3, hold: 1.8, end: 2.8 };
/** Seconds the result chord holds before the menu texture returns (on the next bar). */
export const RESULT_HOLD = 3.2;
export const LOOKAHEAD = 0.12;
export const TICK_MS = 25;

export const stepSeconds = (sundown: boolean): number => 60 / (BPM * (sundown ? SUNDOWN_RATE : 1)) / 4;
export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Lead vibrato in cents at `t` seconds into a held note: none for 0.12 s, then 5.5 Hz, 8 cents. */
export const vibratoCents = (t: number): number =>
  t < 0.12 ? 0 : 8 * Math.min(1, (t - 0.12) / 0.1) * Math.sin(2 * Math.PI * 5.5 * (t - 0.12));

// --- Precomputed step tables -------------------------------------------------------------------

export interface StepTable {
  /** MIDI note starting at each loop step (0 = none). */
  midi: Int16Array;
  /** Length in steps of that note. */
  len: Int8Array;
}

const flatten = (bars: readonly (readonly Note[])[]): StepTable => {
  const midi = new Int16Array(LOOP_STEPS);
  const len = new Int8Array(LOOP_STEPS);
  bars.forEach((bar, b) => {
    for (const [s, m, l] of bar) {
      midi[b * STEPS_PER_BAR + s] = m;
      len[b * STEPS_PER_BAR + s] = l;
    }
  });
  return { midi, len };
};

export const LEAD = flatten(LEAD_BARS);
export const BASS = flatten(BASS_BARS);
export const COUNTER = flatten(COUNTER_BARS);
export const TICK_KIND = new Int8Array(LOOP_STEPS);
export const TICK_VEL = new Float32Array(LOOP_STEPS);
for (let b = 0; b < LOOP_BARS; b++) {
  for (const [s, k, v] of TICK_BAR) {
    TICK_KIND[b * STEPS_PER_BAR + s] = k;
    TICK_VEL[b * STEPS_PER_BAR + s] = v;
  }
}
const HZ = new Float32Array(128);
for (let m = 0; m < 128; m++) HZ[m] = midiHz(m);

/** Vibrato detune curves for held lead notes (3+ steps), per [tempo][length]. */
const VIB_POINTS = 48;
const VIBRATO: Float32Array<ArrayBuffer>[][] = [false, true].map((sd) => {
  const out: Float32Array<ArrayBuffer>[] = [];
  for (let l = 0; l <= STEPS_PER_BAR; l++) {
    const c = new Float32Array(VIB_POINTS);
    const dur = l * stepSeconds(sd);
    for (let i = 0; i < VIB_POINTS; i++) c[i] = vibratoCents((i / (VIB_POINTS - 1)) * dur);
    out.push(c);
  }
  return out;
});

// --- Minimal Web Audio surface (the real AudioContext satisfies it; tests pass a fake) ------------

export interface ParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
  exponentialRampToValueAtTime(v: number, t: number): unknown;
  setTargetAtTime(v: number, t: number, tau: number): unknown;
  setValueCurveAtTime(curve: Float32Array<ArrayBuffer>, t: number, dur: number): unknown;
  cancelScheduledValues(t: number): unknown;
}
export interface NodeLike {
  connect(dest: NodeLike | ParamLike): unknown;
  disconnect(): void;
}
export interface SourceLike extends NodeLike {
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}
export interface OscLike extends SourceLike {
  type: OscillatorType;
  frequency: ParamLike;
  detune: ParamLike;
}
export interface GainLike extends NodeLike {
  gain: ParamLike;
}
export interface FilterLike extends NodeLike {
  type: BiquadFilterType;
  frequency: ParamLike;
  Q: ParamLike;
}
export interface DelayLike extends NodeLike {
  delayTime: ParamLike;
}
export interface BufferLike {
  getChannelData(ch: number): Float32Array;
}
export interface BufferSourceLike extends SourceLike {
  buffer: BufferLike | null;
}
export interface MusicCtx {
  readonly currentTime: number;
  readonly state: AudioContextState;
  readonly sampleRate: number;
  readonly destination: NodeLike;
  createOscillator(): OscLike;
  createGain(): GainLike;
  createBiquadFilter(): FilterLike;
  createDelay(maxDelayTime?: number): DelayLike;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): BufferSourceLike;
}

export interface MusicDeps {
  context: () => MusicCtx | null;
  /** Create/resume the shared context (called on the first user gesture). */
  unlock: () => void;
  muted: () => boolean;
  hidden: () => boolean;
  enabled: () => boolean;
}

interface Graph {
  ctx: MusicCtx;
  bus: GainLike;
  filter: FilterLike;
  send: GainLike;
  delay: DelayLike;
  feedback: GainLike;
  parts: Record<Part, GainLike>;
  noise: BufferLike;
}

const PART_NAMES: readonly Part[] = ['lead', 'bass', 'counter', 'tick', 'chord'];
const POOL = 24;
const FADE_TAU = 0.03;
const OFF_TAU = 0.08;

export class MusicEngine {
  scene: MusicScene = 'off';
  /** The scene whose arrangement is applied (lags `scene` until the next bar/beat). */
  applied: MusicScene = 'off';
  /** What is actually playing: 'result' turns into 'menu' after the hold. */
  texture: Texture = 'menu';
  started = false;
  playing = false;
  step = 0;
  nextTime = 0;
  sundown = false;
  resultUntil = 0;
  /** Number of notes scheduled so far (tests and diagnostics). */
  scheduled = 0;
  private g: Graph | null = null;
  private readonly vEnd = new Float64Array(POOL);
  private readonly vA: (SourceLike | null)[] = new Array<SourceLike | null>(POOL).fill(null);
  private readonly vB: (NodeLike | null)[] = new Array<NodeLike | null>(POOL).fill(null);
  private readonly vC: (NodeLike | null)[] = new Array<NodeLike | null>(POOL).fill(null);
  private readonly deps: MusicDeps;

  constructor(deps: MusicDeps) {
    this.deps = deps;
  }

  setScene(s: MusicScene): void {
    this.scene = s;
  }

  /** First user gesture: audio may start from here on. */
  gesture(): void {
    this.started = true;
    try {
      this.deps.unlock();
    } catch {
      // No Web Audio: stay silent.
    }
  }

  /** Live voices (notes whose nodes are not yet disconnected). */
  voices(): number {
    let n = 0;
    for (let i = 0; i < POOL; i++) if (this.vA[i]) n++;
    return n;
  }

  /** Nothing to do until a scene other than 'off' is requested. */
  idle(): boolean {
    return this.scene === 'off' && !this.playing;
  }

  /**
   * Nothing will sound until something outside changes (mute, music switch, page visibility, the
   * context resuming): the page timer can stop and be re-armed by wakeMusic(). Released voices are
   * swept first (a suspended context's clock is frozen, so its voices wait for the resume).
   */
  dormant(): boolean {
    if (this.playing) return false;
    const c = this.deps.context();
    if (!this.started || !c || c.state !== 'running') return true;
    return (this.deps.muted() || this.deps.hidden() || !this.deps.enabled()) && this.voices() === 0;
  }

  tick(): void {
    const c = this.deps.context();
    if (this.g && (c !== this.g.ctx || c.state === 'closed')) this.dropGraph();
    if (!c || c.state !== 'running' || !this.started) {
      this.playing = false;
      return;
    }
    const now = c.currentTime;
    if (this.deps.hidden() || this.deps.muted() || !this.deps.enabled() || this.scene === 'off') {
      if (this.playing && this.g) this.fadeBus(0, now, this.scene === 'off' ? OFF_TAU : FADE_TAU);
      this.playing = false;
      if (this.g) this.sweep(now);
      return;
    }
    if (!this.g) this.g = this.build(c);
    this.sweep(now);
    if (!this.playing) {
      // (Re)start on a bar line a moment from now; the arrangement is applied on that first step.
      this.playing = true;
      this.nextTime = now + 0.06;
      this.step = (Math.ceil(this.step / STEPS_PER_BAR) * STEPS_PER_BAR) % LOOP_STEPS;
      this.applied = 'off';
      this.fadeBus(MUSIC_LEVEL, this.nextTime, OFF_TAU);
    }
    while (this.nextTime < now + LOOKAHEAD) this.scheduleStep(this.g);
  }

  /** Immediate teardown: every voice stopped and disconnected, graph dropped. */
  stop(): void {
    this.dropGraph();
    this.scene = 'off';
    this.applied = 'off';
    this.playing = false;
  }

  private scheduleStep(g: Graph): void {
    const t = this.nextTime;
    if (this.scene !== this.applied) {
      const onBar = this.step % STEPS_PER_BAR === 0;
      const onBeat = this.step % 4 === 0;
      if (this.applied === 'off' || onBar || (this.scene === 'sundown' && onBeat)) this.apply(g, this.scene, t);
    } else if (this.texture === 'result' && t >= this.resultUntil && this.step % STEPS_PER_BAR === 0) {
      this.step = 0;
      this.setTexture(g, 'menu', t);
    }
    const s = this.step;
    const arr = ARRANGEMENT[this.texture];
    const dur = stepSeconds(this.sundown);
    const lead = LEAD.midi[s] ?? 0;
    const bass = BASS.midi[s] ?? 0;
    const counter = COUNTER.midi[s] ?? 0;
    const tick = TICK_KIND[s] ?? 0;
    if (arr.lead > 0 && lead > 0) this.pluck(g, 'lead', lead, LEAD.len[s] ?? 1, t, dur);
    if (arr.bass > 0 && bass > 0) this.pluck(g, 'bass', bass, BASS.len[s] ?? 1, t, dur);
    if (arr.counter > 0 && counter > 0) this.pluck(g, 'counter', counter, COUNTER.len[s] ?? 1, t, dur);
    if (arr.tick > 0 && tick > 0) this.tickNote(g, tick, TICK_VEL[s] ?? 0, t);
    this.nextTime = t + dur;
    this.step = (s + 1) % LOOP_STEPS;
  }

  private apply(g: Graph, s: MusicScene, t: number): void {
    this.applied = s;
    if (s === 'off') return;
    if (s === 'result') {
      this.step = 0;
      this.resultUntil = t + RESULT_HOLD;
      this.setTexture(g, 'result', t);
      for (const m of RESULT_CHORD) this.chordNote(g, m, t);
      return;
    }
    this.setTexture(g, s, t);
  }

  private setTexture(g: Graph, tex: Texture, t: number): void {
    this.texture = tex;
    this.sundown = tex === 'sundown';
    const arr = ARRANGEMENT[tex];
    for (const p of PART_NAMES) {
      const gain = g.parts[p].gain;
      gain.cancelScheduledValues(t);
      gain.setTargetAtTime(arr[p], t, FADE_TAU);
    }
    g.delay.delayTime.setTargetAtTime(DELAY.steps * stepSeconds(this.sundown), t, 0.05);
  }

  private fadeBus(level: number, t: number, tau: number): void {
    if (!this.g) return;
    const gain = this.g.bus.gain;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(level, t, tau);
  }

  private build(c: MusicCtx): Graph {
    const bus = c.createGain();
    bus.gain.value = 0;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = LOWPASS.freq;
    filter.Q.value = LOWPASS.q;
    const send = c.createGain();
    send.gain.value = DELAY.send;
    const delay = c.createDelay(1);
    delay.delayTime.value = DELAY.steps * stepSeconds(false);
    const feedback = c.createGain();
    feedback.gain.value = DELAY.feedback;
    bus.connect(filter);
    filter.connect(c.destination);
    send.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(bus);
    const mk = (toDelay: boolean): GainLike => {
      const p = c.createGain();
      p.gain.value = 0;
      p.connect(bus);
      if (toDelay) p.connect(send);
      return p;
    };
    const parts: Record<Part, GainLike> = { lead: mk(true), bass: mk(false), counter: mk(true), tick: mk(false), chord: mk(false) };
    const noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return { ctx: c, bus, filter, send, delay, feedback, parts, noise };
  }

  private dropGraph(): void {
    for (let i = 0; i < POOL; i++) this.kill(i, true);
    const g = this.g;
    this.g = null;
    this.playing = false;
    if (!g) return;
    for (const n of [g.bus, g.filter, g.send, g.delay, g.feedback, ...PART_NAMES.map((p) => g.parts[p])]) {
      try {
        n.disconnect();
      } catch {
        // Already gone with a closed context.
      }
    }
  }

  private slot(): number {
    let best = 0;
    for (let i = 0; i < POOL; i++) {
      if (!this.vA[i]) return i;
      if ((this.vEnd[i] ?? 0) < (this.vEnd[best] ?? 0)) best = i;
    }
    this.kill(best, true);
    return best;
  }

  private hold(a: SourceLike, b: NodeLike, c: NodeLike | null, end: number): void {
    const i = this.slot();
    this.vA[i] = a;
    this.vB[i] = b;
    this.vC[i] = c;
    this.vEnd[i] = end;
    this.scheduled++;
  }

  private kill(i: number, stopNow: boolean): void {
    const a = this.vA[i];
    if (!a) return;
    try {
      if (stopNow) a.stop();
      a.disconnect();
      this.vB[i]?.disconnect();
      this.vC[i]?.disconnect();
    } catch {
      // A node of a closed context: nothing left to free.
    }
    this.vA[i] = null;
    this.vB[i] = null;
    this.vC[i] = null;
  }

  private sweep(now: number): void {
    for (let i = 0; i < POOL; i++) if (this.vA[i] && (this.vEnd[i] ?? 0) <= now) this.kill(i, false);
  }

  private pluck(g: Graph, part: Part, m: number, len: number, t: number, stepDur: number): void {
    const c = g.ctx;
    const dur = len * stepDur;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = part === 'counter' ? 'sine' : 'triangle';
    osc.frequency.value = HZ[m] ?? 440;
    const e = env.gain;
    e.setValueAtTime(0, t);
    let end: number;
    if (part === 'bass') {
      e.linearRampToValueAtTime(BASS_PEAK, t + BASS_ENV.attack);
      e.exponentialRampToValueAtTime(BASS_PEAK * BASS_ENV.sustain, t + dur * 0.6);
      end = t + dur + BASS_ENV.release;
    } else {
      const peak = part === 'lead' ? LEAD_PEAK : COUNTER_PEAK;
      e.linearRampToValueAtTime(peak, t + PLUCK.attack);
      e.exponentialRampToValueAtTime(peak * PLUCK.sustain, t + Math.min(PLUCK.decay, dur * 0.7));
      end = t + dur + PLUCK.release;
      const vib = part === 'lead' && len >= 3 ? VIBRATO[this.sundown ? 1 : 0]?.[len] : undefined;
      if (vib) osc.detune.setValueCurveAtTime(vib, t, dur);
    }
    e.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(env);
    env.connect(g.parts[part]);
    osc.start(t);
    osc.stop(end + 0.02);
    this.hold(osc, env, null, end + 0.05);
  }

  private tickNote(g: Graph, kind: number, vel: number, t: number): void {
    const c = g.ctx;
    const spec = kind === 2 ? WOOD : SHAKER;
    const src = c.createBufferSource();
    src.buffer = g.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = spec.freq;
    f.Q.value = spec.q;
    const env = c.createGain();
    const e = env.gain;
    e.setValueAtTime(0, t);
    e.linearRampToValueAtTime((kind === 2 ? WOOD_PEAK : SHAKER_PEAK) * vel, t + 0.002);
    e.exponentialRampToValueAtTime(0.0001, t + spec.dur);
    src.connect(f);
    f.connect(env);
    env.connect(g.parts.tick);
    // Offset by step so successive ticks read different noise.
    src.start(t, (this.step % 16) * 0.05);
    src.stop(t + spec.dur + 0.02);
    this.hold(src, f, env, t + spec.dur + 0.05);
  }

  private chordNote(g: Graph, m: number, t: number): void {
    const c = g.ctx;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = HZ[m] ?? 440;
    const e = env.gain;
    e.setValueAtTime(0, t);
    e.linearRampToValueAtTime(CHORD_PEAK, t + CHORD_ENV.attack);
    e.setValueAtTime(CHORD_PEAK, t + CHORD_ENV.hold);
    e.exponentialRampToValueAtTime(0.0001, t + CHORD_ENV.end);
    osc.connect(env);
    env.connect(g.parts.chord);
    osc.start(t);
    osc.stop(t + CHORD_ENV.end + 0.02);
    this.hold(osc, env, null, t + CHORD_ENV.end + 0.05);
  }
}

// --- Page wiring ---------------------------------------------------------------------------------

const MUSIC_KEY = 'crate-music';
let musicOn = readStore(MUSIC_KEY) !== '0';

export const isMusicEnabled = (): boolean => musicOn;

/** Separate "music off" preference (effects keep playing); the shared mute still silences both. */
export const setMusicEnabled = (on: boolean): void => {
  musicOn = on;
  writeStore(MUSIC_KEY, on ? '1' : '0');
  wakeMusic();
};

const engine = new MusicEngine({
  context: () => {
    try {
      return audioContext();
    } catch {
      return null;
    }
  },
  unlock: unlockAudio,
  muted: isMuted,
  hidden: () => typeof document !== 'undefined' && document.hidden,
  enabled: isMusicEnabled,
});

let timer: ReturnType<typeof setInterval> | null = null;
let armed = false;

const run = (): void => {
  try {
    engine.tick();
  } catch {
    // Never let the music break the game.
  }
  if ((engine.idle() || engine.dormant()) && timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  const c = audioContext();
  if (c && c !== watched) {
    watched = c;
    c.addEventListener('statechange', wakeMusic);
  }
};

const ensureTimer = (): void => {
  if (timer === null && engine.started) timer = setInterval(run, TICK_MS);
};

/** The context whose state changes (resume, Safari interruption) re-arm the timer. */
let watched: AudioContext | null = null;

/** Something that may let the music sound again changed: re-arm the timer (it stops itself when dormant). */
const wakeMusic = (): void => {
  if (engine.scene === 'off' && !engine.playing) return;
  ensureTimer();
};

setAudioWake(wakeMusic);
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wakeMusic);

const onGesture = (): void => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
  }
  engine.gesture();
  ensureTimer();
  run();
};

/** Switch the music scene; it takes effect on the next bar (Sundown: next beat). Audio starts on the first gesture. */
export const setMusicScene = (scene: MusicScene): void => {
  engine.setScene(scene);
  if (scene === 'off') {
    run();
    return;
  }
  if (!engine.started && !armed && typeof window !== 'undefined') {
    armed = true;
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
  }
  ensureTimer();
};

/** Immediate teardown: nothing left scheduled or connected. */
export const stopMusic = (): void => {
  if (timer !== null) clearInterval(timer);
  timer = null;
  engine.stop();
};
