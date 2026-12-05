import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import {
  formatPuzzleNumber,
  getUtcDateString,
} from '../../shared/dailyPuzzles';
import {
  getRankTitle,
  isSimplePolygon,
  quantizeCutLine,
  slicePolygon,
} from '../../shared/geometry';
import type {
  ApiErrorResponse,
  CompleteResponse,
  CreateUgcResponse,
  CutLine,
  InitPayload,
  LeaderboardEntry,
  Point,
  PuzzleDefinition,
  RoundSubmissionRecord,
  ShareCommentResponse,
  SubmitRoundResponse,
  SubscribeResponse,
  UserCompletion,
} from '../../shared/types';
import { createUgcPost, resolvePuzzleFromPostData } from '../core/post';

export const api = new Hono();

const MAX_CROWD_CUTS = 40;

const lbKeyFor = (postId: string): string => `lb:${postId}`;
const compKeyFor = (postId: string): string => `comp:${postId}`;
const cutsKeyFor = (postId: string, roundIndex: number): string =>
  `cuts:${postId}:${roundIndex}`;
const userStatsKeyFor = (username: string): string => `user:${username}:stats`;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const parseCutLine = (raw: unknown): CutLine | null => {
  if (!isRecord(raw)) return null;
  const { x1, y1, x2, y2 } = raw;
  if (
    typeof x1 !== 'number' ||
    typeof y1 !== 'number' ||
    typeof x2 !== 'number' ||
    typeof y2 !== 'number'
  ) {
    return null;
  }
  if (
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(x2) ||
    !Number.isFinite(y2)
  ) {
    return null;
  }
  return { x1, y1, x2, y2 };
};

const parsePointArray = (raw: unknown): Point[] | null => {
  if (!Array.isArray(raw)) return null;
  const pts: Point[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    if (typeof item.x !== 'number' || typeof item.y !== 'number') return null;
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) return null;
    pts.push({
      x: Number(item.x.toFixed(1)),
      y: Number(item.y.toFixed(1)),
    });
  }
  return pts;
};

const encodeCrowdCut = (cut: CutLine): string => {
  const q = quantizeCutLine(cut);
  const nonce = Math.floor(Math.random() * 1_000_000);
  return `${q.x1},${q.y1},${q.x2},${q.y2},${nonce}`;
};

const decodeCrowdCut = (member: string): CutLine | null => {
  const parts = member.split(',');
  if (parts.length < 4) return null;
  const x1 = Number(parts[0]);
  const y1 = Number(parts[1]);
  const x2 = Number(parts[2]);
  const y2 = Number(parts[3]);
  if (
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(x2) ||
    !Number.isFinite(y2)
  ) {
    return null;
  }
  return { x1, y1, x2, y2 };
};

const storeCrowdCut = async (
  postId: string,
  roundIndex: number,
  cut: CutLine
): Promise<void> => {
  const key = cutsKeyFor(postId, roundIndex);
  await redis.zAdd(key, {
    member: encodeCrowdCut(cut),
    score: Date.now(),
  });
  await redis.zRemRangeByRank(key, 0, -(MAX_CROWD_CUTS + 1));
};

const fetchCrowdCuts = async (
  postId: string,
  roundIndex: number
): Promise<CutLine[]> => {
  const key = cutsKeyFor(postId, roundIndex);
  const entries = await redis.zRange(key, 0, -1);
  const cuts: CutLine[] = [];
  for (const entry of entries) {
    const parsed = decodeCrowdCut(entry.member);
    if (parsed) cuts.push(parsed);
  }
  return cuts;
};

const fetchAllCrowdCuts = async (
  postId: string,
  roundCount: number
): Promise<Record<number, CutLine[]>> => {
  const result: Record<number, CutLine[]> = {};
  const lists = await Promise.all(
    Array.from({ length: roundCount }, (_, idx) => fetchCrowdCuts(postId, idx))
  );
  lists.forEach((list, idx) => {
    result[idx] = list;
  });
  return result;
};

