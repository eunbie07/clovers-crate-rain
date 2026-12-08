// Background music: an original, fully synthesized garden loop (no files, no samples).
// G major, 8 bars of 4/4 on a 16th-note grid. The menu is relaxed (104 BPM: plucky triangle lead,
// sparse bass). A run is a 45-second race, so its music drives and builds on its own clock:
//   phase A (0-15 s, 122 BPM): lead, pulsing eighth-note bass (root/fifth/octave), a soft kick on
//     beats 1 and 3, accented sixteenth shaker with woodblock backbeats;
//   phase B (15-30 s): + an off-beat pluck arpeggio, the low-pass opens a little;
//   phase C (30-45 s): tempo eases up 7% over two bars, + an octave-up sine doubling of the lead,
//     the rising counter-line and a quiet sixteenth hi tick; the last 5 s add a filtered-noise riser
//     that ends exactly at 45 s.
// Phases change on bar lines with gain crossfades. 'sundown' (the host's final stretch on some days)
// forces phase C on the next beat; the tempo target is absolute, so the raise never stacks. Pausing
// ('off') keeps the run clock; 'menu', 'result' or stopMusic() start a new build.
//
// A look-ahead scheduler (25 ms timer, 120 ms horizon against AudioContext.currentTime) reads the
// precomputed step tables below. Every note's nodes are stopped at their end and disconnected by
// the sweep. The engine takes its AudioContext and flags through `MusicDeps` so the unit tests can
// drive it with a fake context; the module-level API wires it to the host audio module.

import { audioContext, isMuted, readStore, setAudioWake, unlockAudio, writeStore } from './audio.ts';

export type MusicScene = 'menu' | 'run' | 'sundown' | 'result' | 'off';
/** The arrangement playing: menu, the three run phases, result. */
export type Mix = 'menu' | 'runA' | 'runB' | 'runC' | 'result';
export type Part = 'lead' | 'bass' | 'counter' | 'tick' | 'chord' | 'kick' | 'arp' | 'lead2' | 'hat' | 'riser';

// --- Composition -------------------------------------------------------------------------------

export const MENU_BPM = 104;
export const RUN_BPM = 122;
/** Phase C (and Sundown) tempo factor over RUN_BPM, reached over RAMP_BARS bars. */
export const RUSH_RATE = 1.07;
export const RAMP_BARS = 2;
export const STEPS_PER_BAR = 16;
export const LOOP_BARS = 8;
export const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;
/** Run timeline in seconds of run clock (paused time excluded). */
export const RUN_SECONDS = 45;
export const PHASE_B_AT = 15;
export const PHASE_C_AT = 30;
export const RISER_AT = 40;
/** syncRun() leaves the run clock alone while it is within this of the game's (seconds). */
export const RESYNC_S = 0.15;
/** setMusicIntensity() at or above this pushes the arrangement one phase early. */
export const INTENSITY_PUSH = 0.5;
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

/** Menu bass: sparse roots and fifths. */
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

/** Run bass: a steady eighth-note pulse moving root, fifth and octave. */
const pulseBar = (r: number, f: number): Note[] => [
  [0, r, 2],
  [2, r, 2],
  [4, f, 2],
  [6, r, 2],
  [8, r + 12, 2],
  [10, r, 2],
  [12, f, 2],
  [14, r + 12, 2],
];
export const PULSE_BARS: readonly (readonly Note[])[] = [
  pulseBar(43, 50),
  pulseBar(48, 55),
  pulseBar(40, 47),
  pulseBar(38, 45),
  pulseBar(43, 50),
  pulseBar(48, 55),
  pulseBar(38, 45),
  pulseBar(43, 50),
];

/** Phase B: off-beat eighth plucks on chord tones. */
const arpBar = (a: number, b: number, c: number): Note[] => [
  [2, a, 2],
  [6, b, 2],
  [10, c, 2],
  [14, b, 2],
];
export const ARP_BARS: readonly (readonly Note[])[] = [
  arpBar(67, 71, 74),
  arpBar(67, 72, 76),
  arpBar(67, 71, 76),
  arpBar(66, 69, 74),
  arpBar(67, 71, 74),
  arpBar(67, 72, 76),
  arpBar(66, 69, 74),
  arpBar(67, 71, 74),
];

