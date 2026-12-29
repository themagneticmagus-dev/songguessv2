import { Trophy, RotateCcw, ArrowLeft } from 'lucide-react';
import type { RoomSnapshot } from '../shared/types';
import { PlayerAvatar } from './PlayerAvatar';
import { LeaderboardPanel } from './LeaderboardPanel';

interface GameOverViewProps {
  room: RoomSnapshot;
  currentPlayerId: string;
  isHost: boolean;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

export function GameOverView({
  room,
  currentPlayerId,
  isHost,
  onPlayAgain,
  onBackToLobby,
}: GameOverViewProps) {
  const standings = room.players
    .filter((p) => !p.isSpectator)
    .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount || a.name.localeCompare(b.name));

  const first = standings[0];
  const second = standings[1];
  const third = standings[2];

  const podium = [
    { place: 2, player: second, heightClass: 'sm:mt-8', color: '#cbd5e1', label: '2nd Place' },
    { place: 1, player: first, heightClass: '', color: '#FBBF24', label: '1st Place' },
    { place: 3, player: third, heightClass: 'sm:mt-12', color: '#fb923c', label: '3rd Place' },
  ];

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 animate-soft-pop">
      <div className="text-center max-w-xl mx-auto mb-10">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#FBBF24]/15 text-[#FBBF24] mb-4">
          <Trophy className="w-6 h-6" />
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#F5F7FA] tracking-tight">
          Final Results
        </h1>
        <p className="mt-2 text-sm text-[#94A3B8]">
          {room.roundHistory.length} {room.roundHistory.length === 1 ? 'round' : 'rounds'} played · Room {room.code}
        </p>
      </div>

      {/* Top 3 Podium */}
      {standings.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10 items-end">
          {podium.map(({ place, player, heightClass, color, label }) => {
            if (!player) return <div key={place} className="hidden sm:block" />;
            const avgSeg =
              player.correctCount > 0 ? (player.totalSegmentSum / player.correctCount).toFixed(1) : '—';
            return (
              <div
                key={place}
                className={`rounded-2xl bg-[#121622] border p-6 text-center flex flex-col items-center ${heightClass}`}
                style={{
                  borderColor: place === 1 ? 'rgba(251,191,36,0.45)' : 'rgba(248,250,252,0.08)',
                }}
              >
                <span className="text-xs font-semibold mb-3" style={{ color }}>
                  {label}
                </span>
                <PlayerAvatar
                  avatarId={player.avatarId}
                  name={player.name}
                  size={place === 1 ? 'xl' : 'lg'}
                  ringColor={color}
                />
                <h2 className="mt-4 font-display text-xl font-bold text-[#F5F7FA] truncate max-w-full">
                  {player.name}
                </h2>
                <p className="mt-1 font-mono text-3xl font-bold tabular-nums" style={{ color }}>
                  {player.score} <span className="text-xs font-sans font-medium text-[#94A3B8]">pts</span>
                </p>
                <p className="mt-2 text-xs text-[#94A3B8] tabular-nums">
                  {player.correctCount} correct · Avg seg {avgSeg}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-center gap-3 mb-10">
        {isHost ? (
          <>
            <button
              type="button"
              onClick={onPlayAgain}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#A3E635] text-[#090B12] font-display font-bold text-sm hover:bg-[#bef264] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#191E2F] border border-white/10 text-[#F5F7FA] font-semibold text-sm hover:bg-[#232A40] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Lobby Settings
            </button>
          </>
        ) : (
          <p className="text-sm text-[#94A3B8]">Waiting for the host to start another match...</p>
        )}
      </div>

      {/* Full Leaderboard + Track History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <LeaderboardPanel players={room.players} currentPlayerId={currentPlayerId} title="Full Standings" />
        </div>
        <div className="lg:col-span-5">
          <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5">
            <h2 className="font-display text-lg font-bold text-[#F5F7FA] mb-4">Setlist Recap</h2>
            <div className="divide-y divide-white/[0.05] max-h-80 overflow-y-auto pr-1">
              {room.roundHistory.map((item) => (
                <div key={item.roundNumber} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5F7FA] truncate">
                      <span className="font-mono text-xs text-[#64748B] mr-2 tabular-nums">
                        {String(item.roundNumber).padStart(2, '0')}
                      </span>
                      {item.title}
                    </p>
                    {item.artist && (
                      <p className="text-xs text-[#94A3B8] truncate pl-6">{item.artist}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-[#94A3B8] tabular-nums shrink-0">
                    {item.correctCount} hit{item.correctCount === 1 ? '' : 's'}
                  </span>
                </div>
              ))}
              {room.roundHistory.length === 0 && (
                <p className="text-xs text-[#64748B] py-4 text-center">No rounds completed.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
