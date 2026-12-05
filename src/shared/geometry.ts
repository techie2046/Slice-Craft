import type {
  CutLine,
  GradeInfo,
  Point,
  SlicePiece,
  SliceResult,
} from './types';

export const CANVAS_SIZE = 1000;
const EPS = 1e-6;
const MIN_DRAG_LENGTH = 20;
const MIN_PIECE_PERCENT = 0.5;
const MIN_POLYGON_AREA = 12_000;

export const signedPolygonArea = (polygon: readonly Point[]): number => {
  const n = polygon.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    if (!a || !b) continue;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
};

export const polygonArea = (polygon: readonly Point[]): number =>
  Math.abs(signedPolygonArea(polygon));

export const ensureCCW = (polygon: readonly Point[]): Point[] => {
  const copy = polygon.map((p) => ({ x: p.x, y: p.y }));
  if (signedPolygonArea(copy) < 0) {
    copy.reverse();
  }
  return copy;
};

export const polygonCentroid = (polygon: readonly Point[]): Point => {
  const n = polygon.length;
  if (n === 0) return { x: 500, y: 500 };
  const area2 = signedPolygonArea(polygon) * 2;
  if (Math.abs(area2) < EPS) {
    let sx = 0;
    let sy = 0;
    for (const p of polygon) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / n, y: sy / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    if (!a || !b) continue;
    const cross = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  return {
    x: cx / (3 * area2),
    y: cy / (3 * area2),
  };
};

export const isPointInPolygon = (
  point: Point,
  polygon: readonly Point[]
): boolean => {
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) continue;
    const intersect =
      pi.y > point.y !== pj.y > point.y &&
      point.x <
        ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (intersect) inside = !inside;
  }
  return inside;
};

export const computeLabelPoint = (polygon: readonly Point[]): Point => {
  const centroid = polygonCentroid(polygon);
  if (isPointInPolygon(centroid, polygon)) {
    return centroid;
  }

  // Fallback for concave shapes where centroid falls outside:
  // scan horizontal chords across bounding box and pick midpoint of widest interior span.
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  let bestPoint = centroid;
  let bestSpan = -1;
  const steps = 16;
  for (let s = 1; s < steps; s++) {
    const y = minY + ((maxY - minY) * s) / steps;
    const xs: number[] = [];
    const n = polygon.length;
    for (let i = 0; i < n; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % n];
      if (!a || !b) continue;
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        const t = (y - a.y) / (b.y - a.y);
        xs.push(a.x + t * (b.x - a.x));
      }
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = xs[k];
      const xEnd = xs[k + 1];
      if (xStart === undefined || xEnd === undefined) continue;
      const span = xEnd - xStart;
      if (span > bestSpan) {
        bestSpan = span;
        bestPoint = { x: (xStart + xEnd) * 0.5, y };
      }
    }
  }
  return bestPoint;
};

const cross2D = (a: Point, b: Point, c: Point): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const onSegment = (a: Point, b: Point, p: Point): boolean =>
  p.x <= Math.max(a.x, b.x) + EPS &&
  p.x >= Math.min(a.x, b.x) - EPS &&
  p.y <= Math.max(a.y, b.y) + EPS &&
  p.y >= Math.min(a.y, b.y) - EPS;

export const segmentsIntersect = (
  a1: Point,
  a2: Point,
  b1: Point,
  b2: Point
): boolean => {
  const d1 = cross2D(a1, a2, b1);
  const d2 = cross2D(a1, a2, b2);
  const d3 = cross2D(b1, b2, a1);
  const d4 = cross2D(b1, b2, a2);

  if (
    ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) &&
    ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))
  ) {
    return true;
  }

  if (Math.abs(d1) <= EPS && onSegment(a1, a2, b1)) return true;
  if (Math.abs(d2) <= EPS && onSegment(a1, a2, b2)) return true;
  if (Math.abs(d3) <= EPS && onSegment(b1, b2, a1)) return true;
  if (Math.abs(d4) <= EPS && onSegment(b1, b2, a2)) return true;

  return false;
};

