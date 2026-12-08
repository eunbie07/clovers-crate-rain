// Renderer-independent run driver: owns the engine state, the game clock (pause-aware), the ghost
// replay, lead tracking and every in-play callout. It mirrors src/client/scenes/Play.ts (update,
// handle, updateHud, updateLead, updateLastStand, finishRun) so a run played through it produces
// exactly the same timeline the server validates. Pure TS (no DOM, no three, no Phaser): the 3D view
// renders what it reports, and node tests drive it directly.

import { columnHeight, maxHeight } from '../shared/engine/board.ts';
import {
  advance,
  applyInput,
  createGame,
  getTimeline,
  type Attack,
  type GameEvent,
  type GameState,
} from '../shared/engine/game.ts';
import type { Timeline, TimelineEvent } from '../shared/engine/timeline.ts';
import { attackStonesFor, comboMultHundredths, inLastStand, type Rules } from '../shared/engine/rules.ts';

export type RunResult = {
  score: number;
  maxChain: number;
  stonesBlocked: number;
  /** A column reached the danger zone (top two rows) during the run. */
  dangerHit: boolean;
  /** Best combo multiplier used by a pop, in hundredths (130 = ×1.30). */
  bestCombo: number;
  /** Game ms with a column in the danger zone (garden view; absent from the older views). */
  dangerMs?: number;
  /** Resolutions that started with a combo (garden view; absent from the older views). */
  combos?: number;
  ghostScore: number;
  ghostName: string;
  win: boolean;
  ko: boolean;
  /** KO only: game time (ms) and 0-based column that overflowed. */
  koT: number | null;
  koCol: number | null;
  /** Game ms the run first went ahead of the rival (null if it never led). */
  firstLeadT: number | null;
  /** Game ms the final lead began (null unless ahead when the clock stopped). */
  leadFromT: number | null;
  /** Total game ms spent ahead of the rival. */
  leadMs: number;
  timeline: Timeline;
};

/** Optional RUN_START payload: the ghost assigned by the server for this run. */
export type RunOpponent = { ghost: Timeline; ghostName: string };

/** What a run needs from the day (a subset of Today). */
export type RunSetup = { rules: Rules; seed: string; ghost: Timeline; ghostName: string };

/** Same constants as Play.ts. */
export const LEAD_DEBOUNCE_MS = 1500;
export const NECK_T = 30000;
export const NECK_FRAC = 0.08;
export const CHECKPOINTS = [15000, 30000] as const;
/** How long a checkpoint gap stays up (Play.ts: 150 in + 1800 hold + 300 out). */
export const CHECKPOINT_SHOW_MS = 2250;
export const HINT_MAX_DROPS = 3;
export const RISE_WARN_MS = 1000;
/** Delay between the engine's end event and the result card (Play.ts onEnd). */
export const END_DELAY_MS = { KO: 1300, TIME: 1000 } as const;

/** Rival name shortened for in-game callouts (full name stays on the result card). */
export const shortName = (name: string): string => (name.length > 12 ? `${name.slice(0, 11)}…` : name);

/** Ghost chain behind each volley, by attack id (display only); mirrors Play.ts volleySources. */
export const volleySources = (rules: Rules, events: TimelineEvent[], attacks: Attack[]): (number | null)[] => {
  const chains: number[] = [];
  let last: number | null = null;
  for (const e of events) {
    if (e.chain < rules.attackMinChain) continue;
    if (last !== null && e.t - last < rules.attackCooldownMs) continue;
    if (attackStonesFor(rules, e.chain) <= 0) continue;
    last = e.t;
    chains.push(e.chain);
  }
  return attacks.map((a) => {
    const chain = chains[a.id];
    return chain !== undefined && attackStonesFor(rules, chain) === a.stones ? chain : null;
  });
};

