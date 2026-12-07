// Pure community / re-engagement helpers (streaks, share text, day numbering). No Devvit imports
// so client, server and node --test can all use them.

import { HOUSE_LABEL, HOUSE_NAME, type SubmitResult } from './api.ts';

const DAY_MS = 86_400_000;

/** UTC day index of launch day = "Day #1". */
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

export type ShareInput = {
  dayIndex: number;
  score: number;
  maxChain: number;
  result: SubmitResult;
  /** Ghost actually fought (recorded on the run at start). */
  opponent: { name: string; score: number };
  /** Game end time in ms ("walls breached at 36s"). */
  endT: number;
  /** Today's side goal was met and the server proved it from the timeline (appends "· goal ✓"). */
  goalMet?: boolean;
};

const outcome = (o: ShareInput): string => {
  const opp = `${possessive(o.opponent.name)} ${fmt(o.opponent.score)}`;
  if (o.result === 'took_throne') return `beat ${opp} and took the throne`;
  if (o.result === 'lost') return `walls breached at ${Math.round(o.endT / 1000)}s against ${opp}. Rematch tomorrow`;
  // Held: either the ghost won, or we beat it but the throne had already moved higher.
  return o.score > o.opponent.score ? `beat ${opp} but the throne had moved on` : `fell to ${opp}`;
};

/** Spoiler-free one-liner a player can reply to the Siege Log with (wins and losses). */
export const shareText = (o: ShareInput): string =>
  `🏰 Day ${dayNumber(o.dayIndex)} · ${fmt(o.score)} pts · best chain ${o.maxChain} · ${outcome(o)}${o.goalMet ? ' · goal ✓' : ''}`;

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

/** "Yesterday Alice held the throne with 1,412 after 37 sieges. Top: Alice, Bob, Cara." */
export const recapText = (s: DaySummary): string =>
  `Yesterday ${displayName(s.champion)} held the throne with ${fmt(s.score)} after ${siegeCount(s.sieges)}.${topLine(s.top)}`;

/** End-of-day finale reply under that day's Siege Log. */
export const finaleText = (dayIndex: number, s: DaySummary): string =>
  `That's day ${dayNumber(dayIndex)}. ${displayName(s.champion)} kept the throne with ${fmt(s.score)} after ${siegeCount(s.sieges)}.${topLine(s.top)} New siege at 00:00 UTC.`;

/** Reddit's post title limit. */
export const MAX_TITLE = 300;

/** Daily post title. `champion` = yesterday's champion (ignored when the House held). */
export const dailyTitle = (dayIndex: number, twistName: string, champion: string | null): string => {
  const base = `Throne of Chains, Day ${dayNumber(dayIndex)}: ${twistName}`;
  const full = champion && champion !== HOUSE_NAME ? `${base} (${champion} is on the throne)` : base;
  return full.length <= MAX_TITLE ? full : base.slice(0, MAX_TITLE);
};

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
      `Today is ${extra.twist.name}: ${extra.twist.blurb} If you figured out how to keep the right column down, tell people.`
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

/** Feed-card call to action: "Beat Alice's 1,412 in 45 seconds". */
export const splashHeadline = (champion: { username: string; score: number }): string =>
  `Beat ${possessive(champion.username)} ${fmt(champion.score)} in 45 seconds`;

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