export const isSimplePolygon = (
  polygon: readonly Point[],
  minArea: number = MIN_POLYGON_AREA
): boolean => {
  const n = polygon.length;
  if (n < 3) return false;

  for (let i = 0; i < n; i++) {
    const p = polygon[i];
    const next = polygon[(i + 1) % n];
    if (!p || !next) return false;
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      p.x < 10 ||
      p.x > CANVAS_SIZE - 10 ||
      p.y < 10 ||
      p.y > CANVAS_SIZE - 10
    ) {
      return false;
    }
    const dist = Math.hypot(next.x - p.x, next.y - p.y);
    if (dist < 15) return false;
  }

  for (let i = 0; i < n; i++) {
    const a1 = polygon[i];
    const a2 = polygon[(i + 1) % n];
    if (!a1 || !a2) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = polygon[j];
      const b2 = polygon[(j + 1) % n];
      if (!b1 || !b2) continue;
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return false;
      }
    }
  }

  return polygonArea(polygon) >= minArea;
};

export const getGradeForError = (error: number): GradeInfo => {
  if (error <= 1.0) {
    return { key: 'razor', label: 'RAZOR', emoji: '🟩' };
  }
  if (error <= 3.0) {
    return { key: 'sharp', label: 'SHARP', emoji: '🟨' };
  }
  if (error <= 6.0) {
    return { key: 'close', label: 'CLOSE', emoji: '🟧' };
  }
  return { key: 'rough', label: 'ROUGH', emoji: '🟥' };
};

export const computeRoundScore = (error: number): number =>
  Math.max(0, Number((100 - error * 2.5).toFixed(1)));

export const getRankTitle = (averageScore: number): string => {
  if (averageScore >= 96) return 'Master Drafter';
  if (averageScore >= 90) return 'Paper Surgeon';
  if (averageScore >= 80) return 'Precision Blade';
  if (averageScore >= 65) return 'Studio Apprentice';
  return 'Rough Cutter';
};

export const quantizeCutLine = (cut: CutLine): CutLine => ({
  x1: Math.round(cut.x1),
  y1: Math.round(cut.y1),
  x2: Math.round(cut.x2),
  y2: Math.round(cut.y2),
});

type EdgeIntersection = {
  edgeIndex: number;
  point: Point;
  tAlongLine: number;
};

