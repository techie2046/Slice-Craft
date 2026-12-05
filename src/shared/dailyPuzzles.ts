import { CANVAS_SIZE, ensureCCW, isSimplePolygon } from './geometry.js';
import type { Point, PuzzleDefinition, PuzzleRound, UgcPostData } from './types.js';

// Epoch for sequential daily puzzle numbering (#001 = 2026-01-01 UTC)
const EPOCH_UTC_MS = Date.UTC(2026, 0, 1);

export const getUtcDateString = (date: Date = new Date()): string => {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getPuzzleNumberForDate = (dateUtc: string): number => {
  const parts = dateUtc.split('-');
  const y = Number(parts[0] ?? 2026);
  const m = Number(parts[1] ?? 1);
  const d = Number(parts[2] ?? 1);
  const ms = Date.UTC(y, m - 1, d);
  const diffDays = Math.floor((ms - EPOCH_UTC_MS) / 86_400_000);
  return Math.max(1, diffDays + 1);
};

export const formatPuzzleNumber = (num: number): string =>
  `#${String(num).padStart(3, '0')}`;

const hashString = (input: string): number => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const createRng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const normalizeAndCenter = (
  points: readonly Point[],
  targetSpan: number = 660
): Point[] => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const scale = targetSpan / Math.max(width, height);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const center = CANVAS_SIZE * 0.5;

  return ensureCCW(
    points.map((p) => ({
      x: Number((center + (p.x - cx) * scale).toFixed(1)),
      y: Number((center + (p.y - cy) * scale).toFixed(1)),
    }))
  );
};

const transformPolygon = (
  points: readonly Point[],
  angleRad: number,
  flipX: boolean,
  scaleX: number,
  scaleY: number
): Point[] => {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const transformed = points.map((p) => {
    const sx = (flipX ? -p.x : p.x) * scaleX;
    const sy = p.y * scaleY;
    return {
      x: sx * cos - sy * sin,
      y: sx * sin + sy * cos,
    };
  });
  return normalizeAndCenter(transformed, 660);
};

const generateConvexPolygon = (
  rng: () => number,
  vertexCount: number,
  asymmetry: number
): Point[] => {
  const angles: number[] = [];
  const baseStep = (Math.PI * 2) / vertexCount;
  const startAngle = rng() * Math.PI * 2;

  for (let i = 0; i < vertexCount; i++) {
    const jitter = (rng() - 0.5) * baseStep * 0.42;
    angles.push(startAngle + i * baseStep + jitter);
  }
  angles.sort((a, b) => a - b);

  // Use a smooth radial modulation so polygon stays cleanly convex (or gently asymmetric)
  const stretchAngle = rng() * Math.PI * 2;
  const raw: Point[] = angles.map((angle) => {
    const directional = 1 + asymmetry * Math.cos(angle - stretchAngle);
    const radius = 260 * directional * (0.9 + rng() * 0.2);
    return {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    };
  });

  // Compute convex hull of raw points (guaranteed convex & simple)
  const hull = convexHull(raw);
  if (hull.length >= 4) {
    return normalizeAndCenter(hull, 650);
  }
  return normalizeAndCenter(raw, 650);
};

const convexHull = (points: readonly Point[]): Point[] => {
  const sorted = [...points].sort((a, b) =>
    a.x === b.x ? a.y - b.y : a.x - b.x
  );
  if (sorted.length <= 3) return sorted;

  const cross = (o: Point, a: Point, b: Point): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2) {
      const o = lower[lower.length - 2];
      const a = lower[lower.length - 1];
      if (o && a && cross(o, a, p) <= 0) {
        lower.pop();
      } else {
        break;
      }
    }
    lower.push(p);
  }

  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    if (!p) continue;
    while (upper.length >= 2) {
      const o = upper[upper.length - 2];
      const a = upper[upper.length - 1];
      if (o && a && cross(o, a, p) <= 0) {
        upper.pop();
      } else {
        break;
      }
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
};

