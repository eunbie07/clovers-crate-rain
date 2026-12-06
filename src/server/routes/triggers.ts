import { Hono } from 'hono';
import type { OnAppInstallRequest, OnAppUpgradeRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createPost, ensureDemoPost } from '../core/post';
import { runSelfTest } from '../core/selftest';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const post = await createPost();
    const input = await c.req.json<OnAppInstallRequest>();
    // Dev sub only (guarded inside); never fails the install.
    await runSelfTest('install').catch((error: unknown) => console.error('[SELFTEST] crashed', error));
    await ensureDemoPost(post).catch((error: unknown) => console.error('[DEMO] failed', error));

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Post created in subreddit ${context.subredditName} with id ${post.id} (trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to create post',
      },
      400
    );
  }
});

triggers.post('/on-app-upgrade', async (c) => {
  const input = await c.req.json<OnAppUpgradeRequest>();
  await runSelfTest('upgrade').catch((error: unknown) => console.error('[SELFTEST] crashed', error));
  await ensureDemoPost().catch((error: unknown) => console.error('[DEMO] failed', error));
  return c.json<TriggerResponse>({ status: 'success', message: `upgrade handled (trigger: ${input.type})` }, 200);
});