export const slicePolygon = (
  rawPolygon: readonly Point[],
  cut: CutLine,
  targetSmall: number
): SliceResult => {
  const dx = cut.x2 - cut.x1;
  const dy = cut.y2 - cut.y1;
  const len = Math.hypot(dx, dy);

  if (!Number.isFinite(len) || len < MIN_DRAG_LENGTH) {
    return {
      valid: false,
      reason: 'too_short',
      message: 'Slice all the way across the shape',
    };
  }

  const polygon = ensureCCW(rawPolygon);
  const n = polygon.length;
  if (n < 3) {
    return {
      valid: false,
      reason: 'missed',
      message: 'Invalid shape geometry',
    };
  }

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  // Simulation of Simplicity: perturb line offset slightly if any vertex lies on the line.
  const baseSide = (p: Point): number =>
    (p.x - cut.x1) * nx + (p.y - cut.y1) * ny;

  let offset = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    const hasZero = polygon.some((p) => Math.abs(baseSide(p) + offset) < 1e-5);
    if (!hasZero) break;
    offset = (attempt + 1) * 1.7e-4 * (attempt % 2 === 0 ? 1 : -1);
  }

  const sides = polygon.map((p) => baseSide(p) + offset);
  const intersections: EdgeIntersection[] = [];

  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    const sa = sides[i];
    const sb = sides[(i + 1) % n];
    if (!a || !b || sa === undefined || sb === undefined) continue;

    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) {
      const alpha = sa / (sa - sb);
      const ix = a.x + alpha * (b.x - a.x);
      const iy = a.y + alpha * (b.y - a.y);
      const tAlongLine = (ix - cut.x1) * ux + (iy - cut.y1) * uy;
      intersections.push({
        edgeIndex: i,
        point: { x: ix, y: iy },
        tAlongLine,
      });
    }
  }

  if (intersections.length === 0) {
    return {
      valid: false,
      reason: 'missed',
      message: 'Slice all the way across the shape',
    };
  }

  // Ensure the user's dragged segment starts before the first crossing and ends after the last.
  for (const hit of intersections) {
    if (hit.tAlongLine < -1 || hit.tAlongLine > len + 1) {
      return {
        valid: false,
        reason: 'incomplete',
        message: 'Slice all the way across the shape',
      };
    }
  }

  if (intersections.length !== 2) {
    return {
      valid: false,
      reason: 'multiple_pieces',
      message: 'Cut must split the shape into exactly 2 pieces',
    };
  }

  const hit0 = intersections[0];
  const hit1 = intersections[1];
  if (!hit0 || !hit1) {
    return {
      valid: false,
      reason: 'missed',
      message: 'Slice all the way across the shape',
    };
  }

  // Build the two simple polygons split along chord (hit0.point, hit1.point).
  const polyA: Point[] = [hit0.point];
  for (let idx = hit0.edgeIndex + 1; idx <= hit1.edgeIndex; idx++) {
    const v = polygon[idx];
    if (v) polyA.push({ x: v.x, y: v.y });
  }
  polyA.push(hit1.point);

  const polyB: Point[] = [hit1.point];
  for (let idx = hit1.edgeIndex + 1; idx < n; idx++) {
    const v = polygon[idx];
    if (v) polyB.push({ x: v.x, y: v.y });
  }
  for (let idx = 0; idx <= hit0.edgeIndex; idx++) {
    const v = polygon[idx];
    if (v) polyB.push({ x: v.x, y: v.y });
  }
  polyB.push(hit0.point);

  const areaA = polygonArea(polyA);
  const areaB = polygonArea(polyB);
  const totalArea = areaA + areaB;

  if (totalArea < EPS) {
    return {
      valid: false,
      reason: 'sliver',
      message: 'Slice all the way across the shape',
    };
  }

  const percentA = (areaA / totalArea) * 100;
  const percentB = 100 - percentA;

  if (Math.min(percentA, percentB) < MIN_PIECE_PERCENT) {
    return {
      valid: false,
      reason: 'sliver',
      message: 'Cut too close to the edge — slice deeper',
    };
  }

  const labelA = computeLabelPoint(polyA);
  const labelB = computeLabelPoint(polyB);

  const signA: 1 | -1 = baseSide(labelA) >= 0 ? 1 : -1;
  const signB: 1 | -1 = signA === 1 ? -1 : 1;

  const pieceA: SlicePiece = {
    polygon: polyA,
    area: areaA,
    percent: Number(percentA.toFixed(1)),
    centroid: labelA,
    normalSign: signA,
  };

  const pieceB: SlicePiece = {
    polygon: polyB,
    area: areaB,
    percent: Number(percentB.toFixed(1)),
    centroid: labelB,
    normalSign: signB,
  };

  // Order pieces consistently: normalSign === 1 first, -1 second.
  const pieces: [SlicePiece, SlicePiece] =
    pieceA.normalSign === 1 ? [pieceA, pieceB] : [pieceB, pieceA];

  const smallPercent = Number(Math.min(percentA, percentB).toFixed(1));
  const largePercent = Number((100 - smallPercent).toFixed(1));
  const exactSmall = Math.min(percentA, percentB);
  const error = Number(Math.abs(exactSmall - targetSmall).toFixed(2));
  const score = computeRoundScore(error);
  const grade = getGradeForError(error);

  return {
    valid: true,
    pieces,
    intersections: [hit0.point, hit1.point],
    normal: { x: nx, y: ny },
    smallPercent,
    largePercent,
    error,
    score,
    grade,
  };
};

export type CutPreview = {
  ready: boolean;
  intersections: [Point, Point] | null;
  angleDeg: number;
};

/**
 * Computes live edge intersections while dragging without exposing split areas.
 */