const fetchTopLeaderboard = async (
  postId: string,
  limit: number = 5
): Promise<LeaderboardEntry[]> => {
  const entries = await redis.zRange(lbKeyFor(postId), 0, limit - 1, {
    by: 'rank',
    reverse: true,
  });
  return entries.map((entry, idx) => ({
    rank: idx + 1,
    username: entry.member,
    score: Number(entry.score.toFixed(1)),
  }));
};

const computeLeaderboardStats = async (
  postId: string,
  username: string,
  fallbackScore: number
): Promise<{
  rank: number;
  percentile: number;
  medianScore: number;
  totalPlayers: number;
}> => {
  const lbKey = lbKeyFor(postId);
  const [totalPlayers, ascRank] = await Promise.all([
    redis.zCard(lbKey),
    redis.zRank(lbKey, username),
  ]);

  if (totalPlayers <= 0) {
    return {
      rank: 1,
      percentile: 100,
      medianScore: fallbackScore,
      totalPlayers: 1,
    };
  }

  const rank =
    ascRank !== undefined ? Math.max(1, totalPlayers - ascRank) : totalPlayers;

  const percentile =
    totalPlayers === 1
      ? 100
      : ascRank !== undefined
        ? Math.max(
            1,
            Math.min(99, Math.round((ascRank / (totalPlayers - 1)) * 100))
          )
        : 50;

  const midIndex = Math.floor(totalPlayers / 2);
  const midSlice = await redis.zRange(lbKey, midIndex, midIndex);
  const medianScore =
    midSlice[0] !== undefined
      ? Number(midSlice[0].score.toFixed(1))
      : fallbackScore;

  return {
    rank,
    percentile,
    medianScore,
    totalPlayers,
  };
};

const getYesterdayUtc = (todayUtc: string): string => {
  const parts = todayUtc.split('-');
  const y = Number(parts[0] ?? 2026);
  const m = Number(parts[1] ?? 1);
  const d = Number(parts[2] ?? 1);
  const ms = Date.UTC(y, m - 1, d) - 86_400_000;
  return getUtcDateString(new Date(ms));
};

const getUserStreak = async (
  username: string
): Promise<{ streak: number; bestStreak: number; lastDailyDate: string }> => {
  const stats = await redis.hGetAll(userStatsKeyFor(username));
  const rawStreak = Number(stats.streak ?? '0');
  const rawBest = Number(stats.bestStreak ?? '0');
  const lastDailyDate = stats.lastDailyDate ?? '';

  const todayUtc = getUtcDateString();
  const yesterdayUtc = getYesterdayUtc(todayUtc);
  const activeStreak =
    lastDailyDate === todayUtc || lastDailyDate === yesterdayUtc
      ? Number.isFinite(rawStreak)
        ? rawStreak
        : 0
      : 0;

  return {
    streak: activeStreak,
    bestStreak: Number.isFinite(rawBest) ? rawBest : activeStreak,
    lastDailyDate,
  };
};

const updateUserStreakForDaily = async (
  username: string,
  puzzleDateUtc: string,
  score: number
): Promise<{
  streak: number;
  bestStreak: number;
  bestScore: number;
  gamesPlayed: number;
  isNewBest: boolean;
}> => {
  const key = userStatsKeyFor(username);
  const current = await redis.hGetAll(key);
  const prevStreak = Number(current.streak ?? '0') || 0;
  const prevBest = Number(current.bestStreak ?? '0') || 0;
  const prevBestScore = Number(current.bestScore ?? '0') || 0;
  const prevGames = Number(current.gamesPlayed ?? '0') || 0;
  const lastDate = current.lastDailyDate ?? '';

  let nextStreak: number;
  if (lastDate === puzzleDateUtc) {
    nextStreak = Math.max(1, prevStreak);
  } else if (lastDate === getYesterdayUtc(puzzleDateUtc)) {
    nextStreak = prevStreak + 1;
  } else {
    nextStreak = 1;
  }

  const nextBest = Math.max(prevBest, nextStreak);
  const isNewBest = prevGames > 0 && score > prevBestScore;
  const nextBestScore = Math.max(prevBestScore, score);
  const nextGames = lastDate === puzzleDateUtc ? Math.max(1, prevGames) : prevGames + 1;

  await redis.hSet(key, {
    streak: String(nextStreak),
    bestStreak: String(nextBest),
    bestScore: String(nextBestScore),
    gamesPlayed: String(nextGames),
    lastDailyDate: puzzleDateUtc,
  });

  return {
    streak: nextStreak,
    bestStreak: nextBest,
    bestScore: nextBestScore,
    gamesPlayed: nextGames,
    isNewBest,
  };
};

