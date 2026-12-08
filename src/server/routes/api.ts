import { Hono, type Context } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import { isT1, isT3 } from '@devvit/web/shared';
import { twistForDay, type Rules } from '../../shared/engine/rules';
import { validateTimeline, type Timeline } from '../../shared/engine/timeline';
import { generateHouseTimeline } from '../../shared/gen/bot';
import {
  HOUSE_NAME,
  MAX_PLAYS_PER_DAY,
  type Champion,
  type ErrorCode,
  type ErrorResponse,
  type LeaderboardEntry,
  type LogEntry,
  type LogResponse,
  type RunStartResponse,
  type ShareResponse,
  type SplashResponse,
  type SubmitResponse,
  type SubscribeResponse,
  type TodayResponse,
} from '../../shared/api';
import {
  dayNumber,
  DETHRONE_FREE_PER_DAY,
  DETHRONE_THROTTLE_MS,
  comebackOf,
  dethroneText,
  encodeStreak,
  isComeback,
  isSubmitResult,
  liveStreak,
  milestoneReached,
  milestoneText,
  nextStreak,
  parseStreak,
  shareRival,
  shareText,
  type Comeback,
  type Streak,
} from '../../shared/social';
import { dailyGoal, goalMetByTimeline } from '../../shared/goal';
import { createSiegeLog, recordHall, retryDailyPost, syncFlair } from '../core/post';
import { finalDayIndex, hallFromHash, hallHas } from '../core/hall';
import { AVATAR_BUDGET_MS, AVATAR_TTL_S, NO_AVATAR, avatarKey, parseAvatarCache, safeAvatarUrl, withTimeout } from '../core/avatar';
import {
  MAX_RUN_AGE_MS,
  checkSubmission,
  claimMilestone,
  dayIndexOf,
  dayString,
  decideThrone,
  encodeRun,
  encodeThrone,
  keys,
  parseDoneResponse,
  parseLogEntry,
  parseRun,
  parseTakeResult,
  parseThrone,
  playsLeftFrom,
  rankFrom,
  safeJson,
  seedForDay,
  type TakeResult,
  type Throne,
} from '../core/throne';

/** Day keys outlive the day so late submissions and the log still resolve. */
const DAY_TTL_S = 7 * 86_400;
const RUN_TTL_S = 86_400;
const MAX_BODY_BYTES = 64 * 1024;
const LOG_KEEP = 50;
const CAS_RETRIES = 3;
const THREAD_URL_TTL_S = 30 * 86_400;
const START_NONCE_TTL_MS = 2 * 60_000;
/** Longest the submit response waits on the best-effort flair / dethrone writes. */
const SOCIAL_BUDGET_MS = 3000;

export const api = new Hono();

const fail = (
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 500,
  code: ErrorCode,
  message: string
) => c.json<ErrorResponse>({ status: 'error', code, message }, status);

type Day = {
  index: number;
  str: string;
  seed: string;
  rules: Rules;
  twist: TodayResponse['twist'];
};

const dayFor = (index: number): Day => {
  const { id, rules } = twistForDay(index);
  return {
    index,
    str: dayString(index),
    seed: seedForDay(index),
    rules,
    twist: id,
  };
};

/** House ghost: deterministic, so a concurrent double-generate is harmless. A cached copy that no longer
 * validates (e.g. after a rules-version bump) is overwritten. */
const getHouse = async (d: Day): Promise<Timeline> => {
  const raw = await redis.get(keys.house(d.str));
  if (raw) {
    const v = validateTimeline(safeJson(raw), d.rules);
    if (v.ok) return v.timeline;
  }
  const tl = generateHouseTimeline(d.rules, d.seed);
  await redis.set(keys.house(d.str), JSON.stringify(tl));
  await redis.expire(keys.house(d.str), DAY_TTL_S);
  return tl;
};

