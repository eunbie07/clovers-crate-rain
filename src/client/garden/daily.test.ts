import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duelOutcome, loadDaily, nextDaily, recordDaily, rivalScoreAt, shareLine, type Store } from './daily.ts';

const mem = (): Store & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, read: (k) => m.get(k) ?? null, write: (k, v) => void m.set(k, v) };
};

void test('daily streak counts consecutive days, replays the same day without growing', () => {
  let r = nextDaily({ best: 0, lastDay: -1, streak: 0 }, 100, 500);
  assert.deepEqual([r.streak, r.best, r.newBest], [1, 500, true]);
  r = nextDaily(r, 100, 300);
  assert.deepEqual([r.streak, r.best, r.newBest], [1, 500, false]);
  r = nextDaily(r, 101, 700);
  assert.deepEqual([r.streak, r.best, r.newBest], [2, 700, true]);
  r = nextDaily(r, 103, 10);
  assert.equal(r.streak, 1);
});

void test('daily record survives missing, broken or throwing storage', () => {
  const s = mem();
  assert.deepEqual(loadDaily(s), { best: 0, lastDay: -1, streak: 0 });
  s.m.set('garden-daily-v1', '{not json');
  assert.equal(loadDaily(s).best, 0);
  const broken: Store = {
    read: () => {
      throw new Error('blocked');
    },
    write: () => {
      throw new Error('blocked');
    },
  };
  assert.equal(recordDaily(broken, 5, 42).best, 42);
  recordDaily(s, 5, 42);
  assert.equal(loadDaily(s).best, 42);
});

void test('share line is plain text with both scores, no emoji or em dash', () => {
  const line = shareLine({ title: "Clover's Crate Rain", dayNumber: 4, you: 812, rival: 803, rivalName: 'Bramble', win: true, ko: false, bestChain: 3, bonks: 1, streak: 2 });
  assert.match(line, /Clover 812 vs Bramble 803, won by 9/);
  assert.ok(!/[—\u{1F300}-\u{1FAFF}]/u.test(line));
});

void test('rival score on the result matches the HUD at the moment the run ended', () => {
  const ghost = {
    events: [
      { t: 5_000, scoreAfter: 120 },
      { t: 20_000, scoreAfter: 315 },
      { t: 40_000, scoreAfter: 533 },
    ],
    final: { score: 533, endT: 45_000 },
  };
  assert.equal(rivalScoreAt(ghost, 0), 0);
  assert.equal(rivalScoreAt(ghost, 20_000), 315);
  assert.equal(rivalScoreAt(ghost, 28_000), 315);
  assert.equal(rivalScoreAt(ghost, 45_000), 533);
  // Planter overflow at 28 s: a loss, and the card shows the 315 the HUD froze on, not 533.
  assert.deepEqual(duelOutcome(400, ghost, 28_000, true), { rival: 315, win: false });
  // Full run: decided on his final score, which is also what the HUD shows at the clock.
  assert.deepEqual(duelOutcome(400, ghost, 45_000, false), { rival: 533, win: false });
  assert.deepEqual(duelOutcome(600, ghost, 45_000, false), { rival: 533, win: true });
});