const parseStoredCompletion = (raw: string | undefined): UserCompletion | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (
      typeof parsed.totalScore !== 'number' ||
      typeof parsed.title !== 'string' ||
      !Array.isArray(parsed.rounds)
    ) {
      return null;
    }
    const rounds: RoundSubmissionRecord[] = [];
    for (const r of parsed.rounds) {
      if (!isRecord(r)) return null;
      const cutLine = parseCutLine(r.cutLine);
      if (
        !cutLine ||
        typeof r.roundIndex !== 'number' ||
        typeof r.smallPercent !== 'number' ||
        typeof r.largePercent !== 'number' ||
        typeof r.targetSmall !== 'number' ||
        typeof r.targetLarge !== 'number' ||
        typeof r.error !== 'number' ||
        typeof r.score !== 'number' ||
        !isRecord(r.grade) ||
        typeof r.grade.key !== 'string' ||
        typeof r.grade.label !== 'string' ||
        typeof r.grade.emoji !== 'string'
      ) {
        return null;
      }
      const gradeKey =
        r.grade.key === 'razor' ||
        r.grade.key === 'sharp' ||
        r.grade.key === 'close' ||
        r.grade.key === 'rough'
          ? r.grade.key
          : 'rough';
      rounds.push({
        roundIndex: r.roundIndex,
        cutLine,
        smallPercent: r.smallPercent,
        largePercent: r.largePercent,
        targetSmall: r.targetSmall,
        targetLarge: r.targetLarge,
        error: r.error,
        score: r.score,
        grade: {
          key: gradeKey,
          label: r.grade.label,
          emoji: r.grade.emoji,
        },
      });
    }
    return {
      totalScore: parsed.totalScore,
      title: parsed.title,
      rounds,
      rank: typeof parsed.rank === 'number' ? parsed.rank : 1,
      percentile:
        typeof parsed.percentile === 'number' ? parsed.percentile : 50,
      medianScore:
        typeof parsed.medianScore === 'number'
          ? parsed.medianScore
          : parsed.totalScore,
      totalPlayers:
        typeof parsed.totalPlayers === 'number' ? parsed.totalPlayers : 1,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      ...(typeof parsed.bestScore === 'number'
        ? { bestScore: parsed.bestScore }
        : {}),
      ...(typeof parsed.gamesPlayed === 'number'
        ? { gamesPlayed: parsed.gamesPlayed }
        : {}),
      ...(typeof parsed.isNewBest === 'boolean'
        ? { isNewBest: parsed.isNewBest }
        : {}),
      sharedComment: Boolean(parsed.sharedComment),
      completedAt:
        typeof parsed.completedAt === 'string'
          ? parsed.completedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
};

const getCurrentUsernameSafe = async (): Promise<string> => {
  try {
    const name = await reddit.getCurrentUsername();
    if (name) return name;
  } catch (err) {
    console.warn('getCurrentUsername fallback:', err);
  }
  return context.username ?? 'guest';
};

const buildShareCommentText = (
  puzzle: PuzzleDefinition,
  completion: UserCompletion
): string => {
  const topPercent = Math.max(1, 100 - completion.percentile);
  const header =
    puzzle.mode === 'daily'
      ? `**Slice Craft ${formatPuzzleNumber(puzzle.puzzleNumber)}** — ${completion.totalScore.toFixed(1)}% (Top ${topPercent}%)`
      : `**Slice Craft: ${puzzle.title}** — ${completion.totalScore.toFixed(1)}% (Top ${topPercent}%)`;

  const roundParts = completion.rounds.map((r) => {
    const prefix = puzzle.rounds.length > 1 ? `R${r.roundIndex + 1}: ` : '';
    return `${prefix}${r.grade.emoji} ${r.smallPercent.toFixed(1)}/${r.largePercent.toFixed(1)}`;
  });

  const spoilerLine = `>! ✂️ ${roundParts.join(' · ')} !<`;
  const streakDays = completion.streak;
  const streakLine =
    streakDays > 0
      ? `🔥 Streak: ${streakDays} ${streakDays === 1 ? 'day' : 'days'}`
      : `📐 Rank: ${completion.title}`;

  return `${header}\n${spoilerLine}\n${streakLine}`;
};

