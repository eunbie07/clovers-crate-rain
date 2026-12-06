import { redis, reddit } from '@devvit/web/server';
import type { T3 } from '@devvit/web/shared';
import { twistForDay } from '../../shared/engine/rules';
import { TWIST_INFO } from '../../shared/twists';
import { dayNumber, siegeLogText } from '../../shared/social';
import { dayIndexOf, dayString, keys } from './throne';

const THREAD_TTL_S = 30 * 86_400;

/**
 * Posts the app's "Siege Log" prompt comment on a game post and stickies it. Players' score
 * replies go under this one comment (Devvit score-comment guidance). Best effort: returns null
 * on failure so post creation and the game never depend on it.
 */
export const createSiegeLog = async (
  postId: T3,
  dayIndex: number | null
): Promise<string | null> => {
  try {
    const comment = await reddit.submitComment({
      id: postId,
      text: siegeLogText(dayIndex),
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

/** Evergreen post (always plays the current UTC day). */
export const createPost = async () => {
  const post = await reddit.submitCustomPost({
    title: 'Throne of Chains — daily castle siege',
  });
  await createSiegeLog(post.id, null);
  return post;
};

/** Daily post titled with today's day number and twist. */
export const createDailyPost = async () => {
  const index = dayIndexOf(Date.now());
  const twist = TWIST_INFO[twistForDay(index).id];
  const post = await reddit.submitCustomPost({
    title: `Throne of Chains — Day ${dayNumber(index)} (${dayString(index)}): ${twist.name}`,
  });
  await createSiegeLog(post.id, index);
  return post;
};
