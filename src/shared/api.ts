import type { TwistId } from './engine/rules.ts';
import type { Timeline } from './engine/timeline.ts';

export type InitResponse = {
  type: "init";
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: "increment";
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: "decrement";
  postId: string;
  count: number;
};

// ---------------------------------------------------------------- Throne of Chains API


export const MAX_PLAYS_PER_DAY = 3;
/** Stored id of the house ghost (Redis data uses it, so it never changes). Shown as HOUSE_LABEL. */
export const HOUSE_NAME = 'House Champion';
export const HOUSE_LABEL = 'Bramble the fox';
/** Reddit username credited on the start screen (without "u/"). Edit before upload. */
export const CREATOR = 'Equivalent_Paint5450';

export type ErrorCode = 'unauthenticated' | 'no_plays' | 'bad_request' | 'not_found' | 'conflict' | 'invalid_run' | 'unavailable' | 'stale_day';
export type ErrorResponse = { status: 'error'; code: ErrorCode; message: string };

/** Current throne holder. `ver` 0 = the house ghost (the day's first champion). */
export type Champion = { username: string; score: number; ver: number };

export type TodayResponse = {
  type: 'today';
  /** Today's house ghost score (always, even when a human holds the throne). */
  houseScore: number;
  /** UTC date, YYYY-MM-DD. */
  day: string;
  dayIndex: number;
  twist: TwistId;
  seed: string;
  rulesVer: string;
  /** Human champion, or null while the house ghost still holds the throne. */
  champion: (Champion & { timeline: Timeline }) | null;
  /** Human champion's Snoovatar URL (Reddit-hosted; null for the House, when absent or slow). */
  championAvatar?: string | null;
  /** House ghost timeline (only sent while there is no human champion). */
  house: Timeline | null;
  playsLeft: number;
  username: string | null;
  /** Launch-relative day number ("Day N"). */
  dayNumber: number;
  /** Runs finished today across everyone. */
  total: number;
  /** Your live streak (0 if lapsed) and best ever. */
  streak: number;
  bestStreak: number;
  /** Stickied Garden Gossip comment for this post (null until created). */
  threadId: string | null;
  /** Web permalink of the Garden Gossip comment (null when unknown). */
  threadUrl: string | null;
  subreddit: string | null;
  /** True once you used the Join button (Reddit exposes no subscription check). */
  subscribed: boolean;
  /** Yesterday's human throne holder (null when the House held it or the data has expired). */
  yesterday?: { username: string; score: number } | null;
};

/** Lightweight feed-card data for the inline splash. */
export type SplashResponse = {
  type: 'splash';
  dayNumber: number;
  champion: { username: string; score: number };
  total: number;
  playsLeft: number;
  streak: number;
  /** Most recent throne change today (null while the House holds it). */
  latest: { user: string; agoMs: number } | null;
  /** The viewer holds the Golden Carrot (older servers omit it). */
  self?: boolean;
};

/**
 * `dayIndex`: the day the client loaded (a mismatch is rejected with 409 stale_day before a play
 * is spent). `nonce`: per-attempt id; a repeat within START_NONCE_TTL_MS replays the same run.
 */
export type RunStartRequest = { dayIndex?: number; nonce?: string };

export type RunStartResponse = {
  type: 'runStart';
  runId: string;
  opponent: Timeline;
  opponentName: string;
  /** Throne version fought against. */
  ver: number;
  playsLeft: number;
};

/**
 * `goal`: the client's own check of today's side goal. Only used for goals the timeline cannot
 * prove (the server re-checks chain and score goals itself); cosmetic, share text only.
 */
export type SubmitRequest = { runId: string; timeline: Timeline; goal?: boolean };

/**
 * took_throne: you are now champion. defended: the champion held (your score did not beat the
 * current throne; `beatOpponent` tells whether you beat the ghost you actually fought).
 * lost: KO — a breached wall never takes the throne.
 */
export type SubmitResult = 'took_throne' | 'defended' | 'lost';

export type SubmitResponse = {
  type: 'submit';
  result: SubmitResult;
  beatOpponent: boolean;
  yourScore: number;
  throneScore: number;
  rank: number | null;
  champion: Champion;
  playsLeft: number;
  streak: number;
  bestStreak: number;
  playersToday?: number;
  /** The day's run count after this run (this run's place in it). Absent from older servers. */
  siegeNumber?: number;
  /** On a takeover: the holder actually dethroned (may differ from the ghost fought). Absent from older servers. */
  prev?: Champion;
};

export type ShareRequest = { runId: string };
export type ShareResponse = { type: 'share'; text: string };
export type SubscribeResponse = { type: 'subscribe' };

export type LogEntry = { user: string; prev: string; score: number; ver: number; at: number };
export type LeaderboardEntry = { username: string; score: number };

/** Hall of Hoppers: a finished day's final champion (`house`: Bramble the fox held it; user is HOUSE_NAME). */
export type HallEntry = { day: string; dayIndex: number; user: string; score: number; bestChain: number; house: boolean };

export type LogResponse = {
  type: 'log';
  day: string;
  log: LogEntry[];
  leaderboard: LeaderboardEntry[];
  /** Hall of Hoppers, newest day first (up to 14). */
  hall: HallEntry[];
  /** Snoovatar URLs by username for Carrot Log and Hall rows (missing = no avatar). */
  avatars?: Record<string, string>;
};
