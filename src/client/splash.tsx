import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  formatCountdownHms,
  formatPuzzleNumber,
  generateDailyPuzzle,
  getMsUntilNextUtcMidnight,
} from '../shared/dailyPuzzles';
import { CANVAS_SIZE, polygonToSvgPoints } from '../shared/geometry';
import type { InitPayload } from '../shared/types';
import { PaperGrainOverlay } from './components/PaperGrainOverlay';
import { fetchInit } from './utils/api';

const FALLBACK_DAILY = generateDailyPuzzle();

export const Splash = () => {
  const [initData, setInitData] = useState<InitPayload | null>(null);
  const [countdown, setCountdown] = useState(() =>
    formatCountdownHms(getMsUntilNextUtcMidnight())
  );

  useEffect(() => {
    let active = true;
    void fetchInit()
      .then((data) => {
        if (active) setInitData(data);
      })
      .catch((err) => {
        console.warn('Splash init fetch failed:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(formatCountdownHms(getMsUntilNextUtcMidnight()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const puzzle = initData?.puzzle ?? FALLBACK_DAILY;
  const round1 = puzzle.rounds[0] ?? FALLBACK_DAILY.rounds[0];
  const playerCount = initData?.playerCount ?? 0;
  const topLeader = initData?.topLeader ?? null;
  const streak = initData?.streak ?? 0;
  const hasCompleted = Boolean(initData?.completion);

  const isUgc = puzzle.mode === 'ugc';
  const badgeText = isUgc
    ? `COMMUNITY · u/${puzzle.author ?? 'redditor'}`
    : `PUZZLE ${formatPuzzleNumber(puzzle.puzzleNumber)} · ${puzzle.dateUtc}`;

  return (
    <div className="drafting-paper relative flex h-dvh w-full flex-col justify-between overflow-hidden px-4 py-3 sm:px-6 sm:py-4">
      <PaperGrainOverlay />

      {/* Top Metadata Strip */}
      <header className="relative z-10 mx-auto flex w-full max-w-lg items-center justify-between gap-2">
        <span className="font-mono-draft rounded-lg border-2 border-[#1E1B18] bg-[#EDE5D4] px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-[#1E1B18]">
          {badgeText}
        </span>

        {streak > 0 ? (
          <span className="font-mono-draft inline-flex items-center gap-1 rounded-full border-2 border-[#1E1B18] bg-[#D89A46]/35 px-2.5 py-0.5 text-xs font-extrabold text-[#1E1B18]">
            <span>🔥</span>
            <span>{streak}d Streak</span>
          </span>
        ) : (
          <span className="font-mono-draft text-[11px] font-bold text-[#5A5249]">
            {context.username ? `u/${context.username}` : `Next ${countdown}`}
          </span>
        )}
      </header>

      {/* Center Hero: Title + Round 1 Silhouette */}
      <main className="relative z-10 mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col items-center justify-center gap-2 py-1.5">
        <div className="text-center">
          <h1 className="text-3xl leading-none font-black tracking-tight text-[#1E1B18] uppercase sm:text-4xl">
            SLICE CRAFT
          </h1>
          <p className="mt-1 text-xs font-semibold text-[#5A5249] sm:text-sm">
            {isUgc
              ? `"${puzzle.title}" · Target ${round1?.targetSmall ?? 35}% / ${round1?.targetLarge ?? 65}%`
              : 'One clean cut. Hit the exact ratio.'}
          </p>
        </div>

        {/* Crisp Miniature Silhouette Card */}
        <div className="riso-card relative flex aspect-square max-h-[32vh] w-full max-w-[178px] items-center justify-center rounded-2xl p-3 sm:max-h-[36vh] sm:max-w-[210px]">
          {round1 && (
            <svg
              viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
              className="h-full w-full"
              aria-label="Today's Round 1 shape preview"
            >
              <polygon
                points={polygonToSvgPoints(round1.polygon)}
                transform="translate(14, 14)"
                fill="#1E1B18"
                fillOpacity="0.16"
              />
              <polygon
                points={polygonToSvgPoints(round1.polygon)}
                fill="#2E6F65"
                stroke="#1E1B18"
                strokeWidth="12"
                strokeLinejoin="round"
              />
              <line
                x1="120"
                y1="610"
                x2="880"
                y2="390"
                stroke="#E04F33"
                strokeWidth="12"
                strokeDasharray="28 20"
                strokeLinecap="round"
              />
              <circle
                cx="120"
                cy="610"
                r="22"
                fill="#F6F1E7"
                stroke="#E04F33"
                strokeWidth="9"
              />
              <circle
                cx="880"
                cy="390"
                r="22"
                fill="#E04F33"
                stroke="#1E1B18"
                strokeWidth="7"
              />
            </svg>
          )}

          <span className="font-mono-draft absolute -bottom-2.5 rounded-full border-2 border-[#1E1B18] bg-[#F6F1E7] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1E1B18]">
            {isUgc
              ? `1 CUT · ${round1?.targetSmall ?? 35}/${round1?.targetLarge ?? 65}`
              : '3 ROUNDS · ~40s'}
          </span>
        </div>

        {/* Live Redis Social Proof: Player Count + Current Leader */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-center">
          <span className="font-mono-draft text-xs font-bold text-[#5A5249]">
            {initData
              ? `${playerCount} ${playerCount === 1 ? 'Redditor' : 'Redditors'} sliced ${isUgc ? 'this shape' : 'today'}`
              : 'Loading studio stats...'}
          </span>
          {topLeader && (
            <span className="font-mono-draft rounded-md border border-[#1E1B18] bg-[#EDE5D4] px-2 py-0.5 text-[11px] font-extrabold text-[#1E1B18]">
              👑 u/{topLeader.username} · {topLeader.score.toFixed(1)}%
            </span>
          )}
        </div>
      </main>

      {/* Action Buttons */}
      <footer className="relative z-10 mx-auto flex w-full max-w-lg flex-col gap-2">
        <button
          type="button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          className={`riso-btn w-full rounded-xl py-2.5 text-sm font-black tracking-wide uppercase sm:py-3 sm:text-base ${
            hasCompleted
              ? 'bg-[#2E6F65] text-[#F6F1E7]'
              : 'bg-[#E04F33] text-[#F6F1E7]'
          }`}
        >
          {hasCompleted
            ? `VIEW MY RESULT (${initData?.completion?.totalScore.toFixed(1)}%)`
            : isUgc
              ? 'SLICE THIS CHALLENGE'
              : "PLAY TODAY'S CUT"}
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'practice')}
            className="riso-btn rounded-xl bg-[#F6F1E7] py-2 text-xs font-extrabold text-[#1E1B18] uppercase"
          >
            Practice
          </button>
          <button
            type="button"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'craft')}
            className="riso-btn rounded-xl bg-[#D89A46] py-2 text-xs font-extrabold text-[#1E1B18] uppercase"
          >
            Craft Challenge
          </button>
        </div>
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
