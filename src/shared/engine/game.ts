// Deterministic game engine. The caller owns a GameState and mutates it only through
// applyInput / advance, which return the events produced (in time order, each with `t`).
// Time is integer game ms since start; everything derives from seed + inputs + times.

import {
  STONE,
  cloneBoard,
  columnHeight,
  dropInto,
  findGroups,
  resolveStep,
  type Board,
  type Fall,
  type PoppedCell,
  type Pos,
} from './board.ts';
import { attackStonesFor, inLastStand, lastStandGain, stepScore, type Rules } from './rules.ts';
import type { EndReason, Timeline, TimelineEvent } from './timeline.ts';
import { createRng, type Rng } from '../gen/rng.ts';
import { insertBottomRow, pickOpening } from '../gen/openings.ts';

export type Attack = {
  id: number;
  stones: number;
  remaining: number;
  arriveT: number;
  deadline: number;
  /** Landing column for each stone (seeded by attack index; independent of player play). */
  cols: number[];
};

export type RejectReason = 'full' | 'invalid' | 'bufferFull' | 'over';

export type GameEvent =
  | { type: 'drop'; t: number; col: number; row: number; color: number; queue: number[]; buffered: boolean }
  | { type: 'buffered'; t: number; col: number }
  | { type: 'reject'; t: number; col: number; reason: RejectReason }
  | {
      type: 'pop';
      t: number;
      step: number;
      cells: PoppedCell[];
      stones: Pos[];
      falls: Fall[];
      gained: number;
      score: number;
      comboStacks: number;
    }
  | { type: 'resolveEnd'; t: number; chain: number; score: number; comboStacks: number }
  | { type: 'rise'; t: number; index: number; row: number[] }
  | { type: 'attackIncoming'; t: number; id: number; stones: number; deadline: number }
  | { type: 'stonesBlocked'; t: number; id: number; count: number; remaining: number }
  | { type: 'stonesLand'; t: number; id: number; cols: number[]; cells: Pos[] }
  /** col: the column that overflowed (leftmost if several). */
  | { type: 'ko'; t: number; col: number }
  | { type: 'end'; t: number; reason: EndReason; score: number };

type Resolution = { startT: number; inputT: number; step: number; nextT: number };

export type GameState = {
  rules: Rules;
  seed: string;
  board: Board;
  /** queue[0] is the current piece, then the next two. */
  queue: number[];
  pieceRng: Rng;
  t: number;
  score: number;
  comboStacks: number;
  lastResolveEnd: number | null;
  res: Resolution | null;
  buffered: { col: number; t: number } | null;
  riseIndex: number;
  nextRiseT: number;
  /** All attacks derived from the opponent timeline, in arrival order. */
  attacks: Attack[];
  nextAttack: number;
  /** Arrived, not yet landed (oldest first). */
  pending: Attack[];
  timeline: TimelineEvent[];
  over: boolean;
  endReason: EndReason | null;
  endT: number | null;
  opening: { templateId: number; mirror: boolean; hintMoves: number[] };
};

export type GameOptions = {
  opponent?: Timeline;
  /** Test/debug hooks: override the opening board and the first queued pieces. */
  board?: Board;
  queue?: number[];
};

/** Derives incoming attacks from an opponent timeline (cooldown counted between accepted ghost chains). */
export const attacksFromTimeline = (rules: Rules, seed: string, opponent: Timeline): Attack[] => {
  const out: Attack[] = [];
  let last: number | null = null;
  for (const e of opponent.events) {
    if (e.chain < rules.attackMinChain) continue;
    if (last !== null && e.t - last < rules.attackCooldownMs) continue;
    const stones = attackStonesFor(rules, e.chain);
    if (stones <= 0) continue;
    last = e.t;
    const id = out.length;
    const rng = createRng(seed, `attack:${id}`);
    const cols = Array.from({ length: stones }, () => rng.int(rules.cols));
    // Grace period: early attacks are delayed to arrive at attackGraceMs (cooldown stays on ghost chain
    // times), and arrivals stay at least a cooldown apart so clamped volleys never stack.
    const prev = out.at(-1);
    const arriveT = Math.max(e.t, rules.attackGraceMs, prev ? prev.arriveT + rules.attackCooldownMs : 0);
    out.push({ id, stones, remaining: stones, arriveT, deadline: arriveT + rules.attackCountdownMs, cols });
  }
  return out;
};

