import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY, STONE, createBoard, findGroups, getCell, resolveStep, setCell, type Board } from './board.ts';
import { advance, applyInput, attacksFromTimeline, createGame, getTimeline, type GameEvent } from './game.ts';
import { DEFAULT_RULES, TWIST_LAUNCH_DAY_INDEX, rulesForTwist, stepScore, twistForDay, type Rules } from './rules.ts';
import { LAUNCH_DAY_INDEX } from '../social.ts';
import { maxEvents, maxResolutionGain, maxScore, validateTimeline, type Timeline } from './timeline.ts';
import { generateHouseTimeline } from '../gen/bot.ts';
import { createRng } from '../gen/rng.ts';

const NO_RISE: Rules = { ...DEFAULT_RULES, riseIntervalMs: 1e9, attackGraceMs: 0 };
const NO_RISE_GRACE: Rules = { ...DEFAULT_RULES, riseIntervalMs: 1e9 };

/** Rows top-to-bottom, bottom-aligned. A-D = colors 0-3, S = stone, '.' = empty. */
const boardFrom = (rows: string[], rules: Rules = DEFAULT_RULES): Board => {
  const b = createBoard(rules.cols, rules.rows);
  rows.forEach((line, i) => {
    const r = rows.length - 1 - i;
    for (let c = 0; c < line.length; c++) {
      const ch = line.charAt(c);
      if (ch === 'S') setCell(b, c, r, STONE);
      else if (ch !== '.') setCell(b, c, r, 'ABCD'.indexOf(ch));
    }
  });
  return b;
};

const ofType = <K extends GameEvent['type']>(ev: GameEvent[], type: K): Extract<GameEvent, { type: K }>[] =>
  ev.filter((e): e is Extract<GameEvent, { type: K }> => e.type === type);

const opponent = (events: Timeline['events']): Timeline => ({
  ver: DEFAULT_RULES.ver,
  events,
  final: { score: events[events.length - 1]?.scoreAfter ?? 0, endT: 45000, reason: 'TIME' },
});

// Template 0 shape: dropping A (0) into col 0 triggers a 4-chain of 3 gems each.
const CHAIN4 = ['.BBCAB', '.AABCC', 'BCCAAB'];

const playRandom = (seed: string, opp?: Timeline): { ev: GameEvent[]; tl: Timeline } => {
  const s = createGame(DEFAULT_RULES, seed, opp ? { opponent: opp } : {});
  const rng = createRng(seed, 'test-inputs');
  const ev: GameEvent[] = [];
  for (let t = 300; t < 45000; t += 200 + rng.int(900)) ev.push(...applyInput(s, rng.int(6), t));
  ev.push(...advance(s, 45000));
  return { ev, tl: getTimeline(s) };
};

void test('determinism: same seed + inputs => identical events and timeline', () => {
  const opp = generateHouseTimeline(DEFAULT_RULES, 'opp-seed');
  const a = playRandom('seed-1', opp);
  const b = playRandom('seed-1', opp);
  assert.deepEqual(a.ev, b.ev);
  assert.deepEqual(a.tl, b.tl);
  assert.notDeepEqual(playRandom('seed-2', opp).ev, a.ev);
  assert.ok(ofType(a.ev, 'end').length === 1);
});

void test('drop lands on lowest empty cell; full column is rejected', () => {
  const s = createGame(NO_RISE, 'x', { board: boardFrom(['A.....', 'S.....']), queue: [1, 2, 3] });
  const e1 = applyInput(s, 1, 10);
  assert.deepEqual(ofType(e1, 'drop')[0], { type: 'drop', t: 10, col: 1, row: 0, color: 1, queue: [2, 3, s.queue[2] ?? -9], buffered: false });
  assert.equal(ofType(applyInput(s, 0, 20), 'drop')[0]?.row, 2);
  const full = createGame(NO_RISE, 'x', { board: boardFrom(Array.from({ length: 10 }, () => 'S.....')) });
  const e2 = applyInput(full, 0, 10);
  assert.equal(ofType(e2, 'reject')[0]?.reason, 'full');
  assert.equal(full.queue.length, 3);
});

