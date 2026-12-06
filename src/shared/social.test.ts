import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LAUNCH_DAY_INDEX,
  dayNumber,
  encodeStreak,
  formatCountdown,
  liveStreak,
  msUntilNextUtcDay,
  nextStreak,
  parseStreak,
  shareText,
  siegeLogText,
} from './social.ts';

const D = LAUNCH_DAY_INDEX + 11; // Day 12

void test('dayNumber counts from launch day = 1 and never goes below 1', () => {
  assert.equal(dayNumber(LAUNCH_DAY_INDEX), 1);
  assert.equal(dayNumber(D), 12);
  assert.equal(dayNumber(LAUNCH_DAY_INDEX - 5), 1);
});

void test('nextStreak: first play starts at 1', () => {
  assert.deepEqual(nextStreak(null, D), { last: D, count: 1, best: 1 });
});

void test('nextStreak: same UTC day does not double count', () => {
  const s = { last: D, count: 3, best: 4 };
  assert.deepEqual(nextStreak(s, D), s);
});

void test('nextStreak: consecutive UTC day extends and lifts best', () => {
  assert.deepEqual(nextStreak({ last: D, count: 4, best: 4 }, D + 1), { last: D + 1, count: 5, best: 5 });
  assert.deepEqual(nextStreak({ last: D, count: 2, best: 7 }, D + 1), { last: D + 1, count: 3, best: 7 });
});

void test('nextStreak: a missed day resets to 1 but keeps best', () => {
  assert.deepEqual(nextStreak({ last: D, count: 6, best: 6 }, D + 2), { last: D + 2, count: 1, best: 6 });
});

void test('nextStreak: a late submission for an older day never rewinds', () => {
  const s = { last: D, count: 2, best: 2 };
  assert.deepEqual(nextStreak(s, D - 1), s);
});

void test('liveStreak: alive today or yesterday, lapsed after a gap', () => {
  const s = { last: D, count: 5, best: 5 };
  assert.equal(liveStreak(s, D), 5);
  assert.equal(liveStreak(s, D + 1), 5);
  assert.equal(liveStreak(s, D + 2), 0);
  assert.equal(liveStreak(null, D), 0);
});

void test('streak hash round-trips and rejects junk', () => {
  const s = { last: D, count: 3, best: 9 };
  assert.deepEqual(parseStreak(encodeStreak(s)), s);
  assert.equal(parseStreak(undefined), null);
  assert.equal(parseStreak({}), null);
  assert.equal(parseStreak({ last: 'x', count: '1', best: '1' }), null);
  assert.equal(parseStreak({ last: String(D), count: '0', best: '1' }), null);
  // best is never below the current count
  assert.deepEqual(parseStreak({ last: String(D), count: '4', best: '2' }), { last: D, count: 4, best: 4 });
});

void test('shareText is a short spoiler-free line', () => {
  assert.equal(
    shareText({ dayIndex: D, score: 2340, maxChain: 5, result: 'took_throne' }),
    '🏰 Day 12 · 2,340 pts · best chain 5 · took the throne 👑'
  );
  assert.equal(
    shareText({ dayIndex: D, score: 870, maxChain: 2, result: 'defended' }),
    '🏰 Day 12 · 870 pts · best chain 2 · the champion held 🛡️'
  );
  assert.match(shareText({ dayIndex: D, score: 0, maxChain: 0, result: 'lost' }), /walls breached/);
});

void test('siegeLogText names the day for daily posts only', () => {
  assert.match(siegeLogText(D), /Siege Log for Day 12/);
  assert.doesNotMatch(siegeLogText(null), /Day \d/);
});

void test('countdown to next UTC midnight', () => {
  const midnight = Date.UTC(2026, 11, 8);
  assert.equal(msUntilNextUtcDay(midnight), 86_400_000);
  assert.equal(msUntilNextUtcDay(midnight - 1000), 1000);
  assert.equal(formatCountdown(msUntilNextUtcDay(midnight - (5 * 3600 + 12 * 60 + 33) * 1000)), '5:12:33');
  assert.equal(formatCountdown(0), '0:00:00');
});
