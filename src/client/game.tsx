import './index.css';

import { showToast } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  formatPuzzleNumber,
  generatePracticePuzzle,
} from '../shared/dailyPuzzles';
import { getRankTitle } from '../shared/geometry';
import type {
  CutLine,
  InitPayload,
  LeaderboardEntry,
  PuzzleDefinition,
  RoundSubmissionRecord,
  SliceResult,
  UserCompletion,
} from '../shared/types';
import { DraftingBoard } from './components/DraftingBoard';
import { EndCard } from './components/EndCard';
import { PaperGrainOverlay } from './components/PaperGrainOverlay';
import { UgcEditor } from './components/UgcEditor';
import {
  completePuzzleApi,
  fetchInit,
  shareCommentApi,
  submitRoundApi,
} from './utils/api';
import { isSoundMuted, playClick, toggleSoundMuted } from './utils/sound';

type ScreenMode = 'loading' | 'play' | 'results' | 'craft' | 'error';

type ValidSlice = Extract<SliceResult, { valid: true }>;

const SoundButton = ({
  muted,
  onToggle,
}: {
  muted: boolean;
  onToggle: () => void;
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
    className="riso-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F6F1E7] text-[#1E1B18]"
  >
    {muted ? (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <line x1="23" y1="9" x2="17" y2="15" />
        <line x1="17" y1="9" x2="23" y2="15" />
      </svg>
    ) : (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
    )}
  </button>
);

export const GameApp = ({ initialScreen }: { initialScreen: string }) => {
  const [screen, setScreen] = useState<ScreenMode>('loading');
  const [initData, setInitData] = useState<InitPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isPractice, setIsPractice] = useState(initialScreen === 'practice');
  const [activePuzzle, setActivePuzzle] = useState<PuzzleDefinition | null>(
    null
  );

  const [roundIdx, setRoundIdx] = useState(0);
  const [revealedSlice, setRevealedSlice] = useState<ValidSlice | null>(null);
  const [revealedCutLine, setRevealedCutLine] = useState<CutLine | null>(null);
  const [showNextBtn, setShowNextBtn] = useState(false);

  const [roundRecords, setRoundRecords] = useState<RoundSubmissionRecord[]>([]);
  const [crowdCutsByRound, setCrowdCutsByRound] = useState<
    Record<number, CutLine[]>
  >({});
  const [topLeaderboard, setTopLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [completion, setCompletion] = useState<UserCompletion | null>(null);
  const [finalizing, setFinalizing] = useState(false);

  const [inlineToast, setInlineToast] = useState<string | null>(null);
  const [invalidPulseKey, setInvalidPulseKey] = useState(0);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const pendingRoundSyncs = useRef<Promise<void>[]>([]);

  const applyLoadedPayload = useCallback(
    (data: InitPayload) => {
      setInitData(data);
      setCrowdCutsByRound(data.crowdCutsByRound);
      setTopLeaderboard(data.topLeaderboard);

      if (initialScreen === 'craft') {
        setActivePuzzle(data.puzzle);
        setCompletion(data.completion);
        setScreen('craft');
        return;
      }

      if (initialScreen === 'practice') {
        const prac = generatePracticePuzzle(Date.now());
        setIsPractice(true);
        setActivePuzzle(prac);
        setRoundIdx(0);
        setRoundRecords([]);
        setCrowdCutsByRound({});
        setCompletion(null);
        setScreen('play');
        return;
      }

      setActivePuzzle(data.puzzle);
      if (data.completion) {
        setCompletion(data.completion);
        setScreen('results');
      } else {
        setScreen('play');
      }
    },
    [initialScreen]
  );

  const retryLoad = async () => {
    setScreen('loading');
    setLoadError(null);
    try {
      const data = await fetchInit();
      applyLoadedPayload(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to connect to Slice Craft'
      );
      setScreen('error');
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchInit()
      .then((data) => {
        if (!cancelled) applyLoadedPayload(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to connect to Slice Craft'
          );
          setScreen('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applyLoadedPayload]);

  // Brief 1.15s spring + crowd line reveal before showing NEXT CUT button
  useEffect(() => {
    if (!revealedSlice) return;
    const timer = window.setTimeout(() => {
      setShowNextBtn(true);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [revealedSlice]);

  // Auto-dismiss inline invalid cut toast
  useEffect(() => {
    if (!inlineToast) return;
    const t = window.setTimeout(() => setInlineToast(null), 1900);
    return () => window.clearTimeout(t);
  }, [inlineToast]);

  const handleToggleSound = () => {
    setMuted(toggleSoundMuted());
  };

  const handleInvalidSlice = (message: string) => {
    setInlineToast(message);
    setInvalidPulseKey((k) => k + 1);
  };

  const handleValidSlice = (cutLine: CutLine, result: ValidSlice) => {
    if (!activePuzzle) return;
    const currentRound = activePuzzle.rounds[roundIdx];
    if (!currentRound) return;

    setInlineToast(null);
    setShowNextBtn(false);
    setRevealedSlice(result);
    setRevealedCutLine(cutLine);

    const localRecord: RoundSubmissionRecord = {
      roundIndex: currentRound.roundIndex,
      cutLine,
      smallPercent: result.smallPercent,
      largePercent: result.largePercent,
      targetSmall: currentRound.targetSmall,
      targetLarge: currentRound.targetLarge,
      error: result.error,
      score: result.score,
      grade: result.grade,
    };

    setRoundRecords((prev) => {
      const next = [...prev];
      next[currentRound.roundIndex] = localRecord;
      return next;
    });

    if (!isPractice) {
      const syncPromise = submitRoundApi({
        roundIndex: currentRound.roundIndex,
        cutLine,
      })
        .then((res) => {
          setRoundRecords((prev) => {
            const next = [...prev];
            next[currentRound.roundIndex] = res.round;
            return next;
          });
          setCrowdCutsByRound((prev) => ({
            ...prev,
            [currentRound.roundIndex]: res.crowdCuts,
          }));
        })
        .catch((err) => {
          console.error('Round verification error:', err);
        });
      pendingRoundSyncs.current.push(syncPromise);
    }
  };

  const handleAdvanceRound = useCallback(async () => {
    if (!activePuzzle || finalizing) return;
    playClick();

    const isLastRound = roundIdx + 1 >= activePuzzle.rounds.length;
    if (!isLastRound) {
      setShowNextBtn(false);
      setRevealedSlice(null);
      setRevealedCutLine(null);
      setRoundIdx((i) => i + 1);
      return;
    }

    if (isPractice) {
      const avg =
        roundRecords.reduce((acc, r) => acc + r.score, 0) /
        Math.max(1, roundRecords.length);
      const totalScore = Number(avg.toFixed(1));
      setCompletion({
        totalScore,
        title: getRankTitle(totalScore),
        rounds: roundRecords,
        rank: 1,
        percentile: 100,
        medianScore: totalScore,
        totalPlayers: 1,
        streak: initData?.streak ?? 0,
        bestStreak: initData?.bestStreak ?? 0,
        sharedComment: false,
        completedAt: new Date().toISOString(),
      });
      setShowNextBtn(false);
      setRevealedSlice(null);
      setRevealedCutLine(null);
      setScreen('results');
      return;
    }

    setFinalizing(true);
    try {
      if (pendingRoundSyncs.current.length > 0) {
        await Promise.all(pendingRoundSyncs.current);
        pendingRoundSyncs.current = [];
      }
      const res = await completePuzzleApi({
        rounds: roundRecords.map((r) => ({
          roundIndex: r.roundIndex,
          cutLine: r.cutLine,
        })),
      });
      setCompletion(res.completion);
      setCrowdCutsByRound(res.crowdCutsByRound);
      setTopLeaderboard(res.topLeaderboard);
      setShowNextBtn(false);
      setRevealedSlice(null);
      setRevealedCutLine(null);
      setScreen('results');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save your result'
      );
    } finally {
      setFinalizing(false);
    }
  }, [activePuzzle, finalizing, initData, isPractice, roundIdx, roundRecords]);

  // Desktop keyboard shortcut: press Enter or Space to advance after cut reveal
  useEffect(() => {
    if (screen !== 'play' || !showNextBtn || finalizing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void handleAdvanceRound();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finalizing, handleAdvanceRound, screen, showNextBtn]);

  const handleShareComment = async () => {
    try {
      await shareCommentApi();
      setCompletion((prev) =>
        prev ? { ...prev, sharedComment: true } : prev
      );
      showToast({ text: 'Result shared to comments!', appearance: 'success' });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to post comment'
      );
    }
  };

  const handleStartPractice = () => {
    const prac = generatePracticePuzzle(Date.now());
    pendingRoundSyncs.current = [];
    setIsPractice(true);
    setActivePuzzle(prac);
    setRoundIdx(0);
    setRoundRecords([]);
    setCrowdCutsByRound({});
    setShowNextBtn(false);
    setRevealedSlice(null);
    setRevealedCutLine(null);
    setCompletion(null);
    setScreen('play');
  };

  const handlePlayDaily = () => {
    if (!initData) return;
    pendingRoundSyncs.current = [];
    setIsPractice(false);
    setActivePuzzle(initData.puzzle);
    setRoundIdx(0);
    setRoundRecords([]);
    setCrowdCutsByRound(initData.crowdCutsByRound);
    setTopLeaderboard(initData.topLeaderboard);
    setShowNextBtn(false);
    setRevealedSlice(null);
    setRevealedCutLine(null);
    if (initData.completion) {
      setCompletion(initData.completion);
      setScreen('results');
    } else {
      setCompletion(null);
      setScreen('play');
    }
  };

  const handleBackFromCraft = () => {
    if (initData) {
      setIsPractice(false);
      setActivePuzzle(initData.puzzle);
      if (completion && !isPractice) {
        setScreen('results');
        return;
      }
      if (initData.completion) {
        setCompletion(initData.completion);
        setCrowdCutsByRound(initData.crowdCutsByRound);
        setScreen('results');
        return;
      }
    }
    setScreen('play');
  };

  const currentRound = activePuzzle?.rounds[roundIdx] ?? null;
  const headerSubtitle = activePuzzle
    ? isPractice
      ? 'PRACTICE MODE'
      : activePuzzle.mode === 'ugc'
        ? `BY u/${activePuzzle.author ?? 'redditor'}`
        : `${formatPuzzleNumber(activePuzzle.puzzleNumber)} · ${activePuzzle.dateUtc}`
    : '';

  return (
    <div className="drafting-paper relative flex h-dvh w-full flex-col overflow-hidden px-3 py-2.5 sm:px-5 sm:py-3">
      <PaperGrainOverlay />

      <div className="relative z-10 mx-auto flex h-full w-full max-w-2xl flex-col gap-2 overflow-hidden">
        {/* Compact Single-Row Top Bar */}
        {screen === 'play' && currentRound && activePuzzle ? (
          <header className="flex shrink-0 items-center justify-between gap-2">
            {/* Round Pips */}
            <div className="riso-card flex items-center gap-1.5 rounded-lg px-2.5 py-1">
              <span className="font-mono-draft text-xs font-extrabold text-[#1E1B18]">
                {roundIdx + 1}/{activePuzzle.rounds.length}
              </span>
              <div className="flex items-center gap-1">
                {activePuzzle.rounds.map((r) => {
                  const done = r.roundIndex < roundIdx;
                  const active = r.roundIndex === roundIdx;
                  return (
                    <span
                      key={r.roundIndex}
                      className={`h-2.5 w-2.5 rounded-full border border-[#1E1B18] ${
                        active
                          ? 'bg-[#E04F33]'
                          : done
                            ? 'bg-[#2E6F65]'
                            : 'bg-[#DFD6C5]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Target Split Pill */}
            <div className="riso-card flex items-center gap-1.5 rounded-lg bg-[#EDE5D4] px-3 py-1">
              <span className="text-[11px] font-extrabold tracking-wider text-[#5A5249] uppercase">
                Target
              </span>
              <span className="font-mono-draft text-sm font-black text-[#1E1B18]">
                {currentRound.targetSmall}% / {currentRound.targetLarge}%
              </span>
            </div>

            <SoundButton muted={muted} onToggle={handleToggleSound} />
          </header>
        ) : (
          <header className="flex shrink-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="text-base font-black tracking-tight text-[#1E1B18] uppercase sm:text-lg">
                Slice Craft
              </h1>
              {headerSubtitle && (
                <span className="font-mono-draft truncate text-[11px] font-bold text-[#5A5249]">
                  {headerSubtitle}
                </span>
              )}
            </div>
            <SoundButton muted={muted} onToggle={handleToggleSound} />
          </header>
        )}

        {/* Main Stage */}
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {screen === 'loading' && (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3">
              <div className="riso-card flex items-center gap-2.5 rounded-xl px-5 py-3">
                <span className="inline-block h-3 w-3 animate-ping rounded-full bg-[#E04F33]" />
                <span className="font-mono-draft text-sm font-bold">
                  Prepping drafting board...
                </span>
              </div>
            </div>
          )}

          {screen === 'error' && (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-center">
              <div className="riso-card max-w-sm rounded-xl p-5">
                <div className="text-base font-extrabold text-[#E04F33]">
                  Studio Interrupted
                </div>
                <p className="mt-1 text-xs text-[#5A5249]">
                  {loadError ?? 'Could not load puzzle'}
                </p>
                <button
                  type="button"
                  onClick={() => void retryLoad()}
                  className="riso-btn mt-3 rounded-lg bg-[#1E1B18] px-4 py-2 text-xs font-bold text-[#F6F1E7]"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {screen === 'play' && currentRound && activePuzzle && (
            <div className="relative flex h-full w-full flex-col justify-between overflow-hidden">
              <div className="relative min-h-0 flex-1">
                <DraftingBoard
                  key={`${activePuzzle.id}-${currentRound.roundIndex}`}
                  round={currentRound}
                  showOnboardingHint={
                    roundIdx === 0 && !isPractice && activePuzzle.mode === 'daily'
                  }
                  crowdCuts={crowdCutsByRound[currentRound.roundIndex] ?? []}
                  disabled={finalizing}
                  invalidPulseKey={invalidPulseKey}
                  onValidSlice={handleValidSlice}
                  onInvalidSlice={handleInvalidSlice}
                  revealedSlice={revealedSlice}
                  revealedCutLine={revealedCutLine}
                />

                {/* Invalid cut inline toast */}
                {inlineToast && (
                  <div className="toast-in font-mono-draft pointer-events-none absolute bottom-3 left-1/2 rounded-xl border-2 border-[#1E1B18] bg-[#1E1B18] px-3.5 py-1.5 text-xs font-bold whitespace-nowrap text-[#F6F1E7] shadow-[2px_2px_0_#E04F33]">
                    {inlineToast}
                  </div>
                )}

                {/* Accuracy Stamp after valid cut */}
                {revealedSlice && (
                  <div className="stamp-pop pointer-events-none absolute top-2 left-1/2 -translate-x-1/2">
                    <div className="riso-card flex items-center gap-2 rounded-full bg-[#F6F1E7] px-3.5 py-1">
                      <span className="text-sm leading-none">
                        {revealedSlice.grade.emoji}
                      </span>
                      <span className="font-mono-draft text-sm font-black text-[#1E1B18]">
                        {revealedSlice.score.toFixed(1)}% ·{' '}
                        {revealedSlice.grade.label}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom bar: subtle shape caption during cut, NEXT CUT CTA after reveal */}
              <div className="flex h-12 shrink-0 items-center justify-between gap-2 pt-1">
                {revealedSlice ? (
                  <>
                    <div className="font-mono-draft text-xs font-bold text-[#5A5249]">
                      {isPractice
                        ? `Split ${revealedSlice.smallPercent.toFixed(1)} / ${revealedSlice.largePercent.toFixed(1)}`
                        : `${(crowdCutsByRound[currentRound.roundIndex] ?? []).length} Redditors’ cuts shown`}
                    </div>
                    {showNextBtn && (
                      <button
                        type="button"
                        disabled={finalizing}
                        onClick={() => void handleAdvanceRound()}
                        className="riso-btn stamp-pop rounded-xl bg-[#E04F33] px-5 py-2 text-sm font-black tracking-wide text-[#F6F1E7]"
                      >
                        {finalizing
                          ? 'Saving...'
                          : roundIdx + 1 >= activePuzzle.rounds.length
                            ? 'SEE RESULTS'
                            : 'NEXT CUT →'}
                      </button>
                    )}
                  </>
                ) : (
                  <div className="flex w-full items-center justify-between text-xs text-[#5A5249]">
                    <span className="font-bold text-[#1E1B18]">
                      {currentRound.label}: {currentRound.shapeName}
                    </span>
                    <span className="font-mono-draft">
                      1 clean slice across
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {screen === 'results' && activePuzzle && completion && (
            <EndCard
              puzzle={activePuzzle}
              subredditName={initData?.subredditName ?? 'SliceCraft'}
              currentUsername={initData?.username ?? 'guest'}
              completion={completion}
              crowdCutsByRound={crowdCutsByRound}
              topLeaderboard={isPractice ? [] : topLeaderboard}
              isPractice={isPractice}
              onShareComment={handleShareComment}
              onOpenCraft={() => setScreen('craft')}
              onPlayPractice={handleStartPractice}
              onPlayDaily={handlePlayDaily}
            />
          )}

          {screen === 'craft' && <UgcEditor onBack={handleBackFromCraft} />}
        </main>
      </div>
    </div>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) {
  const initialScreen = rootEl.dataset.initialScreen ?? 'play';
  createRoot(rootEl).render(
    <StrictMode>
      <GameApp initialScreen={initialScreen} />
    </StrictMode>
  );
}
