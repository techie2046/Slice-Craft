import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import {
  CANVAS_SIZE,
  findOptimalParallelCut,
  polygonToSvgPoints,
  previewCutIntersections,
  slicePolygon,
} from '../../shared/geometry';
import type { CutLine, Point, PuzzleRound, SliceResult } from '../../shared/types';
import {
  playChime,
  playDragTick,
  playSnip,
  playThud,
} from '../utils/sound';

type DraftingBoardProps = {
  round: PuzzleRound;
  showOnboardingHint: boolean;
  crowdCuts: readonly CutLine[];
  disabled?: boolean;
  invalidPulseKey?: number;
  onValidSlice: (
    cutLine: CutLine,
    result: Extract<SliceResult, { valid: true }>
  ) => void;
  onInvalidSlice: (message: string) => void;
  revealedSlice: Extract<SliceResult, { valid: true }> | null;
  revealedCutLine: CutLine | null;
};

const extendLineToBounds = (cut: CutLine): CutLine => {
  const dx = cut.x2 - cut.x1;
  const dy = cut.y2 - cut.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return cut;
  const ux = dx / len;
  const uy = dy / len;
  return {
    x1: cut.x1 - ux * 1200,
    y1: cut.y1 - uy * 1200,
    x2: cut.x2 + ux * 1200,
    y2: cut.y2 + uy * 1200,
  };
};