api.get('/init', async (c) => {
  const { postId, postData, subredditName } = context;
  if (!postId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'postId is missing from context' },
      400
    );
  }

  try {
    const puzzle = resolvePuzzleFromPostData(postId, postData);
    const username = await getCurrentUsernameSafe();
    const [playerCount, rawCompletion, streakInfo, topLeaderboard] =
      await Promise.all([
        redis.zCard(lbKeyFor(postId)),
        redis.hGet(compKeyFor(postId), username),
        getUserStreak(username),
        fetchTopLeaderboard(postId, 5),
      ]);

    let completion = parseStoredCompletion(rawCompletion);
    let crowdCutsByRound: Record<number, CutLine[]> = {};

    if (completion) {
      const [lbStats, crowd] = await Promise.all([
        computeLeaderboardStats(postId, username, completion.totalScore),
        fetchAllCrowdCuts(postId, puzzle.rounds.length),
      ]);
      completion = {
        ...completion,
        rank: lbStats.rank,
        percentile: lbStats.percentile,
        medianScore: lbStats.medianScore,
        totalPlayers: lbStats.totalPlayers,
        streak: Math.max(completion.streak, streakInfo.streak),
        bestStreak: Math.max(completion.bestStreak, streakInfo.bestStreak),
      };
      crowdCutsByRound = crowd;
    }

    return c.json<InitPayload>({
      postId,
      subredditName: subredditName ?? 'SliceCraft',
      username,
      puzzle,
      playerCount,
      topLeader: topLeaderboard[0] ?? null,
      topLeaderboard,
      streak: streakInfo.streak,
      bestStreak: streakInfo.bestStreak,
      completion,
      crowdCutsByRound,
    });
  } catch (error) {
    console.error('GET /api/init error:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to initialize Slice Craft' },
      500
    );
  }
});

api.post('/submit-round', async (c) => {
  const { postId, postData } = context;
  if (!postId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'postId is missing' },
      400
    );
  }

  try {
    const body: unknown = await c.req.json();
    if (!isRecord(body) || typeof body.roundIndex !== 'number') {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Invalid round submission payload' },
        400
      );
    }
    const cutLine = parseCutLine(body.cutLine);
    if (!cutLine) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Invalid cut line coordinates' },
        400
      );
    }

    const puzzle = resolvePuzzleFromPostData(postId, postData);
    const round = puzzle.rounds[body.roundIndex];
    if (!round) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Round index out of range' },
        400
      );
    }

    const slice = slicePolygon(round.polygon, cutLine, round.targetSmall);
    if (!slice.valid) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: slice.message },
        400
      );
    }

    const quantized = quantizeCutLine(cutLine);
    await storeCrowdCut(postId, round.roundIndex, quantized);
    const crowdCuts = await fetchCrowdCuts(postId, round.roundIndex);

    const record: RoundSubmissionRecord = {
      roundIndex: round.roundIndex,
      cutLine: quantized,
      smallPercent: slice.smallPercent,
      largePercent: slice.largePercent,
      targetSmall: round.targetSmall,
      targetLarge: round.targetLarge,
      error: slice.error,
      score: slice.score,
      grade: slice.grade,
    };

    return c.json<SubmitRoundResponse>({
      round: record,
      crowdCuts,
    });
  } catch (error) {
    console.error('POST /api/submit-round error:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to verify cut' },
      500
    );
  }
});

