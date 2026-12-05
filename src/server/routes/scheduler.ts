import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { getUtcDateString } from '../../shared/dailyPuzzles';
import { createDailyPost } from '../core/post';

export const scheduler = new Hono();

scheduler.post('/daily-post', async (c) => {
  const dateUtc = getUtcDateString();
  const guardKey = `daily:posted:${dateUtc}`;

  try {
    const alreadyPosted = await redis.get(guardKey);
    if (alreadyPosted) {
      return c.json({
        status: 'skipped',
        dateUtc,
        postId: alreadyPosted,
      });
    }

    const post = await createDailyPost(dateUtc);
    await redis.set(guardKey, post.id);

    return c.json({
      status: 'ok',
      dateUtc,
      postId: post.id,
    });
  } catch (error) {
    console.error(`Scheduler daily-post error for ${dateUtc}:`, error);
    return c.json(
      {
        status: 'error',
        message: 'Failed to create scheduled daily post',
      },
      500
    );
  }
});