export const DraftingBoard = ({
  round,
  showOnboardingHint,
  crowdCuts,
  disabled = false,
  invalidPulseKey = 0,
  onValidSlice,
  onInvalidSlice,
  revealedSlice,
  revealedCutLine,
}: DraftingBoardProps) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const activePointerId = useRef<number | null>(null);

  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [dragCurrent, setDragCurrent] = useState<Point | null>(null);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [nudgeActive, setNudgeActive] = useState(false);

  useEffect(() => {
    if (invalidPulseKey <= 0) return;
    const startTimer = window.setTimeout(() => setNudgeActive(true), 0);
    const endTimer = window.setTimeout(() => setNudgeActive(false), 220);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(endTimer);
    };
  }, [invalidPulseKey]);

  const clientToSvgPoint = useCallback((clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scale = Math.min(rect.width / CANVAS_SIZE, rect.height / CANVAS_SIZE);
    const offsetX = rect.left + (rect.width - CANVAS_SIZE * scale) * 0.5;
    const offsetY = rect.top + (rect.height - CANVAS_SIZE * scale) * 0.5;
    return {
      x: Math.max(0, Math.min(CANVAS_SIZE, (clientX - offsetX) / scale)),
      y: Math.max(0, Math.min(CANVAS_SIZE, (clientY - offsetY) / scale)),
    };
  }, []);

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (disabled || revealedSlice) return;
    if (activePointerId.current !== null) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerId.current = e.pointerId;
    setHintDismissed(true);
    setDragStart(pt);
    setDragCurrent(pt);
    playDragTick();
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    if (!dragStart) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    setDragCurrent(pt);
    playDragTick();
  };

  const finishDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const start = dragStart;
    const end = clientToSvgPoint(e.clientX, e.clientY) ?? dragCurrent;
    setDragStart(null);
    setDragCurrent(null);

    if (!start || !end) return;

    const cutLine: CutLine = {
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
    };

    const result = slicePolygon(round.polygon, cutLine, round.targetSmall);
    if (!result.valid) {
      playThud();
      onInvalidSlice(result.message);
      return;
    }

    playSnip();
    if (result.score >= 95) {
      playChime(true);
    } else if (result.score >= 85) {
      playChime(false);
    }
    onValidSlice(cutLine, result);
  };

  const handlePointerCancel = (e: PointerEvent<SVGSVGElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    setDragStart(null);
    setDragCurrent(null);
  };

  const secondPieceFill = round.roundIndex === 2 ? '#C95D42' : '#D89A46';
  const separationDist = 26;
  const activeCut =
    dragStart && dragCurrent
      ? {
          x1: dragStart.x,
          y1: dragStart.y,
          x2: dragCurrent.x,
          y2: dragCurrent.y,
        }
      : null;
  const activeGuide = activeCut ? extendLineToBounds(activeCut) : null;
  const livePreview = activeCut
    ? previewCutIntersections(round.polygon, activeCut)
    : null;

  const cutMidpoint = revealedSlice
    ? {
        x:
          (revealedSlice.intersections[0].x +
            revealedSlice.intersections[1].x) *
          0.5,
        y:
          (revealedSlice.intersections[0].y +
            revealedSlice.intersections[1].y) *
          0.5,
      }
    : null;

  const optimalGhostCut =
    revealedSlice && revealedCutLine && revealedSlice.error > 0.4
      ? findOptimalParallelCut(
          round.polygon,
          revealedCutLine,
          round.targetSmall
        )
      : null;

  return (
    <div
      className={`relative flex h-full w-full items-center justify-center ${
        nudgeActive ? 'board-nudge' : ''
      }`}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={handlePointerCancel}
        style={{ touchAction: 'none' }}
        className="h-full max-h-full w-full max-w-full cursor-crosshair select-none"
        aria-label={`Drafting canvas for ${round.shapeName}`}
      >
        <defs>
          <clipPath id={`shape-clip-${round.roundIndex}`}>
            <polygon points={polygonToSvgPoints(round.polygon)} />
          </clipPath>
          <pattern
            id="riso-hatch"
            width="14"
            height="14"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="14"
              stroke="#1E1B18"
              strokeOpacity="0.09"
              strokeWidth="1.6"
            />
          </pattern>
        </defs>

        {/* Faint drafting frame & corner registration crosshairs */}
        <rect
          x="32"
          y="32"
          width="936"
          height="936"
          rx="14"
          fill="#F6F1E7"
          fillOpacity="0.45"
          stroke="#1E1B18"
          strokeOpacity="0.18"
          strokeWidth="2"
          strokeDasharray="6 8"
        />
        {[
          [56, 56],
          [944, 56],
          [56, 944],
          [944, 944],
        ].map(([cx, cy], idx) => (
          <g key={idx} stroke="#1E1B18" strokeOpacity="0.32" strokeWidth="2">
            <line x1={(cx ?? 0) - 10} y1={cy} x2={(cx ?? 0) + 10} y2={cy} />
            <line x1={cx} y1={(cy ?? 0) - 10} x2={cx} y2={(cy ?? 0) + 10} />
          </g>
        ))}

        {/* Unsliced shape */}
        {!revealedSlice && (
          <g>
            {/* Subtle risograph ink registration shadow */}
            <polygon
              points={polygonToSvgPoints(round.polygon)}
              transform="translate(8, 8)"
              fill="#1E1B18"
              fillOpacity="0.14"
            />
            <polygon
              points={polygonToSvgPoints(round.polygon)}
              fill="#2E6F65"
              stroke="#1E1B18"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            <polygon
              points={polygonToSvgPoints(round.polygon)}
              fill="url(#riso-hatch)"
              pointerEvents="none"
            />
          </g>
        )}

        {/* First-time Round 1 animated onboarding hint */}
        {showOnboardingHint && !hintDismissed && !revealedSlice && (
          <g pointerEvents="none">
            <line
              x1="150"
              y1="565"
              x2="850"
              y2="435"
              stroke="#E04F33"
              strokeWidth="5"
              strokeDasharray="16 12"
              strokeLinecap="round"
              className="hint-dash"
            />
            <circle
              cx="150"
              cy="565"
              r="11"
              fill="#F6F1E7"
              stroke="#E04F33"
              strokeWidth="4"
            />
            <circle
              cx="850"
              cy="435"
              r="11"
              fill="#E04F33"
              stroke="#1E1B18"
              strokeWidth="3"
            />
            <g transform="translate(500, 882)">
              <rect
                x="-190"
                y="-26"
                width="380"
                height="48"
                rx="24"
                fill="#1E1B18"
              />
              <text
                x="0"
                y="6"
                textAnchor="middle"
                fill="#F6F1E7"
                fontSize="26"
                fontWeight="700"
                letterSpacing="0.04em"
              >
                DRAG ACROSS TO SLICE
              </text>
            </g>
          </g>
        )}

        {/* Separated halves with spring physics after valid cut */}
        {revealedSlice && (
          <g>
            {revealedSlice.pieces.map((piece, idx) => {
              const dx = revealedSlice.normal.x * separationDist * piece.normalSign;
              const dy = revealedSlice.normal.y * separationDist * piece.normalSign;
              const fill = idx === 0 ? '#2E6F65' : secondPieceFill;

              return (
                <g
                  key={idx}
                  className="piece-spring"
                  style={
                    {
                      '--split-x': `${dx.toFixed(1)}px`,
                      '--split-y': `${dy.toFixed(1)}px`,
                    } as Record<string, string>
                  }
                >
                  <polygon
                    points={polygonToSvgPoints(piece.polygon)}
                    transform="translate(6, 6)"
                    fill="#1E1B18"
                    fillOpacity="0.16"
                  />
                  <polygon
                    points={polygonToSvgPoints(piece.polygon)}
                    fill={fill}
                    stroke="#1E1B18"
                    strokeWidth="5"
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={polygonToSvgPoints(piece.polygon)}
                    fill="url(#riso-hatch)"
                  />
                  {/* Exact percentage pill at guaranteed-interior centroid */}
                  <g
                    transform={`translate(${piece.centroid.x.toFixed(1)}, ${piece.centroid.y.toFixed(1)})`}
                  >
                    <rect
                      x="-68"
                      y="-24"
                      width="136"
                      height="48"
                      rx="10"
                      fill="#F6F1E7"
                      stroke="#1E1B18"
                      strokeWidth="3.5"
                    />
                    <text
                      x="0"
                      y="10"
                      textAnchor="middle"
                      fill="#1E1B18"
                      fontSize="30"
                      fontWeight="800"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {piece.percent.toFixed(1)}%
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Translucent community crowd cut lines overlaid after player slices */}
            {crowdCuts.length > 0 && (
              <g pointerEvents="none" opacity="0.65">
                {crowdCuts.map((c, idx) => (
                  <line
                    key={idx}
                    x1={c.x1}
                    y1={c.y1}
                    x2={c.x2}
                    y2={c.y2}
                    stroke="#E04F33"
                    strokeWidth="3.5"
                    strokeOpacity="0.28"
                    strokeLinecap="round"
                  />
                ))}
              </g>
            )}

            {/* Player's final cut line */}
            {revealedCutLine && (
              <line
                x1={revealedSlice.intersections[0].x}
                y1={revealedSlice.intersections[0].y}
                x2={revealedSlice.intersections[1].x}
                y2={revealedSlice.intersections[1].y}
                stroke="#1E1B18"
                strokeWidth="4.5"
                strokeDasharray="10 8"
                strokeLinecap="round"
              />
            )}

            {/* Parallel Optimal Cut Ghost Line (shows exact target line along your angle) */}
            {optimalGhostCut && (
              <g pointerEvents="none">
                <line
                  x1={optimalGhostCut.x1}
                  y1={optimalGhostCut.y1}
                  x2={optimalGhostCut.x2}
                  y2={optimalGhostCut.y2}
                  stroke="#D89A46"
                  strokeWidth="5"
                  strokeDasharray="12 8"
                  strokeLinecap="round"
                />
                <circle
                  cx={optimalGhostCut.x1}
                  cy={optimalGhostCut.y1}
                  r="7"
                  fill="#D89A46"
                  stroke="#1E1B18"
                  strokeWidth="2.5"
                />
                <circle
                  cx={optimalGhostCut.x2}
                  cy={optimalGhostCut.y2}
                  r="7"
                  fill="#D89A46"
                  stroke="#1E1B18"
                  strokeWidth="2.5"
                />
              </g>
            )}

            {/* Geometric Razor spark burst for 95%+ accuracy cuts */}
            {revealedSlice.grade.key === 'razor' && cutMidpoint && (
              <g
                pointerEvents="none"
                transform={`translate(${cutMidpoint.x.toFixed(1)}, ${cutMidpoint.y.toFixed(1)})`}
              >
                <circle
                  r="52"
                  fill="none"
                  stroke="#E04F33"
                  strokeWidth="5"
                  strokeDasharray="14 14"
                  className="spark-burst"
                />
              </g>
            )}
          </g>
        )}

        {/* Active dragging blade & drafting guide */}
        {dragStart && dragCurrent && activeGuide && (
          <g pointerEvents="none">
            {/* Infinite faint dashed drafting guide */}
            <line
              x1={activeGuide.x1}
              y1={activeGuide.y1}
              x2={activeGuide.x2}
              y2={activeGuide.y2}
              stroke={livePreview?.ready ? '#2E6F65' : '#E04F33'}
              strokeWidth="2.5"
              strokeOpacity="0.4"
              strokeDasharray="10 10"
            />
            {/* Active Vermilion ink blade */}
            <line
              x1={dragStart.x}
              y1={dragStart.y}
              x2={dragCurrent.x}
              y2={dragCurrent.y}
              stroke="#E04F33"
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            {/* Live entry/exit edge intersection dots (visual confirmation without area spoiler) */}
            {livePreview?.ready && livePreview.intersections && (
              <g>
                {livePreview.intersections.map((hit, i) => (
                  <g key={i} transform={`translate(${hit.x}, ${hit.y})`}>
                    <circle
                      r="11"
                      fill="#D89A46"
                      stroke="#1E1B18"
                      strokeWidth="3.5"
                    />
                  </g>
                ))}
              </g>
            )}
            {/* Start crosshair + drafting angle pill */}
            <g transform={`translate(${dragStart.x}, ${dragStart.y})`}>
              <circle
                r="13"
                fill="#F6F1E7"
                stroke="#E04F33"
                strokeWidth="4"
              />
              <circle r="4" fill="#1E1B18" />
              {livePreview && (
                <g transform="translate(0, -34)">
                  <rect
                    x="-46"
                    y="-16"
                    width="92"
                    height="28"
                    rx="7"
                    fill={livePreview.ready ? '#2E6F65' : '#1E1B18'}
                    stroke="#1E1B18"
                    strokeWidth="2.5"
                  />
                  <text
                    x="0"
                    y="4"
                    textAnchor="middle"
                    fill="#F6F1E7"
                    fontSize="18"
                    fontWeight="800"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {livePreview.angleDeg}°{livePreview.ready ? ' ✓' : ''}
                  </text>
                </g>
              )}
            </g>
            {/* Current tip crosshair (large halo stays visible around fingertip) */}
            <g transform={`translate(${dragCurrent.x}, ${dragCurrent.y})`}>
              <circle
                r="26"
                fill="#E04F33"
                fillOpacity="0.14"
                stroke="#E04F33"
                strokeWidth="3"
                strokeDasharray="6 4"
              />
              <circle
                r="8"
                fill="#F6F1E7"
                stroke="#1E1B18"
                strokeWidth="3"
              />
              <line x1="-32" y1="0" x2="-12" y2="0" stroke="#1E1B18" strokeWidth="3" />
              <line x1="12" y1="0" x2="32" y2="0" stroke="#1E1B18" strokeWidth="3" />
              <line x1="0" y1="-32" x2="0" y2="-12" stroke="#1E1B18" strokeWidth="3" />
              <line x1="0" y1="12" x2="0" y2="32" stroke="#1E1B18" strokeWidth="3" />
            </g>
          </g>
        )}
      </svg>
    </div>
  );
};