void test('gravity: cells fall straight down after a pop', () => {
  const b = boardFrom(['B.....', 'AAA...', 'CD....']);
  const step = resolveStep(b, 3);
  assert.ok(step);
  assert.equal(getCell(b, 0, 1), 1);
  assert.equal(getCell(b, 0, 2), EMPTY);
  assert.deepEqual(step.falls, [{ c: 0, fromR: 2, toR: 1, value: 1 }]);
});

void test('3-match pops; multiple groups pop simultaneously', () => {
  const s = createGame(NO_RISE, 'x', { board: boardFrom(['AA....']), queue: [0, 1, 1] });
  const ev = applyInput(s, 2, 0);
  const pop = ofType(ev, 'pop')[0];
  assert.equal(pop?.cells.length, 3);
  assert.equal(pop?.gained, 30);
  const b = boardFrom(['AAA.BB', '.CCCB.']);
  assert.equal(findGroups(b, 3).length, 3);
  const step = resolveStep(b, 3);
  assert.equal(step?.groups, 3);
  assert.equal(step?.popped.length, 9);
});

void test('chain counting, timing and score', () => {
  const s = createGame(NO_RISE, 'x', { board: boardFrom(CHAIN4), queue: [0, 1, 1] });
  const ev = [...applyInput(s, 0, 100), ...advance(s, 3000)];
  const pops = ofType(ev, 'pop');
  assert.deepEqual(pops.map((p) => p.t), [100, 350, 600, 850]);
  assert.deepEqual(pops.map((p) => p.step), [1, 2, 3, 4]);
  const expected = [1, 2, 3, 4].reduce((sum, k) => sum + stepScore(DEFAULT_RULES, 3, k, 0), 0);
  assert.equal(expected, 30 + 54 + 84 + 120);
  assert.equal(s.score, expected);
  assert.deepEqual(ofType(ev, 'resolveEnd')[0], { type: 'resolveEnd', t: 1100, chain: 4, score: expected, comboStacks: 0 });
  assert.deepEqual(getTimeline(s).events, [{ t: 1100, chain: 4, scoreAfter: expected }]);
  assert.equal(stepScore(DEFAULT_RULES, 3, 6, 0), 3 * 10 * 7);
});

void test('speed combo stacks within window and resets outside', () => {
  const run = (t2: number): number => {
    const s = createGame(NO_RISE, 'x', { board: boardFrom(['AA.BB.']), queue: [0, 1, 2] });
    applyInput(s, 2, 0); // resolves, ends at 250
    const ev = [...applyInput(s, 5, t2), ...advance(s, t2 + 1000)];
    return ofType(ev, 'pop')[0]?.comboStacks ?? -1;
  };
  assert.equal(run(2250), 1);
  assert.equal(run(2251), 0);
  const s = createGame(NO_RISE, 'x', { board: boardFrom(['AA.BB.']), queue: [0, 1, 2] });
  applyInput(s, 2, 0);
  const ev = [...applyInput(s, 5, 1000), ...advance(s, 3000)];
  assert.equal(ofType(ev, 'pop')[0]?.gained, 35); // 30 * 1.15 = 34.5 -> 35
});

void test('rise inserts a non-matching bottom row; overflow is KO', () => {
  for (const seed of ['a', 'b', 'c', 'd', 'e']) {
    const s = createGame(DEFAULT_RULES, seed, { board: boardFrom(['AABBCC', 'CCDDAA']) });
    const ev = advance(s, 7000);
    const rise = ofType(ev, 'rise')[0];
    assert.ok(rise && rise.t === 7000 && rise.row.length === 6);
    assert.equal(findGroups(s.board, 3).length, 0);
    assert.deepEqual(s.board.cells.slice(0, 6), rise.row);
  }
  // 3-color rules force rerolls frequently; still never a match after rise.
  const calm = rulesForTwist('calm');
  for (let i = 0; i < 30; i++) {
    const s = createGame(calm, `calm-${i}`);
    advance(s, 21000);
    assert.equal(findGroups(s.board, 3).length, 0);
  }
  const s = createGame(DEFAULT_RULES, 'ko', { board: boardFrom(Array.from({ length: 10 }, () => 'S.....')) });
  const ev = advance(s, 8000);
  assert.deepEqual(ev.slice(-2).map((e) => e.type), ['ko', 'end']);
  assert.equal(getTimeline(s).final.reason, 'KO');
  assert.equal(getTimeline(s).final.endT, 7000);
  const k = createGame(DEFAULT_RULES, 'ko', { board: boardFrom(Array.from({ length: 10 }, () => '...S..')) });
  assert.deepEqual(ofType(advance(k, 8000), 'ko').map((e) => [e.t, e.col]), [[7000, 3]]);
});

