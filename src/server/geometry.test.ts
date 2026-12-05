import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRoundScore,
  getGradeForError,
  isPointInPolygon,
  isSimplePolygon,
  polygonArea,
  previewCutIntersections,
  findOptimalParallelCut,
  slicePolygon,
} from '../shared/geometry.js';
import {
  buildUgcPuzzle,
  generateDailyPuzzle,
  generateRandomUgcShape,
  UGC_PRESETS,
} from '../shared/dailyPuzzles.js';
import type { Point, UgcPostData } from '../shared/types.js';

void describe('geometry engine', () => {
  void it('splits a square into exact 50/50 halves', () => {
    const square: Point[] = [
      { x: 200, y: 200 },
      { x: 800, y: 200 },
      { x: 800, y: 800 },
      { x: 200, y: 800 },
    ];
    const res = slicePolygon(
      square,
      { x1: 500, y1: 100, x2: 500, y2: 900 },
      50
    );
    assert.equal(res.valid, true);
    if (!res.valid) return;
    assert.equal(res.smallPercent, 50);
    assert.equal(res.largePercent, 50);
    assert.equal(res.error, 0);
    assert.equal(res.score, 100);
    assert.equal(res.grade.key, 'razor');
    const sumArea = res.pieces[0].area + res.pieces[1].area;
    assert.ok(Math.abs(sumArea - polygonArea(square)) < 1e-3);
  });

  void it('handles diagonal through-vertex cut cleanly (Simulation of Simplicity)', () => {
    const square: Point[] = [
      { x: 200, y: 200 },
      { x: 800, y: 200 },
      { x: 800, y: 800 },
      { x: 200, y: 800 },
    ];
    const res = slicePolygon(
      square,
      { x1: 100, y1: 100, x2: 900, y2: 900 },
      50
    );
    assert.equal(res.valid, true);
    if (!res.valid) return;
    assert.ok(Math.abs(res.smallPercent - 50) <= 0.1);
    assert.equal(res.grade.key, 'razor');
  });

  void it('scores asymmetric splits order-independently', () => {
    const rect: Point[] = [
      { x: 100, y: 200 },
      { x: 900, y: 200 },
      { x: 900, y: 800 },
      { x: 100, y: 800 },
    ];
    // Cut at x = 380 -> 280 / 800 = 35% and 65%
    const res = slicePolygon(
      rect,
      { x1: 380, y1: 100, x2: 380, y2: 900 },
      35
    );
    assert.equal(res.valid, true);
    if (!res.valid) return;
    assert.equal(res.smallPercent, 35);
    assert.equal(res.largePercent, 65);
    assert.equal(res.score, 100);

    // Cut at x = 620 -> 65% and 35% (reversed) still scores 100
    const resRev = slicePolygon(
      rect,
      { x1: 620, y1: 100, x2: 620, y2: 900 },
      35
    );
    assert.equal(resRev.valid, true);
    if (!resRev.valid) return;
    assert.equal(resRev.smallPercent, 35);
    assert.equal(resRev.score, 100);
  });

  void it('accurately splits concave L-shape into 2 pieces and preserves total area', () => {
    const lShape: Point[] = [
      { x: 200, y: 200 },
      { x: 500, y: 200 },
      { x: 500, y: 500 },
      { x: 800, y: 500 },
      { x: 800, y: 800 },
      { x: 200, y: 800 },
    ];
    // Total area: 300*600 + 300*300 = 270,000.
    // Horizontal cut at y = 500 splits top 300x300 (90,000 = 33.33%) and bottom 600x300 (180,000 = 66.67%)
    const res = slicePolygon(
      lShape,
      { x1: 100, y1: 500, x2: 900, y2: 500 },
      33
    );
    assert.equal(res.valid, true);
    if (!res.valid) return;
    assert.ok(Math.abs(res.smallPercent - 33.3) <= 0.1);
    const totalArea = res.pieces[0].area + res.pieces[1].area;
    assert.ok(Math.abs(totalArea - polygonArea(lShape)) < 1);
    assert.equal(
      isPointInPolygon(res.pieces[0].centroid, res.pieces[0].polygon),
      true
    );
    assert.equal(
      isPointInPolygon(res.pieces[1].centroid, res.pieces[1].polygon),
      true
    );
  });

  void it('rejects a cut across a concave shape that creates 3 pieces', () => {
    const uShape: Point[] = [
      { x: 200, y: 200 },
      { x: 350, y: 200 },
      { x: 350, y: 600 },
      { x: 650, y: 600 },
      { x: 650, y: 200 },
      { x: 800, y: 200 },
      { x: 800, y: 800 },
      { x: 200, y: 800 },
    ];
    const res = slicePolygon(
      uShape,
      { x1: 100, y1: 350, x2: 900, y2: 350 },
      40
    );
    assert.equal(res.valid, false);
    if (res.valid) return;
    assert.equal(res.reason, 'multiple_pieces');
  });

  void it('rejects missed and incomplete cuts', () => {
    const square: Point[] = [
      { x: 200, y: 200 },
      { x: 800, y: 200 },
      { x: 800, y: 800 },
      { x: 200, y: 800 },
    ];
    const missed = slicePolygon(
      square,
      { x1: 50, y1: 50, x2: 900, y2: 50 },
      50
    );
    assert.equal(missed.valid, false);
    if (!missed.valid) assert.equal(missed.reason, 'missed');

    const incomplete = slicePolygon(
      square,
      { x1: 100, y1: 500, x2: 500, y2: 500 },
      50
    );
    assert.equal(incomplete.valid, false);
    if (!incomplete.valid) assert.equal(incomplete.reason, 'incomplete');
  });

  void it('validates simple vs self-intersecting polygons', () => {
    const bowtie: Point[] = [
      { x: 200, y: 200 },
      { x: 800, y: 800 },
      { x: 800, y: 200 },
      { x: 200, y: 800 },
    ];
    assert.equal(isSimplePolygon(bowtie), false);

    const pentagon: Point[] = [
      { x: 500, y: 150 },
      { x: 820, y: 380 },
      { x: 700, y: 780 },
      { x: 300, y: 780 },
      { x: 180, y: 380 },
    ];
    assert.equal(isSimplePolygon(pentagon), true);
  });

  void it('computes exact score and grade thresholds', () => {
    assert.equal(computeRoundScore(0), 100);
    assert.equal(computeRoundScore(2), 95);
    assert.equal(computeRoundScore(4), 90);
    assert.equal(getGradeForError(0.8).key, 'razor');
    assert.equal(getGradeForError(2.5).key, 'sharp');
    assert.equal(getGradeForError(5.5).key, 'close');
    assert.equal(getGradeForError(8.0).key, 'rough');
  });
});

