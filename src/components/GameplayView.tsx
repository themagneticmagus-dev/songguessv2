import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  SkipForward,
  Pause,
  Play,
  Eye,
  Send,
  Flag,
  Clock,
  ArrowRight,
  Music,
} from 'lucide-react';
import {
  POINTS_BY_SEGMENT,
  type RoomSnapshot,
  type SubmitFeedback,
} from '../shared/types';
import { SynchronizedAudioPlayer } from './SynchronizedAudioPlayer';
import { LeaderboardPanel } from './LeaderboardPanel';
import { PlayerAvatar } from './PlayerAvatar';
import { synthEngine } from '../lib/synthEngine';

interface GameplayViewProps {
  room: RoomSnapshot;
  currentPlayerId: string;
  isHost: boolean;
  serverOffsetMs: number;
  feedback: SubmitFeedback | null;
  audioUnlocked: boolean;
  onUnlockAudio: () => void;
  onSubmitGuess: (payload: { text?: string; choiceId?: string }) => void;
  onNextSegment: () => void;
  onTogglePause: () => void;
  onRevealRound: () => void;
  onNextRound: () => void;
  onEndGame: () => void;
  onReportPlaybackError: (msg: string) => void;
  onReportDuration: (durationSec: number) => void;
}

export function GameplayView({
  room,
  currentPlayerId,
  isHost,
  serverOffsetMs,
  feedback,
  audioUnlocked,
  onUnlockAudio,
  onSubmitGuess,
  onNextSegment,
  onTogglePause,
  onRevealRound,
  onNextRound,
  onEndGame,
  onReportPlaybackError,
  onReportDuration,
}: GameplayViewProps) {
  const round = room.round;
  const me = room.players.find((p) => p.id === currentPlayerId);
  const [textGuess, setTextGuess] = useState('');
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);

  // Clear local input when a new round starts
  useEffect(() => {
    setTextGuess('');
    setSelectedChoiceId(null);
  }, [round?.number]);

  // Clear locked choice on new segment if player hasn't guessed correctly
  useEffect(() => {
    if (!me?.hasGuessedCorrectly) {
      setSelectedChoiceId(null);
    }
  }, [round?.segmentIndex, me?.hasGuessedCorrectly]);

  // Smooth countdown timer tick
  useEffect(() => {
    if (room.phase !== 'PLAYING' || !round || round.paused) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 80);
    return () => window.clearInterval(id);
  }, [room.phase, round, serverOffsetMs]);

  if (!round) return null;

  const isReveal = room.phase === 'ROUND_REVEAL' && Boolean(round.reveal);
  const segDurationMs = room.settings.segmentDurationSec * 1000;

  let remainingMs = segDurationMs;
  if (round.paused && round.remainingPausedMs !== null) {
    remainingMs = round.remainingPausedMs;
  } else if (round.segmentEndsAt !== null) {
    remainingMs = Math.max(0, round.segmentEndsAt - nowMs);
  }
  const progressFraction =
    round.segmentEndsAt !== null || round.paused
      ? Math.max(0, Math.min(1, 1 - remainingMs / Math.max(1000, segDurationMs)))
      : 0;
  const remainingSecondsDisplay = (remainingMs / 1000).toFixed(1);

  const currentPointValue = POINTS_BY_SEGMENT[round.segmentIndex] ?? 1;
  const alreadyLockedCorrect = Boolean(me?.hasGuessedCorrectly);
  const lockedForSegment =
    !room.settings.allowChangeAnswer && Boolean(me?.hasSubmittedThisSegment) && !alreadyLockedCorrect;
  const isSpectator = Boolean(me?.isSpectator);
  const inputDisabled = isReveal || alreadyLockedCorrect || lockedForSegment || isSpectator;

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputDisabled || !textGuess.trim()) return;
    await synthEngine.unlock();
    onUnlockAudio();
    onSubmitGuess({ text: textGuess.trim() });
  };

  const handleChoiceSelect = async (choiceId: string) => {
    if (inputDisabled) return;
    await synthEngine.unlock();
    onUnlockAudio();
    setSelectedChoiceId(choiceId);
    onSubmitGuess({ choiceId });
  };

  const correctPlayers = round.correctPlayerIds
    .map((pid) => room.players.find((p) => p.id === pid))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const isFinalRound = round.totalRounds > 0 && round.number >= round.totalRounds;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Top Round Header + 4-Segment Progression Strip */}
      <div className="mb-6 rounded-2xl bg-[#121622] border border-white/[0.08] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <p className="text-xs font-medium text-[#94A3B8] tabular-nums">
              Round {round.number}
              {round.totalRounds > 0 ? ` of ${round.totalRounds}` : ' · Unlimited'}
              <span aria-hidden="true"> · </span>
              {room.settings.answerMode === 'multiple-choice' ? 'Multiple Choice' : 'Type Your Answer'}
            </p>
            <h1 className="font-display text-2xl font-bold text-[#F5F7FA] mt-0.5 tabular-nums">
              {isReveal
                ? 'Round Complete'
                : `Segment ${round.segmentIndex + 1} of 4 · Worth +${currentPointValue} ${
                    currentPointValue === 1 ? 'pt' : 'pts'
                  }`}
            </h1>
          </div>

          {/* Synchronized Countdown Timer */}
          {!isReveal && (
            <div className="flex items-center gap-3">
              {room.settings.autoProgress ? (
                <div className="flex items-center gap-2 rounded-xl bg-[#090B12] border border-white/[0.08] px-4 py-2">
                  <Clock
                    className={`w-4 h-4 ${
                      remainingMs < 2500 && !round.paused ? 'text-[#FF4D6D]' : 'text-[#22D3EE]'
                    }`}
                  />
                  <span
                    className={`font-mono text-2xl font-bold tabular-nums ${
                      remainingMs < 2500 && !round.paused ? 'text-[#FF4D6D]' : 'text-[#F5F7FA]'
                    }`}
                  >
                    {remainingSecondsDisplay}s
                  </span>
                </div>
              ) : (
                <span className="text-xs font-medium text-[#94A3B8] px-3 py-2 rounded-xl bg-[#090B12] border border-white/[0.08]">
                  Manual host advance
                </span>
              )}
            </div>
          )}
        </div>

        {/* 4-Segment Progress Indicator */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3" role="progressbar" aria-valuenow={round.segmentIndex + 1} aria-valuemin={1} aria-valuemax={4}>
          {[0, 1, 2, 3].map((segIdx) => {
            const isPast = isReveal || segIdx < round.segmentIndex;
            const isCurrent = !isReveal && segIdx === round.segmentIndex;
            const pts = POINTS_BY_SEGMENT[segIdx];
            const fillPct = isPast ? 100 : isCurrent ? Math.round(progressFraction * 100) : 0;

            return (
              <div key={segIdx} className="space-y-1.5">
                <div className="h-2.5 rounded-full bg-[#090B12] overflow-hidden border border-white/[0.06]">
                  <div
                    className="h-full origin-left transition-transform duration-100 ease-linear rounded-full"
                    style={{
                      transform: `scaleX(${fillPct / 100})`,
                      backgroundColor: isPast
                        ? '#A3E635'
                        : isCurrent
                          ? '#22D3EE'
                          : 'transparent',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-medium tabular-nums">
                  <span className={isCurrent ? 'text-[#22D3EE]' : isPast ? 'text-[#A3E635]' : 'text-[#64748B]'}>
                    Seg {segIdx + 1}
                  </span>
                  <span className={isCurrent ? 'text-[#F5F7FA]' : 'text-[#64748B]'}>+{pts}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Gameplay Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Audio Deck + Answer / Reveal Zone */}
        <section className="lg:col-span-8 space-y-5">
          {!isReveal ? (
            <>
              <SynchronizedAudioPlayer
                playback={round.playback}
                segmentIndex={round.segmentIndex}
                segmentStartedAt={round.segmentStartedAt}
                paused={round.paused}
                serverOffsetMs={serverOffsetMs}
                isHost={isHost}
                playbackError={round.playbackError}
                onReportError={onReportPlaybackError}
                onReportDuration={onReportDuration}
                audioUnlocked={audioUnlocked}
                onUnlockAudio={onUnlockAudio}
              />

              {/* Answer Submission Zone */}
              <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="font-display text-lg font-bold text-[#F5F7FA]">
                    {isSpectator
                      ? 'Spectating Round'
                      : alreadyLockedCorrect
                        ? 'Locked In!'
                        : room.settings.answerMode === 'multiple-choice'
                          ? 'Pick the Song Title'
                          : 'Type the Song Title'}
                  </h2>
                  {!isSpectator && !alreadyLockedCorrect && (
                    <span className="text-xs text-[#94A3B8]">
                      {room.settings.allowChangeAnswer ? 'You can retry before the segment ends' : 'One attempt per segment'}
                    </span>
                  )}
                </div>

                {alreadyLockedCorrect && me && (
                  <div className="mb-4 rounded-xl bg-[#A3E635]/10 border border-[#A3E635]/35 p-4 flex items-center gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#A3E635] shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-[#A3E635] tabular-nums">
                        Correct on Segment {(me.guessedAtSegment ?? 0) + 1}! +{me.earnedPointsThisRound}{' '}
                        {me.earnedPointsThisRound === 1 ? 'point' : 'points'} awarded.
                      </p>
                      <p className="text-xs text-[#cbd5e1] mt-0.5">
                        Keep listening to the remaining segments while everyone else locks in their guess.
                      </p>
                    </div>
                  </div>
                )}

                {room.settings.answerMode === 'multiple-choice' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {round.choices.map((choice, idx) => {
                      const isPicked = selectedChoiceId === choice.id;
                      const letter = String.fromCharCode(65 + idx);
                      const showWrong = isPicked && feedback && !feedback.correct && feedback.submittedValue === choice.label;
                      const showCorrect = alreadyLockedCorrect && feedback?.correct && feedback.submittedValue === choice.label;

                      return (
                        <button
                          key={choice.id}
                          type="button"
                          disabled={inputDisabled}
                          onClick={() => handleChoiceSelect(choice.id)}
                          className={`min-h-[58px] p-4 rounded-xl border text-left flex items-center gap-3.5 transition-all cursor-pointer disabled:cursor-not-allowed ${
                            showCorrect
                              ? 'bg-[#A3E635]/15 border-[#A3E635] text-[#F5F7FA]'
                              : showWrong
                                ? 'bg-[#FF4D6D]/15 border-[#FF4D6D] text-[#F5F7FA]'
                                : isPicked
                                  ? 'bg-[#191E2F] border-[#22D3EE] text-[#F5F7FA]'
                                  : 'bg-[#090B12] border-white/[0.1] text-[#F5F7FA] hover:border-[#A3E635]/60 hover:bg-[#191E2F]'
                          } ${inputDisabled && !showCorrect && !showWrong ? 'opacity-55' : ''}`}
                        >
                          <span className="w-7 h-7 rounded-lg bg-white/[0.06] font-mono text-xs font-bold flex items-center justify-center shrink-0 text-[#cbd5e1]">
                            {letter}
                          </span>
                          <span className="text-sm font-semibold leading-snug">{choice.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <form onSubmit={handleTextSubmit} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={textGuess}
                      onChange={(e) => setTextGuess(e.target.value)}
                      disabled={inputDisabled}
                      placeholder={
                        isSpectator
                          ? 'Spectators cannot submit answers'
                          : alreadyLockedCorrect
                            ? 'Answer locked for this round'
                            : lockedForSegment
                              ? 'Wait for next segment to try again'
                              : 'Enter song title and press Enter...'
                      }
                      autoComplete="off"
                      className="flex-1 h-12 rounded-xl bg-[#090B12] border border-white/[0.12] px-4 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635] disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={inputDisabled || !textGuess.trim()}
                      className="h-12 px-6 rounded-xl bg-[#A3E635] text-[#090B12] font-display font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-[#bef264] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      Submit
                    </button>
                  </form>
                )}

                {feedback && !alreadyLockedCorrect && (
                  <div
                    className={`mt-4 rounded-xl px-4 py-2.5 text-xs flex items-center gap-2 border ${
                      feedback.correct
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/30 text-[#A3E635]'
                        : 'bg-[#FF4D6D]/10 border-[#FF4D6D]/30 text-[#fda4af]'
                    }`}
                  >
                    {feedback.correct ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{feedback.message}</span>
                  </div>
                )}
              </div>

              {/* Host Controls Strip */}
              {isHost && (
                <div className="rounded-xl bg-[#121622] border border-white/[0.08] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#94A3B8]">Host Controls</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onTogglePause}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-semibold text-[#F5F7FA] hover:bg-[#232A40] cursor-pointer whitespace-nowrap"
                    >
                      {round.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      {round.paused ? 'Resume' : 'Pause'}
                    </button>
                    {(room.settings.allowManualProgress || !room.settings.autoProgress) && (
                      <button
                        type="button"
                        onClick={onNextSegment}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-[#22D3EE]/35 text-xs font-semibold text-[#22D3EE] hover:bg-[#232A40] cursor-pointer whitespace-nowrap"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        {round.segmentIndex < 3 ? `Next Segment (${round.segmentIndex + 2}/4)` : 'End & Reveal'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onRevealRound}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-semibold text-[#F5F7FA] hover:bg-[#232A40] cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Reveal Now
                    </button>
                    <button
                      type="button"
                      onClick={onEndGame}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#fda4af] hover:bg-[#FF4D6D]/10 cursor-pointer whitespace-nowrap"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      End Match
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ROUND REVEAL VIEW */
            round.reveal && (
              <div className="rounded-2xl bg-[#121622] border border-white/[0.1] p-6 sm:p-8 animate-soft-pop">
                <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-white/[0.08]">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-[#191E2F] border border-white/10 shrink-0 flex items-center justify-center">
                    {round.reveal.thumbnailUrl ? (
                      <img
                        src={round.reveal.thumbnailUrl}
                        alt={round.reveal.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music className="w-8 h-8 text-[#A3E635]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#A3E635] mb-1">Correct Song</p>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#F5F7FA] leading-tight">
                      {round.reveal.title}
                    </h2>
                    {round.reveal.artist && (
                      <p className="text-base text-[#cbd5e1] mt-1">{round.reveal.artist}</p>
                    )}
                    {round.reveal.aliases.length > 0 && (
                      <p className="text-xs text-[#64748B] mt-1.5">
                        Also accepted: {round.reveal.aliases.join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                {/* Per-player round results */}
                <div className="mt-6">
                  <h3 className="text-xs font-semibold text-[#94A3B8] mb-3">Round Breakdown</h3>
                  <div className="divide-y divide-white/[0.05]">
                    {round.reveal.results.map((r) => (
                      <div key={r.playerId} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerAvatar avatarId={r.avatarId} name={r.playerName} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F5F7FA] truncate">{r.playerName}</p>
                            <p className="text-xs text-[#94A3B8] truncate tabular-nums">
                              {r.correct
                                ? `Identified on Segment ${r.segmentNumber}`
                                : r.lastAnswerText
                                  ? `Last guess: "${r.lastAnswerText}"`
                                  : 'No answer submitted'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`font-mono text-base font-bold tabular-nums shrink-0 ${
                            r.pointsEarned > 0 ? 'text-[#A3E635]' : 'text-[#64748B]'
                          }`}
                        >
                          +{r.pointsEarned}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Transition to next round */}
                <div className="mt-8 flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-white/[0.08]">
                  {isHost ? (
                    <>
                      <button
                        type="button"
                        onClick={onEndGame}
                        className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#94A3B8] hover:text-[#F5F7FA] cursor-pointer"
                      >
                        Finish Match Early
                      </button>
                      <button
                        type="button"
                        onClick={onNextRound}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#A3E635] text-[#090B12] font-display font-bold text-sm hover:bg-[#bef264] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {isFinalRound ? 'View Final Results' : `Start Round ${round.number + 1}`}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <p className="text-sm text-[#94A3B8]">
                      Waiting for the host to start the next round...
                    </p>
                  )}
                </div>
              </div>
            )
          )}
        </section>

        {/* Right: Who Guessed Correctly + Real-Time Leaderboard */}
        <aside className="lg:col-span-4 space-y-5">
          {!isReveal && (
            <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-base font-bold text-[#F5F7FA]">
                  Guessed Correctly
                </h2>
                <span className="font-mono text-xs text-[#A3E635] tabular-nums">
                  {correctPlayers.length}/{room.players.filter((p) => !p.isSpectator).length}
                </span>
              </div>
              {correctPlayers.length === 0 ? (
                <p className="text-xs text-[#64748B] py-2">
                  No one has locked in the song yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {correctPlayers.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2.5 p-2 rounded-lg bg-[#A3E635]/[0.07]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar avatarId={p.avatarId} name={p.name} size="xs" ringColor="#A3E635" />
                        <span className="text-xs font-semibold text-[#F5F7FA] truncate">{p.name}</span>
                      </div>
                      <span className="text-[11px] font-mono text-[#A3E635] tabular-nums shrink-0">
                        Seg {(p.guessedAtSegment ?? 0) + 1} · +{p.earnedPointsThisRound}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <LeaderboardPanel
            players={room.players}
            currentPlayerId={currentPlayerId}
            compact
            title="Live Standings"
          />
        </aside>
      </div>
    </main>
  );
}