void test('rise due during a resolution is applied right after it ends', () => {
  const s = createGame(DEFAULT_RULES, 'x', { board: boardFrom(CHAIN4), queue: [0, 1, 1] });
  const ev = [...applyInput(s, 0, 6900), ...advance(s, 9000)];
  assert.deepEqual(ev.filter((e) => e.type === 'resolveEnd' || e.type === 'rise').map((e) => [e.type, e.t]), [
    ['resolveEnd', 7900],
    ['rise', 7900],
  ]);
});

void test('input during resolution is buffered (max 1) and applied at resolution end', () => {
  const s = createGame(NO_RISE, 'x', { board: boardFrom(['AA....']), queue: [0, 1, 2] });
  applyInput(s, 2, 0);
  assert.equal(ofType(applyInput(s, 4, 100), 'buffered').length, 1);
  assert.equal(ofType(applyInput(s, 5, 150), 'reject')[0]?.reason, 'bufferFull');
  const ev = advance(s, 400);
  assert.deepEqual(ev.map((e) => e.type), ['resolveEnd', 'drop']);
  assert.deepEqual(ofType(ev, 'drop')[0], { type: 'drop', t: 250, col: 4, row: 0, color: 1, queue: s.queue.slice(), buffered: true });
});

void test('stones: only resolutions from inputs at/after arrival offset them', () => {
  const opp = opponent([{ t: 1000, chain: 2, scoreAfter: 100 }]);
  // Resolution started before arrival keeps popping after it: no offset.
  const a = createGame(NO_RISE, 'x', { board: boardFrom(CHAIN4), queue: [0, 1, 1], opponent: opp });
  const evA = [...applyInput(a, 0, 800), ...advance(a, 5000)];
  assert.equal(ofType(evA, 'attackIncoming')[0]?.stones, 2);
  assert.equal(ofType(evA, 'stonesBlocked').length, 0);
  const land = ofType(evA, 'stonesLand')[0];
  assert.equal(land?.t, 4000);
  assert.equal(land?.cells.length, 2);
  // Input exactly at arrival time counts: 3 popped gems block both stones.
  const b = createGame(NO_RISE, 'x', { board: boardFrom(CHAIN4), queue: [0, 1, 1], opponent: opp });
  const evB = [...applyInput(b, 0, 1000), ...advance(b, 5000)];
  assert.deepEqual(ofType(evB, 'stonesBlocked').map((e) => [e.count, e.remaining]), [[2, 0]]);
  assert.equal(ofType(evB, 'stonesLand').length, 0);
});

void test('attack table, cooldown, and bonus', () => {
  const opp = opponent([
    { t: 1000, chain: 1, scoreAfter: 10 },
    { t: 2000, chain: 2, scoreAfter: 50 },
    { t: 5000, chain: 5, scoreAfter: 500 },
    { t: 8000, chain: 3, scoreAfter: 700 },
  ]);
  assert.deepEqual(attacksFromTimeline({ ...DEFAULT_RULES, attackGraceMs: 0 }, 's', opp).map((a) => [a.arriveT, a.stones, a.deadline]), [
    [2000, 2, 5000],
    [8000, 3, 11000],
  ]);
  assert.deepEqual(attacksFromTimeline(rulesForTwist('heavy'), 's', opp).map((a) => a.stones), [3, 4]);
});

