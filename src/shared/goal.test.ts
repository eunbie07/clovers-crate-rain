import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOALS, dailyGoal, goalMet, goalMetByTimeline, type GoalStats } from './goal.ts';
import { LAUNCH_DAY_INDEX } from './social.ts';
import type { Timeline } from './engine/timeline.ts';
import { twistForDay } from './engine/rules.ts';
import { generateHouseTimeline } from './gen/bot.ts';

const L = LAUNCH_DAY_INDEX;

void test('dailyGoal is deterministic and shows every goal once per 5-day block', () => {
  assert.deepEqual(dailyGoal(L + 3), dailyGoal(L + 3));
  for (let block = -2; block < 6; block++) {
    const ids = new Set(Array.from({ length: GOALS.length }, (_, i) => dailyGoal(L + block * GOALS.length + i).id));
    assert.equal(ids.size, GOALS.length, `block ${block}`);
  }
  assert.equal(dailyGoal(L).id, 'chain4');
});

void test('dailyGoal shifts each block so goal and twist (both period 5) do not stay paired', () => {
  assert.notEqual(dailyGoal(L).id, dailyGoal(L + GOALS.length).id);
});

const stats = (o: Partial<GoalStats> = {}): GoalStats => ({
  score: 0,
  maxChain: 0,
  chains3: 0,
  dangerHit: false,
  bestCombo: 100,
  ...o,
});

void test('goalMet measures each goal at its threshold', () => {
  const g = (id: string) => GOALS.find((x) => x.id === id) ?? assert.fail(id);
  assert.equal(goalMet(g('chain4'), stats({ maxChain: 3 })), false);
  assert.equal(goalMet(g('chain4'), stats({ maxChain: 4 })), true);
  assert.equal(goalMet(g('twoChain3'), stats({ chains3: 1 })), false);
  assert.equal(goalMet(g('twoChain3'), stats({ chains3: 2 })), true);
  assert.equal(goalMet(g('score600'), stats({ score: 599 })), false);
  assert.equal(goalMet(g('score600'), stats({ score: 600 })), true);
  assert.equal(goalMet(g('safe'), stats({ dangerHit: true })), false);
  assert.equal(goalMet(g('safe'), stats()), true);
  assert.equal(goalMet(g('combo130'), stats({ bestCombo: 115 })), false);
  assert.equal(goalMet(g('combo130'), stats({ bestCombo: 130 })), true);
});

void test('goalMetByTimeline re-checks chain and score goals only', () => {
  const tl: Timeline = {
    ver: 'r2-classic',
    events: [
      { t: 1000, chain: 2, scoreAfter: 200 },
      { t: 3000, chain: 4, scoreAfter: 650 },
    ],
    final: { score: 650, endT: 45_000, reason: 'TIME' },
  };
  const g = (id: string) => GOALS.find((x) => x.id === id) ?? assert.fail(id);
  assert.equal(goalMetByTimeline(g('chain4'), tl), true);
  assert.equal(goalMetByTimeline(g('score600'), tl), true);
  const short: Timeline = { ...tl, events: tl.events.slice(0, 1), final: { ...tl.final, score: 200 } };
  assert.equal(goalMetByTimeline(g('chain4'), short), false);
  assert.equal(goalMetByTimeline(g('score600'), short), false);
  assert.equal(goalMetByTimeline(g('twoChain3'), tl), false);
  const twice: Timeline = { ...tl, events: [...tl.events, { t: 5000, chain: 3, scoreAfter: 900 }] };
  assert.equal(goalMetByTimeline(g('twoChain3'), twice), true);
  for (const id of ['safe', 'combo130']) assert.equal(goalMetByTimeline(g(id), tl), null);
});

void test('no goal depends on the opponent, and two 3+ chains is reachable on the judging days', () => {
  // A smash goal depended on how many boulders the ghost threw (a champion could make it impossible).
  assert.ok(GOALS.every((g) => !/boulder|smash/i.test(g.text)));
  // The deliberately beatable House ghost already makes two 3+ chains on most days (Dec 9-17).
  const g = GOALS.find((x) => x.id === 'twoChain3') ?? assert.fail('twoChain3');
  let met = 0;
  for (let d = L + 2; d <= L + 10; d++) {
    const { rules } = twistForDay(d);
    if (goalMetByTimeline(g, generateHouseTimeline(rules, `day-${d}`))) met++;
  }
  assert.ok(met >= 5, `House met it on ${met}/9 days`);
});