export const createGame = (rules: Rules, seed: string, opts: GameOptions = {}): GameState => {
  const opening = pickOpening(rules, seed);
  const pieceRng = createRng(seed, 'pieces');
  const queue = opts.queue ? opts.queue.slice() : [...opening.pieces];
  while (queue.length < 3) queue.push(pieceRng.int(rules.colors));
  return {
    rules,
    seed,
    board: opts.board ? cloneBoard(opts.board) : opening.board,
    queue,
    pieceRng,
    t: 0,
    score: 0,
    comboStacks: 0,
    lastResolveEnd: null,
    res: null,
    buffered: null,
    riseIndex: 0,
    nextRiseT: rules.riseIntervalMs,
    attacks: opts.opponent ? attacksFromTimeline(rules, seed, opts.opponent) : [],
    nextAttack: 0,
    pending: [],
    timeline: [],
    over: false,
    endReason: null,
    endT: null,
    opening: { templateId: opening.templateId, mirror: opening.mirror, hintMoves: opening.hintMoves },
  };
};

const finish = (s: GameState, t: number, reason: EndReason, ev: GameEvent[], koCol = 0): void => {
  if (s.res) endResolution(s, t, ev);
  s.over = true;
  s.endReason = reason;
  s.endT = t;
  s.buffered = null;
  if (reason === 'KO') ev.push({ type: 'ko', t, col: koCol });
  ev.push({ type: 'end', t, reason, score: s.score });
};

const applyStep = (s: GameState, t: number, ev: GameEvent[]): boolean => {
  const res = s.res;
  if (!res) return false;
  const step = resolveStep(s.board, s.rules.minMatch);
  if (!step) return false;
  res.step++;
  const base = stepScore(s.rules, step.popped.length, res.step, s.comboStacks);
  const gained = inLastStand(s.rules, t) ? lastStandGain(s.rules, base) : base;
  s.score += gained;
  ev.push({
    type: 'pop',
    t,
    step: res.step,
    cells: step.popped,
    stones: step.stones,
    falls: step.falls,
    gained,
    score: s.score,
    comboStacks: s.comboStacks,
  });
  // Offset: only resolutions started by an input made at/after an attack's arrival.
  // r2 smashes one boulder per popped crest; r3 (smashPerStep) smashes `step` boulders per chain step.
  let left = s.rules.smashPerStep ? res.step : step.popped.length;
  for (const a of s.pending) {
    if (left <= 0) break;
    if (a.remaining <= 0 || a.arriveT > res.inputT) continue;
    const n = Math.min(a.remaining, left);
    a.remaining -= n;
    left -= n;
    ev.push({ type: 'stonesBlocked', t, id: a.id, count: n, remaining: a.remaining });
  }
  return true;
};

const endResolution = (s: GameState, t: number, ev: GameEvent[]): void => {
  const res = s.res;
  if (!res) return;
  s.res = null;
  s.lastResolveEnd = t;
  s.timeline.push({ t, chain: res.step, scoreAfter: s.score });
  ev.push({ type: 'resolveEnd', t, chain: res.step, score: s.score, comboStacks: s.comboStacks });
};

const doDrop = (s: GameState, col: number, inputT: number, t: number, buffered: boolean, ev: GameEvent[]): void => {
  if (!Number.isInteger(col) || col < 0 || col >= s.rules.cols) {
    ev.push({ type: 'reject', t, col, reason: 'invalid' });
    return;
  }
  const color = s.queue[0] ?? 0;
  const row = dropInto(s.board, col, color);
  if (row === null) {
    ev.push({ type: 'reject', t, col, reason: 'full' });
    return;
  }
  s.queue.shift();
  s.queue.push(s.pieceRng.int(s.rules.colors));
  ev.push({ type: 'drop', t, col, row, color, queue: s.queue.slice(), buffered });
  if (findGroups(s.board, s.rules.minMatch).length === 0) return;
  const withinWindow = s.lastResolveEnd !== null && t - s.lastResolveEnd <= s.rules.comboWindowMs;
  s.comboStacks = withinWindow ? Math.min(s.rules.comboMaxStacks, s.comboStacks + 1) : 0;
  s.res = { startT: t, inputT, step: 0, nextT: t + s.rules.chainStepMs };
  applyStep(s, t, ev);
};

const doRise = (s: GameState, t: number, ev: GameEvent[]): void => {
  const index = s.riseIndex;
  const rng = createRng(s.seed, `rise:${index}`);
  let row: number[] = [];
  let found = false;
  for (let attempt = 0; attempt < 64 && !found; attempt++) {
    row = Array.from({ length: s.rules.cols }, () => rng.int(s.rules.colors));
    const trial = cloneBoard(s.board);
    insertBottomRow(trial, row);
    found = findGroups(trial, s.rules.minMatch).length === 0;
  }
  if (!found) {
    // Deterministic greedy fallback: per cell pick the first color that creates no match.
    for (let c = 0; c < s.rules.cols; c++) {
      for (let k = 0; k < s.rules.colors; k++) {
        row[c] = k;
        const trial = cloneBoard(s.board);
        insertBottomRow(trial, row.map((v, i) => (i <= c ? v : STONE)));
        if (findGroups(trial, s.rules.minMatch).length === 0) break;
      }
    }
  }
  s.riseIndex++;
  s.nextRiseT += s.rules.riseIntervalMs;
  let fullCol = 0;
  while (fullCol < s.rules.cols - 1 && columnHeight(s.board, fullCol) < s.rules.rows) fullCol++;
  const ok = insertBottomRow(s.board, row);
  ev.push({ type: 'rise', t, index, row: row.slice() });
  if (!ok) finish(s, t, 'KO', ev, fullCol);
};

