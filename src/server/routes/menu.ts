import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPost } from '../core/post';

export const menu = new Hono();

menu.post('/post-daily', async (c) => {
  try {
    const post = await createDailyPost();
    const subreddit = context.subredditName ?? 'SliceCraft';

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${subreddit}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error('Error creating daily Slice Craft post:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to post today’s Slice Craft',
      },
      400
    );
  }
});
