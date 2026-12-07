import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOALS, dailyGoal, goalMet, goalMetByTimeline, type GoalStats } from './goal.ts';
import { LAUNCH_DAY_INDEX } from './social.ts';
import type { Timeline } from './engine/timeline.ts';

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
  smashed: 0,
  dangerHit: false,
  bestCombo: 100,
  ...o,
});

void test('goalMet measures each goal at its threshold', () => {
  const g = (id: string) => GOALS.find((x) => x.id === id) ?? assert.fail(id);
  assert.equal(goalMet(g('chain4'), stats({ maxChain: 3 })), false);
  assert.equal(goalMet(g('chain4'), stats({ maxChain: 4 })), true);
  assert.equal(goalMet(g('smash6'), stats({ smashed: 5 })), false);
  assert.equal(goalMet(g('smash6'), stats({ smashed: 6 })), true);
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
  for (const id of ['smash6', 'safe', 'combo130']) assert.equal(goalMetByTimeline(g(id), tl), null);
});
