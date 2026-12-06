import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPost, postDayClose } from '../core/post';
import { dayIndexOf } from '../core/throne';

export const scheduler = new Hono();

// Cron "5 0 * * *" (devvit.json). Timezone is undocumented; titles use the server's UTC date.
scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createDailyPost();
    console.log(`daily post created: ${post.id}`);
  } catch (error) {
    console.error('daily post failed', error);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});

// Cron "55 23 * * *": finale reply under the day's Siege Log (champion, top 3, siege count).
// Looks back 30 min so a run delayed past 00:00 UTC still closes the day it was meant for.
scheduler.post('/day-close', async (c) => {
  try {
    const id = await postDayClose(dayIndexOf(Date.now() - 30 * 60_000));
    console.log(`day close: ${id ?? 'skipped'}`);
  } catch (error) {
    console.error('day close failed', error);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});
