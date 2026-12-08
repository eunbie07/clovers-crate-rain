// The flat view's run driver: the same calls on the same run object, in the same order, as the 3D
// garden's Duel (src/client/garden/duel.ts) and gardenview.ts make, without any drawing. A visual
// clock advances by the frame's dt; while a run is live the game clock does too and the run is
// stepped to floor(runClock * 1000) with step() from src/rabbit/run.ts. Taps and held keys go to
// input() at once (the next tick acts on them). The attract loop is the Duel's: a silent throwaway
// run on its own seed played by the 'average' bot, restarted every 32 s.
//
// Pure TS (no DOM): src/flatcheck/equivalence.test.ts drives it in node next to a plain run.ts
// loop written the way Duel drives the run, and checks the timelines are identical.

import { columnHeight, maxHeight } from '../../shared/engine/board.ts';
import { getTimeline, type GameEvent, type GameState } from '../../shared/engine/game.ts';
import { comboMultHundredths, inLastStand } from '../../shared/engine/rules.ts';
import type { Timeline, TimelineEvent } from '../../shared/engine/timeline.ts';
import { botAct, createBot, PERSONAS, type RabbitBot } from '../../rabbit/bot.ts';
import { TICK_MS, createRun, input as runInput, step as runStep, type RabbitEvent, type RabbitInput, type RabbitRun } from '../../rabbit/run.ts';
import { volleySources, type RunResult, type RunSetup } from '../run.ts';

export type FlatMode = 'idle' | 'playing' | 'ended' | 'attract';

/** The attract loop starts over after this long (or as soon as its throwaway run is over). Duel: ATTRACT_LOOP_S. */
export const ATTRACT_LOOP_S = 32;
/** From the engine's end event to reporting the run (Duel: showResult after 1.8 s). */
export const REPORT_DELAY_S = 1.8;
/** Bramble's wind-up before a volley flies (Duel: WINDUP_MS). */
export const WINDUP_MS = 1900;

/** What the renderer hears from the sim, in the order it happened. */
export type FlatNote =
  /** The board was rebuilt from scratch (new day, new run, new attract loop). */
  | { k: 'reset' }
  | { k: 'go' }
  /** One run event (engine events are wrapped), after the sim's own bookkeeping for it. */
  | { k: 'ev'; e: RabbitEvent }
  | { k: 'comboUp'; stacks: number; mult: number }
  | { k: 'lead'; sign: 1 | -1 }
  /** The rival's recorded run scored a chain of 2 or more. */
  | { k: 'foxChain'; gain: number; chain: number }
  /** The Last Stand began (r3 days; once per run). */
  | { k: 'sundown'; mult: string }
  | { k: 'beat' }
  | { k: 'end'; win: boolean; ko: boolean; finalRival: number }
  /** Time to hand the result to the host. */
  | { k: 'report' };

/** Score after the last event at or before t. */
export const scoreAt = (events: readonly TimelineEvent[], t: number): number => {
  let s = 0;
  for (const e of events) {
    if (e.t > t) break;
    s = e.scoreAfter;
  }
  return s;
};

/** Lead tracking from the two timelines (gardenview.ts leadStats). */
export const leadStats = (mine: Timeline, ghost: Timeline): Pick<RunResult, 'firstLeadT' | 'leadFromT' | 'leadMs'> => {
  const end = mine.final.endT;
  const times = [...new Set([0, ...mine.events.map((e) => e.t), ...ghost.events.map((e) => e.t)])].filter((t) => t <= end).sort((a, b) => a - b);
  let firstLeadT: number | null = null;
  let leadFromT: number | null = null;
  let leadMs = 0;
  times.forEach((t, i) => {
    const next = times[i + 1] ?? end;
    if (scoreAt(mine.events, t) > scoreAt(ghost.events, t)) {
      firstLeadT ??= t;
      leadFromT ??= t;
      leadMs += next - t;
    } else leadFromT = null;
  });
  return { firstLeadT, leadFromT, leadMs };
};

/** First of the tallest columns (where a knock-out overflowed; gardenview.ts tallestCol). */
export const tallestCol = (s: GameState): number => {
  let best = 0;
  for (let c = 1; c < s.rules.cols; c++) if (columnHeight(s.board, c) > columnHeight(s.board, best)) best = c;
  return best;
};

