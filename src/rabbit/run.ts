// Rabbit Run: a thin, deterministic layer over the unchanged engine (src/shared/engine).
//
// The player is a rabbit inside the planter, standing on top of the stack: on the top crate of his
// column, or on the soil when it is empty. He hops between neighbouring columns of any height (a
// taller step takes a little longer), rises when a row rises and drops when crates under him burst.
// Crates are no longer dropped by tapping: on a steady beat the crate at the top of the planter
// commits to the rabbit's column and falls the whole way down to him, never in less than
// minWarnMs; when it lands the layer calls the engine's applyInput with that column, so scoring,
// chains, rises, twists and the Last Stand are the engine's own. The rival's boulders home on the rabbit too: every stone's landing column follows
// the rabbit until its lock moment (shortly before impact), written into the engine's attack before
// it lands. Anything landing on the rabbit's column bonks him (stun + combo reset, never a KO).
//
// Everything runs on a fixed 10 ms tick from the input stream alone, so a run replays exactly.
// Engine state is only touched through applyInput/advance, plus three documented writes:
// the pending attack's `cols` (homing), and `comboStacks` / `lastResolveEnd` (bonk resets combo).

import { columnHeight } from '../shared/engine/board.ts';
import { advance, applyInput, createGame, type GameEvent, type GameOptions, type GameState } from '../shared/engine/game.ts';
import { inLastStand, type Rules } from '../shared/engine/rules.ts';

export const TICK_MS = 10;

export type RabbitTuning = {
  /** Landing to landing on the crest beat (ms). */
  beatMs: number;
  /** Beat during the Last Stand (r3 days). */
  lastStandBeatMs: number;

  /** The first crest locks at this game time. */
  firstLockMs: number;
  /** Lock to landing: how long the crest falls (the escape window; never below minWarnMs). */
  fallMs: number;
  /** Guaranteed warning from a crate committing to a column to it landing there (ms). */
  minWarnMs: number;
  /** After a chain finishes, the next lock waits at least this long. */
  postChainMs: number;
  /** Time to hop one column between equal heights (ms). */
  stepMs: number;
  /** Extra hop time per row of height difference between the two columns (ms). */
  climbMs: number;
  /** Bonk stun (ms): no movement. */
  stunMs: number;
  /** After a stun ends, no new bonk for this long (ms). */
  graceMs: number;
  /** Leaving a column at most this long before something lands there is a near miss (ms). */
  nearMissMs: number;
  /** The last stone of a volley locks this long before impact (ms). */
  boulderLockMs: number;
  /** Earlier stones of a volley lock this much earlier each (ms), so a moving rabbit spreads them. */
  boulderStaggerMs: number;
};

/** Tuned with tools/rabbit-sim.ts (personas in bot.ts) against the house ghost; see README. */
export const RABBIT_TUNING: RabbitTuning = {
  beatMs: 1680,
  lastStandBeatMs: 1680,
  firstLockMs: 1400,
  fallMs: 700,
  minWarnMs: 700,
  postChainMs: 100,
  stepMs: 65,
  climbMs: 8,
  stunMs: 1000,
  graceMs: 300,
  nearMissMs: 120,
  boulderLockMs: 1000,
  boulderStaggerMs: 300,
};

export type RabbitInput = { kind: 'goal'; col: number } | { kind: 'hold'; dir: -1 | 0 | 1 };

export type BonkCause = 'crest' | 'boulder';

export type RabbitEvent =
  | { type: 'engine'; e: GameEvent }
  /** The hovering crest locked onto `col` and falls; it lands at `landT`. */
  | { type: 'crestLock'; t: number; col: number; landT: number; color: number }
  /** The crest landed (the engine drop, or a bounce when the column was full). */
  | { type: 'crestLand'; t: number; col: number; placed: boolean }
  /** A stone of a volley now aims at `col` (still tracking). */
  | { type: 'aim'; t: number; attack: number; idx: number; col: number }
  /** A stone's landing column is final. */
  | { type: 'aimLock'; t: number; attack: number; idx: number; col: number; landT: number }
  | { type: 'bonk'; t: number; col: number; cause: BonkCause; until: number }
  | { type: 'nearMiss'; t: number; col: number; cause: BonkCause }
  /** The rabbit started running to another column (for hop animation and sound). */
  | { type: 'hop'; t: number; from: number; to: number };

export type Aim = {
  attack: number;
  idx: number;
  col: number;
  lockT: number;
  landT: number;
  locked: boolean;
};

export type RabbitState = {
  /** Position in columns (0..cols-1, fractional while running). */
  x: number;
  goal: number;
  hold: -1 | 0 | 1;
  stunUntil: number;
  /** No bonk before this time (stun + grace). */
  safeUntil: number;
  /** Per column: last game time the rabbit stood in it. */
  lastIn: number[];
};

export type CrestState = {
  falling: boolean;
  col: number;
  lockT: number;
  landT: number;
};

