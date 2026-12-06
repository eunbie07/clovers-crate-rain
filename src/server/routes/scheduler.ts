import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPost } from '../core/post';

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
