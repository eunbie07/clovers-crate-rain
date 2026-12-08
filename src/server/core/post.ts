import { context, redis, reddit } from '@devvit/web/server';
import { isT1, type T3 } from '@devvit/web/shared';
import { twistForDay } from '../../shared/engine/rules';
import { validateTimeline } from '../../shared/engine/timeline';
import { HOUSE_NAME } from '../../shared/api';
import { TWIST_INFO } from '../../shared/twists';
import { dailyTitle, finaleText, recapText, siegeLogText, type DaySummary } from '../../shared/social';
import { dayIndexOf, dayString, keys, parseThrone, safeJson } from './throne';
import { hallEntryFor, writeHallEntry } from './hall';
import { setChampionFlair, syncChampionFlair } from './flair';

const THREAD_TTL_S = 30 * 86_400;

/**
 * Posts the app's "Garden Gossip" prompt comment on a game post and stickies it. Players' score
 * replies go under this one comment (Devvit score-comment guidance). Best effort: returns null
 * on failure so post creation and the game never depend on it.
 */
export const createSiegeLog = async (
  postId: T3,
  dayIndex: number | null,
  text: string = siegeLogText(dayIndex)
): Promise<string | null> => {
  try {
    const comment = await reddit.submitComment({
      id: postId,
      text,
      runAs: 'APP',
    });
    try {
      await comment.distinguish(true);
    } catch (error) {
      console.warn('siege log sticky failed', error);
    }
    await redis.set(keys.postThread(postId), comment.id);
    await redis.expire(keys.postThread(postId), THREAD_TTL_S);
    if (dayIndex !== null) {
      const d = dayString(dayIndex);
      await redis.set(keys.dayThread(d), comment.id);
      await redis.expire(keys.dayThread(d), THREAD_TTL_S);
    }
    return comment.id;
  } catch (error) {
    console.error('siege log creation failed', error);
    return null;
  }
};

/**
 * State of a day: champion, siege count and top 3. Null when nobody played (nothing worth
 * announcing) or the house ghost was never generated.
 */
export const readDaySummary = async (dayIndex: number): Promise<DaySummary | null> => {
  const d = dayString(dayIndex);
  const { rules } = twistForDay(dayIndex);
  const [throneRaw, totalRaw, topRaw] = await Promise.all([
    redis.hGetAll(keys.throne(d)),
    redis.get(keys.total(d)),
    redis.zRange(keys.lb(d), 0, 2, { by: 'rank', reverse: true }),
  ]);
  const sieges = Number(totalRaw ?? 0) || 0;
  if (sieges === 0) return null;
  const top = topRaw.map((m) => m.member);
  const throne = parseThrone(throneRaw, rules);
  if (throne) return { champion: throne.user, score: throne.score, sieges, top };
  const houseRaw = await redis.get(keys.house(d));
  const house = houseRaw ? validateTimeline(safeJson(houseRaw), rules) : null;
  if (!house?.ok) return null;
  return { champion: HOUSE_NAME, score: house.timeline.final.score, sieges, top };
};

/**
 * Hall of Hoppers: writes the finished day's final champion once, permanently (HSETNX, no TTL).
 * The house rival's days are kept (`house: true`) when somebody played; a day nobody played,
 * or whose keys have expired, writes nothing. Returns whether an entry was written now.
 */
export const recordHall = async (dayIndex: number): Promise<boolean> => {
  const d = dayString(dayIndex);
  const { rules } = twistForDay(dayIndex);
  const [throneRaw, totalRaw, houseRaw] = await Promise.all([
    redis.hGetAll(keys.throne(d)),
    redis.get(keys.total(d)),
    redis.get(keys.house(d)),
  ]);
  const house = houseRaw ? validateTimeline(safeJson(houseRaw), rules) : null;
  const entry = hallEntryFor(
    dayIndex,
    parseThrone(throneRaw, rules),
    house?.ok ? house.timeline : null,
    Number(totalRaw ?? 0) || 0
  );
  return entry ? writeHallEntry(redis, keys.hall, entry) : false;
};

