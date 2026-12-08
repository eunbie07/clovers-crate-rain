// Pure community / re-engagement helpers (streaks, share text, day numbering). No Devvit imports
// so client, server and node --test can all use them.

import { HOUSE_LABEL, HOUSE_NAME, type SubmitResult } from './api.ts';
import type { Rules } from './engine/rules.ts';
import type { Timeline } from './engine/timeline.ts';

const DAY_MS = 86_400_000;

/** UTC day index of the rules/seed anchor (2026-12-07). Seeds, rules, goals and keys count from here. */
export const LAUNCH_DAY_INDEX = Math.floor(Date.UTC(2026, 11, 7) / DAY_MS);

/** The first day players see as "Day 1" (2026-12-08 UTC, the app's first public day). Display only. */
export const DISPLAY_DAY_ONE_INDEX = LAUNCH_DAY_INDEX + 1;

/** The day number shown to players (post titles, cards, comments, share line). Never used for logic. */
export const dayNumber = (dayIndex: number): number => Math.max(1, dayIndex - DISPLAY_DAY_ONE_INDEX + 1);

/** Days-in-a-row played. `last` is the UTC day index of the most recent counted play. */
export type Streak = { last: number; count: number; best: number };

/** Streak after playing on UTC day `day`. Same day = unchanged, next day = +1, gap = reset to 1. */
export const nextStreak = (prev: Streak | null, day: number): Streak => {
  if (!prev) return { last: day, count: 1, best: 1 };
  // Same day, or a late submission for a day older than the one already counted: never go backwards.
  if (day <= prev.last) return prev;
  const count = day === prev.last + 1 ? prev.count + 1 : 1;
  return { last: day, count, best: Math.max(prev.best, count) };
};

/** Streak still alive on `today`: played today or yesterday. Otherwise it has lapsed to 0. */
export const liveStreak = (s: Streak | null, today: number): number =>
  s && today - s.last <= 1 ? s.count : 0;