export class FlatSim {
  run: RabbitRun;
  mode: FlatMode = 'idle';
  paused = false;
  /** Visual clock (s): runs whenever not paused. */
  vclock = 0;
  /** Game clock (s) of the live (or attract) run. */
  runClock = 0;
  /** Visual-clock time the run began (game ms 0). */
  runStartV = 0;
  ghostScore = 0;
  maxChain = 0;
  smashed = 0;
  taken = 0;
  bestCombo = 100;
  bonks = 0;
  closeCalls = 0;
  dangerHit = false;
  ko = false;
  endV = -1;
  /** The Last Stand is on (live run, r3 days). */
  lastStand = false;
  /** Ghost chain behind each attack (display only). */
  volleyChains: (number | null)[] = [];
  /** Everything the renderer draws or plays, in order. */
  onNote: (n: FlatNote) => void = () => undefined;

  private popStacks = 0;
  private ghostIdx = 0;
  private leadSign = 0;
  private leadV = -10;
  private lastBeat = -1;
  private sundownSent = false;
  private reportSent = false;
  private attract = false;
  private attractBot: RabbitBot | null = null;
  private attractN = 0;

  day: RunSetup;

  constructor(day: RunSetup) {
    this.day = day;
    this.run = createRun(day.rules, day.seed, { opponent: day.ghost });
    this.prepare();
  }

  get s(): GameState {
    return this.run.game;
  }

  /** A real run is in progress and not yet reported. */
  get live(): boolean {
    return this.mode === 'playing';
  }

  /** Whether the attract loop is on. */
  get attracting(): boolean {
    return this.attract;
  }

  /** Today's idle board (Duel.prepare). */
  prepare(): void {
    const { rules, seed, ghost } = this.day;
    this.run = createRun(rules, seed, { opponent: ghost });
    this.mode = 'idle';
    this.paused = false;
    this.runClock = 0;
    this.resetStats();
    this.onNote({ k: 'reset' });
  }

  private resetStats(): void {
    this.ghostIdx = 0;
    this.ghostScore = 0;
    this.maxChain = 0;
    this.smashed = 0;
    this.taken = 0;
    this.bestCombo = 100;
    this.popStacks = 0;
    this.bonks = 0;
    this.closeCalls = 0;
    this.dangerHit = false;
    this.ko = false;
    this.endV = -1;
    this.leadSign = 0;
    this.leadV = -10;
    this.lastBeat = -1;
    this.lastStand = false;
    this.sundownSent = false;
    this.reportSent = false;
    this.volleyChains = volleySources(this.s.rules, this.day.ghost.events, this.s.attacks);
  }

  /** Rebuilds for another day or rival (only between runs). */
  setDay(day: RunSetup): void {
    if (this.mode === 'playing') return;
    this.day = day;
    this.prepare();
  }

  /** Starts the real run now (Duel.start: never inherits anything from the attract loop). */
  start(): void {
    this.setAttractFlag(false);
    if (this.mode !== 'idle') this.prepare();
    this.mode = 'playing';
    this.runStartV = this.vclock;
    this.runClock = 0;
    this.onNote({ k: 'go' });
  }

  setAttract(on: boolean): void {
    if (on === this.attract || this.mode === 'playing') return;
    this.setAttractFlag(on);
    this.prepare();
  }

  /** Teardown only: drops the flag without rebuilding. */
  clearAttract(): void {
    this.setAttractFlag(false);
  }

  private setAttractFlag(on: boolean): void {
    this.attract = on;
    if (!on) this.attractBot = null;
  }