/** Evergreen post (always plays the current UTC day). */
export const createPost = async () => {
  const post = await reddit.submitCustomPost({
    title: "Clover's Crate Rain: a daily garden climb",
  });
  await createSiegeLog(post.id, null);
  return post;
};

const DAILY_POST_TTL_MS = 7 * 86_400_000;

/**
 * Daily post: the title names today's twist; the sticky Garden Gossip opens with a twist discussion
 * prompt and where yesterday's throne stands (not final until the day-close at 02:05 UTC). Once per
 * day: the day's post key is claimed with SET NX, so the cron and the mod menu never both post.
 * `created: false` returns the existing post id (null while another request is still creating it).
 */
export const createDailyPost = async (): Promise<{ created: boolean; id: string | null }> => {
  const index = dayIndexOf(Date.now());
  const key = keys.dailyPost(dayString(index));
  const expiry = () => new Date(Date.now() + DAILY_POST_TTL_MS);
  if (!(await redis.set(key, 'pending', { nx: true, expiration: expiry() }))) {
    const id = await redis.get(key);
    return { created: false, id: id && id !== 'pending' ? id : null };
  }
  const twist = TWIST_INFO[twistForDay(index).id];
  let yesterday: DaySummary | null = null;
  try {
    yesterday = await readDaySummary(index - 1);
  } catch (error) {
    console.warn('recap read failed', error);
  }
  let post: Awaited<ReturnType<typeof reddit.submitCustomPost>>;
  try {
    post = await reddit.submitCustomPost({ title: dailyTitle(index, twist.name) });
  } catch (error) {
    await redis.del(key);
    throw error;
  }
  await redis.set(key, post.id, { expiration: expiry() });
  await createSiegeLog(
    post.id,
    index,
    siegeLogText(index, { twist, recap: yesterday ? recapText(yesterday) : null })
  );
  return { created: true, id: post.id };
};

/** Set when the 00:05 cron failed to post today; the next /today requests retry (see retryDailyPost). */
const dailyRetryKey = (d: string) => `${keys.dailyPost(d)}:retry`;
const DAILY_RETRY_EVERY_MS = 10 * 60_000;

/** The cron's daily post: a failure is remembered so requests later in the day can retry it. */
export const createDailyPostFromCron = async (): Promise<Awaited<ReturnType<typeof createDailyPost>>> => {
  try {
    return await createDailyPost();
  } catch (error) {
    await redis
      .set(dailyRetryKey(dayString(dayIndexOf(Date.now()))), '1', { expiration: new Date(Date.now() + 86_400_000) })
      .catch((e: unknown) => console.warn('daily post retry flag failed', e));
    throw error;
  }
};

/**
 * Retries today's daily post after the cron failed: at most one attempt per 10 minutes across all
 * requests, and only while the cron's failure flag is set (one Redis GET otherwise). A submit that
 * reported failure may still have created the post, so a recent app post with today's title is
 * adopted instead of posting twice; when that check cannot run, nothing is posted. Never throws.
 */
export const retryDailyPost = async (): Promise<void> => {
  try {
    const index = dayIndexOf(Date.now());
    const d = dayString(index);
    const flag = dailyRetryKey(d);
    if (!(await redis.get(flag))) return;
    if (!(await redis.set(`${flag}:lock`, '1', { nx: true, expiration: new Date(Date.now() + DAILY_RETRY_EVERY_MS) })))
      return;
    const subredditName = context.subredditName;
    const app = await reddit.getAppUser();
    if (!subredditName || !app) return;
    const title = dailyTitle(index, TWIST_INFO[twistForDay(index).id].name);
    const recent = await reddit.getNewPosts({ subredditName, limit: 25, pageSize: 25 }).all();
    const found = recent.find((p) => p.title === title && p.authorName === app.username);
    if (found) {
      await redis.set(keys.dailyPost(d), found.id, { nx: true, expiration: new Date(Date.now() + DAILY_POST_TTL_MS) });
      console.log(`daily post adopted: ${found.id}`);
    } else {
      const r = await createDailyPost();
      console.log(r.created ? `daily post retried: ${r.id}` : `daily post already exists: ${r.id ?? 'pending'}`);
    }
    await redis.del(flag);
  } catch (error) {
    console.warn('daily post retry failed', error);
  }
};

