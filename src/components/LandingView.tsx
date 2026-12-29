import { useState, useEffect, useRef } from 'react';
import { ArrowRight, Users, Plus, Upload } from 'lucide-react';
import type { AvatarId } from '../shared/types';
import { HERO_STAGE_IMAGE } from '../lib/avatars';
import { compressAvatarFile } from '../lib/compressAvatar';
import { PlayerAvatar } from './PlayerAvatar';

interface LandingViewProps {
  initialRoomCode: string;
  defaultName: string;
  defaultAvatar: AvatarId;
  busy: boolean;
  error: string | null;
  onCreateRoom: (name: string, avatarId: AvatarId) => void;
  onJoinRoom: (code: string, name: string, avatarId: AvatarId, spectate: boolean) => void;
}

export function LandingView({
  initialRoomCode,
  defaultName,
  defaultAvatar,
  busy,
  error,
  onCreateRoom,
  onJoinRoom,
}: LandingViewProps) {
  const [name, setName] = useState(defaultName);
  const [avatarId, setAvatarId] = useState<AvatarId>(defaultAvatar);
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [spectate, setSpectate] = useState(false);
  const [heroError, setHeroError] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialRoomCode) {
      setMode('join');
      setRoomCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  const handleCustomAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError(null);
    const result = await compressAvatarFile(file);
    if (avatarFileInputRef.current) avatarFileInputRef.current.value = '';
    if (!result.ok) {
      setAvatarError(result.error);
      return;
    }
    setAvatarId(result.dataUrl as AvatarId);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || 'Player';
    if (mode === 'create') {
      onCreateRoom(cleanName, avatarId);
    } else {
      onJoinRoom(roomCode.trim().toUpperCase(), cleanName, avatarId, spectate);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      {/* Split Hero: Left Copy + Form, Right Atmospheric Vinyl Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#A3E635] mb-3">
              Multiplayer Music Guessing · 4 Segments · Live Scoring
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight leading-[1.05] text-[#F5F7FA] [text-wrap:balance]">
              Name the track before the fourth drop.
            </h1>
            <p className="mt-4 text-base text-[#94A3B8] leading-relaxed max-w-xl">
              Create a room, invite friends with a code, and race to identify songs from four
              randomized audio segments. Earlier guesses earn higher points.
            </p>
          </div>

          {/* Interactive Entry Panel */}
          <form
            onSubmit={handleSubmit}
            className="mt-8 rounded-2xl bg-[#121622] border border-white/[0.08] p-5 sm:p-6"
          >
            {/* Segmented Mode Selector */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#090B12] border border-white/[0.06] mb-5">
              <button
                type="button"
                onClick={() => setMode('create')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'create'
                    ? 'bg-[#191E2F] text-[#F5F7FA] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F5F7FA]'
                }`}
              >
                <Plus className="w-4 h-4" />
                Create Lobby
              </button>
              <button
                type="button"
                onClick={() => setMode('join')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'join'
                    ? 'bg-[#191E2F] text-[#F5F7FA] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F5F7FA]'
                }`}
              >
                <Users className="w-4 h-4" />
                Join Lobby
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="player-name" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Display Name
                </label>
                <input
                  id="player-name"
                  type="text"
                  maxLength={22}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full h-11 rounded-xl bg-[#090B12] border border-white/[0.1] px-4 text-sm text-[#F5F7FA] placeholder:text-[#64748B] focus:outline-none focus:border-[#A3E635] focus:ring-1 focus:ring-[#A3E635]/40 transition-colors"
                />
              </div>

              {mode === 'join' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="room-code" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                      Room Code
                    </label>
                    <input
                      id="room-code"
                      type="text"
                      maxLength={6}
                      required
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="ABC123"
                      className="w-full h-11 rounded-xl bg-[#090B12] border border-white/[0.1] px-4 font-mono text-base tracking-[0.25em] uppercase text-[#F5F7FA] placeholder:text-[#475569] placeholder:tracking-[0.2em] focus:outline-none focus:border-[#22D3EE] focus:ring-1 focus:ring-[#22D3EE]/40 transition-colors"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-[#94A3B8] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={spectate}
                      onChange={(e) => setSpectate(e.target.checked)}
                      className="rounded border-white/20 bg-[#090B12] accent-[#22D3EE]"
                    />
                    Join as spectator (watch without guessing)
                  </label>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#94A3B8]">Profile Avatar (Upload Custom Image)</span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-xs font-semibold text-[#A3E635] hover:bg-[#232A40] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Image
                    <input
                      ref={avatarFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleCustomAvatarUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-xl bg-[#090B12] border border-white/[0.08]">
                  <PlayerAvatar avatarId={avatarId} name={name || 'Player'} size="lg" ringColor="#A3E635" />
                  <div className="text-xs text-[#94A3B8]">
                    {avatarId.startsWith('data:')
                      ? 'Custom avatar uploaded successfully'
                      : 'Upload an image file (auto-resized square avatar)'}
                  </div>
                </div>
                {avatarError && (
                  <p className="mt-2 text-xs text-[#fda4af] bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 rounded-lg px-3 py-1.5">
                    {avatarError}
                  </p>
                )}
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 px-3.5 py-2.5 text-xs text-[#fda4af]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || (mode === 'join' && roomCode.trim().length < 4)}
              className="mt-6 w-full h-12 rounded-xl bg-[#A3E635] text-[#090B12] font-display font-bold text-base flex items-center justify-center gap-2 hover:bg-[#bef264] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {busy
                ? 'Connecting...'
                : mode === 'create'
                  ? 'Create Multiplayer Lobby'
                  : 'Enter Lobby'}
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>

        {/* Right Hero Photography Panel */}
        <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#121622] min-h-[280px] lg:min-h-full">
          {!heroError ? (
            <img
              src={HERO_STAGE_IMAGE}
              alt="Matte black analog turntable under warm lime and coral club rim light"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#161c2d] via-[#0e1320] to-[#090B12]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B12] via-[#090B12]/35 to-transparent" />
          <div className="absolute bottom-0 inset-x-0 p-6 sm:p-8">
            <p className="font-display text-xl sm:text-2xl font-bold text-[#F5F7FA] leading-tight">
              YouTube playlists, licensed audio uploads, or custom playlists.
            </p>
            <p className="mt-2 text-sm text-[#cbd5e1]">
              Server-synchronized playback ensures every player hears the exact same excerpt at the exact same second.
            </p>
          </div>
        </div>
      </div>

      {/* Full-width 4-Segment Scoring Strip */}
      <section className="mt-10 pt-8 border-t border-white/[0.08]" aria-label="Scoring breakdown">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <h2 className="font-display text-xl font-bold text-[#F5F7FA]">
            Four-segment scoring
          </h2>
          <p className="text-xs text-[#94A3B8]">
            One correct lock per round · Earlier guesses score higher · Incorrect answers score 0
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { seg: 'Segment 1', pts: '4', desc: 'First random excerpt revealed', accent: '#A3E635' },
            { seg: 'Segment 2', pts: '3', desc: 'Second distinct excerpt', accent: '#22D3EE' },
            { seg: 'Segment 3', pts: '2', desc: 'Third excerpt from the track', accent: '#FBBF24' },
            { seg: 'Segment 4', pts: '1', desc: 'Final chance before reveal', accent: '#FF4D6D' },
          ].map((item) => (
            <div
              key={item.seg}
              className="rounded-xl bg-[#121622] border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#94A3B8]">{item.seg}</span>
                <span
                  className="font-mono text-2xl font-bold tabular-nums"
                  style={{ color: item.accent }}
                >
                  +{item.pts}
                </span>
              </div>
              <p className="mt-3 text-sm text-[#e2e8f0]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