  private beginAttract(): void {
    const { rules, seed, ghost } = this.day;
    const p = PERSONAS.average;
    if (!p) return;
    const aseed = `${seed}:attract:${this.attractN++ % 4}`;
    this.run = createRun(rules, aseed, { opponent: ghost });
    this.resetStats();
    this.attractBot = createBot(p, aseed);
    this.mode = 'attract';
    this.runStartV = this.vclock;
    this.runClock = 0;
    this.onNote({ k: 'reset' });
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  /** Run to a column (Duel.tap in Rabbit Run). */
  tap(col: number): void {
    this.steer({ kind: 'goal', col });
  }

  /** Run to a column or hold a direction (Duel.steer). */
  steer(cmd: RabbitInput): void {
    if (this.mode !== 'playing' || this.paused || this.s.over) return;
    runInput(this.run, cmd);
  }

  /** One frame (Duel.update without the drawing). */
  update(dt: number): void {
    if (this.paused) return;
    this.vclock += dt;
    const now = this.vclock;
    if (this.attract && (this.mode === 'idle' || (this.mode === 'attract' && (this.s.over || this.runClock > ATTRACT_LOOP_S)))) this.beginAttract();
    if (this.mode === 'playing') {
      this.runClock += dt;
      const t = Math.floor(this.runClock * 1000);
      this.stepRun(t);
      this.track(Math.min(t, this.s.rules.durationMs));
      // gardenview.ts frame(): checked after the update while the run is live.
      if (this.mode === 'playing' && maxHeight(this.s.board) >= this.s.rules.rows - 2) this.dangerHit = true;
    } else if (this.mode === 'attract') {
      this.runClock += dt;
      this.stepRun(Math.floor(this.runClock * 1000));
    }
    if (this.mode === 'ended' && !this.reportSent && now - this.endV > REPORT_DELAY_S) {
      this.reportSent = true;
      this.onNote({ k: 'report' });
    }
  }

  /** Steps the run to game time t (tick by tick under the attract bot) and plays its events. */
  private stepRun(t: number): void {
    const run = this.run;
    const bot = this.mode === 'attract' ? this.attractBot : null;
    if (bot) {
      while (run.t + TICK_MS <= t && !run.game.over) {
        botAct(bot, run);
        for (const e of runStep(run, run.t + TICK_MS)) this.event(e);
      }
    } else for (const e of runStep(run, t)) this.event(e);
  }

  private event(e: RabbitEvent): void {
    if (e.type === 'engine') this.engine(e.e);
    else if (e.type === 'bonk') this.bonks++;
    else if (e.type === 'nearMiss') this.closeCalls++;
    this.onNote({ k: 'ev', e });
    if (e.type === 'engine' && e.e.type === 'end' && this.mode === 'playing') this.onEnd();
  }

  private engine(e: GameEvent): void {
    switch (e.type) {
      case 'pop':
        this.bestCombo = Math.max(this.bestCombo, comboMultHundredths(this.s.rules, e.comboStacks));
        if (e.comboStacks > this.popStacks) this.onNote({ k: 'comboUp', stacks: e.comboStacks, mult: comboMultHundredths(this.s.rules, e.comboStacks) / 100 });
        this.popStacks = e.comboStacks;
        break;
      case 'resolveEnd':
        this.maxChain = Math.max(this.maxChain, e.chain);
        break;
      case 'stonesBlocked':
        this.smashed += e.count;
        break;
      case 'stonesLand':
        this.taken += e.cells.length;
        break;
      case 'ko':
        this.ko = true;
        break;
      default:
        break;
    }
  }

  private onEnd(): void {
    this.mode = 'ended';
    this.endV = this.vclock;
    this.lastStand = false;
    const g = this.day.ghost;
    this.onNote({ k: 'end', win: !this.ko && this.s.score > g.final.score, ko: this.ko, finalRival: g.final.score });
  }

  /** Rival replay, lead changes, Last Stand (Duel.updateHud's bookkeeping). */
  private track(t: number): void {
    const s = this.s;
    const gev = this.day.ghost.events;
    const gt = Math.min(t, s.endT ?? t);
    while (this.ghostIdx < gev.length && (gev[this.ghostIdx]?.t ?? Infinity) <= gt) {
      const ge = gev[this.ghostIdx];
      if (ge) {
        const gain = ge.scoreAfter - this.ghostScore;
        this.ghostScore = ge.scoreAfter;
        if (ge.chain >= 2 && this.mode === 'playing') this.onNote({ k: 'foxChain', gain, chain: ge.chain });
      }
      this.ghostIdx++;
    }
    const lead = s.score - this.ghostScore;
    const sign = lead > 0 ? 1 : lead < 0 ? -1 : 0;
    if (this.mode === 'playing' && sign !== 0 && sign !== this.leadSign && t > 0) {
      if (this.vclock - this.leadV > 2) {
        this.onNote({ k: 'lead', sign });
        this.leadV = this.vclock;
      }
      this.leadSign = sign;
    }
    this.lastStand = this.mode === 'playing' && !s.over && inLastStand(s.rules, s.t);
    if (this.lastStand && !this.sundownSent) {
      this.sundownSent = true;
      this.onNote({ k: 'sundown', mult: `x${((s.rules.lastStandMultHundredths ?? 100) / 100).toFixed(1)}` });
    }
    if (this.lastStand) {
      const beat = Math.floor(t / 1000);
      if (beat !== this.lastBeat) {
        this.lastBeat = beat;
        this.onNote({ k: 'beat' });
      }
    }
  }

  /** The finished run for the host (gardenview.ts finish). */
  result(rivalName: string): RunResult {
    const s = this.s;
    const timeline = getTimeline(s);
    const ghost = this.day.ghost;
    const ghostScore = ghost.final.score;
    const ko = s.endReason === 'KO';
    return {
      score: s.score,
      maxChain: this.maxChain,
      stonesBlocked: this.smashed,
      dangerHit: this.dangerHit,
      bestCombo: this.bestCombo,
      ghostScore,
      ghostName: rivalName,
      win: !ko && s.score > ghostScore,
      ko,
      koT: ko ? (s.endT ?? s.t) : null,
      koCol: ko ? tallestCol(s) : null,
      ...leadStats(timeline, ghost),
      timeline,
    };
  }
}
