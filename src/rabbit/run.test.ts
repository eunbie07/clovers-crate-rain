import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard, type Board } from '../shared/engine/board.ts';
import { DEFAULT_RULES, rulesForTwist, type Rules } from '../shared/engine/rules.ts';
import type { Timeline } from '../shared/engine/timeline.ts';
import { PERSONAS, botAct, createBot } from './bot.ts';
import {
  RABBIT_TUNING,
  TICK_MS,
  createRun,
  finishRun,
  input,
  hopMs,
  rabbitCol,
  rabbitRow,
  standRow,
  step,
  type RabbitEvent,
  type RabbitRun,
} from './run.ts';

const QUIET: Rules = { ...DEFAULT_RULES, riseIntervalMs: 1e9, attackGraceMs: 0 };
const T = RABBIT_TUNING;
const empty = (): Board => createBoard(QUIET.cols, QUIET.rows);
/** Alternating colours so nothing ever matches by accident. */
const queue = (n = 3): number[] => Array.from({ length: n }, (_, i) => i % 4);

const of = <K extends RabbitEvent['type']>(ev: RabbitEvent[], type: K): Extract<RabbitEvent, { type: K }>[] =>
  ev.filter((e): e is Extract<RabbitEvent, { type: K }> => e.type === type);

const quietRun = (startCol = 2, opponent?: Timeline): RabbitRun =>
  createRun(QUIET, 'rabbit-test', { board: empty(), queue: queue(), ...(opponent ? { opponent } : {}) }, T, startCol);

/** A ghost with one 2-chain at `t`: one attack of 2 stones (DEFAULT_RULES table). */
const ghostAt = (t: number): Timeline => ({ ver: QUIET.ver, events: [{ t, chain: 2, scoreAfter: 100 }], final: { score: 100, endT: 45000, reason: 'TIME' } });