void test('attack grace: early attacks arrive at attackGraceMs, then stay a cooldown apart', () => {
  assert.equal(DEFAULT_RULES.attackGraceMs, 8000);
  const opp = opponent([
    { t: 2000, chain: 2, scoreAfter: 50 },
    { t: 5000, chain: 5, scoreAfter: 500 },
    { t: 8000, chain: 3, scoreAfter: 700 },
    { t: 20000, chain: 4, scoreAfter: 900 },
  ]);
  const atk = attacksFromTimeline(DEFAULT_RULES, 's', opp);
  assert.deepEqual(atk.map((a) => [a.arriveT, a.stones, a.deadline]), [
    [8000, 2, 11000],
    [14000, 3, 17000],
    [20000, 4, 23000],
  ]);
  const s = createGame(NO_RISE_GRACE, 'x', { opponent: opp });
  const ev = advance(s, 7999);
  assert.equal(ofType(ev, 'attackIncoming').length, 0);
  const inc = ofType(advance(s, 8000), 'attackIncoming');
  assert.deepEqual(inc.map((e) => [e.t, e.stones, e.deadline]), [[8000, 2, 11000]]);
});

void test('stone landing columns are independent of player inputs', () => {
  const opp = generateHouseTimeline(DEFAULT_RULES, 'opp-2');
  const landCols = (ev: GameEvent[]): number[][] => ofType(ev, 'stonesLand').map((e) => e.cols);
  const idle = createGame(DEFAULT_RULES, 'same', { opponent: opp });
  const idleEv = advance(idle, 45000);
  const busy = playRandom('same', opp);
  const expected = attacksFromTimeline(DEFAULT_RULES, 'same', opp).map((a) => a.cols);
  assert.ok(expected.length > 0);
  for (const cols of landCols(idleEv)) assert.ok(expected.some((e) => e.join() === cols.join()));
  for (const e of ofType(busy.ev, 'stonesLand')) {
    const a = attacksFromTimeline(DEFAULT_RULES, 'same', opp)[e.id];
    assert.deepEqual(e.cols, a?.cols.slice(0, e.cols.length));
  }
});

void test('stone adjacent to a popped gem is destroyed in the same step', () => {
  const s = createGame(NO_RISE, 'x', { board: boardFrom(['SS....', 'AA.S..']), queue: [0, 1, 2] });
  const pop = ofType(applyInput(s, 2, 0), 'pop')[0];
  assert.deepEqual(pop?.stones, [{ c: 3, r: 0 }, { c: 0, r: 1 }, { c: 1, r: 1 }]);
  assert.ok(s.board.cells.every((v) => v === EMPTY));
});

void test('game ends on the clock with TIME', () => {
  const s = createGame(DEFAULT_RULES, 'clock');
  const ev = advance(s, 60000);
  assert.deepEqual(ofType(ev, 'end')[0], { type: 'end', t: 45000, reason: 'TIME', score: 0 });
  assert.equal(ofType(ev, 'rise').length, 6);
});

void test('validateTimeline accepts genuine and rejects tampered timelines', () => {
  const tl = generateHouseTimeline(DEFAULT_RULES, 'val');
  assert.ok(tl.events.length > 0);
  assert.equal(validateTimeline(JSON.parse(JSON.stringify(tl)), DEFAULT_RULES).ok, true);
  assert.equal(validateTimeline(playRandom('val2').tl, DEFAULT_RULES).ok, true);
  const bad = (mut: (t: Timeline) => void): boolean => {
    const copy: Timeline = JSON.parse(JSON.stringify(tl));
    mut(copy);
    return validateTimeline(copy, DEFAULT_RULES).ok;
  };
  const last = (t: Timeline) => t.events[t.events.length - 1];
  assert.equal(bad((t) => (t.ver = 'r0-x')), false);
  assert.equal(bad((t) => (t.final.endT = 46000)), false);
  assert.equal(bad((t) => { const e = last(t); if (e) e.chain = 13; }), false);
  assert.equal(bad((t) => { const e = last(t); if (e) { e.scoreAfter += 1e6; t.final.score = e.scoreAfter; } }), false);
  assert.equal(bad((t) => { const e = t.events[0]; if (e) e.scoreAfter = -1; }), false);
  assert.equal(bad((t) => t.events.push({ t: 0, chain: 1, scoreAfter: t.final.score })), false);
  assert.equal(bad((t) => (t.final.score += 10)), false);
  assert.equal(validateTimeline(null, DEFAULT_RULES).ok, false);
  assert.equal(validateTimeline({ ver: tl.ver, events: 'x', final: tl.final }, DEFAULT_RULES).ok, false);
});

