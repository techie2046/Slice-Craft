import { navigateTo, showToast } from '@devvit/web/client';
import {
  useCallback,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from 'react';
import {
  generateRandomUgcShape,
  UGC_PRESETS,
} from '../../shared/dailyPuzzles';
import {
  CANVAS_SIZE,
  ensureCCW,
  isSimplePolygon,
  polygonArea,
  polygonToSvgPoints,
} from '../../shared/geometry';
import type { Point } from '../../shared/types';
import { createUgcApi } from '../utils/api';
import { playClick, playDragTick, playSnip, playThud } from '../utils/sound';

type UgcEditorProps = {
  onBack: () => void;
};

const MAX_VERTICES = 8;
const MIN_VERTICES = 4;

export const UgcEditor = ({ onBack }: UgcEditorProps) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingVertexIdx = useRef<number | null>(null);

  const [points, setPoints] = useState<Point[]>(() =>
    generateRandomUgcShape(Math.floor(Date.now() % 10000))
  );
  const [targetSmall, setTargetSmall] = useState<number>(35);
  const [title, setTitle] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [createdPostUrl, setCreatedPostUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isValidShape =
    points.length >= MIN_VERTICES &&
    points.length <= MAX_VERTICES &&
    isSimplePolygon(points, 25_000);

  const boardAreaPercent =
    points.length >= 3
      ? Math.round((polygonArea(points) / (CANVAS_SIZE * CANVAS_SIZE)) * 100)
      : 0;

  const clientToSvg = useCallback((clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scale = Math.min(rect.width / CANVAS_SIZE, rect.height / CANVAS_SIZE);
    const offsetX = rect.left + (rect.width - CANVAS_SIZE * scale) * 0.5;
    const offsetY = rect.top + (rect.height - CANVAS_SIZE * scale) * 0.5;
    const rawX = (clientX - offsetX) / scale;
    const rawY = (clientY - offsetY) / scale;
    const snap = (v: number) =>
      Math.max(70, Math.min(CANVAS_SIZE - 70, Math.round(v / 20) * 20));
    return { x: snap(rawX), y: snap(rawY) };
  }, []);

  const handleSvgPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (createdPostUrl) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    if (!pt) return;
    setErrorMsg(null);

    const hitIdx = points.findIndex(
      (v) => Math.hypot(v.x - pt.x, v.y - pt.y) < 42
    );
    if (hitIdx !== -1) {
      draggingVertexIdx.current = hitIdx;
      e.currentTarget.setPointerCapture(e.pointerId);
      playClick();
      return;
    }

    if (points.length >= MAX_VERTICES) {
      playThud();
      setErrorMsg(`Max ${MAX_VERTICES} points — drag a vertex or Undo`);
      return;
    }

    playClick();
    setPoints((prev) => [...prev, pt]);
  };

  const handleSvgPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const idx = draggingVertexIdx.current;
    if (idx === null) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    if (!pt) return;
    playDragTick();
    setPoints((prev) => prev.map((p, i) => (i === idx ? pt : p)));
  };

  const handleSvgPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    if (draggingVertexIdx.current !== null) {
      draggingVertexIdx.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleRandomize = () => {
    playClick();
    setErrorMsg(null);
    setPoints(generateRandomUgcShape(Math.floor(Math.random() * 100_000)));
  };

  const handleUndo = () => {
    playClick();
    setErrorMsg(null);
    setPoints((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    playClick();
    setErrorMsg(null);
    setPoints([]);
  };

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      playThud();
      setErrorMsg('Enter a challenge title (3+ characters)');
      return;
    }
    if (!isValidShape) {
      playThud();
      setErrorMsg('Place 4–8 non-crossing points with open interior area');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await createUgcApi({
        title: cleanTitle,
        polygon: ensureCCW(points),
        targetSmall,
      });
      playSnip();
      setCreatedPostUrl(res.postUrl);
      showToast({ text: 'Challenge posted to subreddit!', appearance: 'success' });
    } catch (err) {
      playThud();
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to post challenge'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col justify-between gap-1.5 overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => {
            playClick();
            onBack();
          }}
          className="riso-btn rounded-lg bg-[#F6F1E7] px-2.5 py-1 text-xs font-bold text-[#1E1B18]"
        >
          ← Back
        </button>

        <div className="font-mono-draft text-[11px] font-bold text-[#5A5249]">
          {points.length}/{MAX_VERTICES} PTS · {boardAreaPercent}% AREA
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={points.length === 0 || Boolean(createdPostUrl)}
            className="riso-btn rounded-lg bg-[#F6F1E7] px-2 py-1 text-xs font-bold text-[#1E1B18]"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={points.length === 0 || Boolean(createdPostUrl)}
            className="riso-btn rounded-lg bg-[#F6F1E7] px-2 py-1 text-xs font-bold text-[#1E1B18]"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Quick Starter Presets + Randomize */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {UGC_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={Boolean(createdPostUrl)}
            onClick={() => {
              playClick();
              setErrorMsg(null);
              setPoints(preset.points);
            }}
            className="riso-btn shrink-0 rounded-md bg-[#EDE5D4] px-2 py-0.5 text-[11px] font-bold text-[#1E1B18]"
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleRandomize}
          disabled={Boolean(createdPostUrl)}
          className="riso-btn ml-auto shrink-0 rounded-md bg-[#D89A46] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1E1B18]"
        >
          Randomize
        </button>
      </div>

      {/* Drafting Grid Canvas */}
      <div className="riso-card relative flex min-h-0 flex-1 items-center justify-center rounded-xl p-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          style={{ touchAction: 'none' }}
          className="h-full max-h-full w-full max-w-full cursor-crosshair"
          aria-label="Shape creator grid"
        >
          {[200, 350, 500, 650, 800].map((v) => (
            <g key={v} stroke="#DFD6C5" strokeWidth="2">
              <line x1={v} y1="60" x2={v} y2="940" />
              <line x1="60" y1={v} x2="940" y2={v} />
            </g>
          ))}

          {points.length >= 3 && (
            <polygon
              points={polygonToSvgPoints(points)}
              fill={isValidShape ? '#2E6F65' : '#E04F33'}
              fillOpacity={isValidShape ? 0.85 : 0.25}
              stroke="#1E1B18"
              strokeWidth="5"
              strokeLinejoin="round"
            />
          )}

          {points.length === 2 && (
            <polyline
              points={polygonToSvgPoints(points)}
              fill="none"
              stroke="#1E1B18"
              strokeWidth="5"
              strokeDasharray="10 8"
            />
          )}

          {points.map((pt, idx) => (
            <g key={idx} transform={`translate(${pt.x}, ${pt.y})`}>
              <circle
                r="18"
                fill="#F6F1E7"
                stroke="#1E1B18"
                strokeWidth="4"
              />
              <circle r="7" fill="#E04F33" />
            </g>
          ))}

          {points.length === 0 && (
            <text
              x="500"
              y="510"
              textAnchor="middle"
              fill="#5A5249"
              fontSize="34"
              fontWeight="700"
            >
              Tap 4–8 points or choose a preset
            </text>
          )}
        </svg>

        {errorMsg && (
          <div className="toast-in font-mono-draft absolute bottom-2 left-1/2 rounded-lg border-2 border-[#1E1B18] bg-[#E04F33] px-3 py-1 text-xs font-bold whitespace-nowrap text-[#F6F1E7] shadow-[2px_2px_0_#1E1B18]">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Controls Form */}
      {createdPostUrl ? (
        <div className="riso-card flex items-center justify-between gap-3 rounded-xl bg-[#EDE5D4] p-2.5">
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-[#2E6F65]">
              Challenge Published!
            </div>
            <div className="truncate text-xs text-[#5A5249]">
              {title.trim()} ({targetSmall}/{100 - targetSmall})
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigateTo(createdPostUrl)}
            className="riso-btn shrink-0 rounded-xl bg-[#E04F33] px-4 py-2 text-xs font-extrabold text-[#F6F1E7]"
          >
            Open Post →
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handlePublish(e)}
          className="riso-card flex flex-col gap-2 rounded-xl p-2.5"
        >
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="target-slider"
              className="text-xs font-extrabold whitespace-nowrap text-[#1E1B18]"
            >
              Target Split:
            </label>
            <input
              id="target-slider"
              type="range"
              min={20}
              max={50}
              value={targetSmall}
              onChange={(e) => setTargetSmall(Number(e.target.value))}
              className="riso-slider flex-1"
            />
            <span className="font-mono-draft rounded-md border border-[#1E1B18] bg-[#EDE5D4] px-2 py-0.5 text-xs font-extrabold">
              {targetSmall}/{100 - targetSmall}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={title}
              maxLength={60}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. Origami Falcon)"
              className="min-w-0 flex-1 rounded-lg border-2 border-[#1E1B18] bg-[#F6F1E7] px-2.5 py-1.5 text-xs font-semibold text-[#1E1B18] placeholder:text-[#5A5249]/70 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || !isValidShape}
              className="riso-btn shrink-0 rounded-lg bg-[#E04F33] px-3.5 py-1.5 text-xs font-extrabold text-[#F6F1E7]"
            >
              {submitting ? 'Posting...' : 'Post to Subreddit'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