void test('the rabbit runs one column per stepMs toward a goal and reports hops', () => {
  const run = quietRun(0);
  input(run, { kind: 'goal', col: 3 });
  const ev = step(run, 3 * T.stepMs + TICK_MS);
  assert.equal(run.rabbit.x, 3);
  assert.deepEqual(
    of(ev, 'hop').map((h) => [h.from, h.to]),
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
});

void test('holding a direction keeps running and stops at the wall edge', () => {
  const run = quietRun(2);
  input(run, { kind: 'hold', dir: 1 });
  step(run, 1000);
  assert.equal(rabbitCol(run), 5);
  input(run, { kind: 'hold', dir: 0 });
  input(run, { kind: 'hold', dir: -1 });
  step(run, 1000 + T.stepMs);
  input(run, { kind: 'hold', dir: 0 });
  step(run, 1400);
  assert.equal(run.rabbit.x, 3, 'a short press moves about one column and settles on it');
});

void test('the crest locks onto the rabbit at the beat and drops into his column when it lands', () => {
  const run = quietRun(4);
  const ev = step(run, T.firstLockMs);
  const lock = of(ev, 'crestLock')[0];
  assert.ok(lock);
  assert.equal(lock.col, 4);
  assert.equal(lock.t, T.firstLockMs);
  input(run, { kind: 'goal', col: 1 });
  const ev2 = step(run, T.firstLockMs + T.fallMs);
  const drop = of(ev2, 'engine').find((e) => e.e.type === 'drop');
  assert.ok(drop && drop.e.type === 'drop');
  assert.equal(drop.e.col, 4, 'the crest goes where he stood at the lock, not where he ran');
  assert.equal(drop.e.t, T.firstLockMs + T.fallMs);
  assert.equal(of(ev2, 'bonk').length, 0);
});

void test('the beat repeats every beatMs from landing to landing', () => {
  const run = quietRun(2);
  const ev = step(run, T.firstLockMs + T.fallMs + 3 * T.beatMs);
  const lands = of(ev, 'crestLand').map((e) => e.t);
  assert.deepEqual(lands, [0, 1, 2, 3].map((k) => T.firstLockMs + T.fallMs + k * T.beatMs));
});

void test('r3 rules carry the beat (2 s, Sundown too); r2 keeps the tuning beat', () => {
  const lands = (rules: Rules): number[] => {
    const run = createRun({ ...rules, riseIntervalMs: 1e9 }, 'rabbit-test', { board: empty(), queue: queue() }, T, 2);
    // Keep out of the crest's way so no bonk shifts anything.
    input(run, { kind: 'hold', dir: 1 });
    return of(finishRun(run), 'crestLand').map((e) => e.t);
  };
  const gaps = (ts: number[]): Set<number> => new Set(ts.slice(1).map((t, i) => t - (ts[i] ?? 0)));
  assert.deepEqual(gaps(lands(rulesForTwist('classic', 'r3'))), new Set([2000]));
  assert.deepEqual(gaps(lands(rulesForTwist('classic'))), new Set([T.beatMs]));
});

void test('a crest landing on the rabbit bonks him: stunned, combo reset, never a knock-out', () => {
  const run = quietRun(2);
  run.game.comboStacks = 3;
  run.game.lastResolveEnd = 1000;
  const ev = step(run, T.firstLockMs + T.fallMs);
  const b = of(ev, 'bonk')[0];
  assert.ok(b);
  assert.equal(b.cause, 'crest');
  assert.equal(b.until, T.firstLockMs + T.fallMs + T.stunMs);
  assert.equal(run.game.comboStacks, 0);
  assert.equal(run.game.lastResolveEnd, null);
  assert.equal(run.game.over, false);
  // Stunned: input is remembered but he cannot move until the stun ends.
  input(run, { kind: 'goal', col: 5 });
  step(run, b.until - TICK_MS);
  assert.equal(run.rabbit.x, 2);
  step(run, b.until + T.stepMs * 3 + TICK_MS);
  assert.equal(rabbitCol(run), 5);
});

void test('a stunned rabbit is not bonked again; the next crest still lands in his column', () => {
  const run = quietRun(2);
  const tun = { ...T, stunMs: 2000 };
  run.tun = tun;
  const ev = step(run, T.firstLockMs + T.fallMs + T.beatMs);
  assert.equal(of(ev, 'bonk').length, 1);
  const drops = of(ev, 'engine').flatMap((e) => (e.e.type === 'drop' ? [e.e.col] : []));
  assert.deepEqual(drops, [2, 2]);
});

void test('leaving a column just before the crest lands is a near miss; leaving early is not', () => {
  const late = quietRun(2);
  step(late, T.firstLockMs);
  step(late, T.firstLockMs + T.fallMs - T.stepMs / 2 - 20);
  input(late, { kind: 'goal', col: 3 });
  const ev = step(late, T.firstLockMs + T.fallMs);
  assert.equal(of(ev, 'bonk').length, 0);
  assert.equal(of(ev, 'nearMiss').length, 1);
  assert.equal(late.stats.nearMisses, 1);

  const early = quietRun(2);
  step(early, T.firstLockMs);
  input(early, { kind: 'goal', col: 3 });
  const ev2 = step(early, T.firstLockMs + T.fallMs);
  assert.equal(of(ev2, 'nearMiss').length, 0);
  assert.equal(of(ev2, 'bonk').length, 0);
});

void test('boulders home on the rabbit until each stone locks, then land in the locked columns', () => {
  // Keep crests away: the first lock comes after the volley lands.
  const run = createRun(QUIET, 'rabbit-test', { board: empty(), queue: queue(), opponent: ghostAt(500) }, { ...T, firstLockMs: 9000 }, 0);
  const a = run.game.attacks[0];
  assert.ok(a);
  assert.equal(a.stones, 2);
  const ev = step(run, a.arriveT);
  assert.deepEqual(of(ev, 'aim').map((e) => e.col), [0, 0]);
  // Run to column 5 and stay there until the first stone locks, then move to column 3.
  input(run, { kind: 'goal', col: 5 });
  const firstLock = a.deadline - T.boulderLockMs - T.boulderStaggerMs;
  const ev2 = step(run, firstLock);
  assert.ok(of(ev2, 'aim').some((e) => e.col === 5));
  assert.deepEqual(of(ev2, 'aimLock').map((e) => [e.idx, e.col]), [[0, 5]]);
  input(run, { kind: 'goal', col: 3 });
  const ev3 = step(run, a.deadline - T.boulderLockMs);
  assert.deepEqual(of(ev3, 'aimLock').map((e) => [e.idx, e.col]), [[1, 3]]);
  input(run, { kind: 'goal', col: 1 });
  const ev4 = step(run, a.deadline);
  const land = of(ev4, 'engine').find((e) => e.e.type === 'stonesLand');
  assert.ok(land && land.e.type === 'stonesLand');
  assert.deepEqual(land.e.cols, [5, 3]);
  assert.equal(of(ev4, 'bonk').length, 0);
});

void test('a boulder landing on the rabbit bonks him', () => {
  // Keep crests away: the first lock comes after the volley lands.
  const run = createRun(QUIET, 'rabbit-test', { board: empty(), queue: queue(), opponent: ghostAt(500) }, { ...T, firstLockMs: 9000 }, 1);
  const a = run.game.attacks[0]!;
  const ev = step(run, a.deadline);
  const b = of(ev, 'bonk');
  assert.equal(b.length, 1);
  assert.equal(b[0]?.cause, 'boulder');
  assert.equal(run.stats.boulderBonks, 1);
});

void test('a run is deterministic for the same input stream', () => {
  const play = (): string => {
    const run = createRun(DEFAULT_RULES, 'det', {}, T);
    const bot = createBot(PERSONAS.average!, 'det');
    const log: string[] = [];
    while (!run.game.over) {
      botAct(bot, run);
      for (const e of step(run, run.t + TICK_MS)) if (e.type !== 'engine') log.push(JSON.stringify(e));
    }
    return `${run.game.score}|${run.game.board.cells.join(',')}|${log.join(';')}`;
  };
  assert.equal(play(), play());
});

void test('standing still loses: the stack overflows long before the bell', () => {
  const run = createRun(DEFAULT_RULES, 'still', {}, T);
  finishRun(run);
  assert.equal(run.game.endReason, 'KO');
  assert.ok((run.game.endT ?? 0) < DEFAULT_RULES.durationMs);
});

void test('the crest waits for a running chain before it locks', () => {
  const run = quietRun(2);
  // Make the first drop pop: two matching crests already in column 2.
  run.game.board.cells[2] = 0;
  run.game.board.cells[2 + 6] = 0;
  run.game.queue = [0, 1, 2];
  const firstLand = T.firstLockMs + T.fallMs;
  const ev = step(run, firstLand + T.beatMs);
  const end = of(ev, 'engine').find((e) => e.e.type === 'resolveEnd');
  assert.ok(end);
  const locks = of(ev, 'crestLock').map((e) => e.t);
  assert.equal(locks.length, 2);
  assert.ok((locks[1] ?? 0) >= end.e.t + T.postChainMs);
});

// ------------------------------------------------------------------ inside the planter

/** Fills column `c` with `h` crates of alternating colours that never match. */
const fill = (run: RabbitRun, c: number, h: number, base = 0): void => {
  for (let r = 0; r < h; r++) run.game.board.cells[r * QUIET.cols + c] = (base + r) % 4;
};

void test('he stands on top of the stack in his column (on the soil when empty), never above the knock-out line', () => {
  const run = quietRun(2);
  assert.equal(rabbitRow(run), 0);
  fill(run, 2, 4);
  assert.equal(rabbitRow(run), 4);
  fill(run, 5, QUIET.rows);
  assert.equal(standRow(run, 5), QUIET.rows);
  assert.equal(standRow(run, 99), QUIET.rows, 'columns are clamped to the planter');
  assert.equal(standRow(run, -3), 0);
});

void test('any step is hoppable; a taller step takes a slightly longer hop', () => {
  const run = quietRun(1);
  fill(run, 2, 6);
  assert.equal(hopMs(run, 0, 1), T.stepMs);
  assert.equal(hopMs(run, 1, 2), T.stepMs + 6 * T.climbMs);
  assert.equal(hopMs(run, 2, 1), hopMs(run, 1, 2), 'down is as long as up');
  input(run, { kind: 'goal', col: 2 });
  step(run, T.stepMs + TICK_MS);
  assert.notEqual(run.rabbit.x, 2, 'not there yet after a flat hop time');
  step(run, hopMs(run, 1, 2) + 2 * TICK_MS);
  assert.equal(run.rabbit.x, 2);
  assert.equal(rabbitRow(run), 6, 'up on the tall column');
});

void test('a crate always gives at least minWarnMs of warning, even with the stack at the top', () => {
  assert.ok(T.minWarnMs >= 700);
  // Tuned faster than allowed: the guarantee still holds.
  const run = createRun(QUIET, 'rabbit-test', { board: empty(), queue: queue() }, { ...T, fallMs: 200 }, 3);
  fill(run, 3, QUIET.rows - 1);
  const ev = step(run, T.firstLockMs + 2000);
  const lock = of(ev, 'crestLock')[0];
  assert.ok(lock);
  assert.equal(lock.landT - lock.t, T.minWarnMs);
  const land = of(ev, 'crestLand')[0];
  assert.equal(land?.t, lock.landT, 'the engine drop happens on the announced tick');
  // And over a whole played run.
  const full = createRun(DEFAULT_RULES, 'warn', {}, T);
  const bot = createBot(PERSONAS.novice!, 'warn');
  while (!full.game.over) {
    botAct(bot, full);
    for (const e of step(full, full.t + TICK_MS)) if (e.type === 'crestLock') assert.ok(e.landT - e.t >= T.minWarnMs);
  }
});

void test('a crate that lands on him bonks him and he ends up standing on top of it', () => {
  const run = quietRun(2);
  fill(run, 2, 3);
  const ev = step(run, T.firstLockMs + T.fallMs);
  assert.equal(of(ev, 'bonk').length, 1);
  assert.equal(rabbitRow(run), 4);
  assert.equal(rabbitCol(run), 2);
});

void test('a rising row lifts him; crates bursting under him drop him', () => {
  const rising: Rules = { ...QUIET, riseIntervalMs: 500 };
  const run = createRun(rising, 'rabbit-test', { board: empty(), queue: queue() }, { ...T, firstLockMs: 60000 }, 1);
  const before = rabbitRow(run);
  const ev = step(run, 500);
  assert.ok(of(ev, 'engine').some((e) => e.e.type === 'rise'));
  assert.equal(rabbitRow(run), before + 1);

  // Column 4 holds [1, 0, 0]; the crate (colour 0) lands on him and bursts with the two below.
  const pop = quietRun(4);
  pop.game.board.cells[4] = 1;
  pop.game.board.cells[4 + QUIET.cols] = 0;
  pop.game.board.cells[4 + 2 * QUIET.cols] = 0;
  pop.game.queue = [0, 2, 3];
  assert.equal(rabbitRow(pop), 3);
  const ev2 = step(pop, T.firstLockMs + T.fallMs + 1200);
  assert.ok(of(ev2, 'engine').some((e) => e.e.type === 'pop'));
  assert.equal(rabbitCol(pop), 4);
  assert.equal(rabbitRow(pop), 1, 'he came down with the burst, onto the crate left under him');
});