const getThrone = async (d: Day): Promise<Throne | null> =>
  parseThrone(await redis.hGetAll(keys.throne(d.str)), d.rules);

const playsUsed = async (d: Day, user: string): Promise<number> =>
  Number((await redis.hGet(keys.plays(d.str), user)) ?? 0) || 0;

const houseChampion = (house: Timeline): Champion => ({
  username: HOUSE_NAME,
  score: house.final.score,
  ver: 0,
});

const getStreak = async (user: string): Promise<Streak | null> =>
  parseStreak(await redis.hGetAll(keys.streak(user)));

/** A user's Snoovatar URL (Redis-cached a day, including "none"); null for the House or on any failure. */
const getAvatar = async (user: string): Promise<string | null> => {
  if (user === HOUSE_NAME) return null;
  const cached = parseAvatarCache(await redis.get(avatarKey(user)));
  if (cached !== undefined) return cached;
  const url = safeAvatarUrl(await reddit.getSnoovatarUrl(user));
  await redis.set(avatarKey(user), url ?? NO_AVATAR);
  await redis.expire(avatarKey(user), AVATAR_TTL_S);
  return url;
};

/** Avatars for `users` within AVATAR_BUDGET_MS; slow or failed lookups are simply left out. */
const avatarsFor = async (users: string[]): Promise<Record<string, string>> => {
  const unique = [...new Set(users)].filter((u) => u !== HOUSE_NAME).slice(0, 20);
  const found = await Promise.all(
    unique.map((u) => withTimeout(getAvatar(u), AVATAR_BUDGET_MS, null).then((url) => [u, url] as const))
  );
  const out: Record<string, string> = {};
  for (const [u, url] of found) if (url) out[u] = url;
  return out;
};

const getTotal = async (d: Day): Promise<number> =>
  Number((await redis.get(keys.total(d.str))) ?? 0) || 0;

/**
 * Garden Gossip comment for day `d`: the daily post's thread (where dethrone and finale replies go), so
 * Share, Discuss and the announcements share one conversation; this post's own thread as fallback.
 */
const getThreadId = async (d: Day): Promise<string | null> => {
  const day = await redis.get(keys.dayThread(d.str));
  if (day) return day;
  const postId = context.postId;
  return (postId ? await redis.get(keys.postThread(postId)) : undefined) ?? null;
};

/**
 * Web link to the Garden Gossip comment. Built from ids when the thread belongs to this post;
 * otherwise (daily post's thread) read the comment's permalink. Best effort: null on failure.
 */
const threadUrlFor = async (threadId: string | null): Promise<string | null> => {
  if (!isT1(threadId)) return null;
  try {
    const cached = await redis.get(keys.threadUrl(threadId));
    if (cached) return cached;
    const postId = context.postId;
    const sub = context.subredditName;
    const url =
      postId && sub && (await redis.get(keys.postThread(postId))) === threadId
        ? `https://www.reddit.com/r/${sub}/comments/${postId.slice(3)}/comment/${threadId.slice(3)}/`
        : (await reddit.getCommentById(threadId)).url;
    await redis.set(keys.threadUrl(threadId), url, {
      expiration: new Date(Date.now() + THREAD_URL_TTL_S * 1000),
    });
    return url;
  } catch (error) {
    console.warn('siege log link failed', error);
    return null;
  }
};

/**
 * Garden Gossip comment for day `d`, creating it when missing: on the day's daily post when that
 * post exists (a failed creation at post time is retried here), else on this post (older posts
 * predate the sticky thread). One creator per minute (lock), so racing requests never post twice.
 */
const ensureThread = async (d: Day): Promise<string | null> => {
  const existing = await getThreadId(d);
  if (existing) return existing;
  const dailyId = await redis.get(keys.dailyPost(d.str));
  if (isT3(dailyId)) {
    const daily = await redis.get(keys.postThread(dailyId));
    if (daily) return daily;
  }
  const postId = isT3(dailyId) ? dailyId : context.postId;
  if (!isT3(postId)) return null;
  const lock = `${keys.postThread(postId)}:lock`;
  if (!(await redis.set(lock, '1', { nx: true, expiration: new Date(Date.now() + 60_000) }))) return null;
  return createSiegeLog(postId, postId === dailyId ? d.index : null);
};

