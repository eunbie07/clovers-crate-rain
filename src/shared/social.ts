// Pure community / re-engagement helpers (streaks, share text, day numbering). No Devvit imports
// so client, server and node --test can all use them.

import { HOUSE_LABEL, HOUSE_NAME, type SubmitResult } from './api.ts';
import type { Rules } from './engine/rules.ts';
import type { Timeline } from './engine/timeline.ts';

const DAY_MS = 86_400_000;

/** UTC day index of launch day = "Day 1". */
export const LAUNCH_DAY_INDEX = Math.floor(Date.UTC(2026, 11, 7) / DAY_MS);

export const dayNumber = (dayIndex: number): number => Math.max(1, dayIndex - LAUNCH_DAY_INDEX + 1);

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

/** "Alice's" / "Old Garran's". */
export const possessive = (name: string): string => `${displayName(name)}'s`;

/** Streak titles (result card and share text only, never flair): 3, 7 and 14 days. */
export const streakTitle = (n: number): string | null =>
  n >= 14 ? 'Warlord' : n >= 7 ? 'Siege Veteran' : n >= 3 ? 'Besieger' : null;

export type ShareInput = {
  dayIndex: number;
  score: number;
  result: SubmitResult;
  /** Ghost actually fought (recorded on the run at start). */
  opponent: { name: string; score: number };
  /** Game end time in ms ("Walls breached at 36s"). */
  endT: number;
  /** Today's side goal was met and the server proved it from the timeline (appends " Goal met."). */
  goalMet?: boolean;
  /** Live day streak; shown from 2 days on, with its title from 3. */
  streak?: number;
  /** Server-derived from the run's timeline vs the ghost's (see comebackOf). */
  comeback?: Comeback | null;
};

/** Close finish: within 50 points or within 3% of the rival's score, whichever is larger. */
export const isClose = (margin: number, rivalScore: number): boolean => {
  const m = Math.abs(margin);
  return m <= 50 || m * 100 <= rivalScore * 3;
};

const outcome = (o: ShareInput): string => {
  const d = o.score - o.opponent.score;
  if (o.result === 'took_throne')
    return d > 0 && isClose(d, o.opponent.score) ? `Stole the throne by ${fmt(d)}.` : 'Took the throne.';
  if (o.result === 'lost') return `Walls breached at ${Math.round(o.endT / 1000)}s.`;
  // Held: either the ghost won, or we beat it but the throne had already moved higher.
  if (d > 0) return 'Won the duel, but the throne had moved on.';
  return d < 0 && isClose(d, o.opponent.score) ? `Fell ${fmt(-d)} short of the throne.` : 'The champion held.';
};

/** Where a winning run was behind its ghost: at the Last Stand's start, or else at the 30 s mark. */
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
 * Came from behind: `run` beat `ghost` (no KO) but trailed it when the Last Stand began (rules with
 * a Last Stand) or, failing that, at the 30 s checkpoint. Both timelines are server-held (validated
 * run, house or throne ghost), so the claim never rests on the client's word.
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
  c === 'last_stand' ? ' Came from behind in the Last Stand.' : c === 'checkpoint' ? ' Trailed at 30 seconds and came back.' : '';

const signed = (d: number): string => (d > 0 ? `+${fmt(d)}` : d < 0 ? `-${fmt(-d)}` : 'even');

const streakPart = (n: number | undefined): string => {
  if (n === undefined || n < 2) return '';
  const title = streakTitle(n);
  return ` Streak ${n}${title ? `, ${title}` : ''}.`;
};

/**
 * Spoiler-free one-liner a player can reply to the Siege Log with (wins and losses):
 * "Throne of Chains Day 3: 2,123 vs 1,980 (+143). Took the throne. Streak 4, Besieger."
 */
export const shareText = (o: ShareInput): string =>
  `Throne of Chains Day ${dayNumber(o.dayIndex)}: ${fmt(o.score)} vs ${fmt(o.opponent.score)} (${signed(o.score - o.opponent.score)}). ${outcome(o)}${o.result !== 'lost' && o.score > o.opponent.score ? comebackPart(o.comeback) : ''}${o.goalMet ? ' Goal met.' : ''}${streakPart(o.streak)}`;

/** Day siege totals the Siege Log marks with an app reply (and the result card counts toward). */
export const MILESTONES = [5, 10, 25, 50, 100, 250, 500, 1000] as const;

/** The milestone `total` (the day's siege count after this run) hits exactly, else null. */
export const milestoneReached = (total: number): number | null =>
  MILESTONES.find((m) => m === total) ?? null;

/** Next milestone above `total` (null past the last one). */
export const nextMilestone = (total: number): number | null => MILESTONES.find((m) => m > total) ?? null;

/** App reply under the Siege Log when the day's siege count reaches a milestone. */
export const milestoneText = (o: { user: string; count: number; holder: string; score: number }): string =>
  `${displayName(o.user)} just fought siege number ${fmt(o.count)} of the day, and the throne room is filling up. ${displayName(o.holder)} holds the throne with ${fmt(o.score)}.`;