/** One-shot moments the view shows/plays (text is the same copy Play.ts uses). */
export type Callout =
  | { kind: 'lead'; you: boolean; text: string }
  | { kind: 'checkpoint'; diff: number; text: string }
  | { kind: 'lastStand'; text: string }
  | { kind: 'heartbeat' }
  | { kind: 'ghostChain'; chain: number; gain: number; text: string }
  /** A volley is announced (first one early, at one countdown before it arrives). */
  | { kind: 'incoming' }
  | { kind: 'comboUp'; stacks: number }
  | { kind: 'time'; text: string }
  | { kind: 'ko'; text: string };

/** Everything the in-play HUD shows for one frame. */
export type HudState = {
  /** Seconds left, one decimal ("12.3"); red under 10 s. */
  timer: string;
  timerLow: boolean;
  score: number;
  ghostScore: number;
  ghostName: string;
  /** Your share of the combined score (0.5 at 0-0), eased like Play.ts. */
  tug: number;
  /** "NECK AND NECK" state (late close race, no checkpoint showing). */
  neck: boolean;
  /** Checkpoint gap currently shown above the tug bar (null when none). */
  checkpoint: { text: string; diff: number } | null;
  lastStand: boolean;
  /** Next pieces: queue[0] is the current one. */
  queue: number[];
  comboStacks: number;
  /** "×1.30" */
  comboText: string;
  /** 0..1 of the combo window left (0 before the first resolution). */
  comboFrac: number;
  bestChain: number;
  /** INCOMING band: null when no volley is pending/announced. */
  band: { text: string; longText: string | null; frac: number; pending: number; early: boolean } | null;
  /** Oldest volley's landing cells' columns while it is live (landing marks). */
  oldest: Attack | null;
  /** 0..1 toward the next rise, and whether the bottom row should tremble. */
  rise: number;
  riseWarn: boolean;
  /** Column the onboarding hint points at, or null. */
  hintCol: number | null;
  /** Danger level per column (Play.updateDanger): 0 safe, 1 within two rows of the top, 2 full. */
  danger: number[];
};

export type RunMode = 'idle' | 'playing' | 'ended';

export type TickOut = {
  /** Game time used for this tick (clamped to the run length for the HUD). */
  t: number;
  events: GameEvent[];
  callouts: Callout[];
  /** Set once, the tick the result card is due (END_DELAY_MS after the end event). */
  done: RunResult | null;
};

/**
 * One run of the day. `clock` is wall time in ms (performance.now in the browser). Construct, then
 * start(); call tick() every frame and input(col) on taps; pause()/resume() freeze game time.
 */
export class RunDriver {
  readonly s: GameState;
  readonly setup: RunSetup;
  mode: RunMode = 'idle';
  private readonly clock: () => number;
  private startAt = 0;
  private pausedAt: number | null = null;
  private endAt: number | null = null;
  private ghostIdx = 0;
  private ghostScore = 0;
  private tugRatio = 0.5;
  private maxChain = 0;
  private stonesBlocked = 0;
  private dangerHit = false;
  private bestCombo = 0;
  private popStacks = 0;
  private ko: { t: number; col: number } | null = null;
  private preWarned = false;
  private hintOn: boolean;
  private hintStep = 0;
  private hintDrops = 0;
  private leadShown = 0;
  private leadCalloutT = -Infinity;
  private firstLeadT: number | null = null;
  private leadFromT: number | null = null;
  private leadMs = 0;
  private leadT = 0;
  private checkpointIdx = 0;
  private checkpointShown: { text: string; diff: number; until: number } | null = null;
  private lastBeat = -1;
  private readonly volleyChains: (number | null)[];
  private pendingCallouts: Callout[] = [];

  constructor(setup: RunSetup, clock: () => number) {
    this.setup = setup;
    this.clock = clock;
    this.s = createGame(setup.rules, setup.seed, { opponent: setup.ghost });
    this.hintOn = this.s.opening.hintMoves.length > 0;
    this.volleyChains = volleySources(setup.rules, setup.ghost.events, this.s.attacks);
  }