/**
 * Best effort app reply under the day's Garden Gossip (falls back to this post's) when the throne
 * changes hands. First DETHRONE_FREE_PER_DAY per day individually, then at most one per hour
 * (slot claimed atomically with SET NX). Never throws.
 */
const announceDethrone = async (
  d: Day,
  text: string
): Promise<void> => {
  try {
    const threadId = await ensureThread(d);
    if (!isT1(threadId)) return;
    const key = keys.dethrone(d.str);
    const n = await redis.hIncrBy(key, 'n', 1);
    if (n === 1) await redis.expire(key, DAY_TTL_S);
    const expiration = new Date(Date.now() + DETHRONE_THROTTLE_MS);
    if (n <= DETHRONE_FREE_PER_DAY) {
      await redis.set(keys.dethroneSlot(d.str), '1', { expiration });
    } else if (!(await redis.set(keys.dethroneSlot(d.str), '1', { nx: true, expiration }))) {
      return;
    }
    await reddit.submitComment({ id: threadId, text, runAs: 'APP' });
  } catch (error) {
    console.warn('dethrone reply failed', error);
  }
};

/**
 * Best effort app reply under the day's Garden Gossip when the day's siege count reaches milestone `n`.
 * Claimed with HSETNX per (day, milestone) before posting, so it goes out at most once. Never throws.
 */
const announceMilestone = async (d: Day, n: number, text: string): Promise<void> => {
  try {
    const threadId = await ensureThread(d);
    if (!isT1(threadId)) return;
    if (!(await claimMilestone(redis, keys.milestones(d.str), n, DAY_TTL_S))) return;
    await reddit.submitComment({ id: threadId, text, runAs: 'APP' });
    console.log(`milestone reply posted: ${d.str} siege ${n}`);
  } catch (error) {
    console.warn('milestone reply failed', error);
  }
};

/**
 * Whether a winning run came from behind against the ghost it fought, from server-held timelines
 * only: the house ghost (version 0) or the throne still at the version fought. Null when that ghost
 * is no longer known (the throne moved on) or on any read failure.
 */
const comebackFor = async (d: Day, tl: Timeline, opponentVer: number, opponentScore: number): Promise<Comeback | null> => {
  try {
    if (tl.final.reason === 'KO' || tl.final.score <= opponentScore) return null;
    let ghost: Timeline | null = null;
    if (opponentVer === 0) ghost = await getHouse(d);
    else {
      const throne = await getThrone(d);
      if (throne?.ver === opponentVer) ghost = throne.timeline;
    }
    if (!ghost || ghost.final.score !== opponentScore) return null;
    return comebackOf(tl, ghost, d.rules);
  } catch (error) {
    console.warn('comeback check failed', error);
    return null;
  }
};

api.get('/splash', async (c) => {
  try {
    const now = Date.now();
    const d = dayFor(dayIndexOf(now));
    const [username, throne, total, logRaw] = await Promise.all([
      reddit.getCurrentUsername(),
      getThrone(d),
      getTotal(d),
      redis.zRange(keys.log(d.str), 0, 0, { by: 'rank', reverse: true }),
    ]);
    const last = logRaw[0] ? parseLogEntry(logRaw[0].member) : null;
    const champion = throne
      ? { username: throne.user, score: throne.score }
      : { username: HOUSE_NAME, score: (await getHouse(d)).final.score };
    const [used, streak] = username
      ? await Promise.all([playsUsed(d, username), getStreak(username)])
      : [0, null];
    return c.json<SplashResponse>({
      type: 'splash',
      dayNumber: dayNumber(d.index),
      champion,
      total,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
      streak: liveStreak(streak, d.index),
      latest: throne && last ? { user: last.user, agoMs: Math.max(0, now - last.at) } : null,
      self: !!username && throne?.user === username,
    });
  } catch (error) {
    console.error('splash failed', error);
    return fail(c, 500, 'bad_request', 'Could not load the Golden Carrot');
  }
});