export const previewCutIntersections = (
  rawPolygon: readonly Point[],
  cut: CutLine
): CutPreview => {
  const dx = cut.x2 - cut.x1;
  const dy = cut.y2 - cut.y1;
  const len = Math.hypot(dx, dy);
  const rawAngle = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
  const angleDeg = ((rawAngle % 180) + 180) % 180;

  if (!Number.isFinite(len) || len < MIN_DRAG_LENGTH) {
    return { ready: false, intersections: null, angleDeg };
  }

  const polygon = ensureCCW(rawPolygon);
  const n = polygon.length;
  if (n < 3) {
    return { ready: false, intersections: null, angleDeg };
  }

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const baseSide = (p: Point): number =>
    (p.x - cut.x1) * nx + (p.y - cut.y1) * ny;

  let offset = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (!polygon.some((p) => Math.abs(baseSide(p) + offset) < 1e-5)) break;
    offset = (attempt + 1) * 1.7e-4 * (attempt % 2 === 0 ? 1 : -1);
  }

  const hits: Array<{ point: Point; tAlongLine: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    if (!a || !b) continue;
    const sa = baseSide(a) + offset;
    const sb = baseSide(b) + offset;
    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) {
      const alpha = sa / (sa - sb);
      const ix = a.x + alpha * (b.x - a.x);
      const iy = a.y + alpha * (b.y - a.y);
      const tAlongLine = (ix - cut.x1) * ux + (iy - cut.y1) * uy;
      hits.push({ point: { x: ix, y: iy }, tAlongLine });
    }
  }

  if (hits.length !== 2 || !hits[0] || !hits[1]) {
    return { ready: false, intersections: null, angleDeg };
  }

  const complete = hits.every(
    (h) => h.tAlongLine >= -1 && h.tAlongLine <= len + 1
  );
  if (!complete) {
    return { ready: false, intersections: null, angleDeg };
  }

  return {
    ready: true,
    intersections: [hits[0].point, hits[1].point],
    angleDeg,
  };
};

/**
 * Finds the closest parallel cut line along the player's drag angle
 * that achieves the exact target split ratio (for post-cut visual feedback).
 */
export const findOptimalParallelCut = (
  rawPolygon: readonly Point[],
  playerCut: CutLine,
  targetSmall: number
): CutLine | null => {
  const dx = playerCut.x2 - playerCut.x1;
  const dy = playerCut.y2 - playerCut.y1;
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < MIN_DRAG_LENGTH) return null;

  const polygon = ensureCCW(rawPolygon);
  if (polygon.length < 3) return null;

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  let minD = Infinity;
  let maxD = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  for (const p of polygon) {
    const d = p.x * nx + p.y * ny;
    const u = p.x * ux + p.y * uy;
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
  }

  const midU = (minU + maxU) * 0.5;
  const playerD = playerCut.x1 * nx + playerCut.y1 * ny;

  const makeLineAt = (d: number): CutLine => {
    const cx = nx * d + ux * midU;
    const cy = ny * d + uy * midU;
    return {
      x1: cx - ux * 1200,
      y1: cy - uy * 1200,
      x2: cx + ux * 1200,
      y2: cy + uy * 1200,
    };
  };

  // Evaluate fraction of polygon on the +normal side (monotonic decreasing with d)
  const searchTarget = (targetPlusPercent: number): { d: number; line: CutLine } | null => {
    let lo = minD + 1;
    let hi = maxD - 1;
    let bestLine: CutLine | null = null;
    let bestD = (lo + hi) * 0.5;
    let bestErr = Infinity;

    for (let iter = 0; iter < 18; iter++) {
      const mid = (lo + hi) * 0.5;
      const line = makeLineAt(mid);
      const res = slicePolygon(polygon, line, targetSmall);
      if (res.valid) {
        // pieces[0] is always normalSign === 1 (+n side)
        const plusPct = res.pieces[0].percent;
        const err = Math.abs(plusPct - targetPlusPercent);
        if (err < bestErr) {
          bestErr = err;
          bestD = mid;
          bestLine = {
            x1: res.intersections[0].x,
            y1: res.intersections[0].y,
            x2: res.intersections[1].x,
            y2: res.intersections[1].y,
          };
        }
        if (plusPct > targetPlusPercent) {
          lo = mid;
        } else {
          hi = mid;
        }
      } else {
        // Shrink gently toward center if a concave notch causes >2 intersections
        lo = lo + (mid - lo) * 0.25;
        hi = hi - (hi - mid) * 0.25;
      }
    }

    if (!bestLine || bestErr > 1.2) return null;
    return { d: bestD, line: bestLine };
  };

  const candA = searchTarget(targetSmall);
  const candB =
    targetSmall === 50 ? null : searchTarget(100 - targetSmall);

  if (candA && candB) {
    return Math.abs(candA.d - playerD) <= Math.abs(candB.d - playerD)
      ? candA.line
      : candB.line;
  }
  return candA?.line ?? candB?.line ?? null;
};

export const polygonToSvgPoints = (polygon: readonly Point[]): string =>
  polygon.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
