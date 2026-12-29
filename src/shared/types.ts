export type GamePhase = 'LOBBY' | 'PLAYING' | 'ROUND_REVEAL' | 'GAME_OVER';

export type AnswerMode = 'type' | 'multiple-choice';

export type SongSourceType = 'youtube' | 'audio' | 'pack';

export type AvatarId = string;

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  aliases: string[];
  sourceType: 'youtube' | 'audio' | 'synth';
  youtubeId?: string;
  audioUrl?: string;
  durationSec: number;
  thumbnailUrl?: string;
  synthPreset?: string;
  unavailableReason?: string;
}

/** Public track summary visible in LOBBY / ROUND_REVEAL (stripped of spoilers during active PLAYING round) */
export interface PublicTrackSummary {
  id: string;
  title: string;
  artist: string;
  aliases: string[];
  sourceType: 'youtube' | 'audio' | 'synth';
  youtubeId?: string;
  durationSec: number;
  thumbnailUrl?: string;
  unavailableReason?: string;
}

export interface RoomSettings {
  songSourceType: SongSourceType;
  youtubeUrl: string;
  answerMode: AnswerMode;
  totalRounds: number; // 0 = unlimited
  autoProgress: boolean;
  segmentDurationSec: number; // 4..20
  allowManualProgress: boolean;
  maxPlayers: number; // 2..16
  allowLateJoin: boolean;
  allowSpectators: boolean;
  revealCorrectAnswer: boolean;
  allowChangeAnswer: boolean;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatarId: AvatarId;
  score: number;
  correctCount: number;
  totalSegmentSum: number;
  connected: boolean;
  isSpectator: boolean;
  isHost: boolean;
  hasGuessedCorrectly: boolean;
  guessedAtSegment: number | null; // 0..3
  earnedPointsThisRound: number;
  hasSubmittedThisSegment: boolean;
  lastAnswerCorrect: boolean | null;
}

export interface ChoiceOption {
  id: string;
  label: string;
}

export interface AudioSegmentWindow {
  startSec: number;
  endSec: number;
}

export interface RoundPlaybackPayload {
  sourceType: 'youtube' | 'audio' | 'synth';
  youtubeId?: string;
  audioEndpoint?: string;
  synthPreset?: string;
  segmentStartSec: number;
  segmentEndSec: number;
  durationSec: number;
  playbackKey: string;
}

export interface RoundRevealPayload {
  trackId: string;
  title: string;
  artist: string;
  aliases: string[];
  sourceType: 'youtube' | 'audio' | 'synth';
  youtubeId?: string;
  thumbnailUrl?: string;
  results: Array<{
    playerId: string;
    playerName: string;
    avatarId: AvatarId;
    correct: boolean;
    segmentNumber: number | null; // 1..4
    pointsEarned: number;
    lastAnswerText?: string;
  }>;
}

export interface PublicRoundState {
  number: number;
  totalRounds: number; // 0 = unlimited
  segmentIndex: number; // 0..3
  segmentStartedAt: number;
  segmentEndsAt: number | null;
  paused: boolean;
  remainingPausedMs: number | null;
  playback: RoundPlaybackPayload;
  choices: ChoiceOption[];
  correctPlayerIds: string[];
  reveal: RoundRevealPayload | null;
  playbackError: string | null;
}

export interface RoomSnapshot {
  code: string;
  phase: GamePhase;
  hostId: string;
  serverNow: number;
  settings: RoomSettings;
  players: PublicPlayer[];
  tracks: PublicTrackSummary[];
  trackCount: number;
  usedTrackCount: number;
  round: PublicRoundState | null;
  roundHistory: Array<{
    roundNumber: number;
    title: string;
    artist: string;
    correctCount: number;
  }>;
  lastNotice: {
    id: number;
    text: string;
    kind: 'info' | 'warning' | 'error';
  } | null;
}

export interface SubmitFeedback {
  accepted: boolean;
  correct: boolean;
  locked: boolean;
  pointsAwarded: number;
  segmentNumber: number;
  message: string;
  submittedValue: string;
}

export const POINTS_BY_SEGMENT = [4, 3, 2, 1] as const;

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  songSourceType: 'audio',
  youtubeUrl: '',
  answerMode: 'multiple-choice',
  totalRounds: 5,
  autoProgress: true,
  segmentDurationSec: 8,
  allowManualProgress: true,
  maxPlayers: 8,
  allowLateJoin: true,
  allowSpectators: true,
  revealCorrectAnswer: true,
  allowChangeAnswer: false,
};

export function normalizeGuessText(raw: string, stripNoiseTags = false): string {
  let text = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (stripNoiseTags) {
    text = text
      .replace(/\((official|lyric|lyrics|audio|music|hd|4k|remaster(ed)?|visualizer|live)[^)]*\)/gi, ' ')
      .replace(/\[(official|lyric|lyrics|audio|music|hd|4k|remaster(ed)?|visualizer|live)[^\]]*\]/gi, ' ');
  }

  return text
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGuessMatch(guess: string, track: Pick<TrackItem, 'title' | 'aliases'>): boolean {
  const normalizedGuess = normalizeGuessText(guess);
  if (!normalizedGuess) return false;

  const candidates = new Set<string>();
  const baseTitle = normalizeGuessText(track.title);
  const strippedTitle = normalizeGuessText(track.title, true);
  if (baseTitle) candidates.add(baseTitle);
  if (strippedTitle) candidates.add(strippedTitle);

  // If title is in "Artist - Song Title" format (common on YouTube), also accept Song Title alone
  if (track.title.includes(' - ')) {
    const parts = track.title.split(' - ');
    const afterDash = normalizeGuessText(parts.slice(1).join(' - '), true);
    if (afterDash.length >= 2) {
      candidates.add(afterDash);
    }
  }

  for (const alias of track.aliases || []) {
    const normAlias = normalizeGuessText(alias, true);
    if (normAlias) candidates.add(normAlias);
    const rawAlias = normalizeGuessText(alias, false);
    if (rawAlias) candidates.add(rawAlias);
  }

  return candidates.has(normalizedGuess);
}
