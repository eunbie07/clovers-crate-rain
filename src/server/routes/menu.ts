import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { DEV_SUBREDDIT, createDailyPost, createPost } from '../core/post';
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
    const r = await createDailyPost();
    const url = r.id ? `https://reddit.com/r/${context.subredditName}/comments/${r.id.replace(/^t3_/, '')}` : null;
    if (r.created && url) return c.json<UiResponse>({ navigateTo: url }, 200);
    return c.json<UiResponse>(
      url
        ? { showToast: "Today's post already exists. Opening it.", navigateTo: url }
        : { showToast: "Today's post is already being created. Try again in a moment." },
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
      : `Self-test is dev-only: it runs on r/${DEV_SUBREDDIT} only`;
    return c.json<UiResponse>({ showToast }, 200);
  } catch (error) {
    console.error('[SELFTEST] crashed', error);
    return c.json<UiResponse>({ showToast: 'Self-test crashed (see logs)' }, 400);
  }
});