api.get('/today', async (c) => {
  try {
    const d = dayFor(dayIndexOf(Date.now()));
    // Best effort, one Redis GET unless today's cron post failed.
    await retryDailyPost();
    const [username, throne, total, threadId] = await Promise.all([
      reddit.getCurrentUsername(),
      getThrone(d),
      getTotal(d),
      getThreadId(d),
    ]);
    const [house, threadUrl, yesterday, championAvatar] = await Promise.all([
      getHouse(d),
      threadUrlFor(threadId),
      // Best effort: a missing or unreadable yesterday never fails today.
      getThrone(dayFor(d.index - 1)).catch((error: unknown) => {
        console.warn('yesterday throne read failed', error);
        return null;
      }),
      // Never blocks today: a slow or failed lookup just means no avatar.
      throne ? withTimeout(getAvatar(throne.user), AVATAR_BUDGET_MS, null) : null,
    ]);
    const [used, streak, subscribed] = username
      ? await Promise.all([
          playsUsed(d, username),
          getStreak(username),
          redis.get(keys.subscribed(username)),
        ])
      : [0, null, undefined];
    return c.json<TodayResponse>({
      type: 'today',
      day: d.str,
      dayIndex: d.index,
      twist: d.twist,
      seed: d.seed,
      rulesVer: d.rules.ver,
      champion: throne
        ? {
            username: throne.user,
            score: throne.score,
            ver: throne.ver,
            timeline: throne.timeline,
          }
        : null,
      championAvatar,
      house: throne ? null : house,
      houseScore: house.final.score,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
      username: username ?? null,
      dayNumber: dayNumber(d.index),
      total,
      streak: liveStreak(streak, d.index),
      bestStreak: streak?.best ?? 0,
      threadId,
      threadUrl,
      subreddit: context.subredditName ?? null,
      subscribed: subscribed !== undefined && subscribed !== null,
      yesterday: yesterday ? { username: yesterday.user, score: yesterday.score } : null,
    });
  } catch (error) {
    console.error('today failed', error);
    return fail(c, 500, 'bad_request', 'Could not load today');
  }
});