/**
 * Result-card line: this run's place in the day's siege count, and how far the next milestone is.
 * Kept to one line on a 375 px card (the result card has no spare height).
 */
export const siegeNumberLine = (n: number): string => {
  if (milestoneReached(n) !== null) return `Siege number ${fmt(n)} today. A milestone for the Siege Log.`;
  const next = nextMilestone(n);
  const first = `You fought siege ${fmt(n)} today.`;
  return next === null ? first : `${first} ${fmt(next - n)} more to milestone ${fmt(next)}.`;
};

/** App reply under the Siege Log when the throne changes hands. */
export const dethroneText = (o: {
  user: string;
  prev: string;
  score: number;
  prevScore: number;
  maxChain: number;
}): string =>
  `${displayName(o.user)} took the throne from ${displayName(o.prev)}, ${fmt(o.score)} to ${fmt(o.prevScore)} (best chain ${o.maxChain}).`;

/** Dethrone replies posted individually each day before throttling kicks in. */
export const DETHRONE_FREE_PER_DAY = 5;
export const DETHRONE_THROTTLE_MS = 3_600_000;

/**
 * Throttle for dethrone replies. `n` = 1-based count of throne changes today (this one included),
 * `lastAt` = when the last reply was posted. First 5 always, afterwards at most one per hour.
 */
export const shouldAnnounceDethrone = (n: number, lastAt: number | null, now: number): boolean =>
  n <= DETHRONE_FREE_PER_DAY || lastAt === null || now - lastAt >= DETHRONE_THROTTLE_MS;

/** A finished day: champion (HOUSE_NAME when the ghost held), sieges, top players (best first). */
export type DaySummary = { champion: string; score: number; sieges: number; top: string[] };

const topLine = (top: string[]): string => (top.length > 0 ? ` Top: ${top.map(displayName).join(', ')}.` : '');
const siegeCount = (n: number): string => `${fmt(n)} siege${n === 1 ? '' : 's'}`;

/**
 * Posted at 00:05 UTC while yesterday's late runs can still land, so it is not final:
 * "Yesterday's throne is currently held by Alice with 1,412 after 37 sieges. Top: Alice, Bob, Cara."
 */
export const recapText = (s: DaySummary): string =>
  `Yesterday's throne is currently held by ${displayName(s.champion)} with ${fmt(s.score)} after ${siegeCount(s.sieges)}.${topLine(s.top)}`;

/** End-of-day finale reply under that day's Siege Log. */
export const finaleText = (dayIndex: number, s: DaySummary): string =>
  `That's day ${dayNumber(dayIndex)}. ${displayName(s.champion)} kept the throne with ${fmt(s.score)} after ${siegeCount(s.sieges)}.${topLine(s.top)} Today's siege is already open.`;

/** Reddit's post title limit. */
export const MAX_TITLE = 300;

/**
 * Daily post title. Names no champion: at 00:05 UTC yesterday's runs can still land (2 h window),
 * so the final holder is only announced by the 02:05 day-close.
 */
export const dailyTitle = (dayIndex: number, twistName: string): string =>
  `Throne of Chains, Day ${dayNumber(dayIndex)}: ${twistName}`.slice(0, MAX_TITLE);

/**
 * Text of the app's stickied prompt comment. `dayIndex` null = evergreen post. Daily posts add a
 * discussion prompt tied to the twist and, when known, yesterday's recap.
 */
export const siegeLogText = (
  dayIndex: number | null,
  extra?: { twist?: { name: string; blurb: string }; recap?: string | null }
): string => {
  if (dayIndex === null)
    return 'Siege Log. Hit Share after a run and your result lands here.';
  const parts = [`Siege Log, day ${dayNumber(dayIndex)}. Hit Share after a run and your result lands here.`];
  if (extra?.twist) {
    parts.push(
      `Today is ${extra.twist.name}: ${extra.twist.blurb} Post your score or what tripped you up.`
    );
  }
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

/** Feed-card headline: "u/Alice holds the throne with 1,412." */
export const splashHeadline = (champion: { username: string; score: number }): string =>
  `${champName(champion.username)} holds the throne with ${fmt(champion.score)}.`;

/** Feed-card line under the headline: the duel in one sentence. */
export const duelHook = (username: string): string =>
  username === HOUSE_NAME ? 'Every chain he makes lands on your wall.' : 'Their chains become your boulders.';

/** Start-card tagline; `username` null = not known yet (loading or offline). */
export const startTagline = (username: string | null): string => {
  if (username === null) return "Someone holds the throne. Their chains become your boulders. 45 seconds to knock them off.";
  if (username === HOUSE_NAME) return `${HOUSE_LABEL} holds the throne. Every chain he makes lands on your wall. 45 seconds to knock him off.`;
  return `u/${username} holds the throne. Their chains become your boulders. 45 seconds to knock them off.`;
};

/** Feed-card Throne Log line: "Latest: Alice took the throne 12m ago". */
export const latestLine = (user: string, agoMs: number): string =>
  `Latest: ${displayName(user)} took the throne ${agoText(agoMs)}`;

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