  /** Starts the clock (synchronously: demo drivers time taps from the start click). */
  start(): void {
    if (this.mode !== 'idle') return;
    this.mode = 'playing';
    this.startAt = this.clock();
    this.pausedAt = null;
  }

  get paused(): boolean {
    return this.pausedAt !== null;
  }

  /** Freezes game time mid-run; false when there is nothing to pause (Play.pauseRun). */
  pause(): boolean {
    if (this.mode !== 'playing' || this.s.over) return false;
    if (this.pausedAt === null) this.pausedAt = this.clock();
    return true;
  }

  /** Restarts the clock where it stopped: paused wall time never counts as game time. */
  resume(): void {
    if (this.pausedAt === null) return;
    this.startAt += this.clock() - this.pausedAt;
    this.pausedAt = null;
  }

  /** Current game time (ms since start, paused time excluded). */
  now(): number {
    if (this.mode === 'idle') return 0;
    return (this.pausedAt ?? this.clock()) - this.startAt;
  }

  /** A tap on column `col`: same guard as Play.onPointer. Returns the engine events (empty if ignored). */
  input(col: number): GameEvent[] {
    if (this.mode !== 'playing' || this.s.over || this.pausedAt !== null) return [];
    if (!Number.isInteger(col) || col < 0 || col >= this.s.rules.cols) return [];
    const evs = applyInput(this.s, col, this.now());
    this.note(evs);
    return evs;
  }

  /** Advances the engine to the current game time (Play.update) and updates the run trackers. */
  tick(): TickOut {
    const out: TickOut = { t: 0, events: [], callouts: [], done: null };
    if (this.mode === 'playing' && this.pausedAt === null) {
      const t = this.now();
      out.events = advance(this.s, t);
      this.note(out.events);
      out.t = Math.min(t, this.s.rules.durationMs);
      this.track(out.t);
      if (this.endAt !== null && this.clock() - this.endAt >= END_DELAY_MS[this.s.endReason ?? 'TIME']) {
        this.mode = 'ended';
        out.done = this.result();
      }
    } else {
      out.t = this.mode === 'idle' ? 0 : Math.min(this.now(), this.s.rules.durationMs);
    }
    out.callouts = this.pendingCallouts;
    this.pendingCallouts = [];
    return out;
  }

  /** Callouts produced by input() since the last tick are delivered with the next tick. */
  private note(evs: GameEvent[]): void {
    for (const e of evs) {
      switch (e.type) {
        case 'drop':
          if (this.hintOn) {
            this.hintDrops++;
            if (e.col === this.s.opening.hintMoves[this.hintStep]) this.hintStep++;
            if (this.hintStep >= this.s.opening.hintMoves.length || this.hintDrops >= HINT_MAX_DROPS) this.hintOn = false;
          }
          break;
        case 'pop':
          this.bestCombo = Math.max(this.bestCombo, comboMultHundredths(this.s.rules, e.comboStacks));
          if (e.comboStacks > this.popStacks) this.pendingCallouts.push({ kind: 'comboUp', stacks: e.comboStacks });
          this.popStacks = e.comboStacks;
          break;
        case 'resolveEnd':
          this.maxChain = Math.max(this.maxChain, e.chain);
          if (e.chain >= 2) this.hintOn = false;
          break;
        case 'attackIncoming':
          // The first volley was already announced early by track().
          if (!(e.id === 0 && this.preWarned)) this.pendingCallouts.push({ kind: 'incoming' });
          break;
        case 'stonesBlocked':
          this.stonesBlocked += e.count;
          break;
        case 'ko':
          this.ko = { t: e.t, col: e.col };
          this.pendingCallouts.push({ kind: 'ko', text: 'WALLS BREACHED' });
          break;
        case 'end':
          this.hintOn = false;
          if (e.reason === 'TIME') this.pendingCallouts.push({ kind: 'time', text: 'TIME!' });
          this.endAt = this.clock();
          break;
        default:
          break;
      }
    }
    if (maxHeight(this.s.board) >= this.s.rules.rows - 2) this.dangerHit = true;
  }