api.post('/complete', async (c) => {
  const { postId, postData } = context;
  if (!postId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'postId is missing' },
      400
    );
  }

  try {
    const username = await getCurrentUsernameSafe();
    const puzzle = resolvePuzzleFromPostData(postId, postData);

    // Prevent double-submission: return existing completion if already recorded
    const existingRaw = await redis.hGet(compKeyFor(postId), username);
    const existing = parseStoredCompletion(existingRaw);
    if (existing) {
      const [lbStats, crowdCutsByRound, topLeaderboard] = await Promise.all([
        computeLeaderboardStats(postId, username, existing.totalScore),
        fetchAllCrowdCuts(postId, puzzle.rounds.length),
        fetchTopLeaderboard(postId, 5),
      ]);
      return c.json<CompleteResponse>({
        completion: {
          ...existing,
          rank: lbStats.rank,
          percentile: lbStats.percentile,
          medianScore: lbStats.medianScore,
          totalPlayers: lbStats.totalPlayers,
        },
        crowdCutsByRound,
        topLeaderboard,
      });
    }

    const body: unknown = await c.req.json();
    if (!isRecord(body) || !Array.isArray(body.rounds)) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Invalid completion payload' },
        400
      );
    }

    if (body.rounds.length !== puzzle.rounds.length) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'All rounds must be submitted' },
        400
      );
    }

    const verifiedRounds: RoundSubmissionRecord[] = [];
    for (let i = 0; i < puzzle.rounds.length; i++) {
      const roundDef = puzzle.rounds[i];
      const submitted = body.rounds[i];
      if (!roundDef || !isRecord(submitted)) {
        return c.json<ApiErrorResponse>(
          { status: 'error', message: `Missing submission for round ${i + 1}` },
          400
        );
      }
      const cutLine = parseCutLine(submitted.cutLine);
      if (!cutLine) {
        return c.json<ApiErrorResponse>(
          { status: 'error', message: `Invalid cut line for round ${i + 1}` },
          400
        );
      }
      const slice = slicePolygon(
        roundDef.polygon,
        cutLine,
        roundDef.targetSmall
      );
      if (!slice.valid) {
        return c.json<ApiErrorResponse>(
          { status: 'error', message: `Invalid cut on round ${i + 1}` },
          400
        );
      }
      verifiedRounds.push({
        roundIndex: i,
        cutLine: quantizeCutLine(cutLine),
        smallPercent: slice.smallPercent,
        largePercent: slice.largePercent,
        targetSmall: roundDef.targetSmall,
        targetLarge: roundDef.targetLarge,
        error: slice.error,
        score: slice.score,
        grade: slice.grade,
      });
    }

    const scoreSum = verifiedRounds.reduce((acc, r) => acc + r.score, 0);
    const totalScore = Number((scoreSum / verifiedRounds.length).toFixed(1));
    const title = getRankTitle(totalScore);

    await redis.zAdd(lbKeyFor(postId), {
      member: username,
      score: totalScore,
    });

    const streakResult =
      puzzle.mode === 'daily'
        ? await updateUserStreakForDaily(username, puzzle.dateUtc, totalScore)
        : {
            ...(await getUserStreak(username)),
            bestScore: totalScore,
            gamesPlayed: 1,
            isNewBest: false,
          };

    const [lbStats, crowdCutsByRound, topLeaderboard] = await Promise.all([
      computeLeaderboardStats(postId, username, totalScore),
      fetchAllCrowdCuts(postId, puzzle.rounds.length),
      fetchTopLeaderboard(postId, 5),
    ]);

    const completion: UserCompletion = {
      totalScore,
      title,
      rounds: verifiedRounds,
      rank: lbStats.rank,
      percentile: lbStats.percentile,
      medianScore: lbStats.medianScore,
      totalPlayers: lbStats.totalPlayers,
      streak: streakResult.streak,
      bestStreak: streakResult.bestStreak,
      bestScore: streakResult.bestScore,
      gamesPlayed: streakResult.gamesPlayed,
      isNewBest: streakResult.isNewBest,
      sharedComment: false,
      completedAt: new Date().toISOString(),
    };

    await redis.hSetNX(
      compKeyFor(postId),
      username,
      JSON.stringify(completion)
    );

    if (puzzle.mode === 'daily' && username !== 'guest' && context.subredditName) {
      try {
        await reddit.setUserFlair({
          subredditName: context.subredditName,
          username,
          text: `✂️ ${title} · 🔥${streakResult.streak}d`,
          backgroundColor: '#2E6F65',
          textColor: 'light',
        });
      } catch (flairErr) {
        // Non-blocking: subreddit may have flair disabled or user lacks permission
        console.warn('Skipping user flair update:', flairErr);
      }
    }

    return c.json<CompleteResponse>({
      completion,
      crowdCutsByRound,
      topLeaderboard,
    });
  } catch (error) {
    console.error('POST /api/complete error:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to save completion' },
      500
    );
  }
});

