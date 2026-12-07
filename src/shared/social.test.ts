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
  duelHook,
  startTagline,
  streakTitle,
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

void test('shareText: day, score vs rival with signed margin, outcome', () => {
  const base = { dayIndex: D, endT: 45_000 };
  assert.equal(
    shareText({ ...base, score: 2340, result: 'took_throne', opponent: { name: HOUSE_NAME, score: 1063 } }),
    'Throne of Chains Day 12: 2,340 vs 1,063 (+1,277). Took the throne.'
  );
  assert.equal(
    shareText({ ...base, score: 870, result: 'defended', opponent: { name: 'Alice', score: 1412 } }),
    'Throne of Chains Day 12: 870 vs 1,412 (-542). The champion held.'
  );
  assert.equal(
    shareText({ ...base, score: 1500, result: 'defended', opponent: { name: 'Alice', score: 1412 } }),
    'Throne of Chains Day 12: 1,500 vs 1,412 (+88). Won the duel, but the throne had moved on.'
  );
  assert.equal(
    shareText({ ...base, score: 900, result: 'defended', opponent: { name: 'Alice', score: 900 } }),
    'Throne of Chains Day 12: 900 vs 900 (even). The champion held.'
  );
  const lost = shareText({ dayIndex: D, endT: 36_200, score: 300, result: 'lost', opponent: { name: 'Bob', score: 900 } });
  assert.equal(lost, 'Throne of Chains Day 12: 300 vs 900 (-600). Walls breached at 36s.');
});

void test('shareText is spoiler-free plain text: no emoji, no em dash, no username mention', () => {
  const all = (['took_throne', 'defended', 'lost'] as const).map((result) =>
    shareText({ dayIndex: D, endT: 30_000, score: 1200, result, opponent: { name: 'Bob', score: 900 }, goalMet: true, streak: 14 })
  );
  for (const t of all) {
    assert.equal(emojiCount(t), 0);
    assert.doesNotMatch(t, /—|u\/|Bob/);
  }
});

void test('shareText appends Goal met only when the goal was met', () => {
  const base = { dayIndex: D, endT: 45_000, score: 870, result: 'defended' as const, opponent: { name: 'Alice', score: 1412 } };
  assert.equal(shareText({ ...base, goalMet: true }), 'Throne of Chains Day 12: 870 vs 1,412 (-542). The champion held. Goal met.');
  assert.doesNotMatch(shareText({ ...base, goalMet: false }), /goal met/i);
  assert.doesNotMatch(shareText(base), /goal met/i);
});

void test('shareText streak: hidden under 2 days, titled from 3', () => {
  const base = { dayIndex: D, endT: 45_000, score: 2123, result: 'took_throne' as const, opponent: { name: 'Alice', score: 1980 } };
  assert.equal(shareText({ ...base, streak: 0 }), 'Throne of Chains Day 12: 2,123 vs 1,980 (+143). Took the throne.');
  assert.equal(shareText({ ...base, streak: 1 }), 'Throne of Chains Day 12: 2,123 vs 1,980 (+143). Took the throne.');
  assert.equal(shareText({ ...base, streak: 2 }), 'Throne of Chains Day 12: 2,123 vs 1,980 (+143). Took the throne. Streak 2.');
  assert.equal(
    shareText({ ...base, streak: 4, goalMet: true }),
    'Throne of Chains Day 12: 2,123 vs 1,980 (+143). Took the throne. Goal met. Streak 4, Besieger.'
  );
});

void test('streakTitle: 3 Besieger, 7 Siege Veteran, 14 Warlord', () => {
  assert.equal(streakTitle(2), null);
  assert.equal(streakTitle(3), 'Besieger');
  assert.equal(streakTitle(6), 'Besieger');
  assert.equal(streakTitle(7), 'Siege Veteran');
  assert.equal(streakTitle(13), 'Siege Veteran');
  assert.equal(streakTitle(14), 'Warlord');
  assert.equal(streakTitle(40), 'Warlord');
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
  assert.equal(recapText(s), "Yesterday's throne is currently held by Alice with 1,412 after 37 sieges. Top: Alice, Bob, Cara.");
  assert.equal(
    recapText({ champion: HOUSE_NAME, score: 1063, sieges: 1, top: [] }),
    "Yesterday's throne is currently held by Old Garran with 1,063 after 1 siege."
  );
  assert.match(finaleText(D, s), /^That's day 12\. Alice kept the throne with 1,412 after 37 sieges\. Top: Alice, Bob, Cara\./);
  assert.doesNotMatch(finaleText(D, s), /—/);
});

void test('dailyTitle names the day and twist (no not-yet-final champion) under the title limit', () => {
  assert.equal(dailyTitle(D, 'Heavy Boulders'), 'Throne of Chains, Day 12: Heavy Boulders');
  assert.ok(dailyTitle(D, 'x'.repeat(400)).length <= MAX_TITLE);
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
  assert.match(t, /Today is Heavy Boulders: Each volley throws one more boulder at you\. Post your score or what tripped you up/);
  assert.match(t, /Yesterday Alice/);
  assert.doesNotMatch(t, /—|How are you handling it/);
  assert.ok(emojiCount(t) <= 1);
});

void test('splash headline and latest line', () => {
  assert.equal(splashHeadline({ username: 'Alice', score: 1412 }), 'u/Alice holds the throne with 1,412.');
  assert.equal(splashHeadline({ username: HOUSE_NAME, score: 1063 }), 'Old Garran holds the throne with 1,063.');
  assert.equal(duelHook('Alice'), 'Their chains become your boulders.');
  assert.equal(duelHook(HOUSE_NAME), 'Every chain he makes lands on your wall.');
  assert.equal(latestLine('Alice', 12 * 60_000 + 5_000), 'Latest: Alice took the throne 12m ago');
  assert.equal(agoText(-5), 'just now');
  assert.equal(agoText(3 * 3_600_000 + 1), '3h ago');
});

void test('start tagline is duel-first, gender-neutral for players, no em dashes', () => {
  assert.equal(startTagline('Alice'), 'u/Alice holds the throne. Their chains become your boulders. 45 seconds to knock them off.');
  assert.match(startTagline(HOUSE_NAME), /^Old Garran holds the throne\. Every chain he makes lands on your wall\./);
  assert.match(startTagline(null), /^Someone holds the throne\./);
  for (const t of [startTagline('Alice'), startTagline(null), duelHook('Alice')]) assert.doesNotMatch(t, /\b(he|him|his|she|her)\b/);
  for (const t of [startTagline('Alice'), startTagline(HOUSE_NAME), startTagline(null), duelHook('Alice'), duelHook(HOUSE_NAME)]) {
    assert.doesNotMatch(t, /—/);
  }
});

void test('countdown to next UTC midnight', () => {
  const midnight = Date.UTC(2026, 11, 8);
  assert.equal(msUntilNextUtcDay(midnight), 86_400_000);
  assert.equal(msUntilNextUtcDay(midnight - 1000), 1000);
  assert.equal(formatCountdown(msUntilNextUtcDay(midnight - (5 * 3600 + 12 * 60 + 33) * 1000)), '5:12:33');
  assert.equal(formatCountdown(0), '0:00:00');
});