type ConcaveTemplate = {
  name: string;
  points: Point[];
};

const CONCAVE_TEMPLATES: readonly ConcaveTemplate[] = [
  {
    name: 'L-Block',
    points: [
      { x: -240, y: -260 },
      { x: 40, y: -260 },
      { x: 40, y: 20 },
      { x: 260, y: 20 },
      { x: 260, y: 260 },
      { x: -240, y: 260 },
    ],
  },
  {
    name: 'Keystone',
    points: [
      { x: -270, y: -240 },
      { x: 270, y: -240 },
      { x: 190, y: 240 },
      { x: 55, y: 240 },
      { x: 0, y: 80 },
      { x: -55, y: 240 },
      { x: -190, y: 240 },
    ],
  },
  {
    name: 'Anvil',
    points: [
      { x: -290, y: -210 },
      { x: 290, y: -210 },
      { x: 220, y: -10 },
      { x: 120, y: -10 },
      { x: 190, y: 220 },
      { x: -190, y: 220 },
      { x: -120, y: -10 },
      { x: -220, y: -10 },
    ],
  },
  {
    name: 'Kite Notch',
    points: [
      { x: 0, y: -300 },
      { x: 260, y: -40 },
      { x: 100, y: 50 },
      { x: 150, y: 270 },
      { x: 0, y: 180 },
      { x: -150, y: 270 },
      { x: -100, y: 50 },
      { x: -260, y: -40 },
    ],
  },
  {
    name: 'Crest',
    points: [
      { x: -250, y: -240 },
      { x: -80, y: -130 },
      { x: 80, y: -130 },
      { x: 250, y: -240 },
      { x: 230, y: 90 },
      { x: 0, y: 280 },
      { x: -230, y: 90 },
    ],
  },
  {
    name: 'Chevron',
    points: [
      { x: -270, y: -200 },
      { x: 0, y: -50 },
      { x: 270, y: -200 },
      { x: 270, y: 40 },
      { x: 0, y: 240 },
      { x: -270, y: 40 },
    ],
  },
  {
    name: 'Drafting Arrow',
    points: [
      { x: -280, y: -100 },
      { x: 30, y: -100 },
      { x: 30, y: -240 },
      { x: 290, y: 0 },
      { x: 30, y: 240 },
      { x: 30, y: 100 },
      { x: -280, y: 100 },
    ],
  },
  {
    name: 'Pennant',
    points: [
      { x: -260, y: -230 },
      { x: 270, y: -230 },
      { x: 130, y: 0 },
      { x: 270, y: 230 },
      { x: -260, y: 230 },
    ],
  },
];

const FALLBACK_ROUND_1: Point[] = normalizeAndCenter(
  [
    { x: -220, y: -240 },
    { x: 210, y: -200 },
    { x: 270, y: 80 },
    { x: 10, y: 270 },
    { x: -250, y: 120 },
  ],
  650
);

const FALLBACK_ROUND_2: Point[] = normalizeAndCenter(
  [
    { x: -250, y: -180 },
    { x: 40, y: -270 },
    { x: 280, y: -90 },
    { x: 220, y: 190 },
    { x: -40, y: 250 },
    { x: -260, y: 90 },
  ],
  650
);

const FALLBACK_ROUND_3: Point[] = normalizeAndCenter(
  CONCAVE_TEMPLATES[0]?.points ?? FALLBACK_ROUND_1,
  650
);

const ROUND_1_NAMES = ['Pentagon', 'Facet', 'Draft Slab', 'Prism', 'Wedge'];
const ROUND_2_NAMES = [
  'Asymmetric Slab',
  'Offset Hex',
  'Drafting Plate',
  'Bevel Cut',
  'Studio Shard',
];

