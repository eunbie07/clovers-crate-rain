import { context, redis, reddit } from '@devvit/web/server';
import type { T1, T3 } from '@devvit/web/shared';
import { R3_START_DAY_INDEX, twistForDay } from '../../shared/engine/rules';
import type { Timeline } from '../../shared/engine/timeline';
import { getTimeline } from '../../shared/engine/game';
import { PERSONAS, botAct, createBot } from '../../rabbit/bot';
import { TICK_MS, createRun, step } from '../../rabbit/run';
import { generateHouseTimeline } from '../../shared/gen/bot';
import { CREATOR, HOUSE_NAME } from '../../shared/api';
import { DISPLAY_DAY_ONE_INDEX, dethroneText, milestoneReached, milestoneText } from '../../shared/social';
import { setChampionFlair } from './flair';
import { DEV_SUBREDDIT, createPost } from './post';
import { checkSubmission, claimMilestone, dayIndexOf, dayString, keys, seedForDay } from './throne';
import { hallEntryFor, hallFromHash, writeHallEntry } from './hall';
import { safeAvatarUrl } from './avatar';

/** Only our private test sub. Never runs on a real community. */
const SELFTEST_SUB = DEV_SUBREDDIT;
const K = { str: 'selftest:str', throne: 'selftest:throne', hall: 'selftest:hall', milestones: 'selftest:milestones' };

type Summary = { passed: number; failed: number };

const describe = (error: unknown): string => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

/**
 * Server-side smoke test of the Reddit-side behaviour (Reddit blocks automated browsers).
 * Logs one `[SELFTEST]` JSON line per check and a final summary. Touches only `selftest:*` keys,
 * its own throwaway post, and the app owner's flair (restored afterwards). Never touches `day:*`.
 */