/** Phase C's rising counter-line: chord tones climbing in eighths. */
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

/** Shaker on every sixteenth with accents, woodblock backbeats: [step, kind (1 shaker, 2 woodblock), velocity 0-1]. */
export const TICK_BAR: readonly (readonly [number, number, number])[] = [
  [0, 1, 0.55], [1, 1, 0.3], [2, 1, 0.9], [3, 1, 0.35],
  [4, 2, 1], [5, 1, 0.3], [6, 1, 0.9], [7, 1, 0.35],
  [8, 1, 0.55], [9, 1, 0.3], [10, 1, 0.9], [11, 1, 0.35],
  [12, 2, 1], [13, 1, 0.3], [14, 1, 0.9], [15, 1, 0.45],
];
/** Kick thumps (beats 1 and 3). */
export const KICK_STEPS: readonly number[] = [0, 8];
/** Phase C hi tick velocity per sixteenth. */
export const HAT_VEL: readonly number[] = [0.5, 0.3, 0.8, 0.35, 0.5, 0.3, 0.8, 0.35, 0.5, 0.3, 0.8, 0.35, 0.5, 0.3, 0.8, 0.5];

/** The result card's soft resolving chord (G major, open voicing). */
export const RESULT_CHORD: readonly number[] = [43, 55, 59, 62, 67];

/** Per-mix part gains (0 = the part is not scheduled at all). */
export const ARRANGEMENT: Readonly<Record<Mix, Readonly<Record<Part, number>>>> = {
  menu: { lead: 0.7, bass: 0.7, counter: 0, tick: 0, chord: 0, kick: 0, arp: 0, lead2: 0, hat: 0, riser: 0 },
  runA: { lead: 1, bass: 1, counter: 0, tick: 1, chord: 0, kick: 1, arp: 0, lead2: 0, hat: 0, riser: 0 },
  runB: { lead: 1, bass: 1, counter: 0, tick: 1, chord: 0, kick: 1, arp: 1, lead2: 0, hat: 0, riser: 0 },
  runC: { lead: 1, bass: 1, counter: 1, tick: 1, chord: 0, kick: 1, arp: 1, lead2: 1, hat: 1, riser: 1 },
  result: { lead: 0, bass: 0, counter: 0, tick: 0, chord: 1, kick: 0, arp: 0, lead2: 0, hat: 0, riser: 0 },
};
/** Bus low-pass cutoff per mix (Hz): phase B opens it a little, phase C a little more. */
export const LOWPASS_HZ: Readonly<Record<Mix, number>> = { menu: 4200, runA: 3800, runB: 4600, runC: 5200, result: 4200 };
export const RUN_MIXES: readonly Mix[] = ['runA', 'runB', 'runC'];

// --- Sound design constants (shared with docs/shots-garden/music-render.mjs) ---------------------

/** Bus level: keeps the music roughly 18 dB under the effects' typical 0.1-0.25 peaks. */
export const MUSIC_LEVEL = 0.16;
export const LEAD_PEAK = 0.3;
export const BASS_PEAK = 0.34;
export const PULSE_PEAK = 0.24;
export const COUNTER_PEAK = 0.12;
export const ARP_PEAK = 0.13;
export const LEAD2_PEAK = 0.1;
export const SHAKER_PEAK = 0.08;
export const WOOD_PEAK = 0.1;
export const HAT_PEAK = 0.04;
export const CHORD_PEAK = 0.08;
export const PLUCK = { attack: 0.006, sustain: 0.3, decay: 0.16, release: 0.06 };
export const BASS_ENV = { attack: 0.012, sustain: 0.6, release: 0.05 };
export const KICK = { from: 140, to: 52, drop: 0.07, dur: 0.16, peak: 0.3 };
export const SHAKER = { freq: 3200, q: 1.4, dur: 0.05 };
export const WOOD = { freq: 1250, q: 8, dur: 0.035 };
export const HAT = { freq: 5200, q: 2.5, dur: 0.022 };
export const RISER = { from: 350, to: 2600, q: 3, peak: 0.12, fade: 0.04 };
export const LOWPASS = { freq: LOWPASS_HZ.menu, q: 0.6 };
/** Delay: a dotted eighth (3 steps), fed by lead and counter. */
export const DELAY = { steps: 3, send: 0.22, feedback: 0.3 };
export const CHORD_ENV = { attack: 0.3, hold: 1.8, end: 2.8 };
/** Seconds the result chord holds before the menu texture returns (on the next bar). */
export const RESULT_HOLD = 3.2;
export const LOOKAHEAD = 0.12;
export const TICK_MS = 25;