  /** Ghost replay, lead tracking, checkpoints, Last Stand and the first-volley warning (Play.updateHud). */
  private track(t: number): void {
    const s = this.s;
    const gev = this.setup.ghost.events;
    while (this.ghostIdx < gev.length && (gev[this.ghostIdx]?.t ?? Infinity) <= t) {
      const ge = gev[this.ghostIdx];
      if (ge) {
        const gain = ge.scoreAfter - this.ghostScore;
        this.ghostScore = ge.scoreAfter;
        if (ge.chain >= 2 && this.mode === 'playing')
          this.pendingCallouts.push({
            kind: 'ghostChain',
            chain: ge.chain,
            gain,
            text: `${shortName(this.setup.ghostName)} ${ge.chain} CHAIN +${gain}`,
          });
      }
      this.ghostIdx++;
    }
    const total = s.score + this.ghostScore;
    const target = total === 0 ? 0.5 : s.score / total;
    this.tugRatio += (target - this.tugRatio) * 0.12;

    const active = this.mode === 'playing' && !s.over;
    if (active) this.trackLead(t);
    if (this.checkpointShown && this.clock() >= this.checkpointShown.until) this.checkpointShown = null;

    // Last Stand: banner on entry, heartbeat each second.
    if (active && inLastStand(s.rules, t)) {
      const sec = Math.floor(t / 1000);
      if (sec !== this.lastBeat) {
        if (this.lastBeat < 0)
          this.pendingCallouts.push({
            kind: 'lastStand',
            text: `LAST STAND ×${((s.rules.lastStandMultHundredths ?? 100) / 100).toFixed(1)}`,
          });
        this.lastBeat = sec;
        this.pendingCallouts.push({ kind: 'heartbeat' });
      }
    }

    // First volley: telegraph it one countdown before it is due (display only).
    const first = s.nextAttack === 0 ? s.attacks[0] : undefined;
    if (first && this.mode === 'playing' && t >= first.arriveT - s.rules.attackCountdownMs && !this.preWarned) {
      this.preWarned = true;
      this.pendingCallouts.push({ kind: 'incoming' });
    }
  }

  private trackLead(t: number): void {
    const diff = this.s.score - this.ghostScore;
    const lead = Math.sign(diff);
    if (lead > 0) {
      this.firstLeadT ??= t;
      this.leadFromT ??= t;
      this.leadMs += Math.max(0, t - this.leadT);
    } else this.leadFromT = null;
    this.leadT = t;
    const cp = CHECKPOINTS[this.checkpointIdx];
    if (cp !== undefined && t >= cp) {
      this.checkpointIdx++;
      if (this.s.score > 0 || this.ghostScore > 0) {
        const gap = diff > 0 ? `+${diff}` : diff < 0 ? `-${-diff}` : 'Level';
        const text = `${gap} ${diff === 0 ? 'with' : 'vs'} ${shortName(this.setup.ghostName)}`;
        this.checkpointShown = { text, diff, until: this.clock() + CHECKPOINT_SHOW_MS };
        this.pendingCallouts.push({ kind: 'checkpoint', diff, text });
      }
    }
    if (lead !== 0 && lead !== this.leadShown && t - this.leadCalloutT >= LEAD_DEBOUNCE_MS) {
      // The rival scoring first from 0-0 is not a lead change: only overtakes are called out.
      if (lead > 0 || this.leadShown !== 0) {
        this.leadCalloutT = t;
        this.pendingCallouts.push({
          kind: 'lead',
          you: lead > 0,
          text: lead > 0 ? 'YOU LEAD!' : `${shortName(this.setup.ghostName)} LEADS`,
        });
      }
      this.leadShown = lead;
    }
  }