const toInt = (v: string | undefined): number | null => {
  if (v === undefined || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
};

export const encodeStreak = (s: Streak): Record<string, string> => ({
  last: String(s.last),
  count: String(s.count),
  best: String(s.best),
});

export const parseStreak = (h: Record<string, string> | undefined): Streak | null => {
  if (!h) return null;
  const last = toInt(h.last);
  const count = toInt(h.count);
  const best = toInt(h.best);
  if (last === null || count === null || best === null || count < 1) return null;
  return { last, count, best: Math.max(best, count) };
};

const fmt = (n: number): string => n.toLocaleString('en-US');

/**
 * Plain display name for app comments, shares and the feed card. Never prefixed with "u/", so
 * app replies and shares do not fire username-mention notifications.
 */
export const displayName = (name: string): string => (name === HOUSE_NAME ? HOUSE_LABEL : name);

/** Backslash-escapes Reddit markdown characters so a username like `__x__` stays plain in a comment body. */
export const mdEscape = (text: string): string => text.replace(/[\\_*~`^[\]]/g, '\\$&');

/** "Alice's" / "Bramble the fox's". */
export const possessive = (name: string): string => `${displayName(name)}'s`;

/** Garden ranks for streaks (result card and share text only, never flair): 3, 7 and 14 days. */
export const streakTitle = (n: number): string | null =>
  n >= 14 ? 'Harvest Keeper' : n >= 7 ? 'Gardener' : n >= 3 ? 'Sprout' : null;

export type ShareInput = {
  dayIndex: number;
  score: number;
  result: SubmitResult;
  /** Ghost actually fought (recorded on the run at start). */
  opponent: { name: string; score: number };
  /** Game end time in ms ("Planter overflowed at 36s"). */
  endT: number;
  /** Today's side goal was met and the server proved it from the timeline (appends " Goal met."). */
  goalMet?: boolean;
  /** Live day streak; shown from 2 days on, with its title from 3. */
  streak?: number;
  /** Server-derived from the run's timeline vs the ghost's (see comebackOf). */
  comeback?: Comeback | null;
  /** The ghost raced was the player's own run (they held the Golden Carrot when the run started). */
  self?: boolean;
};

/**
 * The rival a share line measures against: on a takeover, the holder actually dethroned (the Golden
 * Carrot may have changed hands since the run started); otherwise the ghost fought.
 */
export const shareRival = (
  result: SubmitResult,
  ghost: { name: string; score: number },
  prev?: { username: string; score: number }
): { name: string; score: number } =>
  result === 'took_throne' && prev ? { name: prev.username, score: prev.score } : ghost;

/** Close finish: within 50 points or within 3% of the rival's score, whichever is larger. */
export const isClose = (margin: number, rivalScore: number): boolean => {
  const m = Math.abs(margin);
  return m <= 50 || m * 100 <= rivalScore * 3;
};

/**
 * The real player a run was against, as dethrone replies write names: plain, no "u/" (no mention
 * notification). Null for the House (the fox). The client passes "u/name" or the House label.
 */
const rivalPlayer = (name: string): string | null =>
  name === HOUSE_NAME || name === HOUSE_LABEL ? null : name.replace(/^u\//, '');

const outcome = (o: ShareInput, esc: (s: string) => string): string => {
  const d = o.score - o.opponent.score;
  if (o.result === 'took_throne') {
    if (o.self && d > 0) return `raised my own record by ${fmt(d)}`;
    const who = rivalPlayer(o.opponent.name);
    if (who !== null && d > 0) return `took the Golden Carrot from ${esc(who)} by ${fmt(d)}`;
    return d > 0 && isClose(d, o.opponent.score) ? `snatched the Golden Carrot by ${fmt(d)}` : 'took the Golden Carrot';
  }
  if (o.result === 'lost') return `planter overflowed at ${Math.round(o.endT / 1000)}s`;
  // Held: either the ghost won, or we beat it but the Golden Carrot had already moved higher.
  if (d > 0) return 'won my duel, but the Golden Carrot moved on';
  return d < 0 && isClose(d, o.opponent.score) ? `${fmt(-d)} short of the Golden Carrot` : 'the Golden Carrot held';
};

/** Where a winning run was behind its ghost: at Sundown's (the Last Stand's) start, or else at the 30 s mark. */
export type Comeback = 'last_stand' | 'checkpoint';
export const COMEBACK_CHECKPOINT_MS = 30_000;

export const isComeback = (v: unknown): v is Comeback => v === 'last_stand' || v === 'checkpoint';

/** Score a timeline shows at game time `t` (its last event at or before t). */
export const scoreAt = (tl: Timeline, t: number): number => {
  let s = 0;
  for (const e of tl.events) {
    if (e.t > t) break;
    s = e.scoreAfter;
  }
  return s;
};

/**
 * Came from behind: `run` beat `ghost` (no KO) but trailed it when Sundown (the Last Stand) began (rules with
 * a Last Stand) or, failing that, at the 30 s checkpoint. Both timelines are server-held (validated
 * run, house or champion ghost), so the claim never rests on the client's word.
 */
export const comebackOf = (run: Timeline, ghost: Timeline, rules: Rules): Comeback | null => {
  if (run.final.reason === 'KO' || run.final.score <= ghost.final.score) return null;
  const ls = rules.lastStandMs ?? 0;
  if (ls > 0) {
    const t = rules.durationMs - ls;
    if (scoreAt(run, t) < scoreAt(ghost, t)) return 'last_stand';
  }
  const t = COMEBACK_CHECKPOINT_MS;
  return scoreAt(run, t) < scoreAt(ghost, t) ? 'checkpoint' : null;
};

const comebackPart = (c: Comeback | null | undefined): string =>
  c === 'last_stand' ? ' at Sundown' : c === 'checkpoint' ? ' from behind' : '';

/** " Streak 4." from 3 days on (the first rank), else nothing. */
const streakPart = (n: number | undefined): string => (n === undefined || n < 3 ? '' : ` Streak ${n}.`);

/**
 * Spoiler-free one line a player posts to Garden Gossip (wins and losses), ending in a question
 * others can answer: "2,123 on Day 3: took the Golden Carrot from Alice by 165. Streak 4. Who's next?"
 * (a real holder is named plainly, as in dethrone replies; the fox is not named).
 * (`goalMet` stays on the input for older callers; the line no longer spends words on it.)
 */
export const shareText = (o: ShareInput, md = false): string =>
  `${fmt(o.score)} on Day ${dayNumber(o.dayIndex)}: ${outcome(o, md ? mdEscape : (x) => x)}${o.result !== 'lost' && o.score > o.opponent.score ? comebackPart(o.comeback) : ''}.${streakPart(o.streak)} ${o.result === 'took_throne' ? "Who's next?" : 'Can you take it?'}`;

/**
 * Result-card nudge to come back (one plain line): "Streak 2. Play tomorrow to keep it."; null with
 * no streak to keep. (The ranks only name the streak, so the line does not promise an unlock.)
 */
export const streakNudge = (n: number): string | null => (n < 2 ? null : `Streak ${n}. Play tomorrow to keep it.`);

/** Day run totals Garden Gossip marks with an app reply (and the result card counts toward). */
export const MILESTONES = [5, 10, 25, 50, 100, 250, 500, 1000] as const;

/** The milestone `total` (the day's run count after this run) hits exactly, else null. */
export const milestoneReached = (total: number): number | null =>
  MILESTONES.find((m) => m === total) ?? null;

/** Next milestone above `total` (null past the last one). */
export const nextMilestone = (total: number): number | null => MILESTONES.find((m) => m > total) ?? null;

/** App reply under Garden Gossip when the day's run count reaches a milestone. */
export const milestoneText = (o: { user: string; count: number; holder: string; score: number }, md = false): string => {
  const esc = md ? mdEscape : (x: string): string => x;
  return `Run ${fmt(o.count)} today, by ${esc(displayName(o.user))}. ${esc(displayName(o.holder))} holds the Golden Carrot with ${fmt(o.score)}.`;
};

/**
 * Result-card line: this run's place in the day's run count, and how far the next milestone is.
 * Kept to one line on a 375 px card (the result card has no spare height).
 */
export const siegeNumberLine = (n: number): string => {
  if (milestoneReached(n) !== null) return `Run number ${fmt(n)} today. A milestone for Garden Gossip.`;
  const next = nextMilestone(n);
  const first = `Yours was run ${fmt(n)} today.`;
  return next === null ? first : `${first} ${fmt(next - n)} more to milestone ${fmt(next)}.`;
};

/** App reply under Garden Gossip when the Golden Carrot changes hands, or its holder raises their own record (one line, invites the next try). */
export const dethroneText = (
  o: { user: string; prev: string; score: number; dayIndex: number },
  md = false
): string => {
  const esc = md ? mdEscape : (x: string): string => x;
  if (o.user === o.prev)
    return `${esc(displayName(o.user))} raised their record to ${fmt(o.score)} on Day ${dayNumber(o.dayIndex)}. Who's next?`;
  return `${esc(displayName(o.user))} took the Golden Carrot from ${esc(displayName(o.prev))} with ${fmt(o.score)} on Day ${dayNumber(o.dayIndex)}. Who's next?`;
};

/** Dethrone replies posted individually each day before throttling kicks in. */
export const DETHRONE_FREE_PER_DAY = 5;
export const DETHRONE_THROTTLE_MS = 3_600_000;

/**
 * Throttle for dethrone replies. `n` = 1-based count of Golden Carrot changes today (this one included),
 * `lastAt` = when the last reply was posted. First 5 always, afterwards at most one per hour.
 */
export const shouldAnnounceDethrone = (n: number, lastAt: number | null, now: number): boolean =>
  n <= DETHRONE_FREE_PER_DAY || lastAt === null || now - lastAt >= DETHRONE_THROTTLE_MS;

/** A finished day: champion (HOUSE_NAME when the ghost held), runs (`sieges`), top players (best first). */
export type DaySummary = { champion: string; score: number; sieges: number; top: string[] };

const topLine = (top: string[]): string => (top.length > 0 ? ` Top: ${top.map(displayName).join(', ')}.` : '');
const siegeCount = (n: number): string => `${fmt(n)} run${n === 1 ? '' : 's'}`;

/**
 * Posted at 00:05 UTC while yesterday's late runs can still land, so it is not final:
 * "Yesterday: Alice holds the Golden Carrot with 1,412 after 37 runs. Top: Alice, Bob, Cara."
 */
export const recapText = (s: DaySummary): string =>
  `Yesterday: ${displayName(s.champion)} holds the Golden Carrot with ${fmt(s.score)} after ${siegeCount(s.sieges)}.${topLine(s.top)}`;

/** End-of-day finale reply under that day's Garden Gossip. */
export const finaleText = (dayIndex: number, s: DaySummary): string =>
  `Day ${dayNumber(dayIndex)} is done: ${displayName(s.champion)} kept the Golden Carrot with ${fmt(s.score)} after ${siegeCount(s.sieges)}.${topLine(s.top)}`;

/** Reddit's post title limit. */
export const MAX_TITLE = 300;

/**
 * Daily post title. Names no champion: at 00:05 UTC yesterday's runs can still land (2 h window),
 * so the final holder is only announced by the 02:05 day-close.
 */
export const dailyTitle = (dayIndex: number, twistName: string): string =>
  `Clover's Crate Rain, Day ${dayNumber(dayIndex)}: ${twistName}`.slice(0, MAX_TITLE);

/**
 * Text of the app's stickied prompt comment. `dayIndex` null = evergreen post. Daily posts add a
 * one-line prompt naming the twist and, when known, yesterday's recap.
 */
export const siegeLogText = (
  dayIndex: number | null,
  extra?: { twist?: { name: string; blurb: string }; recap?: string | null }
): string => {
  if (dayIndex === null) return 'Garden Gossip: share your runs here.';
  const twist = extra?.twist ? `: ${extra.twist.name}` : '';
  const parts = [`Garden Gossip, Day ${dayNumber(dayIndex)}${twist}. Share your run and reply to others.`];
  if (extra?.recap) parts.push(extra.recap);
  return parts.join('\n\n');
};

/** "just now" / "12m ago" / "3h ago". */
export const agoText = (ms: number): string => {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
};

/** In-app champion label: a real redditor shows as "u/name" so it reads as a person. */
const champName = (name: string): string => (name === HOUSE_NAME ? HOUSE_LABEL : `u/${name}`);

/** Feed-card headline: "u/Alice holds the Golden Carrot with 1,412." */
export const splashHeadline = (champion: { username: string; score: number }): string =>
  `${champName(champion.username)} holds the Golden Carrot with ${fmt(champion.score)}.`;

/** Feed-card line under the headline: the duel in one sentence. */
export const duelHook = (username: string): string =>
  username === HOUSE_NAME ? 'Every chain the fox makes drops acorns on you.' : 'Their chains fall on you as acorns.';

/** Start-card tagline; `username` null = not known yet (loading or offline). */
export const startTagline = (username: string | null): string => {
  if (username === null) return 'Someone holds the Golden Carrot. Their chains fall on you as acorns. 45 seconds to beat that score.';
  if (username === HOUSE_NAME) return `${HOUSE_LABEL} holds the Golden Carrot. Every chain the fox makes drops acorns on you. 45 seconds to beat that score.`;
  return `u/${username} holds the Golden Carrot. Their chains fall on you as acorns. 45 seconds to beat that score.`;
};

/** Feed-card Carrot Log line: "Latest: Alice took the Golden Carrot 12m ago". */
export const latestLine = (user: string, agoMs: number): string =>
  `Latest: ${displayName(user)} took the Golden Carrot ${agoText(agoMs)}`;

/** Milliseconds until the next UTC midnight. */
export const msUntilNextUtcDay = (nowMs: number): number => DAY_MS - (((nowMs % DAY_MS) + DAY_MS) % DAY_MS);

/** "h:mm:ss" countdown text. */
export const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export const isSubmitResult = (v: unknown): v is SubmitResult =>
  v === 'took_throne' || v === 'defended' || v === 'lost';
