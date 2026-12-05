import { showToast } from '@devvit/web/client';
import { useEffect, useState } from 'react';
import { subscribeSubredditApi } from '../utils/api';
import {
  formatCountdownHms,
  formatPuzzleNumber,
  getMsUntilNextUtcMidnight,
} from '../../shared/dailyPuzzles';
import {
  CANVAS_SIZE,
  polygonToSvgPoints,
  slicePolygon,
} from '../../shared/geometry';
import type {
  CutLine,
  LeaderboardEntry,
  PuzzleDefinition,
  UserCompletion,
} from '../../shared/types';
import { playClick } from '../utils/sound';

type EndCardProps = {
  puzzle: PuzzleDefinition;
  subredditName: string;
  currentUsername: string;
  completion: UserCompletion;
  crowdCutsByRound: Record<number, CutLine[]>;
  topLeaderboard: LeaderboardEntry[];
  isPractice?: boolean;
  onShareComment: () => Promise<void>;
  onOpenCraft: () => void;
  onPlayPractice: () => void;
  onPlayDaily?: () => void;
};

type MobileTab = 'splits' | 'map' | 'leaders';

export const EndCard = ({
  puzzle,
  subredditName,
  currentUsername,
  completion,
  crowdCutsByRound,
  topLeaderboard,
  isPractice = false,
  onShareComment,
  onOpenCraft,
  onPlayPractice,
  onPlayDaily,
}: EndCardProps) => {
  const defaultPreviewRound = Math.max(0, puzzle.rounds.length - 1);
  const [mobileTab, setMobileTab] = useState<MobileTab>('splits');
  const [desktopLeftTab, setDesktopLeftTab] = useState<'splits' | 'leaders'>(
    'splits'
  );
  const [previewRoundIdx, setPreviewRoundIdx] = useState(defaultPreviewRound);
  const [sharing, setSharing] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [countdown, setCountdown] = useState(() =>
    formatCountdownHms(getMsUntilNextUtcMidnight())
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(formatCountdownHms(getMsUntilNextUtcMidnight()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleShare = async () => {
    if (sharing || completion.sharedComment || isPractice) return;
    playClick();
    setSharing(true);
    try {
      await onShareComment();
    } finally {
      setSharing(false);
    }
  };

  const handleSubscribe = async () => {
    if (subscribing || subscribed) return;
    playClick();
    setSubscribing(true);
    try {
      await subscribeSubredditApi();
      setSubscribed(true);
      showToast({
        text: `Joined r/${subredditName} for daily cuts!`,
        appearance: 'success',
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Could not join r/${subredditName}`
      );
    } finally {
      setSubscribing(false);
    }
  };

  const handleCopyScorecard = async () => {
    playClick();
    const topPercent = Math.max(1, 100 - completion.percentile);
    const header =
      puzzle.mode === 'daily'
        ? `Slice Craft ${formatPuzzleNumber(puzzle.puzzleNumber)} — ${completion.totalScore.toFixed(1)}% (Top ${topPercent}%)`
        : `Slice Craft: ${puzzle.title} — ${completion.totalScore.toFixed(1)}% (Top ${topPercent}%)`;
    const parts = completion.rounds.map((r) => {
      const prefix = puzzle.rounds.length > 1 ? `R${r.roundIndex + 1}: ` : '';
      return `${prefix}${r.grade.emoji} ${r.smallPercent.toFixed(1)}/${r.largePercent.toFixed(1)}`;
    });
    const text = `${header}\n✂️ ${parts.join(' · ')}${
      completion.streak > 0 ? `\n🔥 Streak: ${completion.streak}d` : ''
    }`;
    try {
      await navigator.clipboard.writeText(text);
      showToast({ text: 'Scorecard copied to clipboard!', appearance: 'success' });
    } catch {
      showToast('Could not access clipboard');
    }
  };

  const previewRound =
    puzzle.rounds[previewRoundIdx] ?? puzzle.rounds[defaultPreviewRound];
  const playerRoundRecord = completion.rounds[previewRoundIdx];
  const crowdCuts = crowdCutsByRound[previewRoundIdx] ?? [];

  const clippedPlayerSegment =
    previewRound && playerRoundRecord
      ? slicePolygon(
          previewRound.polygon,
          playerRoundRecord.cutLine,
          previewRound.targetSmall
        )
      : null;

  const beatText =
    completion.totalPlayers <= 1
      ? `First cut on r/${subredditName}`
      : `#${completion.rank} of ${completion.totalPlayers} · Sharper than ${completion.percentile}%`;

  const nextPuzzleLabel =
    puzzle.mode === 'daily'
      ? `Next ${formatPuzzleNumber(puzzle.puzzleNumber + 1)} in ${countdown}`
      : `Daily resets in ${countdown}`;

  return (
    <div className="flex h-full w-full flex-col justify-between gap-2 overflow-hidden">
      {/* Score & Benchmark Hero Card */}
      <div className="riso-card flex items-center justify-between rounded-xl px-3.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono-draft rounded border border-[#1E1B18] bg-[#2E6F65] px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#F6F1E7] uppercase">
              {isPractice
                ? 'PRACTICE'
                : puzzle.mode === 'ugc'
                  ? 'COMMUNITY'
                  : 'DAILY'}
            </span>
            <span className="truncate text-xs font-extrabold text-[#1E1B18]">
              {completion.title}
            </span>
            {completion.isNewBest && (
              <span className="font-mono-draft rounded border border-[#1E1B18] bg-[#D89A46] px-1.5 py-0.5 text-[9px] font-black text-[#1E1B18] uppercase">
                ★ NEW BEST
              </span>
            )}
          </div>
          <div className="mt-0.5 text-xs font-semibold text-[#1E1B18]">
            {beatText}
          </div>
          <div className="font-mono-draft mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#5A5249]">
            <span>Median {completion.medianScore.toFixed(1)}%</span>
            <span>·</span>
            <span>{nextPuzzleLabel}</span>
            <button
              type="button"
              disabled={subscribing || subscribed}
              onClick={() => void handleSubscribe()}
              className="font-sans font-bold text-[#2E6F65] underline underline-offset-2 hover:text-[#1E1B18] disabled:no-underline disabled:opacity-80"
            >
              {subscribed
                ? `Joined r/${subredditName} ✓`
                : subscribing
                  ? 'Joining...'
                  : `+ Join r/${subredditName}`}
            </button>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono-draft text-3xl leading-none font-extrabold tracking-tight text-[#1E1B18]">
            {completion.totalScore.toFixed(1)}%
          </div>
          {completion.streak > 0 && (
            <div className="font-mono-draft mt-1 inline-flex items-center gap-1 rounded-full border border-[#1E1B18] bg-[#D89A46]/30 px-2 py-0.5 text-[10px] font-bold text-[#1E1B18]">
              <span>🔥</span>
              <span>
                {completion.streak}d Streak
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile 3-Tab Switcher (keeps zero-scroll inside 375x600) */}
      <div className="grid grid-cols-3 gap-1.5 md:hidden">
        <button
          type="button"
          onClick={() => {
            playClick();
            setMobileTab('splits');
          }}
          className={`riso-btn rounded-lg py-1.5 text-[11px] font-extrabold ${
            mobileTab === 'splits'
              ? 'bg-[#1E1B18] text-[#F6F1E7]'
              : 'bg-[#F6F1E7] text-[#1E1B18]'
          }`}
        >
          Splits
        </button>
        <button
          type="button"
          onClick={() => {
            playClick();
            setMobileTab('map');
          }}
          className={`riso-btn rounded-lg py-1.5 text-[11px] font-extrabold ${
            mobileTab === 'map'
              ? 'bg-[#E04F33] text-[#F6F1E7]'
              : 'bg-[#F6F1E7] text-[#1E1B18]'
          }`}
        >
          Cut Map ({crowdCuts.length})
        </button>
        <button
          type="button"
          onClick={() => {
            playClick();
            setMobileTab('leaders');
          }}
          className={`riso-btn rounded-lg py-1.5 text-[11px] font-extrabold ${
            mobileTab === 'leaders'
              ? 'bg-[#2E6F65] text-[#F6F1E7]'
              : 'bg-[#F6F1E7] text-[#1E1B18]'
          }`}
        >
          Top 5
        </button>
      </div>

      {/* Center Content */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-2">
        {/* Left Pane: Round Splits OR Top 5 Leaderboard */}
        <div
          className={`riso-card flex-col justify-between rounded-xl p-2.5 ${
            mobileTab === 'map' ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#DFD6C5] pb-1.5">
            <div className="hidden items-center gap-1 md:flex">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setDesktopLeftTab('splits');
                }}
                className={`rounded px-2 py-0.5 text-[11px] font-extrabold uppercase ${
                  desktopLeftTab === 'splits'
                    ? 'bg-[#1E1B18] text-[#F6F1E7]'
                    : 'text-[#5A5249] hover:text-[#1E1B18]'
                }`}
              >
                Round Splits
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setDesktopLeftTab('leaders');
                }}
                className={`rounded px-2 py-0.5 text-[11px] font-extrabold uppercase ${
                  desktopLeftTab === 'leaders'
                    ? 'bg-[#2E6F65] text-[#F6F1E7]'
                    : 'text-[#5A5249] hover:text-[#1E1B18]'
                }`}
              >
                Top 5
              </button>
            </div>
            <span className="text-xs font-extrabold tracking-wide uppercase md:hidden">
              {mobileTab === 'leaders' ? 'Subreddit Top 5' : 'Round Splits'}
            </span>
            <span className="font-mono-draft text-[10px] text-[#5A5249]">
              {(mobileTab === 'leaders' || desktopLeftTab === 'leaders')
                ? `r/${subredditName}`
                : 'Achieved vs Target'}
            </span>
          </div>

          {/* Splits list */}
          <div
            className={`my-auto flex-col gap-1.5 py-1 ${
              mobileTab === 'splits' ? 'flex' : 'hidden'
            } ${desktopLeftTab === 'splits' ? 'md:flex' : 'md:hidden'}`}
          >
            {completion.rounds.map((r) => {
              const roundDef = puzzle.rounds[r.roundIndex];
              return (
                <button
                  key={r.roundIndex}
                  type="button"
                  onClick={() => {
                    playClick();
                    setPreviewRoundIdx(r.roundIndex);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg border-2 px-2.5 py-1.5 text-left transition-colors ${
                    previewRoundIdx === r.roundIndex
                      ? 'border-[#1E1B18] bg-[#EDE5D4]'
                      : 'border-transparent bg-[#F6F1E7] hover:border-[#DFD6C5]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-base leading-none">
                      {r.grade.emoji}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-[#1E1B18]">
                        R{r.roundIndex + 1} ·{' '}
                        {roundDef?.shapeName ?? 'Shape'}
                      </div>
                      <div className="font-mono-draft text-[11px] text-[#5A5249]">
                        {r.smallPercent.toFixed(1)}/{r.largePercent.toFixed(1)}{' '}
                        <span className="opacity-75">
                          (target {r.targetSmall}/{r.targetLarge})
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-draft text-sm font-extrabold text-[#1E1B18]">
                      {r.score.toFixed(1)}
                    </div>
                    <div className="font-mono-draft text-[10px] font-bold tracking-wider text-[#5A5249]">
                      {r.grade.label}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Top 5 Leaderboard */}
          <div
            className={`my-auto flex-col gap-1 py-1 ${
              mobileTab === 'leaders' ? 'flex' : 'hidden'
            } ${desktopLeftTab === 'leaders' ? 'md:flex' : 'md:hidden'}`}
          >
            {topLeaderboard.length === 0 ? (
              <div className="py-6 text-center text-xs font-semibold text-[#5A5249]">
                {isPractice
                  ? 'Practice scores are local. Play the daily cut to rank!'
                  : 'You set the first score on the board!'}
              </div>
            ) : (
              topLeaderboard.map((row) => {
                const isMe = row.username === currentUsername;
                return (
                  <div
                    key={`${row.rank}-${row.username}`}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1 ${
                      isMe
                        ? 'border-[#1E1B18] bg-[#D89A46]/30'
                        : 'border-[#DFD6C5] bg-[#F6F1E7]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono-draft w-5 text-xs font-black text-[#1E1B18]">
                        #{row.rank}
                      </span>
                      <span
                        aria-hidden="true"
                        className="font-mono-draft flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#1E1B18] bg-[#2E6F65] text-[10px] font-black text-[#F6F1E7] uppercase"
                      >
                        {row.username.charAt(0) || 'R'}
                      </span>
                      <span className="truncate text-xs font-bold text-[#1E1B18]">
                        u/{row.username}
                      </span>
                    </div>
                    <span className="font-mono-draft text-xs font-black text-[#2E6F65]">
                      {row.score.toFixed(1)}%
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#DFD6C5] pt-1.5 text-[11px] text-[#5A5249]">
            <span>Tap a round to inspect cuts</span>
            {isPractice && onPlayDaily ? (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onPlayDaily();
                }}
                className="font-bold text-[#E04F33] underline underline-offset-2 hover:text-[#1E1B18]"
              >
                Play Today’s Daily
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onPlayPractice();
                }}
                className="font-bold text-[#2E6F65] underline underline-offset-2 hover:text-[#1E1B18]"
              >
                Free Practice
              </button>
            )}
          </div>
        </div>

        {/* Right Pane: Community Cut Overlay Preview */}
        <div
          className={`riso-card flex-col justify-between rounded-xl p-2.5 ${
            mobileTab === 'map' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold tracking-wide uppercase">
              Community Cut Map
            </span>
            {puzzle.rounds.length > 1 && (
              <div className="flex gap-1">
                {puzzle.rounds.map((rd) => (
                  <button
                    key={rd.roundIndex}
                    type="button"
                    onClick={() => {
                      playClick();
                      setPreviewRoundIdx(rd.roundIndex);
                    }}
                    className={`font-mono-draft rounded border border-[#1E1B18] px-1.5 py-0.5 text-[10px] font-bold ${
                      previewRoundIdx === rd.roundIndex
                        ? 'bg-[#1E1B18] text-[#F6F1E7]'
                        : 'bg-[#F6F1E7] text-[#1E1B18]'
                    }`}
                  >
                    R{rd.roundIndex + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center py-1">
            {previewRound && (
              <svg
                viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
                className="h-full max-h-[190px] w-full max-w-[190px] md:max-h-[215px] md:max-w-[215px]"
                aria-label="Community cuts overlay"
              >
                <rect
                  x="24"
                  y="24"
                  width="952"
                  height="952"
                  rx="24"
                  fill="#EDE5D4"
                  fillOpacity="0.55"
                  stroke="#1E1B18"
                  strokeOpacity="0.2"
                  strokeWidth="3"
                />
                <polygon
                  points={polygonToSvgPoints(previewRound.polygon)}
                  fill="#2E6F65"
                  fillOpacity="0.22"
                  stroke="#1E1B18"
                  strokeWidth="6"
                  strokeLinejoin="round"
                />
                {crowdCuts.map((c, i) => (
                  <line
                    key={i}
                    x1={c.x1}
                    y1={c.y1}
                    x2={c.x2}
                    y2={c.y2}
                    stroke="#E04F33"
                    strokeWidth="4.5"
                    strokeOpacity="0.32"
                    strokeLinecap="round"
                  />
                ))}
                {clippedPlayerSegment?.valid ? (
                  <line
                    x1={clippedPlayerSegment.intersections[0].x}
                    y1={clippedPlayerSegment.intersections[0].y}
                    x2={clippedPlayerSegment.intersections[1].x}
                    y2={clippedPlayerSegment.intersections[1].y}
                    stroke="#1E1B18"
                    strokeWidth="9"
                    strokeLinecap="round"
                  />
                ) : (
                  playerRoundRecord && (
                    <line
                      x1={playerRoundRecord.cutLine.x1}
                      y1={playerRoundRecord.cutLine.y1}
                      x2={playerRoundRecord.cutLine.x2}
                      y2={playerRoundRecord.cutLine.y2}
                      stroke="#1E1B18"
                      strokeWidth="9"
                      strokeLinecap="round"
                    />
                  )
                )}
              </svg>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#DFD6C5] pt-1 text-[11px] text-[#5A5249]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-1 w-3.5 rounded bg-[#1E1B18]" />
              Your cut
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-1 w-3.5 rounded bg-[#E04F33]/60" />
              Redditors ({crowdCuts.length})
            </span>
          </div>
        </div>
      </div>

      {/* Primary & Secondary Action Buttons */}
      <div className="flex items-stretch gap-2 pt-0.5">
        {isPractice ? (
          <button
            type="button"
            onClick={() => {
              playClick();
              onPlayPractice();
            }}
            className="riso-btn flex-1 rounded-xl bg-[#2E6F65] px-3 py-2.5 text-sm font-extrabold text-[#F6F1E7]"
          >
            New Practice Set
          </button>
        ) : (
          <button
            type="button"
            disabled={sharing || completion.sharedComment}
            onClick={() => void handleShare()}
            className={`riso-btn flex-1 rounded-xl px-3 py-2.5 text-sm font-extrabold ${
              completion.sharedComment
                ? 'bg-[#2E6F65] text-[#F6F1E7]'
                : 'bg-[#E04F33] text-[#F6F1E7]'
            }`}
          >
            {completion.sharedComment
              ? 'Shared to comments!'
              : sharing
                ? 'Posting...'
                : 'Share to Comments'}
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleCopyScorecard()}
          aria-label="Copy scorecard"
          title="Copy scorecard"
          className="riso-btn flex shrink-0 items-center justify-center rounded-xl bg-[#F6F1E7] px-3 text-[#1E1B18]"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => {
            playClick();
            onOpenCraft();
          }}
          className="riso-btn flex-1 rounded-xl bg-[#D89A46] px-3 py-2.5 text-sm font-extrabold text-[#1E1B18]"
        >
          Craft a Shape
        </button>
      </div>
    </div>
  );
};
