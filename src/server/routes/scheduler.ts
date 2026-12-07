import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPost, postDayClose } from '../core/post';
import { dayIndexOf } from '../core/throne';

export const scheduler = new Hono();

// Cron "5 0 * * *" (devvit.json). Timezone is undocumented; titles use the server's UTC date.
scheduler.post('/daily-post', async (c) => {
  try {
    const r = await createDailyPost();
    console.log(r.created ? `daily post created: ${r.id}` : `daily post already exists: ${r.id ?? 'pending'}`);
  } catch (error) {
    console.error('daily post failed', error);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});

// Cron "5 2 * * *": finale reply under the previous UTC day's Siege Log (champion, top 3, siege
// count), once that day's runs can no longer submit (MAX_RUN_AGE_MS = 2 h after a pre-midnight start).
scheduler.post('/day-close', async (c) => {
  try {
    const id = await postDayClose(dayIndexOf(Date.now() - 3 * 60 * 60_000));
    console.log(`day close: ${id ?? 'skipped'}`);
  } catch (error) {
    console.error('day close failed', error);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});