api.post('/run/start', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username)
    return fail(c, 401, 'unauthenticated', 'Log in to hop for the Golden Carrot');
  const d = dayFor(dayIndexOf(Date.now()));
  const body = safeJson(await c.req.text());
  const { dayIndex, nonce } =
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};

  // A tab left open across midnight: refuse before a play is spent so the client reloads today.
  if (typeof dayIndex === 'number' && dayIndex !== d.index)
    return fail(c, 409, 'stale_day', "A new day started. Here's today's board.");

  // Same nonce again (a retry after a lost response): replay that run instead of charging a play.
  const nonceKey =
    typeof nonce === 'string' && /^[a-z0-9]{8,40}$/.test(nonce) ? keys.startNonce(username, nonce) : null;
  const nonceExpiry = () => new Date(Date.now() + START_NONCE_TTL_MS);
  if (nonceKey && !(await redis.set(nonceKey, 'pending', { nx: true, expiration: nonceExpiry() }))) {
    const prior = safeJson((await redis.get(nonceKey)) ?? '');
    if (typeof prior !== 'object' || prior === null || !('type' in prior) || prior.type !== 'runStart')
      return fail(c, 409, 'conflict', 'Still starting your run. Try again in a moment.');
    const used = await playsUsed(d, username);
    return c.json<RunStartResponse>({
      ...(prior as RunStartResponse),
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
    });
  }
  const releaseNonce = async () => {
    if (nonceKey) await redis.del(nonceKey).catch((e: unknown) => console.warn('nonce release failed', e));
  };

  // Consume a play up front (PLAN §3); roll back if over the limit.
  const used = await redis.hIncrBy(keys.plays(d.str), username, 1);
  if (used === 1) await redis.expire(keys.plays(d.str), DAY_TTL_S);
  if (used > MAX_PLAYS_PER_DAY) {
    await redis.hIncrBy(keys.plays(d.str), username, -1);
    await releaseNonce();
    return fail(
      c,
      403,
      'no_plays',
      'No runs left today. Come back tomorrow.'
    );
  }

  try {
    const throne = await getThrone(d);
    const opponent = throne ? throne.timeline : await getHouse(d);
    const ver = throne ? throne.ver : 0;
    const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const startedAt = Date.now();
    await redis.hSet(keys.run(runId), {
      ...encodeRun({
        user: username,
        dayIndex: d.index,
        opponentVer: ver,
        opponentScore: opponent.final.score,
        startedAt,
      }),
      // Plain name of the ghost fought, for the share line.
      opp: throne ? throne.user : HOUSE_NAME,
    });
    await redis.expire(keys.run(runId), RUN_TTL_S);
    const response: RunStartResponse = {
      type: 'runStart',
      runId,
      opponent,
      opponentName: throne ? `u/${throne.user}` : HOUSE_NAME,
      ver,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
    };
    if (nonceKey) await redis.set(nonceKey, JSON.stringify(response), { expiration: nonceExpiry() });
    return c.json<RunStartResponse>(response);
  } catch (error) {
    console.error('run/start failed', error);
    await redis.hIncrBy(keys.plays(d.str), username, -1);
    await releaseNonce();
    return fail(c, 500, 'bad_request', 'Could not start the run');
  }
});

/** Optimistic CAS on the throne hash: watch → read → decide → multi/exec, retried on conflict. */
const contestThrone = async (
  d: Day,
  user: string,
  tl: Timeline,
  house: Timeline
): Promise<TakeResult> => {
  const key = keys.throne(d.str);
  const ko = tl.final.reason === 'KO';
  for (let attempt = 0; attempt < CAS_RETRIES; attempt++) {
    const txn = await redis.watch(key);
    let cur: Throne | null;
    try {
      cur = await getThrone(d);
    } catch (error) {
      await txn.unwatch();
      throw error;
    }
    const curChamp: Champion = cur
      ? { username: cur.user, score: cur.score, ver: cur.ver }
      : houseChampion(house);
    if (decideThrone(tl.final.score, ko, curChamp.score) === 'hold') {
      await txn.unwatch();
      return { took: false, champion: curChamp };
    }
    const at = Date.now();
    const next: Throne = {
      user,
      score: tl.final.score,
      ver: curChamp.ver + 1,
      timeline: tl,
      at,
    };
    const entry: LogEntry = {
      user,
      prev: curChamp.username,
      score: next.score,
      ver: next.ver,
      at,
    };
    let committed = false;
    try {
      await txn.multi();
      await txn.hSet(key, encodeThrone(next));
      await txn.expire(key, DAY_TTL_S);
      await txn.zAdd(keys.log(d.str), {
        member: JSON.stringify(entry),
        score: at,
      });
      await txn.zRemRangeByRank(keys.log(d.str), 0, -(LOG_KEEP + 1));
      await txn.expire(keys.log(d.str), DAY_TTL_S);
      // exec() conflict signalling is undocumented: treat null, a throw, or an empty reply (the SDK
      // maps an aborted EXEC's missing results to []) as a lost race. A commit returns 5 results.
      const res: unknown = await txn.exec();
      committed = Array.isArray(res) && res.length > 0;
    } catch (error) {
      console.warn(`throne CAS attempt ${attempt + 1} failed`, error);
    }
    if (committed)
      return {
        took: true,
        champion: { username: user, score: next.score, ver: next.ver },
        prev: curChamp,
      };
  }
  // Persistent contention: report whoever holds it now; the score is still on the leaderboard.
  const cur = await getThrone(d);
  return {
    took: false,
    champion: cur
      ? { username: cur.user, score: cur.score, ver: cur.ver }
      : houseChampion(house),
  };
};

