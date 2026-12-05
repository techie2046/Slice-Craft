import { context, reddit } from '@devvit/web/server';
import {
  buildUgcPuzzle,
  formatPuzzleNumber,
  generateDailyPuzzle,
  getPuzzleNumberForDate,
  getUtcDateString,
} from '../../shared/dailyPuzzles';
import { isSimplePolygon } from '../../shared/geometry';
import type {
  DailyPostData,
  Point,
  PuzzleDefinition,
  UgcPostData,
} from '../../shared/types';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const parsePoints = (raw: unknown): Point[] | null => {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 12) return null;
  const pts: Point[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    if (typeof item.x !== 'number' || typeof item.y !== 'number') return null;
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) return null;
    pts.push({ x: item.x, y: item.y });
  }
  return pts;
};

export const parseUgcPostData = (raw: unknown): UgcPostData | null => {
  if (!isRecord(raw) || raw.mode !== 'ugc') return null;
  if (typeof raw.title !== 'string' || typeof raw.author !== 'string') {
    return null;
  }
  if (typeof raw.targetSmall !== 'number') return null;
  const polygon = parsePoints(raw.polygon);
  if (!polygon || !isSimplePolygon(polygon, 12_000)) return null;
  return {
    mode: 'ugc',
    title: raw.title,
    author: raw.author,
    polygon,
    targetSmall: raw.targetSmall,
    createdAt:
      typeof raw.createdAt === 'string'
        ? raw.createdAt
        : new Date().toISOString(),
  };
};

export const parseDailyPostData = (raw: unknown): DailyPostData | null => {
  if (!isRecord(raw) || raw.mode !== 'daily') return null;
  if (typeof raw.dateUtc !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.dateUtc)) {
    return null;
  }
  const puzzleNumber =
    typeof raw.puzzleNumber === 'number'
      ? raw.puzzleNumber
      : getPuzzleNumberForDate(raw.dateUtc);
  return {
    mode: 'daily',
    dateUtc: raw.dateUtc,
    puzzleNumber,
  };
};

export const resolvePuzzleFromPostData = (
  postId: string,
  postData: unknown
): PuzzleDefinition => {
  const ugc = parseUgcPostData(postData);
  if (ugc) {
    return buildUgcPuzzle(postId, ugc);
  }
  const daily = parseDailyPostData(postData);
  if (daily) {
    return generateDailyPuzzle(daily.dateUtc);
  }
  return generateDailyPuzzle(getUtcDateString());
};

export const createDailyPost = async (dateUtc: string = getUtcDateString()) => {
  const puzzleNumber = getPuzzleNumberForDate(dateUtc);
  const label = formatPuzzleNumber(puzzleNumber);
  const subredditName = context.subredditName;

  const postData: DailyPostData = {
    mode: 'daily',
    dateUtc,
    puzzleNumber,
  };

  return await reddit.submitCustomPost({
    title: `Slice Craft ${label} — Daily Precision Cut (${dateUtc})`,
    ...(subredditName ? { subredditName } : {}),
    entry: 'default',
    postData,
    textFallback: {
      text: `Play Slice Craft ${label} (${dateUtc}) in the Reddit app or modern browser! Slice 3 geometric shapes to hit the exact target ratio.`,
    },
  });
};

export const createUgcPost = async (params: {
  title: string;
  author: string;
  polygon: Point[];
  targetSmall: number;
}) => {
  const subredditName = context.subredditName;
  const targetSmall = Math.max(20, Math.min(50, Math.round(params.targetSmall)));
  const targetLarge = 100 - targetSmall;

  const postData: UgcPostData = {
    mode: 'ugc',
    title: params.title,
    author: params.author,
    polygon: params.polygon,
    targetSmall,
    createdAt: new Date().toISOString(),
  };

  return await reddit.submitCustomPost({
    runAs: 'USER',
    ...(subredditName ? { subredditName } : {}),
    title: `Slice Craft Challenge: ${params.title} (${targetSmall}/${targetLarge})`,
    entry: 'default',
    postData,
    userGeneratedContent: {
      text: `Slice Craft challenge "${params.title}" by u/${params.author} — target split ${targetSmall}% / ${targetLarge}%.`,
    },
    textFallback: {
      text: `Community Slice Craft challenge "${params.title}" by u/${params.author}. Target split: ${targetSmall}% / ${targetLarge}%.`,
    },
  });
};
