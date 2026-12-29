import { useState, useRef } from 'react';
import {
  Copy,
  Check,
  Link2,
  Play,
  Crown,
  Trash2,
  Upload,
  Plus,
  Edit3,
  X,
  Music2,
  AlertTriangle,
  Eye,
  UserCheck,
  Search,
} from 'lucide-react';
import type { AvatarId, PublicTrackSummary, RoomSettings, RoomSnapshot, TrackItem } from '../shared/types';
import { compressAvatarFile } from '../lib/compressAvatar';
import { PlayerAvatar } from './PlayerAvatar';

interface LobbyViewProps {
  room: RoomSnapshot;
  currentPlayerId: string;
  sessionToken: string;
  isHost: boolean;
  youtubeApiConfigured: boolean;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onSetTracks: (tracks: TrackItem[], mode: 'replace' | 'append', settingsPatch?: Partial<RoomSettings>) => void;
  onRemoveTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, title: string, artist: string, aliases: string[]) => void;
  onUpdateProfile: (patch: { name?: string; avatarId?: AvatarId; isSpectator?: boolean }) => void;
  onStartGame: () => void;
  onStateSync?: (state: RoomSnapshot) => void;
  onNotify: (msg: string) => void;
}

export function LobbyView({
  room,
  currentPlayerId,
  sessionToken,
  isHost,
  youtubeApiConfigured,
  onUpdateSettings,
  onSetTracks,
  onRemoveTrack,
  onUpdateTrack,
  onUpdateProfile,
  onStartGame,
  onStateSync,
  onNotify,
}: LobbyViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // YouTube import state
  const [ytInput, setYtInput] = useState(room.settings.youtubeUrl || '');
  const [ytLoading, setYtLoading] = useState(false);
  const [ytWarnings, setYtWarnings] = useState<string[]>([]);
  const [ytErrors, setYtErrors] = useState<string[]>([]);
  const [ytSuccess, setYtSuccess] = useState<string | null>(null);
  const [ytAppendMode, setYtAppendMode] = useState(false);
  const [queueFilter, setQueueFilter] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);

  // Licensed audio URL state
  const [audioUrl, setAudioUrl] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [audioArtist, setAudioArtist] = useState('');
  const [audioAliases, setAudioAliases] = useState('');
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  // File upload state
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const profileAvatarInputRef = useRef<HTMLInputElement | null>(null);

  // Track editing modal-inline
  const [editingTrack, setEditingTrack] = useState<PublicTrackSummary | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAliases, setEditAliases] = useState('');

  // Custom rounds input
  const [customRounds, setCustomRounds] = useState(
    [0, 5, 10, 15, 20].includes(room.settings.totalRounds) ? '' : String(room.settings.totalRounds)
  );

  // Profile editor toggle
  const [editingProfile, setEditingProfile] = useState(false);
  const me = room.players.find((p) => p.id === currentPlayerId);
  const [profileName, setProfileName] = useState(me?.name || '');

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onNotify(`Room code: ${room.code}`);
    }
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(room.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onNotify(`Share link: ${url}`);
    }
  };

  const handleResolveYouTube = async () => {
    setYtWarnings([]);
    setYtErrors([]);
    setYtSuccess(null);
    if (!ytInput.trim()) {
      setYtErrors(['Paste a YouTube video or playlist link first.']);
      return;
    }
    setYtLoading(true);
    try {
      const res = await fetch('/api/resolve-youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: ytInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setYtErrors([data.error || 'Could not resolve YouTube URL.']);
        return;
      }
      setYtWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setYtErrors(Array.isArray(data.errors) ? data.errors : []);
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        onSetTracks(data.tracks, ytAppendMode ? 'append' : 'replace', {
          songSourceType: 'youtube',
          youtubeUrl: ytInput.trim(),
        });
        const count = data.tracks.length;
        setYtSuccess(
          ytAppendMode
            ? `Added ${count} ${count === 1 ? 'song' : 'songs'} to the queue.`
            : `Loaded ${count} ${count === 1 ? 'song' : 'songs'} into the queue.`
        );
      }
    } catch {
      setYtErrors(['Network error while verifying YouTube link.']);
    } finally {
      setYtLoading(false);
    }
  };

  const handleAddAudioUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setAudioError(null);
    if (!audioUrl.trim() || !audioTitle.trim()) {
      setAudioError('Enter both a song title and an audio URL.');
      return;
    }
    setAudioBusy(true);
    try {
      const res = await fetch('/api/validate-audio-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: audioUrl.trim(),
          title: audioTitle.trim(),
          artist: audioArtist.trim() || 'Licensed Audio',
          aliases: audioAliases
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.track) {
        setAudioError(data.error || 'Could not validate this audio URL.');
        return;
      }
      onSetTracks([data.track], 'append', { songSourceType: 'audio' });
      setAudioUrl('');
      setAudioTitle('');
      setAudioArtist('');
      setAudioAliases('');
    } catch {
      setAudioError('Network error while checking audio URL.');
    } finally {
      setAudioBusy(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setAudioError(null);
    if (file.size > 12 * 1024 * 1024) {
      setAudioError('Audio file exceeds the 12 MB per-track limit.');
      return;
    }
    setUploading(true);
    try {
      const inferredTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const titleToUse = audioTitle.trim() || inferredTitle || 'Uploaded Track';
      const artistToUse = audioArtist.trim() || 'Local Audio';

      let durationSec = 180;
      try {
        const objUrl = URL.createObjectURL(file);
        durationSec = await new Promise<number>((resolve) => {
          const a = new Audio();
          a.preload = 'metadata';
          a.onloadedmetadata = () => {
            const d = Number.isFinite(a.duration) && a.duration > 15 ? Math.round(a.duration) : 180;
            URL.revokeObjectURL(objUrl);
            resolve(d);
          };
          a.onerror = () => {
            URL.revokeObjectURL(objUrl);
            resolve(180);
          };
          a.src = objUrl;
        });
      } catch {
        durationSec = 180;
      }

      const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}/upload-audio`, {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'audio/mpeg',
          Authorization: `Bearer ${sessionToken}`,
          'X-Player-Id': currentPlayerId,
          'X-Track-Title': encodeURIComponent(titleToUse),
          'X-Track-Artist': encodeURIComponent(artistToUse),
          'X-Track-Aliases': encodeURIComponent(audioAliases.trim()),
          'X-Track-Duration': String(durationSec),
        },
        body: file,
      });
      if (res.status === 413) {
        setAudioError('Audio file is too large for serverless hosting (~4 MB limit on Vercel). Try a smaller MP3 or paste a direct audio URL.');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setAudioError(data.error || 'Failed to upload audio file.');
        return;
      }
      if (data.state && onStateSync) {
        onStateSync(data.state as RoomSnapshot);
      }
      setAudioTitle('');
      setAudioArtist('');
      setAudioAliases('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch {
      setAudioError('Network error while uploading audio file.');
    } finally {
      setUploading(false);
    }
  };

  const handleProfileAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError(null);
    const result = await compressAvatarFile(file);
    if (profileAvatarInputRef.current) profileAvatarInputRef.current.value = '';
    if (!result.ok) {
      setProfileError(result.error);
      return;
    }
    if (me) {
      onUpdateProfile({ avatarId: result.dataUrl as AvatarId });
    }
  };

  const openEditTrack = (track: PublicTrackSummary) => {
    setEditingTrack(track);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditAliases(track.aliases.join(', '));
  };

  const saveEditTrack = () => {
    if (!editingTrack) return;
    onUpdateTrack(
      editingTrack.id,
      editTitle.trim() || editingTrack.title,
      editArtist.trim() || editingTrack.artist,
      editAliases
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    setEditingTrack(null);
  };

  const canStartMultipleChoice =
    room.settings.answerMode !== 'multiple-choice' || room.tracks.length >= 4;
  const canStart = room.tracks.length > 0 && canStartMultipleChoice;

  const activePlayerCount = room.players.filter((p) => !p.isSpectator).length;
  const trimmedFilter = queueFilter.trim().toLowerCase();
  const visibleTracks = trimmedFilter
    ? room.tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(trimmedFilter) ||
          t.artist.toLowerCase().includes(trimmedFilter)
      )
    : room.tracks;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Room Header Bar */}
      <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5 sm:p-6 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <p className="text-xs font-medium text-[#94A3B8] mb-1">
            Lobby Open · {activePlayerCount}/{room.settings.maxPlayers} players ·{' '}
            {room.trackCount} {room.trackCount === 1 ? 'song' : 'songs'} ready
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-3xl sm:text-4xl font-bold tracking-[0.22em] text-[#F5F7FA] tabular-nums">
              {room.code}
            </h1>
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-medium text-[#e2e8f0] hover:bg-[#232A40] transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-[#A3E635]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-medium text-[#22D3EE] hover:bg-[#232A40] transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#A3E635]" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isHost ? (
            <button
              type="button"
              onClick={onStartGame}
              disabled={!canStart}
              className="inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-[#A3E635] text-[#090B12] font-display font-bold text-base hover:bg-[#bef264] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Game
            </button>
          ) : (
            <p className="text-sm text-[#94A3B8]">Waiting for the host to start the game...</p>
          )}
        </div>
      </div>

      {/* Main Two-Column Lobby Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Players Roster */}
        <section className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#F5F7FA]">Players</h2>
              <span className="text-xs text-[#94A3B8] tabular-nums">
                {room.players.length} in room
              </span>
            </div>

            <div className="space-y-2.5">
              {room.players.map((p) => {
                const isMe = p.id === currentPlayerId;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                      isMe
                        ? 'bg-[#191E2F] border-[#A3E635]/30'
                        : 'bg-[#090B12]/60 border-white/[0.06]'
                    } ${!p.connected ? 'opacity-50' : ''}`}
                  >
                    <PlayerAvatar
                      avatarId={p.avatarId}
                      name={p.name}
                      size="md"
                      ringColor={p.isHost ? '#FBBF24' : isMe ? '#A3E635' : undefined}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#F5F7FA] truncate">
                          {p.name}
                        </span>
                        {p.isHost && (
                          <Crown className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" aria-label="Lobby Host" />
                        )}
                      </div>
                      <p className="text-xs text-[#94A3B8]">
                        {p.isHost ? 'Host' : p.isSpectator ? 'Spectator' : 'Player'}
                        {isMe ? ' · You' : ''}
                        {!p.connected ? ' · Offline' : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Self Profile Quick Controls */}
            {me && (
              <div className="mt-5 pt-4 border-t border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileName(me.name);
                      setEditingProfile((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#cbd5e1] hover:text-[#F5F7FA] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {editingProfile ? 'Close Profile' : 'Edit Name & Avatar'}
                  </button>

                  {room.settings.allowSpectators && (
                    <button
                      type="button"
                      onClick={() => onUpdateProfile({ isSpectator: !me.isSpectator })}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22D3EE] hover:text-[#67e8f9] cursor-pointer"
                    >
                      {me.isSpectator ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          Join as Player
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Spectate
                        </>
                      )}
                    </button>
                  )}
                </div>

                {editingProfile && (
                  <div className="p-3 rounded-xl bg-[#090B12] border border-white/[0.08] space-y-3">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={22}
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="flex-1 h-9 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA] focus:outline-none focus:border-[#A3E635]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateProfile({ name: profileName.trim() || me.name });
                          setEditingProfile(false);
                        }}
                        className="px-3 h-9 rounded-lg bg-[#A3E635] text-[#090B12] text-xs font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] text-[#94A3B8]">Upload Custom Avatar</span>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-semibold text-[#A3E635] hover:bg-[#232A40] cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          Choose Image File
                          <input
                            ref={profileAvatarInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleProfileAvatarUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {profileError && (
                        <p className="text-[11px] text-[#fda4af] bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 rounded-lg px-2.5 py-1.5">
                          {profileError}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Synchronized Settings Readout for non-hosts */}
          {!isHost && (
            <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5 space-y-2.5 text-sm">
              <h3 className="font-display text-base font-bold text-[#F5F7FA] mb-2">Active Rules</h3>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Answer Mode</span>
                <span className="text-[#F5F7FA] font-medium">
                  {room.settings.answerMode === 'multiple-choice' ? 'Multiple Choice' : 'Type Your Answer'}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Rounds</span>
                <span className="text-[#F5F7FA] font-mono tabular-nums">
                  {room.settings.totalRounds === 0 ? 'Unlimited' : room.settings.totalRounds}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Segment Length</span>
                <span className="text-[#F5F7FA] font-mono tabular-nums">{room.settings.segmentDurationSec}s</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Progression</span>
                <span className="text-[#F5F7FA]">
                  {room.settings.autoProgress ? 'Automatic' : 'Manual by host'}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">Change Answer</span>
                <span className="text-[#F5F7FA]">
                  {room.settings.allowChangeAnswer ? 'Allowed before end' : 'Locked per segment'}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Song Source + Settings (editable by Host) */}
        <section className="lg:col-span-8 space-y-6">
          {/* Song Source Manager */}
          <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#F5F7FA]">Song Source</h2>
                <p className="text-xs text-[#94A3B8]">
                  Add YouTube links or licensed audio URLs / file uploads to build your song queue.
                </p>
              </div>
              {isHost && (
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090B12] border border-white/[0.06] shrink-0">
                  {[
                    { id: 'youtube' as const, label: 'YouTube' },
                    { id: 'audio' as const, label: 'Audio / Upload' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onUpdateSettings({ songSourceType: tab.id })}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        room.settings.songSourceType === tab.id
                          ? 'bg-[#191E2F] text-[#A3E635]'
                          : 'text-[#94A3B8] hover:text-[#F5F7FA]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isHost && room.settings.songSourceType === 'youtube' && (
              <div className="rounded-xl bg-[#090B12] border border-white/[0.06] p-4 space-y-3 mb-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <label htmlFor="yt-url-input" className="block text-sm font-semibold text-[#F5F7FA]">
                      YouTube Video or Playlist Link
                    </label>
                    <p className="text-xs text-[#94A3B8] mt-0.5">
                      Uses the official YouTube IFrame Player API for permitted playback. Paste one video URL per line, or a public playlist link (loads up to 500 songs
                      {youtubeApiConfigured
                        ? ' via YouTube Data API).'
                        : ' automatically).'}
                    </p>
                  </div>
                </div>

                <textarea
                  id="yt-url-input"
                  rows={3}
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  placeholder={'https://www.youtube.com/watch?v=...\nhttps://youtu.be/...'}
                  className="w-full rounded-xl bg-[#121622] border border-white/10 p-3 text-xs font-mono text-[#F5F7FA] placeholder:text-[#475569] focus:outline-none focus:border-[#A3E635]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#94A3B8] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={ytAppendMode}
                      onChange={(e) => setYtAppendMode(e.target.checked)}
                      className="rounded border-white/20 accent-[#A3E635]"
                    />
                    Append to current song queue
                  </label>

                  <button
                    type="button"
                    onClick={handleResolveYouTube}
                    disabled={ytLoading}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#A3E635] text-[#090B12] text-xs font-bold hover:bg-[#bef264] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {ytLoading ? 'Checking YouTube...' : 'Load YouTube Songs'}
                  </button>
                </div>

                {ytSuccess && (
                  <div className="flex items-start gap-2 rounded-lg bg-[#A3E635]/10 border border-[#A3E635]/35 px-3 py-2 text-xs text-[#d9f99d]">
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{ytSuccess}</span>
                  </div>
                )}
                {ytWarnings.map((w, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 rounded-lg bg-[#FBBF24]/10 border border-[#FBBF24]/30 px-3 py-2 text-xs text-[#fde68a]"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
                {ytErrors.map((err, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 rounded-lg bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 px-3 py-2 text-xs text-[#fda4af]"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{err}</span>
                  </div>
                ))}
              </div>
            )}

            {isHost && room.settings.songSourceType === 'audio' && (
              <form
                onSubmit={handleAddAudioUrl}
                className="rounded-xl bg-[#090B12] border border-white/[0.06] p-4 space-y-3 mb-5"
              >
                <p className="text-sm font-semibold text-[#F5F7FA]">
                  Add Licensed Audio URL or Upload File
                </p>
                <p className="text-xs text-[#94A3B8]">
                  Supports MP3, WAV, OGG, and M4A. Files are streamed safely with byte-range seeking so every player hears the exact same 4 segments.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={audioTitle}
                    onChange={(e) => setAudioTitle(e.target.value)}
                    placeholder="Song title (required for URL)"
                    className="h-10 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635]"
                  />
                  <input
                    type="text"
                    value={audioArtist}
                    onChange={(e) => setAudioArtist(e.target.value)}
                    placeholder="Artist name (optional)"
                    className="h-10 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635]"
                  />
                </div>
                <input
                  type="text"
                  value={audioAliases}
                  onChange={(e) => setAudioAliases(e.target.value)}
                  placeholder="Alternative titles / aliases (comma-separated, optional)"
                  className="w-full h-10 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635]"
                />
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={audioUrl}
                    onChange={(e) => setAudioUrl(e.target.value)}
                    placeholder="https://example.com/track.mp3"
                    className="flex-1 h-10 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs font-mono text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635]"
                  />
                  <button
                    type="submit"
                    disabled={audioBusy}
                    className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-lg bg-[#A3E635] text-[#090B12] text-xs font-bold hover:bg-[#bef264] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {audioBusy ? 'Adding...' : 'Add URL'}
                  </button>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#94A3B8]">Or upload a local audio file (max 12 MB):</span>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-semibold text-[#F5F7FA] hover:bg-[#232A40] cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Upload Audio File'}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {audioError && (
                  <p className="text-xs text-[#fda4af] bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 rounded-lg px-3 py-2">
                    {audioError}
                  </p>
                )}
              </form>
            )}

            {/* Song Queue Preview */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
                  <Music2 className="w-4 h-4 text-[#22D3EE]" />
                  Song Queue ({room.tracks.length})
                  {trimmedFilter && visibleTracks.length !== room.tracks.length && (
                    <span className="text-xs font-normal text-[#94A3B8]">
                      · showing {visibleTracks.length}
                    </span>
                  )}
                </h3>
                <div className="flex items-center gap-3">
                  {!canStartMultipleChoice && isHost && (
                    <span className="text-xs text-[#fda4af]">
                      Add {4 - room.tracks.length} more for Multiple Choice
                    </span>
                  )}
                  {isHost && room.tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSetTracks([], 'replace');
                        setQueueFilter('');
                        setYtSuccess(null);
                      }}
                      className="text-xs font-medium text-[#94A3B8] hover:text-[#FF4D6D] transition-colors cursor-pointer"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>
              </div>

              {room.tracks.length > 10 && (
                <div className="relative mb-3">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queueFilter}
                    onChange={(e) => setQueueFilter(e.target.value)}
                    placeholder="Filter queued songs by title or artist..."
                    className="w-full h-9 rounded-lg bg-[#090B12] border border-white/[0.08] pl-9 pr-3 text-xs text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
              )}

              {room.tracks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-[#64748B]">
                  No songs queued yet. Load YouTube links or add audio files to begin.
                </div>
              ) : visibleTracks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-[#64748B]">
                  No songs match "{queueFilter}".
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.05] pr-1">
                  {visibleTracks.map((track) => (
                    <div key={track.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#F5F7FA] truncate">{track.title}</p>
                        <p className="text-xs text-[#94A3B8] truncate">
                          {track.artist}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{track.durationSec}s</span>
                          {track.aliases.length > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Aliases: {track.aliases.join(', ')}</span>
                            </>
                          )}
                        </p>
                      </div>
                      {isHost && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditTrack(track)}
                            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F5F7FA] hover:bg-white/5 cursor-pointer"
                            aria-label={`Edit ${track.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveTrack(track.id)}
                            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#FF4D6D] hover:bg-[#FF4D6D]/10 cursor-pointer"
                            aria-label={`Remove ${track.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Inline Alias / Title Editor */}
              {editingTrack && isHost && (
                <div className="mt-4 rounded-xl bg-[#090B12] border border-[#A3E635]/35 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#A3E635]">Edit Track & Accepted Aliases</span>
                    <button
                      type="button"
                      onClick={() => setEditingTrack(null)}
                      className="text-[#94A3B8] hover:text-[#F5F7FA] cursor-pointer"
                      aria-label="Cancel edit"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Song title"
                      className="h-9 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA]"
                    />
                    <input
                      type="text"
                      value={editArtist}
                      onChange={(e) => setEditArtist(e.target.value)}
                      placeholder="Artist"
                      className="h-9 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA]"
                    />
                  </div>
                  <input
                    type="text"
                    value={editAliases}
                    onChange={(e) => setEditAliases(e.target.value)}
                    placeholder="Comma-separated alternative titles or aliases"
                    className="w-full h-9 rounded-lg bg-[#121622] border border-white/10 px-3 text-xs text-[#F5F7FA]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingTrack(null)}
                      className="px-3 py-1.5 rounded-lg text-xs text-[#94A3B8] hover:text-[#F5F7FA] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveEditTrack}
                      className="px-3.5 py-1.5 rounded-lg bg-[#A3E635] text-[#090B12] text-xs font-bold cursor-pointer"
                    >
                      Save Track
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Host Game Settings Panel */}
          {isHost && (
            <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5 sm:p-6 space-y-6">
              <h2 className="font-display text-lg font-bold text-[#F5F7FA]">Lobby Settings</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Answer Mode */}
                <div>
                  <span className="block text-xs font-medium text-[#94A3B8] mb-2">Answer Mode</span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#090B12] border border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ answerMode: 'multiple-choice' })}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        room.settings.answerMode === 'multiple-choice'
                          ? 'bg-[#191E2F] text-[#A3E635]'
                          : 'text-[#94A3B8] hover:text-[#F5F7FA]'
                      }`}
                    >
                      Multiple Choice
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ answerMode: 'type' })}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        room.settings.answerMode === 'type'
                          ? 'bg-[#191E2F] text-[#A3E635]'
                          : 'text-[#94A3B8] hover:text-[#F5F7FA]'
                      }`}
                    >
                      Type Answer
                    </button>
                  </div>
                </div>

                {/* Max Players */}
                <div>
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium text-[#94A3B8]">Max Players</span>
                    <span className="font-mono text-[#F5F7FA] tabular-nums">{room.settings.maxPlayers}</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={16}
                    value={room.settings.maxPlayers}
                    onChange={(e) => onUpdateSettings({ maxPlayers: Number(e.target.value) })}
                    className="w-full accent-[#A3E635] cursor-pointer mt-1.5"
                  />
                </div>

                {/* Number of Rounds */}
                <div className="sm:col-span-2">
                  <span className="block text-xs font-medium text-[#94A3B8] mb-2">Number of Rounds</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { val: 5, label: '5' },
                      { val: 10, label: '10' },
                      { val: 15, label: '15' },
                      { val: 20, label: '20' },
                      { val: 0, label: 'Unlimited' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => {
                          setCustomRounds('');
                          onUpdateSettings({ totalRounds: opt.val });
                        }}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          room.settings.totalRounds === opt.val && !customRounds
                            ? 'bg-[#191E2F] border-[#A3E635]/60 text-[#A3E635]'
                            : 'bg-[#090B12] border-white/[0.08] text-[#94A3B8] hover:text-[#F5F7FA]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={customRounds}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setCustomRounds(raw);
                          const n = Number(raw);
                          if (Number.isFinite(n) && n >= 1 && n <= 100) {
                            onUpdateSettings({ totalRounds: Math.round(n) });
                          }
                        }}
                        placeholder="Custom"
                        aria-label="Custom number of rounds"
                        className="w-24 h-8 rounded-lg bg-[#090B12] border border-white/[0.1] px-2.5 text-xs font-mono text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635]"
                      />
                    </div>
                  </div>
                </div>

                {/* Segment Duration */}
                <div className="sm:col-span-2">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium text-[#94A3B8]">Segment Duration</span>
                    <span className="font-mono text-[#F5F7FA] tabular-nums">
                      {room.settings.segmentDurationSec}s per excerpt
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={20}
                    value={room.settings.segmentDurationSec}
                    onChange={(e) => onUpdateSettings({ segmentDurationSec: Number(e.target.value) })}
                    className="w-full accent-[#22D3EE] cursor-pointer"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {[
                  {
                    key: 'autoProgress' as const,
                    label: 'Auto-advance segments',
                    desc: 'Reveal the next segment automatically when time runs out.',
                  },
                  {
                    key: 'allowManualProgress' as const,
                    label: 'Allow manual host skip',
                    desc: 'Host can reveal the next segment early.',
                  },
                  {
                    key: 'allowLateJoin' as const,
                    label: 'Allow late joining',
                    desc: 'Friends can enter as active players mid-game.',
                  },
                  {
                    key: 'allowSpectators' as const,
                    label: 'Allow spectators',
                    desc: 'Players can watch rounds without submitting guesses.',
                  },
                  {
                    key: 'revealCorrectAnswer' as const,
                    label: 'Reveal song after each round',
                    desc: 'Display the title, artist, and accepted aliases.',
                  },
                  {
                    key: 'allowChangeAnswer' as const,
                    label: 'Allow changing answer',
                    desc: 'Retry or change guess before the segment ends.',
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-3 p-3 rounded-xl bg-[#090B12]/70 border border-white/[0.05] cursor-pointer hover:border-white/[0.12] transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(room.settings[item.key])}
                      onChange={(e) => onUpdateSettings({ [item.key]: e.target.checked })}
                      className="mt-0.5 rounded border-white/20 bg-[#121622] accent-[#A3E635]"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#F5F7FA]">{item.label}</span>
                      <span className="block text-[11px] text-[#64748B] mt-0.5">{item.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