api.post('/run/submit', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username)
    return fail(c, 401, 'unauthenticated', 'Log in to hop for the Golden Carrot');

  const raw = await c.req.text();
  if (raw.length > MAX_BODY_BYTES)
    return fail(c, 400, 'bad_request', 'Body too large');
  const body = safeJson(raw);
  if (typeof body !== 'object' || body === null)
    return fail(c, 400, 'bad_request', 'Invalid JSON');
  const { runId, timeline } = body as Record<string, unknown>;
  if (typeof runId !== 'string' || !/^[a-z0-9]{6,32}$/.test(runId))
    return fail(c, 400, 'bad_request', 'Bad runId');

  const runHash = await redis.hGetAll(keys.run(runId));
  const run = parseRun(runHash);
  if (!run || run.user !== username)
    return fail(c, 404, 'not_found', 'Run not found');
  // Already fully recorded: replay the stored result so a client retry sees the real outcome.
  const done = parseDoneResponse(runHash.done);
  if (done) return c.json<SubmitResponse>(done);
  // `submitted` without `done` = another request is recording it right now (a failed one clears it).
  if (run.submitted) return fail(c, 409, 'conflict', 'Run already submitted');
  const now = Date.now();
  if (now - run.startedAt > MAX_RUN_AGE_MS)
    return fail(c, 409, 'invalid_run', 'Run expired');

  // A run that crosses UTC midnight counts for the day it started on (PLAN §7).
  const d = dayFor(run.dayIndex);
  const check = checkSubmission(timeline, d.rules, run.startedAt, now);
  if (!check.ok) {
    console.warn(`rejected run ${runId} by ${username}: ${check.error}`);
    return fail(c, 400, 'invalid_run', `Rejected: ${check.error}`);
  }
  // Atomic single-use guard; cleared again if recording fails so the client can retry.
  if ((await redis.hSetNX(keys.run(runId), 'submitted', String(now))) !== 1) {
    return fail(c, 409, 'conflict', 'Run already submitted');
  }

  const tl = check.timeline;
  const score = tl.final.score;
  try {
    const lbKey = keys.lb(d.str);
    const best = await redis.zScore(lbKey, username);
    if (best === undefined || score > best) {
      await redis.zAdd(lbKey, { member: username, score });
      await redis.expire(lbKey, DAY_TTL_S);
    }
    // A retry after a failed attempt reuses the remembered CAS outcome instead of re-contesting.
    let take = parseTakeResult(runHash.take);
    // Before the contest: taking the throne replaces the ghost this run fought.
    const comeback = take ? null : await comebackFor(d, tl, run.opponentVer, run.opponentScore);
    if (!take) {
      take = await contestThrone(d, username, tl, await getHouse(d));
      await redis.hSet(keys.run(runId), { take: JSON.stringify(take) });
    }
    const { took, champion, prev } = take;
    const ko = tl.final.reason === 'KO';
    const result = took ? 'took_throne' : ko ? 'lost' : 'defended';
    const maxChain = tl.events.reduce((m, e) => Math.max(m, e.chain), 0);
    // Side goal for the share line: only what the timeline proves (4-chain, two 3+ chains, 600 pts).
    // The other goals are client-measured, so they get their ✓ on the result card only.
    const goalMet = goalMetByTimeline(dailyGoal(d.index), tl) === true;
    // Community extras never fail a recorded siege.
    let streak: Streak | null = null;
    // The day's siege count after this run: the value incrBy returned (remembered on the run for a retry).
    let siegeNumber: number | undefined = Number(runHash.siege) || undefined;
    try {
      // Remembered on the run so "Post to comments" can only post what the server recorded.
      await redis.hSet(keys.run(runId), {
        score: String(score),
        maxChain: String(maxChain),
        endT: String(tl.final.endT),
        result,
        goal: goalMet ? '1' : '0',
        ...(comeback ? { comeback } : {}),
      });
      const totalKey = keys.total(d.str);
      if ((await redis.hSetNX(keys.run(runId), 'counted', '1')) === 1) {
        siegeNumber = await redis.incrBy(totalKey, 1);
        if (siegeNumber === 1) await redis.expire(totalKey, DAY_TTL_S);
        await redis.hSet(keys.run(runId), { siege: String(siegeNumber) });
      }
      streak = nextStreak(await getStreak(username), d.index);
      await redis.hSet(keys.streak(username), encodeStreak(streak));
    } catch (error) {
      console.warn('submit extras failed', error);
    }
    const [idx, card, used] = await Promise.all([
      redis.zRank(lbKey, username),
      redis.zCard(lbKey),
      playsUsed(dayFor(dayIndexOf(now)), username),
    ]);
    const response: SubmitResponse = {
      type: 'submit',
      result,
      beatOpponent: !ko && score > run.opponentScore,
      yourScore: score,
      throneScore: champion.score,
      rank: rankFrom(idx, card),
      champion,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
      streak: liveStreak(streak, dayIndexOf(now)),
      bestStreak: streak?.best ?? 0,
      playersToday: card,
      ...(siegeNumber ? { siegeNumber } : {}),
      ...(took && prev ? { prev } : {}),
    };
    await redis.hSet(keys.run(runId), { done: JSON.stringify(response) });
    // The result is recorded; flair + dethrone / milestone replies come after, at most once each,
    // best effort and capped in time so a slow Reddit write never holds or changes the response.
    const social: Promise<void>[] = [];
    if (took) {
      social.push(
        (async () => {
          if ((await redis.hSetNX(keys.run(runId), 'crowned', '1')) !== 1) return;
          // The flair is today's only: a late run on yesterday's board leaves it alone.
          if (d.index === dayIndexOf(Date.now())) await syncFlair();
          if (prev)
            await announceDethrone(
              d,
              dethroneText({ user: username, prev: prev.username, score, dayIndex: d.index }, true)
            );
        })().catch((error: unknown) => console.warn('crown extras failed', error))
      );
    }
    const milestone = siegeNumber === undefined ? null : milestoneReached(siegeNumber);
    if (milestone !== null)
      social.push(
        announceMilestone(
          d,
          milestone,
          milestoneText({ user: username, count: milestone, holder: champion.username, score: champion.score }, true)
        )
      );
    if (social.length > 0)
      await Promise.race([Promise.all(social), new Promise((resolve) => setTimeout(resolve, SOCIAL_BUDGET_MS))]);
    return c.json<SubmitResponse>(response);
  } catch (error) {
    console.error('run/submit failed', error);
    await redis
      .hDel(keys.run(runId), ['submitted'])
      .catch((e: unknown) => console.warn('submit unlock failed', e));
    return fail(c, 500, 'bad_request', 'Could not record the run');
  }
});

