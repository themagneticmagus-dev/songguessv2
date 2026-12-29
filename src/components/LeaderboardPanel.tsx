import { Trophy, Check } from 'lucide-react';
import type { PublicPlayer } from '../shared/types';
import { PlayerAvatar } from './PlayerAvatar';

interface LeaderboardPanelProps {
  players: PublicPlayer[];
  currentPlayerId: string;
  compact?: boolean;
  title?: string;
}

const RANK_ACCENTS: Record<number, string> = {
  1: '#FBBF24',
  2: '#cbd5e1',
  3: '#fb923c',
};

export function LeaderboardPanel({
  players,
  currentPlayerId,
  compact = false,
  title = 'Leaderboard',
}: LeaderboardPanelProps) {
  const competitors = players
    .filter((p) => !p.isSpectator)
    .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount || a.name.localeCompare(b.name));

  const spectators = players.filter((p) => p.isSpectator);

  return (
    <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-lg font-bold text-[#F5F7FA] flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#FBBF24]" />
          {title}
        </h2>
        <span className="text-xs text-[#94A3B8] tabular-nums">
          {competitors.length} {competitors.length === 1 ? 'player' : 'players'}
        </span>
      </div>

      {!compact && competitors.length > 0 && (
        <div className="grid grid-cols-12 gap-2 px-2.5 pb-2 text-[11px] font-medium text-[#64748B] border-b border-white/[0.06]">
          <div className="col-span-6">Player</div>
          <div className="col-span-2 text-right">Hits</div>
          <div className="col-span-2 text-right">Avg Seg</div>
          <div className="col-span-2 text-right">Score</div>
        </div>
      )}

      <div className="divide-y divide-white/[0.05]">
        {competitors.map((player, index) => {
          const rank = index + 1;
          const isMe = player.id === currentPlayerId;
          const avgSeg =
            player.correctCount > 0 ? (player.totalSegmentSum / player.correctCount).toFixed(1) : '—';
          const accent = RANK_ACCENTS[rank];

          return (
            <div
              key={player.id}
              className={`flex items-center gap-3 py-3 px-2.5 rounded-lg transition-colors ${
                isMe ? 'bg-white/[0.04]' : ''
              } ${!player.connected ? 'opacity-50' : ''}`}
            >
              <span
                className="w-5 font-mono text-sm font-bold tabular-nums text-center shrink-0"
                style={{ color: accent || '#64748B' }}
              >
                {rank}
              </span>

              <PlayerAvatar
                avatarId={player.avatarId}
                name={player.name}
                size="sm"
                ringColor={rank <= 3 ? accent : isMe ? '#A3E635' : undefined}
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-[#F5F7FA] truncate">
                    {player.name}
                  </span>
                  {isMe && <span className="text-[11px] text-[#94A3B8]">(you)</span>}
                  {player.hasGuessedCorrectly && (
                    <Check className="w-3.5 h-3.5 text-[#A3E635] shrink-0" aria-label="Guessed correctly" />
                  )}
                </div>
                {compact ? (
                  <p className="text-[11px] text-[#94A3B8] tabular-nums">
                    {player.correctCount} correct · Avg seg {avgSeg}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#64748B]">
                    {player.isHost ? 'Host' : 'Player'}
                    {!player.connected ? ' · Offline' : ''}
                  </p>
                )}
              </div>

              {compact ? (
                <div className="text-right shrink-0">
                  <span className="font-mono text-base font-bold text-[#F5F7FA] tabular-nums">
                    {player.score}
                  </span>
                  <span className="block text-[10px] text-[#64748B]">pts</span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 w-36 text-right shrink-0 font-mono text-sm tabular-nums">
                  <span className="text-[#cbd5e1]">{player.correctCount}</span>
                  <span className="text-[#94A3B8]">{avgSeg}</span>
                  <span className="font-bold text-[#A3E635]">{player.score}</span>
                </div>
              )}
            </div>
          );
        })}

        {competitors.length === 0 && (
          <p className="py-6 text-center text-xs text-[#64748B]">Waiting for players to join...</p>
        )}
      </div>

      {spectators.length > 0 && (
        <div className="mt-4 pt-3 border-t border-white/[0.06]">
          <p className="text-[11px] font-medium text-[#64748B] mb-2">
            Spectators ({spectators.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {spectators.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
                <PlayerAvatar avatarId={s.avatarId} name={s.name} size="xs" />
                {s.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
