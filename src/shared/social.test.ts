import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_NAME } from './api.ts';
import {
  DETHRONE_FREE_PER_DAY,
  DETHRONE_THROTTLE_MS,
  LAUNCH_DAY_INDEX,
  MAX_TITLE,
  agoText,
  dailyTitle,
  dayNumber,
  dethroneText,
  encodeStreak,
  finaleText,
  formatCountdown,
  latestLine,
  liveStreak,
  msUntilNextUtcDay,
  nextStreak,
  parseStreak,
  recapText,
  shareText,
  shouldAnnounceDethrone,
  siegeLogText,
  splashHeadline,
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

const emojiCount = (s: string): number => (s.match(/\p{Extended_Pictographic}/gu) ?? []).length;

void test('shareText names the opponent and covers wins and losses', () => {
  const base = { dayIndex: D, endT: 45_000 };
  assert.equal(
    shareText({ ...base, score: 2340, maxChain: 5, result: 'took_throne', opponent: { name: HOUSE_NAME, score: 1063 } }),
    "🏰 Day 12 · 2,340 pts · best chain 5 · beat Old Garran's 1,063 and took the throne"
  );
  assert.equal(
    shareText({ ...base, score: 870, maxChain: 2, result: 'defended', opponent: { name: 'Alice', score: 1412 } }),
    "🏰 Day 12 · 870 pts · best chain 2 · fell to Alice's 1,412"
  );
  assert.equal(
    shareText({ ...base, score: 1500, maxChain: 3, result: 'defended', opponent: { name: 'Alice', score: 1412 } }),
    "🏰 Day 12 · 1,500 pts · best chain 3 · beat Alice's 1,412 but the throne had moved on"
  );
  const lost = shareText({ dayIndex: D, endT: 36_200, score: 300, maxChain: 1, result: 'lost', opponent: { name: 'Bob', score: 900 } });
  assert.equal(lost, "🏰 Day 12 · 300 pts · best chain 1 · walls breached at 36s against Bob's 900. Rematch tomorrow");
  assert.equal(emojiCount(lost), 1);
  assert.doesNotMatch(lost, /u\//);
});

void test('shareText appends the goal mark only when the goal was met', () => {
  const base = { dayIndex: D, endT: 45_000, score: 870, maxChain: 2, result: 'defended' as const, opponent: { name: 'Alice', score: 1412 } };
  assert.equal(shareText({ ...base, goalMet: true }), "🏰 Day 12 · 870 pts · best chain 2 · fell to Alice's 1,412 · goal ✓");
  assert.doesNotMatch(shareText({ ...base, goalMet: false }), /goal/);
  assert.doesNotMatch(shareText(base), /goal/);
});

void test('dethroneText: plain names, Old Garran label, formatted scores', () => {
  assert.equal(
    dethroneText({ user: 'Alice', prev: 'Bob', score: 1412, prevScore: 1063, maxChain: 4 }),
    'Alice took the throne from Bob, 1,412 to 1,063 (best chain 4).'
  );
  const house = dethroneText({ user: 'Alice', prev: HOUSE_NAME, score: 1412, prevScore: 1063, maxChain: 4 });
  assert.match(house, /from Old Garran,/);
  assert.doesNotMatch(house, /u\//);
});

void test('shouldAnnounceDethrone: first 5 per day always, then at most one per hour', () => {
  const now = 10_000_000;
  for (let n = 1; n <= DETHRONE_FREE_PER_DAY; n++) assert.equal(shouldAnnounceDethrone(n, now - 1, now), true);
  assert.equal(shouldAnnounceDethrone(6, now - 60_000, now), false);
  assert.equal(shouldAnnounceDethrone(6, now - DETHRONE_THROTTLE_MS, now), true);
  assert.equal(shouldAnnounceDethrone(9, null, now), true);
});

void test('recap / finale text', () => {
  const s = { champion: 'Alice', score: 1412, sieges: 37, top: ['Alice', 'Bob', 'Cara'] };
  assert.equal(recapText(s), 'Yesterday Alice held the throne with 1,412 after 37 sieges. Top: Alice, Bob, Cara.');
  assert.equal(
    recapText({ champion: HOUSE_NAME, score: 1063, sieges: 1, top: [] }),
    'Yesterday Old Garran held the throne with 1,063 after 1 siege.'
  );
  assert.match(finaleText(D, s), /^That's day 12\. Alice kept the throne with 1,412 after 37 sieges\. Top: Alice, Bob, Cara\./);
  assert.doesNotMatch(finaleText(D, s), /—/);
});

void test('dailyTitle names yesterday\'s human champion and stays under the title limit', () => {
  assert.equal(dailyTitle(D, 'Heavy Boulders', 'Alice'), 'Throne of Chains, Day 12: Heavy Boulders (Alice is on the throne)');
  assert.equal(dailyTitle(D, 'Heavy Boulders', HOUSE_NAME), 'Throne of Chains, Day 12: Heavy Boulders');
  assert.equal(dailyTitle(D, 'Heavy Boulders', null), 'Throne of Chains, Day 12: Heavy Boulders');
  assert.ok(dailyTitle(D, 'Heavy Boulders', 'x'.repeat(400)).length <= MAX_TITLE);
});

void test('siegeLogText names the day for daily posts only', () => {
  assert.match(siegeLogText(D), /Siege Log, day 12\./);
  assert.doesNotMatch(siegeLogText(null), /Day \d/);
});

void test('siegeLogText adds a twist prompt and recap with at most one emoji', () => {
  const t = siegeLogText(D, {
    twist: { name: 'Heavy Boulders', blurb: 'Each volley throws one more boulder at you.' },
    recap: 'Yesterday Alice held the throne with 1,412 after 37 sieges.',
  });
  assert.match(t, /Today is Heavy Boulders: Each volley throws one more boulder at you\. If you figured out/);
  assert.match(t, /Yesterday Alice/);
  assert.doesNotMatch(t, /—|How are you handling it/);
  assert.ok(emojiCount(t) <= 1);
});

void test('splash headline and latest line', () => {
  assert.equal(splashHeadline({ username: 'Alice', score: 1412 }), "Beat Alice's 1,412 in 45 seconds");
  assert.equal(splashHeadline({ username: HOUSE_NAME, score: 1063 }), "Beat Old Garran's 1,063 in 45 seconds");
  assert.equal(latestLine('Alice', 12 * 60_000 + 5_000), 'Latest: Alice took the throne 12m ago');
  assert.equal(agoText(-5), 'just now');
  assert.equal(agoText(3 * 3_600_000 + 1), '3h ago');
});

void test('countdown to next UTC midnight', () => {
  const midnight = Date.UTC(2026, 11, 8);
  assert.equal(msUntilNextUtcDay(midnight), 86_400_000);
  assert.equal(msUntilNextUtcDay(midnight - 1000), 1000);
  assert.equal(formatCountdown(msUntilNextUtcDay(midnight - (5 * 3600 + 12 * 60 + 33) * 1000)), '5:12:33');
  assert.equal(formatCountdown(0), '0:00:00');
});
