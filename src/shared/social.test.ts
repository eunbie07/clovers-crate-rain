import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_LABEL, HOUSE_NAME } from './api.ts';
import { RULES_VERSION, RULES_VERSION_R3, rulesForTwist } from './engine/rules.ts';
import type { Timeline } from './engine/timeline.ts';
import { TWIST_INFO } from './twists.ts';
import {
  COMEBACK_CHECKPOINT_MS,
  MILESTONES,
  comebackOf,
  isClose,
  isComeback,
  mdEscape,
  milestoneReached,
  milestoneText,
  nextMilestone,
  scoreAt,
  siegeNumberLine,
  streakNudge,
  DETHRONE_FREE_PER_DAY,
  DETHRONE_THROTTLE_MS,
  LAUNCH_DAY_INDEX,
  DISPLAY_DAY_ONE_INDEX,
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
  shareRival,
  shareText,
  shouldAnnounceDethrone,
  siegeLogText,
  splashHeadline,
  duelHook,
  startTagline,
  streakTitle,
} from './social.ts';

const D = DISPLAY_DAY_ONE_INDEX + 11; // Day 12

void test('dayNumber shows 2026-12-08 UTC as Day 1 and never goes below 1', () => {
  const dec8 = Math.floor(Date.UTC(2026, 11, 8) / 86_400_000);
  assert.equal(DISPLAY_DAY_ONE_INDEX, dec8);
  assert.equal(dayNumber(dec8), 1);
  assert.equal(dayNumber(dec8 + 1), 2);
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

void test('shareText: score, day and outcome in one line that asks for a reply', () => {
  const base = { dayIndex: D, endT: 45_000 };
  assert.equal(
    shareText({ ...base, score: 2340, result: 'took_throne', opponent: { name: HOUSE_NAME, score: 1063 } }),
    "2,340 on Day 12: took the Golden Carrot. Who's next?"
  );
  assert.equal(
    shareText({ ...base, score: 870, result: 'defended', opponent: { name: 'Alice', score: 1412 } }),
    '870 on Day 12: the Golden Carrot held. Can you take it?'
  );
  assert.equal(
    shareText({ ...base, score: 1500, result: 'defended', opponent: { name: 'Alice', score: 1412 } }),
    '1,500 on Day 12: won my duel, but the Golden Carrot moved on. Can you take it?'
  );
  assert.equal(
    shareText({ ...base, score: 900, result: 'defended', opponent: { name: 'Alice', score: 900 } }),
    '900 on Day 12: the Golden Carrot held. Can you take it?'
  );
  const lost = shareText({ dayIndex: D, endT: 36_200, score: 300, result: 'lost', opponent: { name: 'Bob', score: 900 } });
  assert.equal(lost, '300 on Day 12: planter overflowed at 36s. Can you take it?');
});

void test('shareText is spoiler-free plain text: no emoji, no em dash, no username mention', () => {
  const all = (['took_throne', 'defended', 'lost'] as const).map((result) =>
    shareText({ dayIndex: D, endT: 30_000, score: 1200, result, opponent: { name: 'u/Bob', score: 900 }, goalMet: true, streak: 14 })
  );
  for (const t of all) {
    assert.equal(emojiCount(t), 0);
    assert.doesNotMatch(t, /—|u\//);
  }
  // Only taking the Golden Carrot names who held it (plainly, as dethrone replies do).
  assert.match(all[0]!, /from Bob by 300\./);
  assert.doesNotMatch(all[1]! + all[2]!, /Bob/);
});

void test('shareText names the player you took the Golden Carrot from (same words client and server)', () => {
  const base = { dayIndex: D, endT: 45_000, score: 2123, result: 'took_throne' as const };
  const server = shareText({ ...base, opponent: { name: 'sproutqueen', score: 1958 } });
  assert.equal(server, "2,123 on Day 12: took the Golden Carrot from sproutqueen by 165. Who's next?");
  assert.equal(shareText({ ...base, opponent: { name: 'u/sproutqueen', score: 1958 } }), server);
  assert.equal(
    shareText({ ...base, streak: 4, opponent: { name: 'sproutqueen', score: 1958 } }),
    "2,123 on Day 12: took the Golden Carrot from sproutqueen by 165. Streak 4. Who's next?"
  );
  // The fox is never named, on either side.
  assert.equal(shareText({ ...base, opponent: { name: HOUSE_NAME, score: 1958 } }), "2,123 on Day 12: took the Golden Carrot. Who's next?");
  assert.equal(shareText({ ...base, opponent: { name: HOUSE_LABEL, score: 1958 } }), "2,123 on Day 12: took the Golden Carrot. Who's next?");
});

void test('shareText: a holder who beats their own run raised their record (never took it from themselves)', () => {
  const base = { dayIndex: D, endT: 45_000, score: 1327, opponent: { name: 'clover', score: 1130 }, self: true };
  assert.equal(shareText({ ...base, result: 'took_throne' }), "1,327 on Day 12: raised my own record by 197. Who's next?");
  assert.equal(shareText({ ...base, result: 'took_throne', opponent: { name: 'u/clover', score: 1130 } }), shareText({ ...base, result: 'took_throne' }));
  // Losing to your own run names nobody.
  const held = shareText({ ...base, score: 1000, result: 'defended' });
  assert.equal(held, '1,000 on Day 12: the Golden Carrot held. Can you take it?');
  assert.doesNotMatch(held, /clover/);
});

void test('shareText spends no words on the goal', () => {
  const base = { dayIndex: D, endT: 45_000, score: 870, result: 'defended' as const, opponent: { name: 'Alice', score: 1412 } };
  assert.equal(shareText({ ...base, goalMet: true }), shareText(base));
  assert.doesNotMatch(shareText({ ...base, goalMet: true }), /goal/i);
});

void test('shareText streak: only from 3 days (the first rank)', () => {
  const base = { dayIndex: D, endT: 45_000, score: 2123, result: 'took_throne' as const, opponent: { name: HOUSE_NAME, score: 1980 } };
  assert.equal(shareText({ ...base, streak: 0 }), "2,123 on Day 12: took the Golden Carrot. Who's next?");
  assert.equal(shareText({ ...base, streak: 2 }), "2,123 on Day 12: took the Golden Carrot. Who's next?");
  assert.equal(shareText({ ...base, streak: 4, goalMet: true }), "2,123 on Day 12: took the Golden Carrot. Streak 4. Who's next?");
});

void test('streakNudge: a plain streak line from 2 days on, none without a streak', () => {
  assert.equal(streakNudge(0), null);
  assert.equal(streakNudge(1), null);
  assert.equal(streakNudge(2), 'Streak 2. Play tomorrow to keep it.');
  assert.equal(streakNudge(3), 'Streak 3. Play tomorrow to keep it.');
  assert.equal(streakNudge(13), 'Streak 13. Play tomorrow to keep it.');
  assert.equal(streakNudge(30), 'Streak 30. Play tomorrow to keep it.');
});

void test('streakTitle: 3 Sprout, 7 Gardener, 14 Harvest Keeper', () => {
  assert.equal(streakTitle(2), null);
  assert.equal(streakTitle(3), 'Sprout');
  assert.equal(streakTitle(6), 'Sprout');
  assert.equal(streakTitle(7), 'Gardener');
  assert.equal(streakTitle(13), 'Gardener');
  assert.equal(streakTitle(14), 'Harvest Keeper');
  assert.equal(streakTitle(40), 'Harvest Keeper');
});

void test('dethroneText: one line, plain names, score and day, asks who is next', () => {
  assert.equal(
    dethroneText({ user: 'Alice', prev: 'Bob', score: 1412, dayIndex: D }),
    "Alice took the Golden Carrot from Bob with 1,412 on Day 12. Who's next?"
  );
  const house = dethroneText({ user: 'Alice', prev: HOUSE_NAME, score: 1412, dayIndex: D });
  assert.equal(house, "Alice took the Golden Carrot from Bramble the fox with 1,412 on Day 12. Who's next?");
  assert.doesNotMatch(house, /u\/|\n/);
});

void test('dethroneText: a holder raising their own record is never named twice', () => {
  const t = dethroneText({ user: 'clover', prev: 'clover', score: 1327, dayIndex: D });
  assert.equal(t, "clover raised their record to 1,327 on Day 12. Who's next?");
  assert.doesNotMatch(t, /from|u\//);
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
  assert.equal(recapText(s), 'Yesterday: Alice holds the Golden Carrot with 1,412 after 37 runs. Top: Alice, Bob, Cara.');
  assert.equal(
    recapText({ champion: HOUSE_NAME, score: 1063, sieges: 1, top: [] }),
    'Yesterday: Bramble the fox holds the Golden Carrot with 1,063 after 1 run.'
  );
  assert.equal(finaleText(D, s), 'Day 12 is done: Alice kept the Golden Carrot with 1,412 after 37 runs. Top: Alice, Bob, Cara.');
  assert.doesNotMatch(finaleText(D, s), /—|\n/);
});

void test('dailyTitle names the day and twist (no not-yet-final champion) under the title limit', () => {
  assert.equal(dailyTitle(D, 'Acorn Season'), "Clover's Crate Rain, Day 12: Acorn Season");
  assert.ok(dailyTitle(D, 'x'.repeat(400)).length <= MAX_TITLE);
});

void test('siegeLogText names the day for daily posts only', () => {
  assert.match(siegeLogText(D), /Garden Gossip, Day 12\./);
  assert.doesNotMatch(siegeLogText(null), /Day \d/);
});

void test('siegeLogText: one prompt line naming the twist, then the recap line', () => {
  const t = siegeLogText(D, {
    twist: { name: 'Acorn Season', blurb: 'One more acorn per throw.' },
    recap: 'Yesterday: Alice holds the Golden Carrot with 1,412 after 37 runs.',
  });
  assert.equal(t, 'Garden Gossip, Day 12: Acorn Season. Share your run and reply to others.\n\nYesterday: Alice holds the Golden Carrot with 1,412 after 37 runs.');
  assert.doesNotMatch(t, /—/);
  assert.equal(emojiCount(t), 0);
});

void test('splash headline and latest line', () => {
  assert.equal(splashHeadline({ username: 'Alice', score: 1412 }), 'u/Alice holds the Golden Carrot with 1,412.');
  assert.equal(splashHeadline({ username: HOUSE_NAME, score: 1063 }), 'Bramble the fox holds the Golden Carrot with 1,063.');
  assert.equal(duelHook('Alice'), 'Their chains fall on you as acorns.');
  assert.equal(duelHook(HOUSE_NAME), 'Every chain the fox makes drops acorns on you.');
  assert.equal(latestLine('Alice', 12 * 60_000 + 5_000), 'Latest: Alice took the Golden Carrot 12m ago');
  assert.equal(agoText(-5), 'just now');
  assert.equal(agoText(3 * 3_600_000 + 1), '3h ago');
});

void test('start tagline is duel-first, gender-neutral for players, no em dashes', () => {
  assert.equal(startTagline('Alice'), 'u/Alice holds the Golden Carrot. Their chains fall on you as acorns. 45 seconds to beat that score.');
  assert.match(startTagline(HOUSE_NAME), /^Bramble the fox holds the Golden Carrot\. Every chain the fox makes drops acorns on you\./);
  assert.match(startTagline(null), /^Someone holds the Golden Carrot\./);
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

void test('isClose: within 50 points or 3% of the rival score, whichever is larger', () => {
  assert.equal(isClose(50, 100), true);
  assert.equal(isClose(51, 100), false);
  assert.equal(isClose(-50, 100), true);
  assert.equal(isClose(-51, 100), false);
  // 3% of 2,000 = 60 beats the 50 floor.
  assert.equal(isClose(60, 2000), true);
  assert.equal(isClose(61, 2000), false);
  assert.equal(isClose(-60, 2000), true);
  assert.equal(isClose(-61, 2000), false);
});

void test('shareText close win over the fox: snatched the Golden Carrot by N (boundary included)', () => {
  const base = { dayIndex: D, endT: 45_000, result: 'took_throne' as const };
  const H = HOUSE_NAME;
  assert.equal(
    shareText({ ...base, score: 1112, opponent: { name: H, score: 1100 } }),
    "1,112 on Day 12: snatched the Golden Carrot by 12. Who's next?"
  );
  assert.match(shareText({ ...base, score: 150, opponent: { name: H, score: 100 } }), /snatched the Golden Carrot by 50\./);
  assert.match(shareText({ ...base, score: 151, opponent: { name: H, score: 100 } }), /: took the Golden Carrot\./);
  assert.match(shareText({ ...base, score: 2060, opponent: { name: H, score: 2000 } }), /snatched the Golden Carrot by 60\./);
  assert.match(shareText({ ...base, score: 2061, opponent: { name: H, score: 2000 } }), /: took the Golden Carrot\./);
  assert.match(shareText({ ...base, score: 41_200, opponent: { name: H, score: 40_000 } }), /snatched the Golden Carrot by 1,200\./);
  // Over a real holder the margin always shows, with the name.
  assert.match(shareText({ ...base, score: 2061, opponent: { name: 'A', score: 2000 } }), /: took the Golden Carrot from A by 61\./);
});

void test('shareText close loss: N short of the Golden Carrot, only for a held Golden Carrot you lost to', () => {
  const base = { dayIndex: D, endT: 45_000, result: 'defended' as const };
  assert.equal(shareText({ ...base, score: 1088, opponent: { name: 'Alice', score: 1100 } }), '1,088 on Day 12: 12 short of the Golden Carrot. Can you take it?');
  assert.match(shareText({ ...base, score: 50, opponent: { name: 'A', score: 100 } }), /: 50 short of the Golden Carrot\./);
  assert.match(shareText({ ...base, score: 49, opponent: { name: 'A', score: 100 } }), /: the Golden Carrot held\./);
  assert.match(shareText({ ...base, score: 1940, opponent: { name: 'A', score: 2000 } }), /: 60 short of the Golden Carrot\./);
  assert.match(shareText({ ...base, score: 1939, opponent: { name: 'A', score: 2000 } }), /: the Golden Carrot held\./);
  // A tie, a KO, and a won duel keep their wording.
  assert.match(shareText({ ...base, score: 100, opponent: { name: 'A', score: 100 } }), /: the Golden Carrot held\./);
  assert.match(shareText({ ...base, result: 'lost', endT: 36_000, score: 90, opponent: { name: 'A', score: 100 } }), /: planter overflowed at 36s\./);
  assert.match(shareText({ ...base, score: 110, opponent: { name: 'A', score: 100 } }), /: won my duel, but the Golden Carrot moved on\./);
});

const tl = (events: [number, number][], score: number, reason: 'TIME' | 'KO' = 'TIME'): Timeline => ({
  ver: 'x',
  events: events.map(([t, scoreAfter]) => ({ t, chain: 1, scoreAfter })),
  final: { score, endT: reason === 'KO' ? 20_000 : 45_000, reason },
});
const R2 = rulesForTwist('classic', RULES_VERSION);
const R3 = rulesForTwist('classic', RULES_VERSION_R3);

void test('scoreAt: last event at or before t', () => {
  const t = tl([[1000, 10], [30_000, 50], [40_000, 90]], 90);
  assert.equal(scoreAt(t, 0), 0);
  assert.equal(scoreAt(t, 29_999), 10);
  assert.equal(scoreAt(t, 30_000), 50);
  assert.equal(scoreAt(t, 45_000), 90);
});

void test('comebackOf: behind at the Last Stand start (r3), else at 30 s, and won', () => {
  const lsStart = R3.durationMs - (R3.lastStandMs ?? 0);
  const ghost = tl([[10_000, 100], [lsStart, 300]], 400);
  // Behind at the Last Stand start (300 vs 299), won at the end.
  const late = tl([[lsStart, 299], [44_000, 500]], 500);
  assert.equal(comebackOf(late, ghost, R3), 'last_stand');
  // Level at the Last Stand start is not behind; behind at 30 s still is.
  const level = tl([[COMEBACK_CHECKPOINT_MS, 50], [lsStart, 300], [44_000, 500]], 500);
  assert.equal(comebackOf(level, ghost, R3), 'checkpoint');
  // Ahead at both checkpoints: no comeback.
  const ahead = tl([[5_000, 200], [lsStart, 301], [44_000, 500]], 500);
  assert.equal(comebackOf(ahead, ghost, R3), null);
  // r2 has no Last Stand: only the 30 s checkpoint counts.
  assert.equal(comebackOf(late, ghost, R2), 'checkpoint');
  assert.equal(comebackOf(tl([[COMEBACK_CHECKPOINT_MS, 100], [44_000, 500]], 500), ghost, R2), null);
  // Not a win (tie, loss, KO): never a comeback.
  assert.equal(comebackOf(tl([[44_000, 400]], 400), ghost, R3), null);
  assert.equal(comebackOf(tl([[44_000, 300]], 300), ghost, R3), null);
  assert.equal(comebackOf(tl([[19_000, 900]], 900, 'KO'), ghost, R3), null);
  assert.equal(isComeback('last_stand'), true);
  assert.equal(isComeback('checkpoint'), true);
  assert.equal(isComeback('1'), false);
  assert.equal(isComeback(undefined), false);
});

void test('shareText comeback: only on a won duel, in the outcome, still one line', () => {
  const base = { dayIndex: D, endT: 45_000, streak: 4, goalMet: true };
  assert.equal(
    shareText({ ...base, score: 1112, result: 'took_throne', opponent: { name: HOUSE_NAME, score: 1100 }, comeback: 'last_stand' }),
    "1,112 on Day 12: snatched the Golden Carrot by 12 at Sundown. Streak 4. Who's next?"
  );
  assert.equal(
    shareText({ ...base, streak: 0, goalMet: false, score: 2000, result: 'took_throne', opponent: { name: HOUSE_NAME, score: 1000 }, comeback: 'checkpoint' }),
    "2,000 on Day 12: took the Golden Carrot from behind. Who's next?"
  );
  assert.match(
    shareText({ ...base, score: 1500, result: 'defended', opponent: { name: 'A', score: 1000 }, comeback: 'last_stand' }),
    /won my duel, but the Golden Carrot moved on at Sundown\./
  );
  // A stored flag never decorates a loss.
  for (const result of ['defended', 'lost'] as const) {
    assert.doesNotMatch(
      shareText({ ...base, score: 900, result, opponent: { name: 'A', score: 1000 }, comeback: 'last_stand' }),
      /behind|Sundown/i
    );
  }
  for (const c of ['last_stand', 'checkpoint'] as const) {
    const t = shareText({ ...base, score: 1112, result: 'took_throne', opponent: { name: 'u/Bob', score: 1100 }, comeback: c });
    assert.match(t, /from Bob by 12 /);
    assert.doesNotMatch(t, /—|\n|u\//);
    assert.equal(emojiCount(t), 0);
  }
});

void test('milestoneReached: exactly on a milestone only', () => {
  assert.deepEqual([...MILESTONES], [5, 10, 25, 50, 100, 250, 500, 1000]);
  for (const m of MILESTONES) assert.equal(milestoneReached(m), m);
  for (const n of [0, 1, 4, 6, 24, 26, 999, 1001, 5000]) assert.equal(milestoneReached(n), null);
  assert.equal(nextMilestone(0), 5);
  assert.equal(nextMilestone(5), 10);
  assert.equal(nextMilestone(12), 25);
  assert.equal(nextMilestone(999), 1000);
  assert.equal(nextMilestone(1000), null);
});

void test('milestoneText: plain names, holder and score, no em dash or mention', () => {
  const t = milestoneText({ user: 'Alice', count: 25, holder: HOUSE_NAME, score: 1063 });
  assert.equal(t, 'Run 25 today, by Alice. Bramble the fox holds the Golden Carrot with 1,063.');
  assert.match(milestoneText({ user: 'Bob', count: 1000, holder: 'Bob', score: 12_345 }), /^Run 1,000 today.*Bob holds the Golden Carrot with 12,345\.$/);
  assert.doesNotMatch(t, /—|u\//);
  assert.equal(emojiCount(t), 0);
});

void test('siegeNumberLine: count, distance to the next milestone, milestone wording, past the last one', () => {
  assert.equal(siegeNumberLine(12), 'Yours was run 12 today. 13 more to milestone 25.');
  assert.equal(siegeNumberLine(1), 'Yours was run 1 today. 4 more to milestone 5.');
  assert.equal(siegeNumberLine(24), 'Yours was run 24 today. 1 more to milestone 25.');
  assert.equal(siegeNumberLine(25), 'Run number 25 today. A milestone for Garden Gossip.');
  assert.equal(siegeNumberLine(1000), 'Run number 1,000 today. A milestone for Garden Gossip.');
  assert.equal(siegeNumberLine(1001), 'Yours was run 1,001 today.');
  assert.equal(siegeNumberLine(600), 'Yours was run 600 today. 400 more to milestone 1,000.');
  // One line on the result card: the longest forms stay short.
  for (const n of [1, 24, 25, 501, 999, 1000, 123_456]) assert.ok(siegeNumberLine(n).length <= 56, siegeNumberLine(n));
});

void test('twist blurbs: every day reads as a deliberate mode in six words or fewer', () => {
  assert.equal(TWIST_INFO.classic.blurb, 'Plain rules. Cleanest scores.');
  assert.equal(TWIST_INFO.calm.name, 'Lazy Mole Day');
  for (const { name, blurb } of Object.values(TWIST_INFO)) {
    assert.ok(blurb.length > 0 && blurb.split(/\s+/).length <= 6, name);
    assert.doesNotMatch(blurb, /nothing|veg|cabbage|\u2014/i, name);
  }
});

void test('mdEscape backslash-escapes Reddit markdown characters', () => {
  assert.equal(mdEscape('__x__'), '\\_\\_x\\_\\_');
  assert.equal(mdEscape('a*b~c`d^e[f]g\\h'), 'a\\*b\\~c\\`d\\^e\\[f\\]g\\\\h');
  assert.equal(mdEscape('Alice-1'), 'Alice-1');
});

void test('comment texts escape names only when md is set', () => {
  const o = { user: '__x__', prev: 'a_b', score: 1412, dayIndex: DISPLAY_DAY_ONE_INDEX + 1 };
  assert.match(dethroneText(o), /^__x__ took the Golden Carrot from a_b /);
  assert.match(dethroneText(o, true), /^\\_\\_x\\_\\_ took the Golden Carrot from a\\_b /);
  const m = { user: '__x__', count: 100, holder: HOUSE_NAME, score: 1063 };
  assert.match(milestoneText(m), /by __x__\. Bramble the fox holds/);
  assert.match(milestoneText(m, true), /by \\_\\_x\\_\\_\. Bramble the fox holds/);
  const s = { dayIndex: 5, score: 2000, result: 'took_throne' as const, opponent: { name: 'u/a_b', score: 1500 }, endT: 45000 };
  assert.match(shareText(s), /from a_b by 500/);
  assert.match(shareText(s, true), /from a\\_b by 500/);
});

void test('shareRival: a takeover names the holder actually dethroned, not the ghost fought at start', () => {
  const D2 = DISPLAY_DAY_ONE_INDEX + 11;
  const alice = { name: 'Alice', score: 1000 };
  const bob = { username: 'Bob', score: 1300, ver: 3 };
  const line = (name: string, prev: typeof bob | undefined, self = false) => {
    const opponent = shareRival('took_throne', { ...alice, name }, prev);
    return shareText({ dayIndex: D2, endT: 60_000, score: 1500, result: 'took_throne', opponent, self: self || opponent.name === 'me' });
  };
  // Server (plain name) and client ("u/" name) agree; the margin is over Bob's score.
  assert.match(line('Alice', bob), /took the Golden Carrot from Bob by 200\./);
  assert.equal(line('u/Alice', bob), line('Alice', bob));
  // Old run records / responses without prev keep the start-time ghost.
  assert.match(line('Alice', undefined), /from Alice by 500\./);
  // The player had taken it back meanwhile: own-record wording against their own score.
  assert.match(line('Alice', { username: 'me', score: 1450, ver: 4 }), /raised my own record by 50\./);
  // Bramble took over (fresh day / reset): house wording unchanged.
  assert.doesNotMatch(line('Alice', { username: HOUSE_NAME, score: 900, ver: 0 }), /from/);
  // Markdown escaping still applies to the real holder.
  const esc = shareText({ dayIndex: D2, endT: 0, score: 1500, result: 'took_throne', opponent: shareRival('took_throne', alice, { username: '__x__', score: 1300 }) }, true);
  assert.match(esc, /from \\_\\_x\\_\\_ by 200/);
  // Non-takeover results keep the ghost fought.
  assert.deepEqual(shareRival('defended', alice, bob), alice);
});
