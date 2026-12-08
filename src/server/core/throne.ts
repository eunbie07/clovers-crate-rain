// Pure throne / submission logic (no Devvit imports) so it can be unit-tested with node --test.

import type { Rules } from '../../shared/engine/rules.ts';
import { validateTimeline, type Timeline } from '../../shared/engine/timeline.ts';
import type { Champion, LogEntry, SubmitResponse } from '../../shared/api.ts';

export const DAY_MS = 86_400_000;
/** Max timeline events accepted (a 45s game cannot produce anywhere near this many resolutions). */
export const MAX_EVENTS = 400;
/** Wall-clock lower bound as a fraction of the claimed game length (~20s for a 45s game). */
export const MIN_WALL_RATIO = 0.44;
/** Runs may be submitted up to this long after start (covers crossing UTC midnight). */
export const MAX_RUN_AGE_MS = 2 * 60 * 60 * 1000;

export const dayIndexOf = (nowMs: number): number => Math.floor(nowMs / DAY_MS);
export const dayString = (dayIndex: number): string => new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
export const seedForDay = (dayIndex: number): string => `day-${dayIndex}`;

export const keys = {
  throne: (d: string) => `day:${d}:throne`,
  house: (d: string) => `day:${d}:house`,
  lb: (d: string) => `day:${d}:lb`,
  plays: (d: string) => `day:${d}:plays`,
  log: (d: string) => `day:${d}:log`,
  run: (id: string) => `run:${id}`,
  /** Sieges finished today (all players). */
  total: (d: string) => `day:${d}:total`,
  /** Stickied Garden Gossip comment of the daily post. */
  dayThread: (d: string) => `day:${d}:thread`,
  /** Stickied Garden Gossip comment of any game post (score replies go here). */
  postThread: (postId: string) => `post:${postId}:thread`,
  /** Dethrone-reply throttle: hash { n: throne changes today, last: ms of last reply }. */
  dethrone: (d: string) => `day:${d}:dethrone`,
  /** Hourly dethrone-reply slot (SET NX with a 1h expiry). */
  dethroneSlot: (d: string) => `day:${d}:dethrone:slot`,
  /** Garden Gossip milestone replies claimed today: hash milestone -> ms (HSETNX, once each). */
  milestones: (d: string) => `day:${d}:milestones`,
  /** Cached permalink of a Garden Gossip comment. */
  threadUrl: (commentId: string) => `thread:${commentId}:url`,
  /** Set once the day-close finale reply has been posted. */
  closed: (d: string) => `day:${d}:closed`,
  /** Daily post id (claimed with SET NX first, so cron and the menu never both create one). */
  dailyPost: (d: string) => `day:${d}:post`,
  /** /run/start idempotency: the start response for a client nonce (short-lived). */
  startNonce: (user: string, nonce: string) => `start:${user}:${nonce}`,
  streak: (user: string) => `user:${user}:streak`,
  /** Hall of Hoppers: hash day string -> HallEntry JSON. Permanent (no TTL). */
  hall: 'hall',
  subscribed: (user: string) => `user:${user}:sub`,
  /** Username currently wearing the app-set champion flair. */
  flairHolder: 'flair:champion',
};

export type OnceStore = {
  hSetNX: (key: string, field: string, value: string) => Promise<number>;
  expire: (key: string, seconds: number) => Promise<void>;
};

/**
 * Claims milestone `n` in the day's milestones hash. HSETNX is atomic, so of any number of
 * concurrent callers exactly one gets true; the hash keeps the day TTL.
 */
export const claimMilestone = async (store: OnceStore, key: string, n: number, ttlS: number): Promise<boolean> => {
  const won = (await store.hSetNX(key, String(n), String(Date.now()))) === 1;
  if (won) await store.expire(key, ttlS);
  return won;
};

export type Run = {
  user: string;
  dayIndex: number;
  opponentVer: number;
  opponentScore: number;
  startedAt: number;
  submitted: boolean;
};

export type Throne = { user: string; score: number; ver: number; timeline: Timeline; at: number };

const toInt = (v: string | undefined): number | null => {
  if (v === undefined || !/^-?\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
};

export const safeJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
};

export const encodeRun = (r: Omit<Run, 'submitted'>): Record<string, string> => ({
  user: r.user,
  dayIndex: String(r.dayIndex),
  opponentVer: String(r.opponentVer),
  opponentScore: String(r.opponentScore),
  startedAt: String(r.startedAt),
});