  /** HUD snapshot for game time `t` (from the last tick). */
  hud(t: number): HudState {
    const s = this.s;
    const rules = s.rules;
    const remain = Math.max(0, rules.durationMs - Math.min(t, s.endT ?? t)) / 1000;
    const active = this.mode === 'playing' && !s.over;
    const diff = s.score - this.ghostScore;
    const top = Math.max(s.score, this.ghostScore);

    const live = s.pending.filter((a) => a.remaining > 0);
    const first = s.nextAttack === 0 ? s.attacks[0] : undefined;
    if (first && this.mode === 'playing' && t >= first.arriveT - rules.attackCountdownMs) live.unshift(first);
    const pending = live.reduce((n, a) => n + a.remaining, 0);
    const oldest = live[0];
    let band: HudState['band'] = null;
    if (pending > 0 && oldest && active) {
      const early = t < oldest.arriveT;
      const left = Math.max(0, (early ? oldest.arriveT : oldest.deadline) - t);
      const secs = `${(left / 1000).toFixed(1)}s`;
      const text = early ? `Volley in ${secs}` : left > 0 ? `Pop now! ${secs}` : 'Pop now!';
      const src = early ? this.volleyChains[oldest.id] : null;
      band = {
        text,
        longText: src ? `${shortName(this.setup.ghostName)}'s ${src}-chain: volley in ${secs}` : null,
        frac: Math.min(1, left / rules.attackCountdownMs),
        pending,
        early,
      };
    }

    const sinceEnd = s.lastResolveEnd === null ? Infinity : t - s.lastResolveEnd;
    const windowLeft = s.res ? rules.comboWindowMs : Math.max(0, rules.comboWindowMs - sinceEnd);
    const stacks = windowLeft > 0 ? s.comboStacks : 0;

    const left = s.nextRiseT - t;
    const danger: number[] = [];
    for (let c = 0; c < rules.cols; c++) {
      const h = columnHeight(s.board, c);
      danger.push(!active ? 0 : h >= rules.rows ? 2 : h >= rules.rows - 2 ? 1 : 0);
    }
    const hintCol = this.s.opening.hintMoves[this.hintStep];
    return {
      timer: remain.toFixed(1),
      timerLow: remain < 10,
      score: s.score,
      ghostScore: this.ghostScore,
      ghostName: this.setup.ghostName,
      tug: this.tugRatio,
      neck: active && t > NECK_T && top > 0 && Math.abs(diff) < NECK_FRAC * top && this.checkpointShown === null,
      checkpoint: this.checkpointShown ? { text: this.checkpointShown.text, diff: this.checkpointShown.diff } : null,
      lastStand: active && inLastStand(rules, t),
      queue: s.queue.slice(0, 3),
      comboStacks: stacks,
      comboText: `×${(comboMultHundredths(rules, stacks) / 100).toFixed(2)}`,
      comboFrac: s.lastResolveEnd === null ? 0 : windowLeft / rules.comboWindowMs,
      bestChain: this.maxChain,
      band,
      oldest: oldest && active && pending > 0 ? oldest : null,
      rise: Math.min(1, Math.max(0, 1 - left / rules.riseIntervalMs)),
      riseWarn: active && left <= RISE_WARN_MS,
      hintCol: this.hintOn && hintCol !== undefined && !s.over ? hintCol : null,
      danger,
    };
  }

  /** The finished run (Play.finishRun). Valid once the engine is over. */
  result(): RunResult {
    const ghostScore = this.setup.ghost.final.score;
    const ko = this.s.endReason === 'KO';
    return {
      score: this.s.score,
      maxChain: this.maxChain,
      stonesBlocked: this.stonesBlocked,
      dangerHit: this.dangerHit,
      bestCombo: this.bestCombo,
      ghostScore,
      ghostName: this.setup.ghostName,
      win: !ko && this.s.score > ghostScore,
      ko,
      koT: this.ko?.t ?? null,
      koCol: this.ko?.col ?? null,
      firstLeadT: this.firstLeadT,
      leadFromT: this.leadFromT,
      leadMs: this.leadMs,
      timeline: getTimeline(this.s),
    };
  }
}