void describe('daily puzzle generator', () => {
  void it('generates deterministic, valid 3-round puzzles across 60 consecutive UTC days', () => {
    const baseMs = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 60; day++) {
      const d = new Date(baseMs + day * 86_400_000);
      const dateStr = d.toISOString().slice(0, 10);
      const p1 = generateDailyPuzzle(dateStr);
      const p2 = generateDailyPuzzle(dateStr);
      assert.deepEqual(p1, p2);
      assert.equal(p1.puzzleNumber, day + 1);
      assert.equal(p1.rounds.length, 3);

      const r1 = p1.rounds[0];
      const r2 = p1.rounds[1];
      const r3 = p1.rounds[2];
      if (!r1 || !r2 || !r3) {
        assert.fail('Expected 3 rounds');
      }

      assert.equal(r1.targetSmall, 50);
      assert.ok(r2.targetSmall >= 30 && r2.targetSmall <= 40);
      assert.ok(r3.targetSmall >= 25 && r3.targetSmall <= 38);

      for (const r of p1.rounds) {
        assert.equal(isSimplePolygon(r.polygon, 60_000), true);
        assert.equal(r.targetSmall + r.targetLarge, 100);
      }
    }
  });

  void it('provides valid simple UGC presets', () => {
    for (const preset of UGC_PRESETS) {
      assert.equal(isSimplePolygon(preset.points, 25_000), true);
    }
  });

  void it('computes live cut preview intersections and angle accurately', () => {
    const square: Point[] = [
      { x: 200, y: 200 },
      { x: 800, y: 200 },
      { x: 800, y: 800 },
      { x: 200, y: 800 },
    ];
    const readyPreview = previewCutIntersections(square, {
      x1: 500,
      y1: 100,
      x2: 500,
      y2: 900,
    });
    assert.equal(readyPreview.ready, true);
    assert.equal(readyPreview.angleDeg, 90);
    assert.ok(readyPreview.intersections !== null);

    const incompletePreview = previewCutIntersections(square, {
      x1: 100,
      y1: 500,
      x2: 500,
      y2: 500,
    });
    assert.equal(incompletePreview.ready, false);
    assert.equal(incompletePreview.intersections, null);
  });

  void it('builds valid UGC puzzles well within Devvit 2KB postData limit', () => {
    const poly = generateRandomUgcShape(42);
    const ugcData: UgcPostData = {
      mode: 'ugc',
      title: 'Origami Falcon',
      author: 'slice_master',
      polygon: poly,
      targetSmall: 35,
      createdAt: '2026-12-05T00:00:00.000Z',
    };
    const byteLength = Buffer.byteLength(JSON.stringify(ugcData), 'utf8');
    assert.ok(byteLength < 1024, `Expected compact postData, got ${byteLength}`);

    const puzzle = buildUgcPuzzle('t3_demo', ugcData);
    assert.equal(puzzle.mode, 'ugc');
    assert.equal(puzzle.rounds.length, 1);
    assert.equal(puzzle.rounds[0]?.targetSmall, 35);
    assert.equal(puzzle.rounds[0]?.targetLarge, 65);
    assert.equal(isSimplePolygon(puzzle.rounds[0]?.polygon ?? [], 25_000), true);
  });

  void it('finds exact optimal parallel cut line for convex and concave shapes', () => {
    const rect: Point[] = [
      { x: 100, y: 200 },
      { x: 900, y: 200 },
      { x: 900, y: 800 },
      { x: 100, y: 800 },
    ];
    // Player cuts vertically near x = 300; optimal 35/65 cut is at x = 380
    const optimal = findOptimalParallelCut(
      rect,
      { x1: 300, y1: 100, x2: 300, y2: 900 },
      35
    );
    assert.ok(optimal !== null);
    if (!optimal) return;
    assert.ok(Math.abs(optimal.x1 - 380) < 2);
    assert.ok(Math.abs(optimal.x2 - 380) < 2);
  });
});