void test('validateTimeline rejects forged stacks of max-gain events; genuine timelines pass', () => {
  const rules = DEFAULT_RULES;
  const forge = (n: number, chain: number, gapMs: number): Timeline => {
    const events: Timeline['events'] = [];
    let score = 0;
    for (let i = 0; i < n; i++) {
      score += maxResolutionGain(rules, chain);
      events.push({ t: (i + 1) * gapMs, chain, scoreAfter: score });
    }
    return { ver: rules.ver, events, final: { score, endT: rules.durationMs, reason: 'TIME' } };
  };
  const tooClose = (n: number, chain: number, gap: number) => validateTimeline(forge(n, chain, gap), rules);
  // 400 max-chain resolutions, 100 ms apart.
  assert.deepEqual(tooClose(400, rules.maxChain, 100), { ok: false, error: 'too many events' });
  // Fewer events but overlapping resolutions (a 12-chain needs 12 * 250 ms).
  assert.deepEqual(tooClose(14, rules.maxChain, rules.maxChain * rules.chainStepMs - 1), { ok: false, error: 'events too close' });
  assert.deepEqual(tooClose(150, 1, rules.chainStepMs - 1), { ok: false, error: 'events too close' });
  // Exactly the engine's minimum spacing is allowed.
  assert.equal(tooClose(14, rules.maxChain, rules.maxChain * rules.chainStepMs).ok, true);
  // The forged max is still under the absolute ceiling, which is above any genuine score.
  assert.ok(maxScore(rules) > 14 * maxResolutionGain(rules, rules.maxChain));
  assert.equal(maxEvents(rules), Math.floor((rules.durationMs + rules.endSlackMs) / rules.chainStepMs) + 1);
  const over = forge(1, 1, 0);
  over.final.score = maxScore(rules) + 1;
  assert.deepEqual(validateTimeline(over, rules), { ok: false, error: 'score above ceiling' });
  // A resolution cut short by the clock may end before its full span (only at endT).
  const cut: Timeline = {
    ver: rules.ver,
    events: [{ t: 44_900, chain: 1, scoreAfter: 30 }, { t: 45_000, chain: 1, scoreAfter: 60 }],
    final: { score: 60, endT: 45_000, reason: 'TIME' },
  };
  assert.equal(validateTimeline(cut, rules).ok, true);
  // Genuine engine timelines (house ghosts across twists, random play vs a ghost) all pass.
  for (const id of ['classic', 'rush', 'calm', 'heavy', 'deepStart'] as const) {
    const r = rulesForTwist(id);
    for (let i = 0; i < 5; i++) assert.equal(validateTimeline(generateHouseTimeline(r, `forge-${id}-${i}`), r).ok, true);
  }
  const opp = generateHouseTimeline(rules, 'forge-opp');
  for (let i = 0; i < 10; i++) assert.equal(validateTimeline(playRandom(`forge-${i}`, opp).tl, rules).ok, true);
});

void test('twists cycle by day', () => {
  const L = LAUNCH_DAY_INDEX;
  assert.equal(TWIST_LAUNCH_DAY_INDEX, L);
  assert.deepEqual([0, 1, 2, 3, 4, 5, -1].map((d) => twistForDay(L + d).id), ['classic', 'rush', 'calm', 'heavy', 'deepStart', 'classic', 'deepStart']);
  assert.equal(twistForDay(L + 1).rules.riseIntervalMs, 6000);
  assert.equal(twistForDay(L + 2).rules.colors, 3);
  assert.equal(twistForDay(L + 4).rules.ver, 'r3-deepStart');
  assert.equal(twistForDay(L + 1).rules.ver, 'r2-rush');
  assert.equal(twistForDay(Math.floor(Date.UTC(2026, 11, 7) / 86_400_000)).id, 'classic');
});