export const parseRun = (h: Record<string, string> | undefined): Run | null => {
  if (!h || typeof h.user !== 'string' || h.user === '') return null;
  const dayIndex = toInt(h.dayIndex);
  const opponentVer = toInt(h.opponentVer);
  const opponentScore = toInt(h.opponentScore);
  const startedAt = toInt(h.startedAt);
  if (dayIndex === null || opponentVer === null || opponentScore === null || startedAt === null) return null;
  return { user: h.user, dayIndex, opponentVer, opponentScore, startedAt, submitted: h.submitted !== undefined };
};

export const encodeThrone = (t: Throne): Record<string, string> => ({
  user: t.user,
  score: String(t.score),
  ver: String(t.ver),
  timeline: JSON.stringify(t.timeline),
  at: String(t.at),
});

/** Parses a stored throne. The timeline is re-validated so a corrupt record degrades to "no throne". */
export const parseThrone = (h: Record<string, string> | undefined, rules: Rules): Throne | null => {
  if (!h || !h.user || h.timeline === undefined) return null;
  const score = toInt(h.score);
  const ver = toInt(h.ver);
  const at = toInt(h.at) ?? 0;
  if (score === null || ver === null) return null;
  const v = validateTimeline(safeJson(h.timeline), rules);
  if (!v.ok) return null;
  return { user: h.user, score, ver, timeline: v.timeline, at };
};

export const parseLogEntry = (member: string): LogEntry | null => {
  const o = safeJson(member);
  if (typeof o !== 'object' || o === null) return null;
  const { user, prev, score, ver, at } = o as Record<string, unknown>;
  if (typeof user !== 'string' || typeof prev !== 'string') return null;
  if (typeof score !== 'number' || typeof ver !== 'number' || typeof at !== 'number') return null;
  return { user, prev, score, ver, at };
};

export type SubmissionCheck = { ok: true; timeline: Timeline } | { ok: false; error: string };

/** Validates an untrusted submitted timeline against the run's rules and wall-clock timing. */
export const checkSubmission = (input: unknown, rules: Rules, startedAt: number, now: number): SubmissionCheck => {
  if (typeof input === 'object' && input !== null && 'events' in input && Array.isArray(input.events)) {
    if (input.events.length > MAX_EVENTS) return { ok: false, error: 'too many events' };
  }
  const v = validateTimeline(input, rules);
  if (!v.ok) return v;
  const tl = v.timeline;
  if (tl.final.reason === 'TIME' && tl.final.endT < rules.durationMs - rules.endSlackMs) {
    return { ok: false, error: 'ended early' };
  }
  const elapsed = now - startedAt;
  if (elapsed < 0) return { ok: false, error: 'clock skew' };
  if (elapsed < tl.final.endT * MIN_WALL_RATIO) return { ok: false, error: 'too fast' };
  return { ok: true, timeline: tl };
};

/**
 * Throne decision (PLAN §3). Fighting the current version and winning is just a special case of
 * "beat whoever holds the throne now", so both branches collapse to `score > current`.
 * Ties keep the champion; KO never takes the throne.
 */
export const decideThrone = (score: number, ko: boolean, currentScore: number): 'take' | 'hold' =>
  !ko && score > currentScore ? 'take' : 'hold';

export const playsLeftFrom = (used: number, max: number): number => Math.max(0, max - used);

/** 1-based descending rank from an ascending zRank index and the set size. */
export const rankFrom = (ascIndex: number | undefined, card: number): number | null =>
  ascIndex === undefined ? null : card - ascIndex;

/** Throne CAS outcome, remembered on the run so a retried submit never re-contests. `prev` only when `took`. */
export type TakeResult = { took: boolean; champion: Champion; prev?: Champion };

const isChampion = (v: unknown): v is Champion =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Champion).username === 'string' &&
  Number.isInteger((v as Champion).score) &&
  Number.isInteger((v as Champion).ver);

export const parseTakeResult = (raw: string | undefined): TakeResult | null => {
  if (raw === undefined) return null;
  const o = safeJson(raw);
  if (typeof o !== 'object' || o === null) return null;
  const { took, champion, prev } = o as Record<string, unknown>;
  if (typeof took !== 'boolean' || !isChampion(champion)) return null;
  if (prev !== undefined && !isChampion(prev)) return null;
  return prev === undefined ? { took, champion } : { took, champion, prev };
};

/** Final submit response stored on the run (`done`): a repeated submit replays it instead of 409. */
export const parseDoneResponse = (raw: string | undefined): SubmitResponse | null => {
  if (raw === undefined) return null;
  const o = safeJson(raw);
  if (typeof o !== 'object' || o === null) return null;
  const r = o as Record<string, unknown>;
  if (r.type !== 'submit' || typeof r.result !== 'string' || !Number.isInteger(r.yourScore) || !isChampion(r.champion))
    return null;
  return o as SubmitResponse;
};