export const stepSeconds = (bpm: number): number => 60 / bpm / 4;
export const MENU_STEP = stepSeconds(MENU_BPM);
export const RUN_STEP = stepSeconds(RUN_BPM);
export const RUSH_STEP = stepSeconds(RUN_BPM * RUSH_RATE);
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
export const PULSE = flatten(PULSE_BARS);
export const ARP = flatten(ARP_BARS);
export const COUNTER = flatten(COUNTER_BARS);
export const TICK_KIND = new Int8Array(STEPS_PER_BAR);
export const TICK_VEL = new Float32Array(STEPS_PER_BAR);
for (const [s, k, v] of TICK_BAR) {
  TICK_KIND[s] = k;
  TICK_VEL[s] = v;
}
const HZ = new Float32Array(128);
for (let m = 0; m < 128; m++) HZ[m] = midiHz(m);

/** Vibrato detune curves for held lead notes (3+ steps), per [tempo][length]. */
const VIB_POINTS = 48;
const VIB_STEPS: readonly number[] = [MENU_STEP, RUN_STEP, RUSH_STEP];
const VIBRATO: Float32Array<ArrayBuffer>[][] = VIB_STEPS.map((step) => {
  const out: Float32Array<ArrayBuffer>[] = [];
  for (let l = 0; l <= STEPS_PER_BAR; l++) {
    const c = new Float32Array(VIB_POINTS);
    const dur = l * step;
    for (let i = 0; i < VIB_POINTS; i++) c[i] = vibratoCents((i / (VIB_POINTS - 1)) * dur);
    out.push(c);
  }
  return out;
});
const vibratoFor = (step: number, len: number): Float32Array<ArrayBuffer> | undefined => {
  let best = 0;
  for (let i = 1; i < VIB_STEPS.length; i++) {
    if (Math.abs((VIB_STEPS[i] ?? 0) - step) < Math.abs((VIB_STEPS[best] ?? 0) - step)) best = i;
  }
  return VIBRATO[best]?.[len];
};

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
  loop: boolean;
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

/** Part gains are built in this order (after bus, send and feedback). */
export const PART_NAMES: readonly Part[] = ['lead', 'bass', 'counter', 'tick', 'chord', 'kick', 'arp', 'lead2', 'hat', 'riser'];
const POOL = 24;
const FADE_TAU = 0.03;
/** Run phase layers fade in a little slower than scene cuts. */
const PHASE_TAU = 0.06;
const OFF_TAU = 0.08;
const RAMP_STEPS = RAMP_BARS * STEPS_PER_BAR;

const isRunScene = (s: MusicScene): boolean => s === 'run' || s === 'sundown';