export const generateDailyPuzzle = (
  dateUtc: string = getUtcDateString()
): PuzzleDefinition => {
  const puzzleNumber = getPuzzleNumberForDate(dateUtc);
  const rng = createRng(hashString(`slice-craft:${dateUtc}`));

  // Round 1: Warm-Up — Clean convex polygon (5-6 vertices), Target 50/50
  const r1Verts = rng() < 0.55 ? 5 : 6;
  let r1Poly = generateConvexPolygon(rng, r1Verts, 0.14);
  if (!isSimplePolygon(r1Poly, 80_000)) {
    r1Poly = FALLBACK_ROUND_1;
  }
  const r1Name =
    ROUND_1_NAMES[Math.floor(rng() * ROUND_1_NAMES.length)] ?? 'Pentagon';

  // Round 2: Precision — Asymmetric polygon (6-7 vertices), Target 30..40 / 70..60
  const r2Verts = rng() < 0.5 ? 6 : 7;
  let r2Poly = generateConvexPolygon(rng, r2Verts, 0.34);
  if (!isSimplePolygon(r2Poly, 80_000)) {
    r2Poly = FALLBACK_ROUND_2;
  }
  const r2TargetSmall = 30 + Math.floor(rng() * 11); // 30..40
  const r2Name =
    ROUND_2_NAMES[Math.floor(rng() * ROUND_2_NAMES.length)] ?? 'Offset Hex';

  // Round 3: Master Cut — Distinct concave/notched silhouette, Target 25..38 / 75..62
  const templateIndex = Math.floor(rng() * CONCAVE_TEMPLATES.length);
  const template = CONCAVE_TEMPLATES[templateIndex] ?? CONCAVE_TEMPLATES[0];
  const angle = (rng() * Math.PI * 2) / 12 * Math.floor(rng() * 12);
  const flipX = rng() < 0.5;
  const scaleX = 0.88 + rng() * 0.24;
  const scaleY = 0.88 + rng() * 0.24;
  let r3Poly = template
    ? transformPolygon(template.points, angle, flipX, scaleX, scaleY)
    : FALLBACK_ROUND_3;
  if (!isSimplePolygon(r3Poly, 65_000)) {
    r3Poly = FALLBACK_ROUND_3;
  }
  const r3TargetSmall = 25 + Math.floor(rng() * 14); // 25..38

  const rounds: PuzzleRound[] = [
    {
      roundIndex: 0,
      label: 'Warm-Up',
      shapeName: r1Name,
      polygon: r1Poly,
      targetSmall: 50,
      targetLarge: 50,
    },
    {
      roundIndex: 1,
      label: 'Precision',
      shapeName: r2Name,
      polygon: r2Poly,
      targetSmall: r2TargetSmall,
      targetLarge: 100 - r2TargetSmall,
    },
    {
      roundIndex: 2,
      label: 'Master Cut',
      shapeName: template?.name ?? 'L-Block',
      polygon: r3Poly,
      targetSmall: r3TargetSmall,
      targetLarge: 100 - r3TargetSmall,
    },
  ];

  return {
    id: `daily:${dateUtc}`,
    mode: 'daily',
    puzzleNumber,
    dateUtc,
    title: `Slice Craft ${formatPuzzleNumber(puzzleNumber)}`,
    rounds,
  };
};

