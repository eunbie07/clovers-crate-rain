import { Hono, type Context } from 'hono';
import { redis, reddit } from '@devvit/web/server';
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
  type SubmitResponse,
  type TodayResponse,
} from '../../shared/api';
import {
  MAX_RUN_AGE_MS,
  checkSubmission,
  dayIndexOf,
  dayString,
  decideThrone,
  encodeRun,
  encodeThrone,
  keys,
  parseLogEntry,
  parseRun,
  parseThrone,
  playsLeftFrom,
  rankFrom,
  safeJson,
  seedForDay,
  type Throne,
} from '../core/throne';

/** Day keys outlive the day so late submissions and the log still resolve. */
const DAY_TTL_S = 7 * 86_400;
const RUN_TTL_S = 86_400;
const MAX_BODY_BYTES = 64 * 1024;
const LOG_KEEP = 50;
const CAS_RETRIES = 3;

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

/** House ghost: deterministic, so a concurrent double-generate is harmless (set NX keeps the first). */
const getHouse = async (d: Day): Promise<Timeline> => {
  const raw = await redis.get(keys.house(d.str));
  if (raw) {
    const v = validateTimeline(safeJson(raw), d.rules);
    if (v.ok) return v.timeline;
  }
  const tl = generateHouseTimeline(d.rules, d.seed);
  await redis.set(keys.house(d.str), JSON.stringify(tl), { nx: true });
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

api.get('/today', async (c) => {
  try {
    const d = dayFor(dayIndexOf(Date.now()));
    const [username, throne] = await Promise.all([
      reddit.getCurrentUsername(),
      getThrone(d),
    ]);
    const house = throne ? null : await getHouse(d);
    const used = username ? await playsUsed(d, username) : 0;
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
      house,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
      username: username ?? null,
    });
  } catch (error) {
    console.error('today failed', error);
    return fail(c, 500, 'bad_request', 'Could not load today');
  }
});

api.post('/run/start', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username)
    return fail(c, 401, 'unauthenticated', 'Log in to siege the throne');
  const d = dayFor(dayIndexOf(Date.now()));

  // Consume a play up front (PLAN §3); roll back if over the limit.
  const used = await redis.hIncrBy(keys.plays(d.str), username, 1);
  if (used === 1) await redis.expire(keys.plays(d.str), DAY_TTL_S);
  if (used > MAX_PLAYS_PER_DAY) {
    await redis.hIncrBy(keys.plays(d.str), username, -1);
    return fail(
      c,
      403,
      'no_plays',
      'No sieges left today — come back tomorrow'
    );
  }

  try {
    const throne = await getThrone(d);
    const opponent = throne ? throne.timeline : await getHouse(d);
    const ver = throne ? throne.ver : 0;
    const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const startedAt = Date.now();
    await redis.hSet(
      keys.run(runId),
      encodeRun({
        user: username,
        dayIndex: d.index,
        opponentVer: ver,
        opponentScore: opponent.final.score,
        startedAt,
      })
    );
    await redis.expire(keys.run(runId), RUN_TTL_S);
    return c.json<RunStartResponse>({
      type: 'runStart',
      runId,
      opponent,
      opponentName: throne ? `u/${throne.user}` : HOUSE_NAME,
      ver,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
    });
  } catch (error) {
    console.error('run/start failed', error);
    await redis.hIncrBy(keys.plays(d.str), username, -1);
    return fail(c, 500, 'bad_request', 'Could not start the siege');
  }
});

type TakeResult = { took: boolean; champion: Champion };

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
    return fail(c, 401, 'unauthenticated', 'Log in to siege the throne');

  const raw = await c.req.text();
  if (raw.length > MAX_BODY_BYTES)
    return fail(c, 400, 'bad_request', 'Body too large');
  const body = safeJson(raw);
  if (typeof body !== 'object' || body === null)
    return fail(c, 400, 'bad_request', 'Invalid JSON');
  const { runId, timeline } = body as Record<string, unknown>;
  if (typeof runId !== 'string' || !/^[a-z0-9]{6,32}$/.test(runId))
    return fail(c, 400, 'bad_request', 'Bad runId');

  const run = parseRun(await redis.hGetAll(keys.run(runId)));
  if (!run || run.user !== username)
    return fail(c, 404, 'not_found', 'Run not found');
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
  // Atomic single-use guard.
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
    const house = await getHouse(d);
    const { took, champion } = await contestThrone(d, username, tl, house);
    const [idx, card, used] = await Promise.all([
      redis.zRank(lbKey, username),
      redis.zCard(lbKey),
      playsUsed(dayFor(dayIndexOf(now)), username),
    ]);
    const ko = tl.final.reason === 'KO';
    return c.json<SubmitResponse>({
      type: 'submit',
      result: took ? 'took_throne' : ko ? 'lost' : 'defended',
      beatOpponent: !ko && score > run.opponentScore,
      yourScore: score,
      throneScore: champion.score,
      rank: rankFrom(idx, card),
      champion,
      playsLeft: playsLeftFrom(used, MAX_PLAYS_PER_DAY),
    });
  } catch (error) {
    console.error('run/submit failed', error);
    return fail(c, 500, 'bad_request', 'Could not record the siege');
  }
});

api.get('/log', async (c) => {
  try {
    const d = dayFor(dayIndexOf(Date.now()));
    const [logRaw, lbRaw] = await Promise.all([
      redis.zRange(keys.log(d.str), 0, 19, { by: 'rank', reverse: true }),
      redis.zRange(keys.lb(d.str), 0, 9, { by: 'rank', reverse: true }),
    ]);
    const log = logRaw
      .map((m) => parseLogEntry(m.member))
      .filter((e): e is LogEntry => e !== null);
    const leaderboard: LeaderboardEntry[] = lbRaw.map((m) => ({
      username: m.member,
      score: m.score,
    }));
    return c.json<LogResponse>({ type: 'log', day: d.str, log, leaderboard });
  } catch (error) {
    console.error('log failed', error);
    return fail(c, 500, 'bad_request', 'Could not load the log');
  }
});