export class MusicEngine {
  scene: MusicScene = 'off';
  /** The scene whose arrangement is applied (lags `scene` until the next bar/beat). */
  applied: MusicScene = 'off';
  /** What is actually playing: 'result' turns into 'menu' after the hold. */
  mix: Mix = 'menu';
  started = false;
  playing = false;
  step = 0;
  nextTime = 0;
  /** Current 16th-step length in seconds (follows the tempo ramp). */
  stepDur = MENU_STEP;
  /** Run phase applied: 0 A, 1 B, 2 C. */
  phase = 0;
  /** Audio time each phase was applied at in the current run (NaN = not yet). */
  readonly phaseTimes = new Float64Array(3).fill(NaN);
  resultUntil = 0;
  /** Number of notes scheduled so far (tests and diagnostics). */
  scheduled = 0;
  /** Voices cut early because the pool was full (should stay 0). */
  stolen = 0;
  /** Times syncRun() moved the run clock (tests and diagnostics). */
  resyncs = 0;
  private runActive = false;
  private runElapsed = 0;
  /** Audio time the run clock last (re)started; -1 while it is not running. */
  private runSince = -1;
  private clockPending = false;
  private forced = false;
  private intensity = 0;
  private rampLeft = 0;
  private rampDelta = 0;
  private riserSrc: SourceLike | null = null;
  private riserEnd = 0;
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
    const prev = this.scene;
    this.scene = s;
    const c = this.deps.context();
    const now = c ? c.currentTime : -1;
    const was = isRunScene(prev);
    const live = isRunScene(s);
    if (live && !was) {
      // A pause ('off') resumes the build; anything else starts a new run.
      if (!(prev === 'off' && this.runActive)) this.resetRun();
      this.runActive = true;
      this.runSince = now;
      this.clockPending = now < 0;
    } else if (!live && was) {
      if (this.runSince >= 0 && now >= 0) this.runElapsed += Math.max(0, now - this.runSince);
      this.runSince = -1;
      this.clockPending = false;
    }
    if (s === 'menu' || s === 'result') this.runActive = false;
    if (s === 'sundown') this.forced = true;
  }

  /** 0..1 hint from the host (e.g. the stack nearing the top): at INTENSITY_PUSH or more the build moves one phase early. */
  setIntensity(x: number): void {
    this.intensity = Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
  }

  /**
   * The game's own run clock (seconds, pauses excluded), from the view about once a second. The
   * game clock steps by render frames clamped to 0.1 s, so on a slow device it falls behind audio
   * time: past RESYNC_S of drift the run clock jumps to the game's, and the phase changes and the
   * riser start follow it. Phases never step back; a riser already scheduled is never scheduled again.
   */
  syncRun(gameSec: number): void {
    const c = this.deps.context();
    if (!c || !isRunScene(this.scene) || this.runSince < 0 || this.clockPending || !Number.isFinite(gameSec)) return;
    const drift = this.elapsed(c.currentTime) - gameSec;
    if (Math.abs(drift) < RESYNC_S) return;
    this.runElapsed -= drift;
    this.resyncs++;
  }

  /** Run clock in seconds at audio time `t` (paused time excluded). */
  elapsed(t: number): number {
    return this.runElapsed + (this.runSince >= 0 ? Math.max(0, t - this.runSince) : 0);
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
    if (this.clockPending && isRunScene(this.scene)) {
      this.runSince = now;
      this.clockPending = false;
    }
    if (this.deps.hidden() || this.deps.muted() || !this.deps.enabled() || this.scene === 'off') {
      if (this.playing && this.g) this.fadeBus(0, now, this.scene === 'off' ? OFF_TAU : FADE_TAU);
      this.playing = false;
      if (this.g) {
        this.stopRiser(now);
        this.sweep(now);
      }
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

  /** Immediate teardown: every voice stopped and disconnected, graph dropped, the build reset. */
  stop(): void {
    this.dropGraph();
    this.scene = 'off';
    this.applied = 'off';
    this.playing = false;
    this.mix = 'menu';
    this.stepDur = MENU_STEP;
    this.runActive = false;
    this.runSince = -1;
    this.clockPending = false;
    this.resetRun();
  }

  private resetRun(): void {
    this.runElapsed = 0;
    this.phase = 0;
    this.phaseTimes.fill(NaN);
    this.forced = false;
    this.intensity = 0;
    this.rampLeft = 0;
    // A riser still sounding from the last run is stopped, not just forgotten.
    const riser = this.riserSrc;
    this.riserSrc = null;
    if (riser) {
      try {
        riser.stop();
      } catch {
        // Already stopped (or never started): nothing to do.
      }
    }
    // Still on a run mix (a new run before 'menu'/'result' was ever applied): re-apply at once.
    if (this.mix !== 'menu' && this.mix !== 'result') {
      this.applied = 'off';
      this.mix = 'menu';
    }
  }

  private wantPhase(t: number): number {
    const e = this.elapsed(t);
    let p = e >= PHASE_C_AT ? 2 : e >= PHASE_B_AT ? 1 : 0;
    if (this.intensity >= INTENSITY_PUSH) p++;
    if (this.forced) p = 2;
    return Math.max(this.phase, Math.min(2, p));
  }

  private scheduleStep(g: Graph): void {
    const t = this.nextTime;
    const onBar = this.step % STEPS_PER_BAR === 0;
    const onBeat = this.step % 4 === 0;
    const inRun = this.mix === 'runA' || this.mix === 'runB' || this.mix === 'runC';
    if (this.scene !== this.applied) {
      // Bar lines, except: the result rings at once, and a run starts (or Sundown lands) on the next beat.
      const beatOk = onBeat && (this.scene === 'sundown' || (this.scene === 'run' && !inRun));
      if (this.applied === 'off' || onBar || this.scene === 'result' || beatOk) this.apply(g, this.scene, t);
    } else if (this.mix === 'result' && t >= this.resultUntil && onBar) {
      this.step = 0;
      this.setMix(g, 'menu', t);
    } else if (inRun && onBar && this.wantPhase(t) > this.phase) {
      this.enterRun(g, t);
    }
    if (this.rampLeft > 0) {
      this.stepDur += this.rampDelta;
      this.rampLeft--;
    }
    const s = this.step;
    const bs = s % STEPS_PER_BAR;
    const arr = ARRANGEMENT[this.mix];
    const dur = this.stepDur;
    const run = this.mix !== 'menu' && this.mix !== 'result';
    const lead = LEAD.midi[s] ?? 0;
    const bassT = run ? PULSE : BASS;
    const bass = bassT.midi[s] ?? 0;
    const arp = ARP.midi[s] ?? 0;
    const counter = COUNTER.midi[s] ?? 0;
    const tick = TICK_KIND[bs] ?? 0;
    if (arr.kick > 0 && (bs === KICK_STEPS[0] || bs === KICK_STEPS[1])) this.kick(g, t);
    if (arr.bass > 0 && bass > 0) this.pluck(g, 'bass', bass, bassT.len[s] ?? 1, t, dur, run ? PULSE_PEAK : BASS_PEAK);
    if (arr.lead > 0 && lead > 0) this.pluck(g, 'lead', lead, LEAD.len[s] ?? 1, t, dur, LEAD_PEAK);
    if (arr.lead2 > 0 && lead > 0) this.pluck(g, 'lead2', lead + 12, LEAD.len[s] ?? 1, t, dur, LEAD2_PEAK);
    if (arr.arp > 0 && arp > 0) this.pluck(g, 'arp', arp, ARP.len[s] ?? 1, t, dur, ARP_PEAK);
    if (arr.counter > 0 && counter > 0) this.pluck(g, 'counter', counter, COUNTER.len[s] ?? 1, t, dur, COUNTER_PEAK);
    if (arr.tick > 0 && tick > 0) {
      const wood = tick === 2;
      this.noiseHit(g, 'tick', wood ? WOOD : SHAKER, (wood ? WOOD_PEAK : SHAKER_PEAK) * (TICK_VEL[bs] ?? 0), t, bs * 0.05);
    }
    if (arr.hat > 0) this.noiseHit(g, 'hat', HAT, HAT_PEAK * (HAT_VEL[bs] ?? 0), t, 0.5 + bs * 0.02);
    if (run && !this.riserSrc) {
      const e = this.elapsed(t);
      // The last RUN_SECONDS - RISER_AT seconds: a riser ending exactly at RUN_SECONDS (partial after a resume).
      if (e + dur > RISER_AT && e < RUN_SECONDS - 0.1) this.riser(g, t + Math.max(0, RISER_AT - e), Math.max(e, RISER_AT), t + RUN_SECONDS - e);
    }
    this.nextTime = t + dur;
    this.step = (s + 1) % LOOP_STEPS;
  }

  private apply(g: Graph, s: MusicScene, t: number): void {
    this.applied = s;
    if (s === 'off') return;
    if (s === 'result') {
      this.stopRiser(t);
      this.step = 0;
      this.resultUntil = t + RESULT_HOLD;
      this.setMix(g, 'result', t);
      for (const m of RESULT_CHORD) this.chordNote(g, m, t);
      return;
    }
    if (s === 'menu') {
      this.setMix(g, 'menu', t);
      return;
    }
    this.enterRun(g, t);
  }

  /** Start or raise the run arrangement at `t` (a bar line, or the run's first beat). */
  private enterRun(g: Graph, t: number): void {
    const fresh = this.mix === 'menu' || this.mix === 'result';
    if (fresh) {
      this.step = 0;
      this.stepDur = this.phase === 2 ? RUSH_STEP : RUN_STEP;
      this.rampLeft = 0;
    }
    const want = this.wantPhase(t);
    if (fresh && Number.isNaN(this.phaseTimes[0] ?? NaN)) this.phaseTimes[0] = t;
    if (want === 2 && this.phase < 2) {
      // The tempo target is absolute: phase C and Sundown can never stack two raises.
      this.rampLeft = RAMP_STEPS;
      this.rampDelta = (RUSH_STEP - this.stepDur) / RAMP_STEPS;
    }
    for (let p = this.phase + 1; p <= want; p++) this.phaseTimes[p] = t;
    this.phase = want;
    this.setMix(g, RUN_MIXES[want] ?? 'runA', t);
  }

  private setMix(g: Graph, mix: Mix, t: number): void {
    const tau = this.mix === mix ? FADE_TAU : mix.startsWith('run') && this.mix.startsWith('run') ? PHASE_TAU : FADE_TAU;
    this.mix = mix;
    if (mix === 'menu' || mix === 'result') {
      this.stepDur = MENU_STEP;
      this.rampLeft = 0;
    }
    const arr = ARRANGEMENT[mix];
    for (const p of PART_NAMES) {
      const gain = g.parts[p].gain;
      gain.cancelScheduledValues(t);
      gain.setTargetAtTime(arr[p], t, tau);
    }
    const f = g.filter.frequency;
    f.cancelScheduledValues(t);
    f.setTargetAtTime(LOWPASS_HZ[mix], t, 0.4);
    const ramp = this.rampLeft > 0;
    const d = g.delay.delayTime;
    d.cancelScheduledValues(t);
    d.setTargetAtTime(DELAY.steps * (ramp ? RUSH_STEP : this.stepDur), t, ramp ? (RAMP_STEPS * this.stepDur) / 3 : 0.05);
  }

  /** Cut the riser (pause, result): a quick fade on its part gain, then the source stops. */
  private stopRiser(t: number): void {
    const src = this.riserSrc;
    const g = this.g;
    if (!src || !g) return;
    this.riserSrc = null;
    if (t >= this.riserEnd) return;
    const gain = g.parts.riser.gain;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(0, t, 0.02);
    try {
      src.stop(t + 0.15);
    } catch {
      // Already stopped.
    }
    for (let i = 0; i < POOL; i++) if (this.vA[i] === src) this.vEnd[i] = Math.min(this.vEnd[i] ?? 0, t + 0.2);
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
    delay.delayTime.value = DELAY.steps * MENU_STEP;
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
    const parts: Record<Part, GainLike> = {
      lead: mk(true),
      bass: mk(false),
      counter: mk(true),
      tick: mk(false),
      chord: mk(false),
      kick: mk(false),
      arp: mk(false),
      lead2: mk(false),
      hat: mk(false),
      riser: mk(false),
    };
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
    this.riserSrc = null;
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
    this.stolen++;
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

  private pluck(g: Graph, part: Part, m: number, len: number, t: number, stepDur: number, peak: number): void {
    const c = g.ctx;
    const dur = len * stepDur;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = part === 'counter' || part === 'lead2' ? 'sine' : 'triangle';
    osc.frequency.value = HZ[m] ?? 440;
    const e = env.gain;
    e.setValueAtTime(0, t);
    let end: number;
    if (part === 'bass') {
      e.linearRampToValueAtTime(peak, t + BASS_ENV.attack);
      e.exponentialRampToValueAtTime(peak * BASS_ENV.sustain, t + dur * 0.6);
      end = t + dur + BASS_ENV.release;
    } else {
      e.linearRampToValueAtTime(peak, t + PLUCK.attack);
      e.exponentialRampToValueAtTime(peak * PLUCK.sustain, t + Math.min(PLUCK.decay, dur * 0.7));
      end = t + dur + PLUCK.release;
      const vib = (part === 'lead' || part === 'lead2') && len >= 3 ? vibratoFor(stepDur, len) : undefined;
      if (vib) osc.detune.setValueCurveAtTime(vib, t, dur);
    }
    e.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(env);
    env.connect(g.parts[part]);
    osc.start(t);
    osc.stop(end + 0.02);
    this.hold(osc, env, null, end + 0.05);
  }

  /** A soft kick: a short sine with a falling pitch. */
  private kick(g: Graph, t: number): void {
    const c = g.ctx;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(KICK.from, t);
    osc.frequency.exponentialRampToValueAtTime(KICK.to, t + KICK.drop);
    const e = env.gain;
    e.setValueAtTime(0, t);
    e.linearRampToValueAtTime(KICK.peak, t + 0.003);
    e.exponentialRampToValueAtTime(0.0001, t + KICK.dur);
    osc.connect(env);
    env.connect(g.parts.kick);
    osc.start(t);
    osc.stop(t + KICK.dur + 0.02);
    this.hold(osc, env, null, t + KICK.dur + 0.05);
  }

  private noiseHit(g: Graph, part: Part, spec: { freq: number; q: number; dur: number }, peak: number, t: number, offset: number): void {
    const c = g.ctx;
    const src = c.createBufferSource();
    src.buffer = g.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = spec.freq;
    f.Q.value = spec.q;
    const env = c.createGain();
    const e = env.gain;
    e.setValueAtTime(0, t);
    e.linearRampToValueAtTime(peak, t + 0.002);
    e.exponentialRampToValueAtTime(0.0001, t + spec.dur);
    src.connect(f);
    f.connect(env);
    env.connect(g.parts[part]);
    // Different offsets so successive hits read different noise.
    src.start(t, offset);
    src.stop(t + spec.dur + 0.02);
    this.hold(src, f, env, t + spec.dur + 0.05);
  }

  /** Band-passed noise sweeping up from `from` (run clock `e0`) to silence exactly at `end`. */
  private riser(g: Graph, from: number, e0: number, end: number): void {
    const c = g.ctx;
    const frac = Math.min(1, Math.max(0, (e0 - RISER_AT) / (RUN_SECONDS - RISER_AT)));
    const src = c.createBufferSource();
    src.buffer = g.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = RISER.q;
    f.frequency.setValueAtTime(RISER.from * Math.pow(RISER.to / RISER.from, frac), from);
    f.frequency.exponentialRampToValueAtTime(RISER.to, end);
    const env = c.createGain();
    const e = env.gain;
    e.setValueAtTime(0, from);
    if (frac > 0) e.linearRampToValueAtTime(RISER.peak * frac, from + 0.05);
    e.linearRampToValueAtTime(RISER.peak, end - RISER.fade);
    e.linearRampToValueAtTime(0, end);
    src.connect(f);
    f.connect(env);
    env.connect(g.parts.riser);
    src.start(from, 0.25);
    src.stop(end + 0.02);
    this.riserSrc = src;
    this.riserEnd = end;
    this.hold(src, f, env, end + 0.05);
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

/**
 * Switch the music scene: on the next bar (a run start and Sundown: the next beat; the result: the
 * next step). 'run' starts the 45 s build clock; 'off' pauses it; 'menu'/'result' end the run.
 * Audio starts on the first gesture.
 */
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

/** The game's run clock in seconds (pauses excluded): the run build follows it when they drift apart. */
export const syncMusicClock = (gameSec: number): void => {
  engine.syncRun(gameSec);
};

/** Immediate teardown: nothing left scheduled or connected. */
export const stopMusic = (): void => {
  if (timer !== null) clearInterval(timer);
  timer = null;
  engine.stop();
};

/** Optional 0..1 hint (e.g. the stack nearing the top): at 0.5 or more the run build moves one phase early. Never required. */
export const setMusicIntensity = (x: number): void => {
  engine.setIntensity(x);
};