export const generatePracticePuzzle = (seed: number): PuzzleDefinition => {
  const dateFake = `practice-${seed}`;
  const rng = createRng(hashString(dateFake));

  const r1Poly = generateConvexPolygon(rng, 5, 0.18);
  const r2Poly = generateConvexPolygon(rng, 6, 0.35);
  const r2Target = 30 + Math.floor(rng() * 11);

  const tpl =
    CONCAVE_TEMPLATES[Math.floor(rng() * CONCAVE_TEMPLATES.length)] ??
    CONCAVE_TEMPLATES[0];
  const r3Poly = tpl
    ? transformPolygon(
        tpl.points,
        rng() * Math.PI * 2,
        rng() < 0.5,
        0.9 + rng() * 0.2,
        0.9 + rng() * 0.2
      )
    : FALLBACK_ROUND_3;
  const r3Target = 25 + Math.floor(rng() * 14);

  return {
    id: dateFake,
    mode: 'daily',
    puzzleNumber: 0,
    dateUtc: getUtcDateString(),
    title: 'Studio Practice',
    rounds: [
      {
        roundIndex: 0,
        label: 'Warm-Up',
        shapeName: 'Practice Slab',
        polygon: isSimplePolygon(r1Poly, 80_000) ? r1Poly : FALLBACK_ROUND_1,
        targetSmall: 50,
        targetLarge: 50,
      },
      {
        roundIndex: 1,
        label: 'Precision',
        shapeName: 'Practice Hex',
        polygon: isSimplePolygon(r2Poly, 80_000) ? r2Poly : FALLBACK_ROUND_2,
        targetSmall: r2Target,
        targetLarge: 100 - r2Target,
      },
      {
        roundIndex: 2,
        label: 'Master Cut',
        shapeName: tpl?.name ?? 'L-Block',
        polygon: isSimplePolygon(r3Poly, 65_000) ? r3Poly : FALLBACK_ROUND_3,
        targetSmall: r3Target,
        targetLarge: 100 - r3Target,
      },
    ],
  };
};

export const buildUgcPuzzle = (
  postId: string,
  data: UgcPostData
): PuzzleDefinition => {
  const targetSmall = Math.max(20, Math.min(50, Math.round(data.targetSmall)));
  return {
    id: `ugc:${postId}`,
    mode: 'ugc',
    puzzleNumber: 0,
    dateUtc: data.createdAt.slice(0, 10),
    title: data.title,
    author: data.author,
    rounds: [
      {
        roundIndex: 0,
        label: 'Community Cut',
        shapeName: data.title,
        polygon: ensureCCW(data.polygon),
        targetSmall,
        targetLarge: 100 - targetSmall,
      },
    ],
  };
};

export const getMsUntilNextUtcMidnight = (now: Date = new Date()): number => {
  const nextUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  return Math.max(0, nextUtc - now.getTime());
};

export const formatCountdownHms = (ms: number): string => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
};

export type UgcPreset = {
  id: string;
  label: string;
  points: Point[];
};

export const UGC_PRESETS: readonly UgcPreset[] = [
  {
    id: 'diamond',
    label: 'Diamond',
    points: normalizeAndCenter(
      [
        { x: 0, y: -280 },
        { x: 240, y: 0 },
        { x: 0, y: 280 },
        { x: -240, y: 0 },
      ],
      640
    ),
  },
  {
    id: 'l-block',
    label: 'L-Block',
    points: normalizeAndCenter(
      [
        { x: -220, y: -240 },
        { x: 30, y: -240 },
        { x: 30, y: 10 },
        { x: 240, y: 10 },
        { x: 240, y: 240 },
        { x: -220, y: 240 },
      ],
      640
    ),
  },
  {
    id: 'arrow',
    label: 'Arrow',
    points: normalizeAndCenter(
      [
        { x: -260, y: -90 },
        { x: 30, y: -90 },
        { x: 30, y: -220 },
        { x: 270, y: 0 },
        { x: 30, y: 220 },
        { x: 30, y: 90 },
        { x: -260, y: 90 },
      ],
      640
    ),
  },
];

export const generateRandomUgcShape = (seed: number): Point[] => {
  const rng = createRng(hashString(`ugc-rand:${seed}`));
  if (rng() < 0.5) {
    const tpl =
      CONCAVE_TEMPLATES[Math.floor(rng() * CONCAVE_TEMPLATES.length)] ??
      CONCAVE_TEMPLATES[0];
    if (tpl) {
      const poly = transformPolygon(
        tpl.points,
        rng() * Math.PI * 2,
        rng() < 0.5,
        0.9 + rng() * 0.2,
        0.9 + rng() * 0.2
      );
      if (isSimplePolygon(poly, 50_000)) return poly;
    }
  }
  const poly = generateConvexPolygon(rng, 5 + Math.floor(rng() * 3), 0.3);
  return isSimplePolygon(poly, 50_000) ? poly : FALLBACK_ROUND_2;
};
