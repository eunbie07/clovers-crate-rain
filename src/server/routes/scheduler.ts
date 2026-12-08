import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPostFromCron, postDayClose, recordHall, syncFlair } from '../core/post';
import { dayIndexOf } from '../core/throne';
import { finalDayIndex } from '../core/hall';

export const scheduler = new Hono();

// Cron "5 0 * * *" (devvit.json). Timezone is undocumented; titles use the server's UTC date.
// A failure is retried later by /api/today (retryDailyPost), never twice for one day.
// Also moves the "Top Hopper" flair to the new day: nobody but the house rival holds it yet.
scheduler.post('/daily-post', async (c) => {
  try {
    const r = await createDailyPostFromCron();
    console.log(r.created ? `daily post created: ${r.id}` : `daily post already exists: ${r.id ?? 'pending'}`);
  } catch (error) {
    console.error('daily post failed', error);
  }
  await syncFlair();
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});

// Cron "5 2 * * *": finale reply under the previous UTC day's Garden Gossip comment (Top Hopper, top 3,
// run count), once that day's runs can no longer submit (MAX_RUN_AGE_MS = 2 h after a pre-midnight start).
// Also writes the day's permanent Hall of Hoppers entry first (independent of the finale reply), and
// re-syncs the flair in case the 00:05 sync failed.
scheduler.post('/day-close', async (c) => {
  const dayIndex = dayIndexOf(Date.now() - 3 * 60 * 60_000);
  try {
    console.log(`hall: ${(await recordHall(finalDayIndex(Date.now()))) ? 'recorded' : 'unchanged'}`);
  } catch (error) {
    console.error('hall record failed', error);
  }
  try {
    const id = await postDayClose(dayIndex);
    console.log(`day close: ${id ?? 'skipped'}`);
  } catch (error) {
    console.error('day close failed', error);
  }
  await syncFlair();
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});