/** Hall of Hoppers, newest first. Backfills the newest finished day if the day-close job missed it.
 * Best effort: a hall failure never fails the log. */
const getHall = async (now: number) => {
  try {
    let h = await redis.hGetAll(keys.hall);
    const last = finalDayIndex(now);
    if (!hallHas(h, last) && (await recordHall(last))) h = await redis.hGetAll(keys.hall);
    return hallFromHash(h);
  } catch (error) {
    console.warn('hall read failed', error);
    return [];
  }
};

api.get('/log', async (c) => {
  try {
    const now = Date.now();
    const d = dayFor(dayIndexOf(now));
    const [logRaw, lbRaw, hall] = await Promise.all([
      redis.zRange(keys.log(d.str), 0, 19, { by: 'rank', reverse: true }),
      redis.zRange(keys.lb(d.str), 0, 9, { by: 'rank', reverse: true }),
      getHall(now),
    ]);
    const log = logRaw
      .map((m) => parseLogEntry(m.member))
      .filter((e): e is LogEntry => e !== null);
    const leaderboard: LeaderboardEntry[] = lbRaw.map((m) => ({
      username: m.member,
      score: m.score,
    }));
    const avatars = await avatarsFor([...log.slice(0, 5).map((e) => e.user), ...hall.filter((e) => !e.house).map((e) => e.user)]);
    return c.json<LogResponse>({ type: 'log', day: d.str, log, leaderboard, hall, avatars });
  } catch (error) {
    console.error('log failed', error);
    return fail(c, 500, 'bad_request', 'Could not load the log');
  }
});