export type RunStats = { bonks: number; crestBonks: number; boulderBonks: number; nearMisses: number; drops: number };

export type RabbitRun = {
  game: GameState;
  tun: RabbitTuning;
  t: number;
  rabbit: RabbitState;
  crest: CrestState;
  /** Earliest time the next crest may lock. */
  nextLockT: number;
  aims: Aim[];
  stats: RunStats;
};

const clampCol = (run: RabbitRun, c: number): number => Math.max(0, Math.min(run.game.rules.cols - 1, c));

/** The column the rabbit stands in (rounded position). */
export const rabbitCol = (run: RabbitRun): number => clampCol(run, Math.round(run.rabbit.x));

/** The row a rabbit standing in `col` stands on: the top of the stack (0 is the soil), never above the knock-out line. */
export const standRow = (run: RabbitRun, col: number): number =>
  Math.min(run.game.rules.rows, columnHeight(run.game.board, clampCol(run, col)));

/** The row the rabbit stands on now. */
export const rabbitRow = (run: RabbitRun): number => standRow(run, rabbitCol(run));

/** Time to hop from column `from` to the neighbouring column `to` (longer for a taller step). */
export const hopMs = (run: RabbitRun, from: number, to: number): number =>
  run.tun.stepMs + run.tun.climbMs * Math.abs(standRow(run, to) - standRow(run, from));

/** Lock to landing for a crate committed now: the fall, never shorter than the guaranteed warning. */
export const warnMs = (tun: RabbitTuning): number => Math.max(tun.fallMs, tun.minWarnMs);

export const stunned = (run: RabbitRun): boolean => run.t < run.rabbit.stunUntil;

export const createRun = (
  rules: Rules,
  seed: string,
  opts: GameOptions = {},
  tun: RabbitTuning = RABBIT_TUNING,
  startCol = Math.floor((rules.cols - 1) / 2),
): RabbitRun => ({
  game: createGame(rules, seed, opts),
  tun,
  t: 0,
  rabbit: { x: startCol, goal: startCol, hold: 0, stunUntil: 0, safeUntil: 0, lastIn: new Array<number>(rules.cols).fill(-1e9) },
  crest: { falling: false, col: startCol, lockT: tun.firstLockMs, landT: tun.firstLockMs + warnMs(tun) },
  nextLockT: tun.firstLockMs,
  aims: [],
  stats: { bonks: 0, crestBonks: 0, boulderBonks: 0, nearMisses: 0, drops: 0 },
});

/** Applies a player input at the current run time (the next tick acts on it). */
export const input = (run: RabbitRun, cmd: RabbitInput): void => {
  const r = run.rabbit;
  if (cmd.kind === 'goal') {
    if (!Number.isInteger(cmd.col)) return;
    r.goal = clampCol(run, cmd.col);
    r.hold = 0;
    return;
  }
  r.hold = cmd.dir;
  if (cmd.dir !== 0) {
    // Start running at once: one column past where he is, unless already heading further that way.
    const next = clampCol(run, Math.round(r.x) + cmd.dir);
    if ((r.goal - next) * cmd.dir < 0 || r.goal === Math.round(r.x)) r.goal = next;
  }
};

/** Current beat (landing to landing): the day's rules beat (r3), else the tuning's, which may differ in the Last Stand. */
export const beatAt = (run: RabbitRun, t: number): number =>
  run.game.rules.beatMs ?? (inLastStand(run.game.rules, t) ? run.tun.lastStandBeatMs : run.tun.beatMs);

const bonk = (run: RabbitRun, t: number, col: number, cause: BonkCause, out: RabbitEvent[]): void => {
  const r = run.rabbit;
  r.x = col;
  r.goal = col;
  r.stunUntil = t + run.tun.stunMs;
  r.safeUntil = r.stunUntil + run.tun.graceMs;
  // The small loss: the combo is reset (engine fields, read only when the next resolution starts).
  run.game.comboStacks = 0;
  run.game.lastResolveEnd = null;
  run.stats.bonks++;
  if (cause === 'crest') run.stats.crestBonks++;
  else run.stats.boulderBonks++;
  out.push({ type: 'bonk', t, col, cause, until: r.stunUntil });
};

/** Something lands in `cols` at t: bonk the rabbit if he is there, or a near miss if he just left. */
const impact = (run: RabbitRun, t: number, cols: readonly number[], cause: BonkCause, out: RabbitEvent[]): void => {
  const here = rabbitCol(run);
  if (cols.includes(here)) {
    if (t >= run.rabbit.safeUntil) bonk(run, t, here, cause, out);
    return;
  }
  for (const c of new Set(cols)) {
    if (t - (run.rabbit.lastIn[c] ?? -1e9) <= run.tun.nearMissMs) {
      run.stats.nearMisses++;
      out.push({ type: 'nearMiss', t, col: c, cause });
      return;
    }
  }
};