api.post('/share-comment', async (c) => {
  const { postId, postData } = context;
  if (!postId) {
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'postId is missing' },
      400
    );
  }

  try {
    const username = await getCurrentUsernameSafe();
    const rawCompletion = await redis.hGet(compKeyFor(postId), username);
    const completion = parseStoredCompletion(rawCompletion);
    if (!completion) {
      return c.json<ApiErrorResponse>(
        {
          status: 'error',
          message: 'Complete today’s puzzle before sharing to comments',
        },
        400
      );
    }

    if (completion.sharedComment) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Already shared to comments' },
        409
      );
    }

    const puzzle = resolvePuzzleFromPostData(postId, postData);
    const lbStats = await computeLeaderboardStats(
      postId,
      username,
      completion.totalScore
    );
    const updatedCompletion: UserCompletion = {
      ...completion,
      percentile: lbStats.percentile,
      medianScore: lbStats.medianScore,
      totalPlayers: lbStats.totalPlayers,
      sharedComment: true,
    };

    const text = buildShareCommentText(puzzle, updatedCompletion);
    const comment = await reddit.submitComment({
      runAs: 'USER',
      id: postId,
      text,
    });

    await redis.hSet(compKeyFor(postId), {
      [username]: JSON.stringify(updatedCompletion),
    });

    return c.json<ShareCommentResponse>({
      commentId: comment.id,
      text,
    });
  } catch (error) {
    console.error('POST /api/share-comment error:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Could not post comment to Reddit' },
      500
    );
  }
});

api.post('/create-ugc', async (c) => {
  try {
    const body: unknown = await c.req.json();
    if (!isRecord(body)) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Invalid request body' },
        400
      );
    }

    const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
    if (rawTitle.length < 3 || rawTitle.length > 60) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Title must be 3 to 60 characters' },
        400
      );
    }

    const polygon = parsePointArray(body.polygon);
    if (!polygon || polygon.length < 4 || polygon.length > 8) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Shape must have between 4 and 8 vertices' },
        400
      );
    }

    if (!isSimplePolygon(polygon, 25_000)) {
      return c.json<ApiErrorResponse>(
        {
          status: 'error',
          message:
            'Shape edges cannot cross and must enclose a generous area',
        },
        400
      );
    }

    const targetSmall =
      typeof body.targetSmall === 'number' ? Math.round(body.targetSmall) : 0;
    if (targetSmall < 20 || targetSmall > 50) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Target ratio must be between 20% and 50%' },
        400
      );
    }

    const author = await getCurrentUsernameSafe();
    const post = await createUgcPost({
      title: rawTitle,
      author,
      polygon,
      targetSmall,
    });

    const subredditName = context.subredditName ?? 'SliceCraft';
    const postUrl = `https://www.reddit.com/r/${subredditName}/comments/${post.id}`;

    return c.json<CreateUgcResponse>({
      postId: post.id,
      postUrl,
    });
  } catch (error) {
    console.error('POST /api/create-ugc error:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Failed to publish challenge post' },
      500
    );
  }
});

api.post('/subscribe', async (c) => {
  try {
    await reddit.subscribeToCurrentSubreddit();
    return c.json<SubscribeResponse>({ subscribed: true });
  } catch (error) {
    console.error('POST /api/subscribe error:', error);
    return c.json<ApiErrorResponse>(
      { status: 'error', message: 'Could not subscribe to subreddit' },
      500
    );
  }
});