// "Post to comments": explicit button click only. Posts as the user, as a reply to the one
// stickied app comment, with the server-recorded result of one of the user's own runs. Once per run.
api.post('/share', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'unauthenticated', 'Log in to share');
  const body = safeJson(await c.req.text());
  const runId =
    typeof body === 'object' && body !== null && 'runId' in body
      ? body.runId
      : undefined;
  if (typeof runId !== 'string' || !/^[a-z0-9]{6,32}$/.test(runId))
    return fail(c, 400, 'bad_request', 'Bad runId');

  const h = await redis.hGetAll(keys.run(runId));
  const run = parseRun(h);
  if (!run || run.user !== username)
    return fail(c, 404, 'not_found', 'Run not found');
  const score = Number(h.score);
  if (!run.submitted || !isSubmitResult(h.result) || !Number.isInteger(score))
    return fail(c, 409, 'conflict', 'Finish the run first');
  if ((await redis.hSetNX(keys.run(runId), 'shared', '1')) !== 1)
    return fail(c, 409, 'conflict', 'Already shared');

  try {
    const threadId = await ensureThread(dayFor(run.dayIndex));
    if (!isT1(threadId)) throw new Error('no siege log thread');
    const endT = Number(h.endT);
    // Read-only: the streak as it stands now (any recorded run counts for its UTC day).
    const streak = liveStreak(await getStreak(username), dayIndexOf(Date.now()));
    const take = parseTakeResult(h.take);
    const opponent = shareRival(h.result, { name: h.opp || HOUSE_NAME, score: run.opponentScore }, take?.took ? take.prev : undefined);
    const input = {
      dayIndex: run.dayIndex,
      score,
      result: h.result,
      opponent,
      endT: Number.isFinite(endT) ? endT : 0,
      goalMet: h.goal === '1',
      streak,
      comeback: isComeback(h.comeback) ? h.comeback : null,
      self: opponent.name === username,
    };
    // The comment body is escaped for Reddit markdown; the response keeps the plain text for the UI.
    const text = shareText(input);
    await reddit.submitComment({ id: threadId, text: shareText(input, true), runAs: 'USER' });
    return c.json<ShareResponse>({ type: 'share', text });
  } catch (error) {
    console.error('share failed', error);
    await redis.hDel(keys.run(runId), ['shared']);
    return fail(c, 500, 'unavailable', 'Could not post to Garden Gossip');
  }
});

// "Join r/sub": explicit button click only; never combined with another action.
api.post('/subscribe', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'unauthenticated', 'Log in to join');
  try {
    await reddit.subscribeToCurrentSubreddit();
    await redis.set(keys.subscribed(username), '1');
    return c.json<SubscribeResponse>({ type: 'subscribe' });
  } catch (error) {
    console.error('subscribe failed', error);
    return fail(c, 500, 'unavailable', 'Could not join right now');
  }
});