const CLOSED_TTL_MS = 7 * 86_400_000;

/**
 * Day finale (scheduler, 02:05 UTC for the previous day, after its 2 h submission window): one app
 * reply under that day's Garden Gossip with the final champion, top 3 and siege count. Once per day
 * (the closed key); skipped when there is no thread or nobody played.
 */
export const postDayClose = async (dayIndex: number): Promise<string | null> => {
  const d = dayString(dayIndex);
  const threadId = await redis.get(keys.dayThread(d));
  if (!isT1(threadId)) return null;
  const summary = await readDaySummary(dayIndex);
  if (!summary) return null;
  const claimed = await redis.set(keys.closed(d), '1', {
    nx: true,
    expiration: new Date(Date.now() + CLOSED_TTL_MS),
  });
  if (!claimed) return null;
  try {
    const reply = await reddit.submitComment({ id: threadId, text: finaleText(dayIndex, summary), runAs: 'APP' });
    return reply.id;
  } catch (error) {
    await redis.del(keys.closed(d));
    throw error;
  }
};

/**
 * Best effort: the "Top Hopper" flair follows today's (UTC) Golden Carrot holder, so a late run on
 * yesterday's board never moves it and the new day's first sync takes it off yesterday's holder.
 * Never throws.
 */
export const syncFlair = async (): Promise<void> => {
  const subredditName = context.subredditName;
  if (!subredditName) return;
  const index = dayIndexOf(Date.now());
  try {
    const synced = await syncChampionFlair({
      holder: async () =>
        parseThrone(await redis.hGetAll(keys.throne(dayString(index))), twistForDay(index).rules)?.user ?? null,
      stored: async () => (await redis.get(keys.flairHolder)) || null,
      store: async (user) => {
        if (user) await redis.set(keys.flairHolder, user);
        else await redis.del(keys.flairHolder);
      },
      flairText: async (user) => {
        const u = await reddit.getUserByUsername(user);
        return (await u?.getUserFlairBySubreddit(subredditName))?.flairText ?? null;
      },
      set: (user) => setChampionFlair(reddit, subredditName, user),
      remove: (user) => reddit.removeUserFlair(subredditName, user),
    });
    if (!synced) console.warn('champion flair still moving after sync');
  } catch (error) {
    console.warn('champion flair failed', error);
  }
};

/** The one dev/test subreddit name in server code (keep in sync with devvit.json `dev.subreddit`). */
export const DEV_SUBREDDIT = 'crate_rain_dev';
const DEMO_KEY = 'demo:postId';

/**
 * Dev sub only: keeps one permanent evergreen demo post for judges. Creates it when missing
 * (or removed/deleted), stickies it best effort, and logs its permalink as `[DEMO]`. `created`: an
 * evergreen post just made by the install trigger, reused instead of creating a second one.
 */
export const ensureDemoPost = async (created?: Awaited<ReturnType<typeof createPost>>): Promise<void> => {
  if (context.subredditName !== DEV_SUBREDDIT) return;
  let id = await redis.get(DEMO_KEY);
  if (id) {
    try {
      const existing = await reddit.getPostById(id as T3);
      if (existing.removed) id = undefined;
    } catch {
      id = undefined;
    }
  }
  if (!id) {
    const post = created ?? (await createPost());
    id = post.id;
    await redis.set(DEMO_KEY, id);
    try {
      await post.sticky(1);
    } catch (error) {
      console.warn('[DEMO] sticky failed', error);
    }
  }
  const bare = id.replace(/^t3_/, '');
  console.log(
    `[DEMO] ${JSON.stringify({ postId: id, url: `https://www.reddit.com/r/${DEV_SUBREDDIT}/comments/${bare}/` })}`
  );
};
