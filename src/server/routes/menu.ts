import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPost, createPost } from '../core/post';
import { runSelfTest } from '../core/selftest';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id.replace(/^t3_/, '')}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create post',
      },
      400
    );
  }
});

menu.post('/daily-post-create', async (c) => {
  try {
    const post = await createDailyPost();
    return c.json<UiResponse>(
      { navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id.replace(/^t3_/, '')}` },
      200
    );
  } catch (error) {
    console.error(`Error creating daily post: ${error}`);
    return c.json<UiResponse>({ showToast: "Failed to create today's post" }, 400);
  }
});

menu.post('/selftest', async (c) => {
  try {
    const r = await runSelfTest('menu');
    const showToast = r
      ? `Self-test: ${r.passed} passed, ${r.failed} failed (see logs)`
      : 'Self-test is dev-only: it runs on r/throne_of_chains_dev only';
    return c.json<UiResponse>({ showToast }, 200);
  } catch (error) {
    console.error('[SELFTEST] crashed', error);
    return c.json<UiResponse>({ showToast: 'Self-test crashed (see logs)' }, 400);
  }
});