const landStones = (s: GameState, t: number, ev: GameEvent[]): void => {
  const a = s.pending.shift();
  if (!a || a.remaining <= 0) return;
  const cols = a.cols.slice(0, a.remaining);
  const cells: Pos[] = [];
  let koCol: number | null = null;
  for (const c of cols) {
    const r = dropInto(s.board, c, STONE);
    if (r === null) koCol ??= c;
    else cells.push({ c, r });
  }
  a.remaining = 0;
  ev.push({ type: 'stonesLand', t, id: a.id, cols, cells });
  if (koCol !== null) finish(s, t, 'KO', ev, koCol);
};

const INF = Number.POSITIVE_INFINITY;

/** Advances game time to tMs, processing chain steps, rises, attacks and the clock. */
export const advance = (s: GameState, tMs: number): GameEvent[] => {
  const ev: GameEvent[] = [];
  const target = Math.floor(tMs);
  while (!s.over) {
    const res = s.res;
    const oldest = s.pending.find((a) => a.remaining > 0);
    // Candidates in priority order (ties resolved by this order).
    const cands: Array<[number, () => void]> = [
      [res ? res.nextT : INF, () => chainTick(s, ev)],
      [s.attacks[s.nextAttack]?.arriveT ?? INF, () => arrive(s, ev)],
      [res ? INF : s.nextRiseT, () => doRise(s, s.t, ev)],
      [res || !oldest ? INF : oldest.deadline, () => landOldest(s, ev)],
      [res || !s.buffered ? INF : s.t, () => playBuffered(s, ev)],
      [s.rules.durationMs, () => finish(s, s.rules.durationMs, 'TIME', ev)],
    ];
    let best = -1;
    let bestT = INF;
    cands.forEach(([ct], i) => {
      if (ct < bestT) {
        bestT = ct;
        best = i;
      }
    });
    if (best < 0 || bestT > target) break;
    s.t = Math.max(s.t, bestT);
    cands[best]?.[1]();
  }
  if (!s.over) s.t = Math.max(s.t, target);
  return ev;
};

const chainTick = (s: GameState, ev: GameEvent[]): void => {
  if (!applyStep(s, s.t, ev)) endResolution(s, s.t, ev);
  else if (s.res) s.res.nextT += s.rules.chainStepMs;
};

const arrive = (s: GameState, ev: GameEvent[]): void => {
  const a = s.attacks[s.nextAttack];
  s.nextAttack++;
  if (!a) return;
  s.pending.push(a);
  ev.push({ type: 'attackIncoming', t: s.t, id: a.id, stones: a.stones, deadline: a.deadline });
};

const landOldest = (s: GameState, ev: GameEvent[]): void => {
  // Drop fully-blocked attacks from the front, then land the oldest live one.
  while (s.pending[0] && s.pending[0].remaining <= 0) s.pending.shift();
  landStones(s, s.t, ev);
};

const playBuffered = (s: GameState, ev: GameEvent[]): void => {
  const b = s.buffered;
  s.buffered = null;
  if (b) doDrop(s, b.col, b.t, s.t, true, ev);
};

/** Player taps column `col` at time tMs. Buffers (max 1) during a resolution. */
export const applyInput = (s: GameState, col: number, tMs: number): GameEvent[] => {
  const ev = advance(s, tMs);
  const t = s.t;
  if (s.over) {
    ev.push({ type: 'reject', t, col, reason: 'over' });
  } else if (s.res) {
    if (s.buffered) ev.push({ type: 'reject', t, col, reason: 'bufferFull' });
    else {
      s.buffered = { col, t };
      ev.push({ type: 'buffered', t, col });
    }
  } else {
    doDrop(s, col, t, t, false, ev);
  }
  return ev;
};

export const getTimeline = (s: GameState): Timeline => ({
  ver: s.rules.ver,
  events: s.timeline.map((e) => ({ ...e })),
  final: { score: s.score, endT: s.endT ?? s.t, reason: s.endReason ?? 'TIME' },
});

/** Runs the clock to the end (no more inputs). */
export const finishGame = (s: GameState): GameEvent[] => advance(s, s.rules.durationMs);
