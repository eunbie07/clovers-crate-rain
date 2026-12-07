// Daily data source. Online: /api/*. If /api/today fails (local preview), fall back to an offline
// day derived from the UTC date with the house ghost.

import { twistForDay, TWIST_IDS, type Rules, type TwistId } from '../shared/engine/rules';
import type { Timeline } from '../shared/engine/timeline';
import { generateHouseTimeline } from '../shared/gen/bot';
import {
  HOUSE_LABEL,
  HOUSE_NAME,
  MAX_PLAYS_PER_DAY,
  type ErrorResponse,
  type LogResponse,
  type RunStartRequest,
  type RunStartResponse,
  type ShareResponse,
  type SubmitRequest,
  type SubmitResponse,
  type SubscribeResponse,
  type TodayResponse,
} from '../shared/api';
import { dayNumber } from '../shared/social';

export { TWIST_INFO } from './twists';

export type Today = {
  day: number;
  seed: string;
  twistId: TwistId;
  rules: Rules;
  ghost: Timeline;
  ghostName: string;
  /** Raw throne holder (HOUSE_NAME for the house ghost) and their Snoovatar URL, if any. */
  ghostUser: string;
  ghostAvatar: string | null;
  /** False when the server could not be reached (local preview / offline). */
  online: boolean;
  playsLeft: number;
  username: string | null;
  dayNumber: number;
  total: number;
  streak: number;
  bestStreak: number;
  subreddit: string | null;
  subscribed: boolean;
  /** Siege Log comment permalink (null offline / before the thread exists). */
  threadUrl: string | null;
  /** Today's house ghost score. */
  houseScore: number;
  /** Yesterday's human champion (null offline / when the House held it). */
  yesterday: { username: string; score: number } | null;
};

const DAY_MS = 86_400_000;

const offlineToday = (): Today => {
  const day = Math.floor(Date.now() / DAY_MS);
  const { id: twistId, rules } = twistForDay(day);
  const seed = `day-${day}`;
  const ghost = generateHouseTimeline(rules, seed);
  return {
    day,
    seed,
    twistId,
    rules,
    ghost,
    houseScore: ghost.final.score,
    ghostName: HOUSE_LABEL,
    ghostUser: HOUSE_NAME,
    ghostAvatar: null,
    online: false,
    playsLeft: MAX_PLAYS_PER_DAY,
    username: null,
    dayNumber: dayNumber(day),
    total: 0,
    streak: 0,
    bestStreak: 0,
    subreddit: null,
    subscribed: false,
    threadUrl: null,
    yesterday: null,
  };
};

const isTwist = (v: unknown): v is TwistId => typeof v === 'string' && (TWIST_IDS as readonly string[]).includes(v);

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ErrorResponse | null };

/** A hung request must still end so the caller's Retry path appears. */
const FETCH_TIMEOUT_MS = 15_000;

const call = async <T>(path: string, init?: RequestInit): Promise<ApiResult<T>> => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(path, { ...init, signal: ctrl.signal });
    const body = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const err = body && typeof body === 'object' && 'status' in body ? (body as ErrorResponse) : null;
      return { ok: false, error: err };
    }
    // A cut-off or empty 200 body is a network failure, so callers take their Retry path.
    if (body === null || typeof body !== 'object') return { ok: false, error: null };
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, error: null };
  } finally {
    clearTimeout(timer);
  }
};

export const loadToday = async (): Promise<Today> => {
  const r = await call<TodayResponse>('/api/today');
  if (!r.ok || r.data?.type !== 'today' || !isTwist(r.data.twist)) return offlineToday();
  const t = r.data;
  // The day's rules (r2 or r3 by date), not just the twist's: a version mismatch would force offline.
  const rules = twistForDay(t.dayIndex).rules;
  const ghost = t.champion?.timeline ?? t.house;
  if (!ghost || rules.ver !== t.rulesVer) return offlineToday();
  return {
    day: t.dayIndex,
    seed: t.seed,
    twistId: t.twist,
    rules,
    ghost,
    ghostName: t.champion ? `u/${t.champion.username}` : HOUSE_LABEL,
    ghostUser: t.champion?.username ?? HOUSE_NAME,
    ghostAvatar: (t.champion && typeof t.championAvatar === 'string' && t.championAvatar) || null,
    online: true,
    playsLeft: t.playsLeft,
    username: t.username,
    dayNumber: t.dayNumber,
    total: t.total,
    streak: t.streak,
    bestStreak: t.bestStreak,
    subreddit: t.subreddit,
    subscribed: t.subscribed,
    threadUrl: t.threadUrl ?? null,
    houseScore: typeof t.houseScore === 'number' ? t.houseScore : (t.house?.final.score ?? ghost.final.score),
    yesterday: t.yesterday ?? null,
  };
};

/** `dayIndex`: the day this page loaded (stale -> 409 stale_day). Reuse `nonce` to retry the same start. */
export const startRun = (dayIndex: number, nonce: string): Promise<ApiResult<RunStartResponse>> =>
  call<RunStartResponse>('/api/run/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dayIndex, nonce } satisfies RunStartRequest),
  });

export const submitRun = (runId: string, timeline: Timeline, goal: boolean): Promise<ApiResult<SubmitResponse>> =>
  call<SubmitResponse>('/api/run/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ runId, timeline, goal } satisfies SubmitRequest),
  });

export const loadLog = (): Promise<ApiResult<LogResponse>> => call<LogResponse>('/api/log');

export const shareRun = (runId: string): Promise<ApiResult<ShareResponse>> =>
  call<ShareResponse>('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ runId }),
  });

export const subscribe = (): Promise<ApiResult<SubscribeResponse>> =>
  call<SubscribeResponse>('/api/subscribe', { method: 'POST' });