const handleEngine = (run: RabbitRun, evs: GameEvent[], out: RabbitEvent[]): void => {
  const g = run.game;
  for (const e of evs) {
    out.push({ type: 'engine', e });
    if (e.type === 'attackIncoming') {
      const a = g.attacks[e.id];
      if (!a) continue;
      const col = rabbitCol(run);
      for (let i = 0; i < a.stones; i++) {
        a.cols[i] = col;
        const lockT = Math.max(e.t, a.deadline - run.tun.boulderLockMs - (a.stones - 1 - i) * run.tun.boulderStaggerMs);
        run.aims.push({ attack: a.id, idx: i, col, lockT, landT: a.deadline, locked: false });
        out.push({ type: 'aim', t: e.t, attack: a.id, idx: i, col });
      }
    } else if (e.type === 'stonesLand') {
      run.aims = run.aims.filter((m) => m.attack !== e.id);
      if (e.cols.length > 0) impact(run, e.t, e.cols, 'boulder', out);
    } else if (e.type === 'stonesBlocked') {
      // Smashed stones are the last ones of the attack's list: stop tracking them.
      run.aims = run.aims.filter((m) => m.attack !== e.id || m.idx < e.remaining);
    } else if (e.type === 'resolveEnd') {
      run.nextLockT = Math.max(run.nextLockT, e.t + run.tun.postChainMs);
    }
  }
};

const moveRabbit = (run: RabbitRun, t0: number, out: RabbitEvent[]): void => {
  const r = run.rabbit;
  if (t0 < r.stunUntil) return;
  if (r.hold !== 0 && (r.goal - r.x) * r.hold <= 0.35) {
    const next = clampCol(run, r.goal + r.hold);
    if (next !== r.goal) r.goal = next;
  }
  const d = r.goal - r.x;
  if (d === 0) return;
  const dir = Math.sign(d);
  const from = Math.round(r.x);
  // The hop under way: from the column behind him to the next one ahead.
  const a = dir > 0 ? Math.floor(r.x + 1e-6) : Math.ceil(r.x - 1e-6);
  const stepCols = TICK_MS / hopMs(run, a, a + dir);
  r.x = Math.abs(d) <= stepCols ? r.goal : r.x + dir * stepCols;
  const to = Math.round(r.x);
  if (to !== from) out.push({ type: 'hop', t: t0 + TICK_MS, from, to });
};

const tick = (run: RabbitRun, out: RabbitEvent[]): void => {
  const g = run.game;
  const t0 = run.t;
  const t = t0 + TICK_MS;
  moveRabbit(run, t0, out);
  run.t = t;
  run.rabbit.lastIn[rabbitCol(run)] = t;
  if (g.over) return;

  handleEngine(run, advance(g, t), out);
  if (g.over) return;

  // Boulder homing: follow the rabbit until each stone's lock moment.
  const here = rabbitCol(run);
  for (const m of run.aims) {
    if (m.locked) continue;
    const a = g.attacks[m.attack];
    if (!a || m.idx >= a.remaining) continue;
    if (t >= m.lockT) {
      m.locked = true;
      m.col = here;
      a.cols[m.idx] = here;
      out.push({ type: 'aimLock', t, attack: m.attack, idx: m.idx, col: here, landT: m.landT });
    } else if (m.col !== here) {
      m.col = here;
      a.cols[m.idx] = here;
      out.push({ type: 'aim', t, attack: m.attack, idx: m.idx, col: here });
    }
  }

  // Crest beat: lock onto the rabbit (never mid-chain), then land.
  const c = run.crest;
  if (!c.falling) {
    if (t >= run.nextLockT && !g.res) {
      c.falling = true;
      c.col = here;
      c.lockT = t;
      c.landT = t + warnMs(run.tun);
      out.push({ type: 'crestLock', t, col: here, landT: c.landT, color: g.queue[0] ?? 0 });
    }
  } else if (t >= c.landT) {
    c.falling = false;
    const evs = applyInput(g, c.col, t);
    const placed = evs.some((e) => e.type === 'drop');
    if (placed) run.stats.drops++;
    out.push({ type: 'crestLand', t, col: c.col, placed });
    impact(run, t, [c.col], 'crest', out);
    handleEngine(run, evs, out);
    run.nextLockT = Math.max(run.nextLockT, t + beatAt(run, t) - warnMs(run.tun));
  }
};

/** Advances the run to game time tMs in fixed ticks; returns everything that happened, in order. */
export const step = (run: RabbitRun, tMs: number): RabbitEvent[] => {
  const out: RabbitEvent[] = [];
  const target = Math.min(Math.floor(tMs), run.game.rules.durationMs + TICK_MS);
  while (run.t + TICK_MS <= target && !run.game.over) tick(run, out);
  return out;
};

/** Runs to the end with no further input. */
export const finishRun = (run: RabbitRun): RabbitEvent[] => step(run, run.game.rules.durationMs + TICK_MS);

/** Stack height per column (helper for bots and the client). */
export const heights = (run: RabbitRun): number[] =>
  Array.from({ length: run.game.rules.cols }, (_, c) => columnHeight(run.game.board, c));
