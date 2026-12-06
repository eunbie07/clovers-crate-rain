// Pure community / re-engagement helpers (streaks, share text, day numbering). No Devvit imports
// so client, server and node --test can all use them.

import type { SubmitResult } from './api.ts';

const DAY_MS = 86_400_000;

/** UTC day index of launch day = "Day #1". */
export const LAUNCH_DAY_INDEX = Math.floor(Date.UTC(2026, 11, 7) / DAY_MS);

export const dayNumber = (dayIndex: number): number => Math.max(1, dayIndex - LAUNCH_DAY_INDEX + 1);

/** Days-in-a-row played. `last` is the UTC day index of the most recent counted play. */
export type Streak = { last: number; count: number; best: number };

/** Streak after playing on UTC day `day`. Same day = unchanged, next day = +1, gap = reset to 1. */export const nextStreak = (prev: Streak | null, day: number): Streak => {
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

const OUTCOME: Record<SubmitResult, string> = {
  took_throne: 'took the throne 👑',
  defended: 'the champion held 🛡️',
  lost: 'walls breached 💥',
};

/** Spoiler-free one-liner a player can reply to the Siege Log with. */
export const shareText = (o: { dayIndex: number; score: number; maxChain: number; result: SubmitResult }): string =>
  `🏰 Day ${dayNumber(o.dayIndex)} · ${o.score.toLocaleString('en-US')} pts · best chain ${o.maxChain} · ${OUTCOME[o.result]}`;

/** Text of the app's stickied prompt comment. `dayIndex` null = evergreen post. */
export const siegeLogText = (dayIndex: number | null): string =>
  dayIndex === null
    ? '⚔️ **Siege Log** — reply here with your daily result (use the Share button after a siege).'
    : `⚔️ **Siege Log for Day ${dayNumber(dayIndex)}** — reply here with your result (use the Share button after a siege).`;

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