export const runSelfTest = async (reason: string): Promise<Summary | null> => {
  if (context.subredditName !== SELFTEST_SUB) {
    console.log(`[SELFTEST] skipped (${reason}) on r/${context.subredditName}`);
    return null;
  }
  const summary: Summary = { passed: 0, failed: 0 };
  const check = async (name: string, fn: () => Promise<{ ok: boolean; detail: unknown }>): Promise<void> => {
    let ok = false;
    let detail: unknown;
    const t0 = Date.now();
    try {
      ({ ok, detail } = await fn());
    } catch (error) {
      detail = { error: describe(error) };
    }
    if (ok) summary.passed++;
    else summary.failed++;
    console.log(`[SELFTEST] ${JSON.stringify({ check: name, ok, ms: Date.now() - t0, detail })}`);
  };

  let postId: T3 | undefined;
  let commentId: string | undefined;

  await check('context', async () => {
    const app = await reddit.getAppUser();
    return {
      ok: !!context.subredditName && !!app?.username,
      detail: {
        reason,
        subredditName: context.subredditName,
        appName: context.appName,
        appSlug: context.appSlug,
        appVersion: context.appVersion,
        appUser: app?.username ?? null,
      },
    };
  });

  await check('redis:basic', async () => {
    await redis.set(K.str, 'x1');
    const got = await redis.get(K.str);
    await redis.del(K.str);
    const after = await redis.get(K.str);
    return { ok: got === 'x1' && after === undefined, detail: { got, after: after ?? 'undefined' } };
  });

  await check('redis:cas-commit', async () => {
    await redis.hSet(K.throne, { score: '1' });
    const txn = await redis.watch(K.throne);
    await txn.multi();
    await txn.hSet(K.throne, { score: '2' });
    await txn.expire(K.throne, 600);
    const raw: unknown = await txn.exec();
    const score = await redis.hGet(K.throne, 'score');
    return { ok: score === '2', detail: { execRaw: raw, scoreAfter: score } };
  });

  await check('redis:cas-conflict', async () => {
    await redis.hSet(K.throne, { score: '10' });
    const txn = await redis.watch(K.throne);
    // Modify the watched key outside the transaction: EXEC must abort.
    await redis.hSet(K.throne, { score: '11' });
    let raw: unknown;
    let thrown: string | null = null;
    try {
      await txn.multi();
      await txn.hSet(K.throne, { score: '12' });
      raw = await txn.exec();
    } catch (error) {
      thrown = describe(error);
    }
    const score = await redis.hGet(K.throne, 'score');
    // Conflict detected = our write (12) did not land. contestThrone treats null/[]/throw as lost.
    const signalledLost = thrown !== null || raw === null || (Array.isArray(raw) && raw.length === 0);
    return {
      ok: score === '11' && signalledLost,
      detail: { execRaw: raw === undefined ? 'undefined' : raw, thrown, scoreAfter: score, signalledLost },
    };
  });

  await check('post+siegeLog', async () => {
    const post = await createPost();
    postId = post.id;
    const threadId = await redis.get(keys.postThread(post.id));
    commentId = threadId ?? undefined;
    const fetched = await reddit.getPostById(post.id);
    if (!threadId) return { ok: false, detail: { postId, title: fetched.title, threadId: null } };
    const c = await reddit.getCommentById(threadId as T1);
    const detail = {
      postId,
      title: fetched.title,
      commentId: c.id,
      author: c.authorName,
      distinguishedBy: c.distinguishedBy ?? null,
      stickied: c.stickied,
      isStickied: c.isStickied(),
      parentIsPost: c.parentId === post.id,
    };
    return { ok: c.isStickied() && !!c.distinguishedBy && c.parentId === post.id, detail };
  });

  const index = dayIndexOf(Date.now());
  const rules = twistForDay(index).rules;
  let house: Timeline | undefined;

  await check('today:house', async () => {
    const t0 = performance.now();
    house = generateHouseTimeline(rules, seedForDay(index));
    const genMs = Math.round(performance.now() - t0);
    // Same shape /api/today sends while the house holds the throne (no redis writes to day:*).
    const payload = JSON.stringify({ type: 'today', day: dayString(index), dayIndex: index, house });
    return {
      ok: house.final.score > 0,
      detail: { day: dayString(index), genMs, payloadBytes: payload.length, events: house.events.length, score: house.final.score },
    };
  });

  await check('submit:validation', async () => {
    if (!house) throw new Error('no house timeline');
    const now = Date.now();
    const startedAt = now - 50_000;
    const good = checkSubmission(house, rules, startedAt, now);
    const last = house.events.at(-1);
    const tampered: Timeline = {
      ...house,
      events: house.events.map((e) => (e === last ? { ...e, scoreAfter: e.scoreAfter + 1_000_000 } : e)),
      final: { ...house.final, score: house.final.score + 1_000_000 },
    };
    const bad = checkSubmission(tampered, rules, startedAt, now);
    return {
      ok: good.ok && !bad.ok,
      detail: { good: good.ok ? 'ok' : good.error, tampered: bad.ok ? 'ACCEPTED' : bad.error },
    };
  });

  // A full rabbit-game run (bot vs the house ghost, as tools/rabbit-sim.ts) must pass the same
  // validation as /api/submit, on today's rules and on the first r3 day.
  await check('garden:run', async () => {
    const persona = PERSONAS['average'];
    if (!persona) throw new Error('no bot persona');
    const verdicts: Record<string, unknown> = {};
    let ok = true;
    for (const day of new Set([index, R3_START_DAY_INDEX])) {
      const dayRules = twistForDay(day).rules;
      const seed = seedForDay(day);
      const run = createRun(dayRules, seed, { opponent: generateHouseTimeline(dayRules, seed) });
      const bot = createBot(persona, seed);
      while (!run.game.over) {
        botAct(bot, run);
        step(run, run.t + TICK_MS);
      }
      const tl = getTimeline(run.game);
      const now = Date.now();
      const verdict = checkSubmission(JSON.parse(JSON.stringify(tl)), dayRules, now - tl.final.endT - 1_000, now);
      ok = ok && verdict.ok;
      verdicts[`${dayRules.ver}@${day}`] = verdict.ok
        ? { score: tl.final.score, endT: tl.final.endT, reason: tl.final.reason }
        : verdict.error;
    }
    return { ok, detail: verdicts };
  });

  await check('hall:write-read', async () => {
    if (!house) throw new Error('no house timeline');
    await redis.del(K.hall);
    const king = hallEntryFor(index + 2, { user: 'Alice', score: 1412, timeline: house }, null, 0);
    const garran = hallEntryFor(index + 1, null, house, 3);
    if (!king || !garran) throw new Error('no hall entry');
    const first = await writeHallEntry(redis, K.hall, king);
    const again = await writeHallEntry(redis, K.hall, { ...king, user: 'Mallory', score: 9999 });
    await writeHallEntry(redis, K.hall, garran);
    const read = hallFromHash(await redis.hGetAll(K.hall));
    await redis.del(K.hall);
    const gone = Object.keys(await redis.hGetAll(K.hall)).length;
    return {
      ok:
        first && !again && read.length === 2 && read[0]?.user === 'Alice' && read[0].score === 1412 &&
        read[1]?.house === true && gone === 0,
      detail: { first, again, read: read.map((e) => `${e.day} ${e.user} ${e.score} c${e.bestChain}`), gone },
    };
  });

  await check('dethrone:text', async () => {
    const text = dethroneText({ user: 'Alice', prev: HOUSE_NAME, score: 1412, dayIndex: DISPLAY_DAY_ONE_INDEX + 1 });
    const want = "Alice took the Golden Carrot from Bramble the fox with 1,412 on Day 2. Who's next?";
    return { ok: text === want && !text.includes('u/'), detail: { text } };
  });

  // The submit path's once-only guard (claimMilestone) against real Redis: two racing claims and a
  // late retry for the same milestone; exactly the first wins. Throwaway key, 10 min TTL.
  await check('milestone:once', async () => {
    await redis.del(K.milestones);
    const n = milestoneReached(25);
    if (n === null) throw new Error('25 is not a milestone');
    const [a, b] = await Promise.all([
      claimMilestone(redis, K.milestones, n, 600),
      claimMilestone(redis, K.milestones, n, 600),
    ]);
    const again = await claimMilestone(redis, K.milestones, n, 600);
    const other = await claimMilestone(redis, K.milestones, 50, 600);
    const fields = Object.keys(await redis.hGetAll(K.milestones)).sort();
    await redis.del(K.milestones);
    const text = milestoneText({ user: 'Alice', count: n, holder: HOUSE_NAME, score: 1063 });
    return {
      ok: Number(a) + Number(b) === 1 && !again && other && fields.join(',') === '25,50' && !text.includes('u/'),
      detail: { racing: [a, b], again, other, fields, text },
    };
  });

  await check('flair', async () => {
    const sub = context.subredditName;
    const user = await reddit.getUserByUsername(CREATOR);
    if (!user) throw new Error(`user ${CREATOR} not found`);
    const before = await user.getUserFlairBySubreddit(sub);
    await setChampionFlair(reddit, sub, CREATOR);
    const during = await user.getUserFlairBySubreddit(sub);
    // Restore whatever was there (it may be the real champion flair from a playtest).
    if (before?.flairText) {
      await reddit.setUserFlair({ subredditName: sub, username: CREATOR, text: before.flairText });
    } else {
      await reddit.removeUserFlair(sub, CREATOR);
    }
    const after = await user.getUserFlairBySubreddit(sub);
    return {
      ok: !!during?.flairText?.includes('Top Hopper'),
      detail: { before: before?.flairText ?? null, during: during?.flairText ?? null, after: after?.flairText ?? null },
    };
  });

  // The webview shows these URLs in <img>; log the host so the CSP / host filter can be confirmed.
  await check('snoovatar', async () => {
    const tried: Record<string, unknown> = {};
    for (const name of [CREATOR, 'spez']) {
      const raw = await reddit.getSnoovatarUrl(name);
      const safe = safeAvatarUrl(raw);
      tried[name] = { raw: raw ?? null, host: safe ? new URL(safe).hostname : null };
      if (safe) return { ok: true, detail: tried };
    }
    // Informational: getSnoovatarUrl returned no URL on Reddit (v0.0.19), so avatars stay hidden. Not a failure.
    return { ok: true, detail: { ...tried, note: 'no snoovatar url; avatars hidden' } };
  });

  await check('cleanup', async () => {
    const done: string[] = [];
    if (commentId) {
      await (await reddit.getCommentById(commentId as T1)).delete();
      done.push('comment');
    }
    if (postId) {
      await (await reddit.getPostById(postId)).delete();
      await redis.del(keys.postThread(postId));
      done.push('post');
    }
    await redis.del(K.str, K.throne, K.hall, K.milestones);
    done.push('redis');
    return { ok: true, detail: { done } };
  });

  console.log(`[SELFTEST] SUMMARY ${JSON.stringify(summary)}`);
  return summary;
};
