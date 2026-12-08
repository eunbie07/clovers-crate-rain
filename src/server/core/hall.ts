// Hall of Hoppers: one permanent entry per finished day (pure, no Devvit imports, unit-tested).

import type { Timeline } from '../../shared/engine/timeline.ts';
import { HOUSE_NAME, type HallEntry } from '../../shared/api.ts';
import { LAUNCH_DAY_INDEX } from '../../shared/social.ts';
import { MAX_RUN_AGE_MS, dayIndexOf, dayString, safeJson } from './throne.ts';

/** Entries returned to the client, newest first. */
export const HALL_SHOW = 14;

/** The subset of the Devvit redis client the hall writes through (a fake in tests). */
export type HallStore = { hSetNX: (key: string, field: string, value: string) => Promise<number> };

/** Newest day whose result can no longer change (its last run's submit window plus a 60 s grace has closed). */
export const finalDayIndex = (nowMs: number): number => dayIndexOf(nowMs - MAX_RUN_AGE_MS - 60_000) - 1;

const bestChainOf = (tl: Timeline): number => tl.events.reduce((m, e) => Math.max(m, e.chain), 0);

/**
 * The hall entry for a finished day: the human throne holder, else the house ghost when somebody
 * besieged it and it held (stored as HOUSE_NAME, `house: true`). Null for a day nobody played.
 */
export const hallEntryFor = (
  dayIndex: number,
  throne: { user: string; score: number; timeline: Timeline } | null,
  house: Timeline | null,
  sieges: number
): HallEntry | null => {
  if (dayIndex < LAUNCH_DAY_INDEX) return null;
  const day = dayString(dayIndex);
  if (throne)
    return { day, dayIndex, user: throne.user, score: throne.score, bestChain: bestChainOf(throne.timeline), house: false };
  if (!house || sieges <= 0) return null;
  return { day, dayIndex, user: HOUSE_NAME, score: house.final.score, bestChain: bestChainOf(house), house: true };
};

export const parseHallEntry = (raw: string): HallEntry | null => {
  const o = safeJson(raw);
  if (typeof o !== 'object' || o === null) return null;
  const { day, dayIndex, user, score, bestChain, house } = o as Record<string, unknown>;
  if (typeof day !== 'string' || typeof user !== 'string' || user === '' || typeof house !== 'boolean') return null;
  if (!Number.isInteger(dayIndex) || !Number.isInteger(score) || !Number.isInteger(bestChain)) return null;
  return { day, dayIndex: Number(dayIndex), user, score: Number(score), bestChain: Number(bestChain), house };
};

/** Writes the day's entry once (HSETNX on the day field): a later call never overwrites it. */
export const writeHallEntry = async (store: HallStore, key: string, entry: HallEntry): Promise<boolean> =>
  (await store.hSetNX(key, entry.day, JSON.stringify(entry))) === 1;

/** Parsed entries, newest day first (corrupt fields are skipped). */
export const hallFromHash = (h: Record<string, string> | undefined, limit = HALL_SHOW): HallEntry[] =>
  Object.values(h ?? {})
    .map(parseHallEntry)
    .filter((e): e is HallEntry => e !== null && e.dayIndex >= LAUNCH_DAY_INDEX)
    .sort((a, b) => b.dayIndex - a.dayIndex)
    .slice(0, limit);

/** True when the hash already has the entry for `dayIndex`. */
export const hallHas = (h: Record<string, string> | undefined, dayIndex: number): boolean =>
  h !== undefined && h[dayString(dayIndex)] !== undefined;
