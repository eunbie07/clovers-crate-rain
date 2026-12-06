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
export const HOUSE_NAME = 'House Champion';

export type ErrorCode = 'unauthenticated' | 'no_plays' | 'bad_request' | 'not_found' | 'conflict' | 'invalid_run';
export type ErrorResponse = { status: 'error'; code: ErrorCode; message: string };

/** Current throne holder. `ver` 0 = the house ghost (the day's first champion). */
export type Champion = { username: string; score: number; ver: number };

export type TodayResponse = {
  type: 'today';
  /** UTC date, YYYY-MM-DD. */
  day: string;
  dayIndex: number;
  twist: TwistId;
  seed: string;
  rulesVer: string;
  /** Human champion, or null while the house ghost still holds the throne. */
  champion: (Champion & { timeline: Timeline }) | null;
  /** House ghost timeline (only sent while there is no human champion). */
  house: Timeline | null;
  playsLeft: number;
  username: string | null;
};

export type RunStartResponse = {
  type: 'runStart';
  runId: string;
  opponent: Timeline;
  opponentName: string;
  /** Throne version fought against. */
  ver: number;
  playsLeft: number;
};

export type SubmitRequest = { runId: string; timeline: Timeline };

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
};

export type LogEntry = { user: string; prev: string; score: number; ver: number; at: number };
export type LeaderboardEntry = { username: string; score: number };

export type LogResponse = { type: 'log'; day: string; log: LogEntry[]; leaderboard: LeaderboardEntry[] };
