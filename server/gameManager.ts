import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ROOM_SETTINGS,
  POINTS_BY_SEGMENT,
  isGuessMatch,
  type AudioSegmentWindow,
  type AvatarId,
  type ChoiceOption,
  type GamePhase,
  type PublicPlayer,
  type PublicRoundState,
  type PublicTrackSummary,
  type RoomSettings,
  type RoomSnapshot,
  type RoundRevealPayload,
  type SubmitFeedback,
  type TrackItem,
} from '../src/shared/types.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_TRACKS_PER_ROOM = 500;
const ROOM_CODE_REGEX = /^[A-Z0-9]{4,8}$/;
const IS_SERVERLESS = Boolean(process.env.VERCEL);
const PERSIST_DIR = path.join('/tmp', 'songguess-rooms');

interface PersistedRoom {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  phase: GamePhase;
  hostId: string;
  settings: RoomSettings;
  players: ServerPlayer[];
  tracks: TrackItem[];
  usedTrackIds: string[];
  round: ServerRound | null;
  roundHistory: ServerRoom['roundHistory'];
  lastNotice: ServerRoom['lastNotice'];
  noticeSeq: number;
}

export interface ServerPlayer {
  id: string;
  token: string;
  name: string;
  avatarId: AvatarId;
  score: number;
  correctCount: number;
  totalSegmentSum: number;
  connected: boolean;
  isSpectator: boolean;
  hasGuessedCorrectly: boolean;
  guessedAtSegment: number | null;
  earnedPointsThisRound: number;
  submittedSegmentIndex: number | null;
  lastAnswerText: string;
  lastAnswerCorrect: boolean | null;
  lastSeenAt: number;
}

export interface UploadedAudioAsset {
  trackId: string;
  buffer: Buffer;
  contentType: string;
  fileName: string;
}

export interface ServerRound {
  number: number;
  track: TrackItem;
  segmentIndex: number; // 0..3
  segments: AudioSegmentWindow[];
  segmentStartedAt: number;
  segmentEndsAt: number | null;
  paused: boolean;
  remainingPausedMs: number | null;
  choices: Array<{ id: string; trackId: string; label: string }>;
  correctPlayerIds: string[];
  reveal: RoundRevealPayload | null;
  playbackError: string | null;
  playbackKey: string;
}

export interface ServerRoom {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  phase: GamePhase;
  hostId: string;
  settings: RoomSettings;
  players: Map<string, ServerPlayer>;
  tracks: TrackItem[];
  usedTrackIds: Set<string>;
  uploadedAssets: Map<string, UploadedAudioAsset>;
  round: ServerRound | null;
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
  noticeSeq: number;
  timer: NodeJS.Timeout | null;
}

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sanitizeName(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 22);
  return cleaned || 'Player';
}

function sanitizeAvatar(raw: string | undefined): AvatarId {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed.slice(0, 500000) as AvatarId;
  }
  return '';
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * Generates 4 random listening segments from valid positions inside the song.
 * Avoids always starting at 0s (skips intro silence and outro fadeout whenever duration allows)
 * and prefers non-overlapping distinct positions across the song.
 */
export function generateFourSegments(durationSec: number, segmentDurationSec: number): AudioSegmentWindow[] {
  const safeDuration = Math.max(20, Math.min(3600, Math.round(durationSec || 180)));
  const clipLen = Math.max(4, Math.min(20, Math.min(segmentDurationSec, Math.floor(safeDuration * 0.28) || 4)));

  // Avoid first 8% (max 15s) and final 12% (max 20s) when the track is long enough
  const introSkip = safeDuration > 45 ? Math.min(15, Math.floor(safeDuration * 0.08)) : 2;
  const outroSkip = safeDuration > 45 ? Math.min(20, Math.floor(safeDuration * 0.12)) : 2;
  const usableStart = Math.max(1, introSkip);
  const usableEnd = Math.max(usableStart + clipLen, safeDuration - outroSkip);
  const usableSpan = Math.max(clipLen, usableEnd - usableStart);

  const windows: AudioSegmentWindow[] = [];

  if (usableSpan >= clipLen * 4 + 4) {
    // Divide the usable song into 4 distinct quarters and pick a random offset inside each quarter,
    // then shuffle their reveal order so Segment 1 is never predictably the beginning!
    const quarterSize = usableSpan / 4;
    for (let q = 0; q < 4; q++) {
      const qStart = Math.floor(usableStart + q * quarterSize);
      const qMaxStart = Math.max(qStart, Math.floor(usableStart + (q + 1) * quarterSize - clipLen));
      const start = qMaxStart > qStart ? crypto.randomInt(qStart, qMaxStart + 1) : qStart;
      windows.push({
        startSec: start,
        endSec: Math.min(safeDuration, start + clipLen),
      });
    }
    return shuffle(windows);
  }

  // Shorter track fallback: pick 4 randomized windows spread across the available range
  const maxStart = Math.max(0, safeDuration - clipLen);
  for (let i = 0; i < 4; i++) {
    const start = maxStart > 0 ? crypto.randomInt(0, maxStart + 1) : 0;
    windows.push({
      startSec: start,
      endSec: Math.min(safeDuration, start + clipLen),
    });
  }
  return windows;
}

export class GameManager {
  private rooms = new Map<string, ServerRoom>();
  private onBroadcast: (roomCode: string, snapshot: RoomSnapshot) => void;
  private cleanupInterval: NodeJS.Timeout;

  constructor(onBroadcast: (roomCode: string, snapshot: RoomSnapshot) => void) {
    this.onBroadcast = onBroadcast;
    this.cleanupInterval = setInterval(() => this.pruneStaleRooms(), 5 * 60 * 1000);
    if (this.cleanupInterval.unref) this.cleanupInterval.unref();
  }

  destroy() {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearRoomTimer(room);
    }
  }

  private roomFilePath(code: string): string | null {
    const clean = String(code || '').trim().toUpperCase();
    if (!ROOM_CODE_REGEX.test(clean)) return null;
    return path.join(PERSIST_DIR, `${clean}.json`);
  }

  private saveRoom(room: ServerRoom) {
    if (!IS_SERVERLESS) return;
    const filePath = this.roomFilePath(room.code);
    if (!filePath) return;
    try {
      fs.mkdirSync(PERSIST_DIR, { recursive: true });
      const data: PersistedRoom = {
        code: room.code,
        createdAt: room.createdAt,
        lastActivityAt: room.lastActivityAt,
        phase: room.phase,
        hostId: room.hostId,
        settings: room.settings,
        players: Array.from(room.players.values()),
        tracks: room.tracks,
        usedTrackIds: Array.from(room.usedTrackIds),
        round: room.round,
        roundHistory: room.roundHistory,
        lastNotice: room.lastNotice,
        noticeSeq: room.noticeSeq,
      };
      const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
      fs.renameSync(tmpPath, filePath);
    } catch {
      // Best-effort persistence on serverless microVM
    }
  }

  private loadRoomFromDisk(code: string): ServerRoom | undefined {
    if (!IS_SERVERLESS) return undefined;
    const filePath = this.roomFilePath(code);
    if (!filePath) return undefined;
    try {
      if (!fs.existsSync(filePath)) return undefined;
      const raw = fs.readFileSync(filePath, 'utf8');
      const data = JSON.parse(raw) as PersistedRoom;
      if (!data || !data.code || !Array.isArray(data.players)) return undefined;
      const room: ServerRoom = {
        code: data.code,
        createdAt: Number(data.createdAt) || Date.now(),
        lastActivityAt: Number(data.lastActivityAt) || Date.now(),
        phase: data.phase,
        hostId: data.hostId,
        settings: { ...DEFAULT_ROOM_SETTINGS, ...data.settings },
        players: new Map(data.players.map((p) => [p.id, p])),
        tracks: Array.isArray(data.tracks) ? data.tracks : [],
        usedTrackIds: new Set(Array.isArray(data.usedTrackIds) ? data.usedTrackIds : []),
        uploadedAssets: new Map(),
        round: data.round || null,
        roundHistory: Array.isArray(data.roundHistory) ? data.roundHistory : [],
        lastNotice: data.lastNotice || null,
        noticeSeq: Number(data.noticeSeq) || 0,
        timer: null,
      };
      this.rooms.set(room.code, room);
      return room;
    } catch {
      return undefined;
    }
  }

  private deletePersistedRoom(code: string) {
    if (!IS_SERVERLESS) return;
    const filePath = this.roomFilePath(code);
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore cleanup errors
    }
  }

  /**
   * Catches up auto-advancing segments whose deadline passed while a serverless
   * container was paused or between polling requests.
   */
  syncAutoProgression(room: ServerRoom): boolean {
    if (
      room.phase !== 'PLAYING' ||
      !room.round ||
      room.round.paused ||
      !room.settings.autoProgress ||
      room.round.segmentEndsAt === null
    ) {
      return false;
    }

    const segmentDurationMs = room.settings.segmentDurationSec * 1000;
    const now = Date.now();
    let changed = false;

    while (
      room.phase === 'PLAYING' &&
      room.round &&
      room.round.segmentEndsAt !== null &&
      now >= room.round.segmentEndsAt
    ) {
      changed = true;
      const expiredAt: number = room.round.segmentEndsAt;
      if (room.round.segmentIndex < 3) {
        room.round.segmentIndex += 1;
        room.round.segmentStartedAt = expiredAt;
        room.round.segmentEndsAt = expiredAt + segmentDurationMs;
        room.round.playbackKey = crypto.randomBytes(6).toString('hex');
        for (const p of room.players.values()) {
          if (!p.hasGuessedCorrectly) {
            p.submittedSegmentIndex = null;
            if (p.lastAnswerCorrect === false) {
              p.lastAnswerCorrect = null;
            }
          }
        }
      } else {
        this.endCurrentRound(room, false);
        break;
      }
    }

    if (changed) {
      room.lastActivityAt = now;
      this.saveRoom(room);
    }
    return changed;
  }

  private pruneStaleRooms() {
    const now = Date.now();
    const maxIdleMs = 2 * 60 * 60 * 1000; // 2 hours
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (!anyConnected && now - room.lastActivityAt > 15 * 60 * 1000) {
        this.clearRoomTimer(room);
        this.rooms.delete(code);
        this.deletePersistedRoom(code);
      } else if (now - room.lastActivityAt > maxIdleMs) {
        this.clearRoomTimer(room);
        this.rooms.delete(code);
        this.deletePersistedRoom(code);
      }
    }
  }

  private clearRoomTimer(room: ServerRoom) {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
  }

  private setNotice(room: ServerRoom, text: string, kind: 'info' | 'warning' | 'error' = 'info') {
    room.noticeSeq += 1;
    room.lastNotice = { id: room.noticeSeq, text, kind };
  }

  getRoom(code: string): ServerRoom | undefined {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return undefined;
    let room = this.rooms.get(clean);
    if (!room) {
      room = this.loadRoomFromDisk(clean);
    }
    if (room) {
      this.syncAutoProgression(room);
    }
    return room;
  }

  createRoom(playerName: string, avatarId?: string): { room: ServerRoom; player: ServerPlayer } {
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const playerId = crypto.randomBytes(8).toString('hex');
    const token = crypto.randomBytes(24).toString('hex');

    const host: ServerPlayer = {
      id: playerId,
      token,
      name: sanitizeName(playerName),
      avatarId: sanitizeAvatar(avatarId),
      score: 0,
      correctCount: 0,
      totalSegmentSum: 0,
      connected: true,
      isSpectator: false,
      hasGuessedCorrectly: false,
      guessedAtSegment: null,
      earnedPointsThisRound: 0,
      submittedSegmentIndex: null,
      lastAnswerText: '',
      lastAnswerCorrect: null,
      lastSeenAt: Date.now(),
    };

    const room: ServerRoom = {
      code,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      phase: 'LOBBY',
      hostId: playerId,
      settings: { ...DEFAULT_ROOM_SETTINGS },
      players: new Map([[playerId, host]]),
      tracks: [],
      usedTrackIds: new Set(),
      uploadedAssets: new Map(),
      round: null,
      roundHistory: [],
      lastNotice: null,
      noticeSeq: 0,
      timer: null,
    };

    this.rooms.set(code, room);
    this.saveRoom(room);
    return { room, player: host };
  }

  joinRoom(
    code: string,
    playerName: string,
    avatarId?: string,
    preferSpectator = false
  ): { ok: true; room: ServerRoom; player: ServerPlayer } | { ok: false; error: string } {
    const room = this.getRoom(code);
    if (!room) {
      return { ok: false, error: 'Room not found. Double-check the 6-character code.' };
    }

    const activePlayers = Array.from(room.players.values()).filter((p) => !p.isSpectator);
    const inProgress = room.phase !== 'LOBBY' && room.phase !== 'GAME_OVER';

    let isSpectator = preferSpectator;
    if (inProgress && !room.settings.allowLateJoin) {
      if (!room.settings.allowSpectators) {
        return { ok: false, error: 'This game is already in progress and late joining is disabled.' };
      }
      isSpectator = true;
    }

    if (!isSpectator && activePlayers.length >= room.settings.maxPlayers) {
      if (room.settings.allowSpectators) {
        isSpectator = true;
      } else {
        return { ok: false, error: `This lobby is full (${room.settings.maxPlayers} players max).` };
      }
    }

    const playerId = crypto.randomBytes(8).toString('hex');
    const token = crypto.randomBytes(24).toString('hex');

    const player: ServerPlayer = {
      id: playerId,
      token,
      name: sanitizeName(playerName),
      avatarId: sanitizeAvatar(avatarId),
      score: 0,
      correctCount: 0,
      totalSegmentSum: 0,
      connected: true,
      isSpectator,
      hasGuessedCorrectly: false,
      guessedAtSegment: null,
      earnedPointsThisRound: 0,
      submittedSegmentIndex: null,
      lastAnswerText: '',
      lastAnswerCorrect: null,
      lastSeenAt: Date.now(),
    };

    room.players.set(playerId, player);
    room.lastActivityAt = Date.now();
    this.setNotice(
      room,
      isSpectator ? `${player.name} joined as a spectator.` : `${player.name} joined the lobby.`,
      'info'
    );
    this.broadcast(room);
    return { ok: true, room, player };
  }

  authenticatePlayer(code: string, playerId: string, token: string): { room: ServerRoom; player: ServerPlayer } | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player) return null;
    // Constant-time token comparison
    const a = Buffer.from(player.token, 'utf8');
    const b = Buffer.from(String(token || ''), 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    player.lastSeenAt = Date.now();
    room.lastActivityAt = Date.now();
    return { room, player };
  }

  setPlayerConnected(code: string, playerId: string, connected: boolean) {
    const room = this.getRoom(code);
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    player.connected = connected;
    player.lastSeenAt = Date.now();
    room.lastActivityAt = Date.now();

    if (!connected && room.hostId === playerId) {
      const replacement = Array.from(room.players.values()).find((p) => p.connected && p.id !== playerId);
      if (replacement) {
        room.hostId = replacement.id;
        this.setNotice(room, `${replacement.name} is now the lobby host.`, 'info');
      }
    }
    this.broadcast(room);
  }

  leaveRoom(code: string, playerId: string, token: string) {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return;
    const { room, player } = auth;
    room.players.delete(playerId);

    if (room.players.size === 0) {
      this.clearRoomTimer(room);
      this.rooms.delete(room.code);
      this.deletePersistedRoom(room.code);
      return;
    }

    if (room.hostId === playerId) {
      const nextHost =
        Array.from(room.players.values()).find((p) => p.connected) || Array.from(room.players.values())[0];
      room.hostId = nextHost.id;
      this.setNotice(room, `${player.name} left. ${nextHost.name} is now the host.`, 'info');
    } else {
      this.setNotice(room, `${player.name} left the lobby.`, 'info');
    }

    // If everyone left during an active round, check if all remaining active players guessed
    if (room.phase === 'PLAYING') {
      this.maybeEndRoundEarlyIfAllGuessed(room);
    }
    this.broadcast(room);
  }

  updatePlayerProfile(code: string, playerId: string, token: string, patch: { name?: string; avatarId?: string; isSpectator?: boolean }) {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return;
    const { room, player } = auth;
    if (typeof patch.name === 'string') {
      player.name = sanitizeName(patch.name);
    }
    if (typeof patch.avatarId === 'string') {
      player.avatarId = sanitizeAvatar(patch.avatarId);
    }
    if (typeof patch.isSpectator === 'boolean' && room.phase === 'LOBBY') {
      if (patch.isSpectator && room.settings.allowSpectators) {
        player.isSpectator = true;
      } else if (!patch.isSpectator) {
        const activeCount = Array.from(room.players.values()).filter((p) => !p.isSpectator && p.id !== player.id).length;
        if (activeCount < room.settings.maxPlayers) {
          player.isSpectator = false;
        }
      }
    }
    this.broadcast(room);
  }

  updateSettings(
    code: string,
    playerId: string,
    token: string,
    patch: Partial<RoomSettings>
  ): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) {
      return { ok: false, error: 'Only the lobby host can change settings.' };
    }

    const s = room.settings;
    if (patch.songSourceType === 'youtube' || patch.songSourceType === 'audio' || patch.songSourceType === 'pack') {
      s.songSourceType = patch.songSourceType;
    }
    if (typeof patch.youtubeUrl === 'string') {
      s.youtubeUrl = patch.youtubeUrl.trim().slice(0, 2000);
    }
    if (patch.answerMode === 'type' || patch.answerMode === 'multiple-choice') {
      s.answerMode = patch.answerMode;
    }
    if (typeof patch.totalRounds === 'number' && Number.isFinite(patch.totalRounds)) {
      s.totalRounds = Math.max(0, Math.min(100, Math.round(patch.totalRounds)));
    }
    if (typeof patch.autoProgress === 'boolean') {
      s.autoProgress = patch.autoProgress;
    }
    if (typeof patch.segmentDurationSec === 'number' && Number.isFinite(patch.segmentDurationSec)) {
      s.segmentDurationSec = Math.max(4, Math.min(20, Math.round(patch.segmentDurationSec)));
    }
    if (typeof patch.allowManualProgress === 'boolean') {
      s.allowManualProgress = patch.allowManualProgress;
    }
    if (typeof patch.maxPlayers === 'number' && Number.isFinite(patch.maxPlayers)) {
      s.maxPlayers = Math.max(2, Math.min(16, Math.round(patch.maxPlayers)));
    }
    if (typeof patch.allowLateJoin === 'boolean') {
      s.allowLateJoin = patch.allowLateJoin;
    }
    if (typeof patch.allowSpectators === 'boolean') {
      s.allowSpectators = patch.allowSpectators;
    }
    if (typeof patch.revealCorrectAnswer === 'boolean') {
      s.revealCorrectAnswer = patch.revealCorrectAnswer;
    }
    if (typeof patch.allowChangeAnswer === 'boolean') {
      s.allowChangeAnswer = patch.allowChangeAnswer;
    }

    // Ensure at least one way to advance segments exists
    if (!s.autoProgress && !s.allowManualProgress) {
      s.allowManualProgress = true;
    }

    this.broadcast(room);
    return { ok: true };
  }

  setTracks(
    code: string,
    playerId: string,
    token: string,
    tracks: TrackItem[],
    mode: 'replace' | 'append' = 'replace',
    settingsPatch?: { songSourceType?: RoomSettings['songSourceType']; youtubeUrl?: string }
  ): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) {
      return { ok: false, error: 'Only the host can modify the song queue.' };
    }
    if (room.phase === 'PLAYING') {
      return { ok: false, error: 'Finish or end the current round before changing the song queue.' };
    }

    const sanitized: TrackItem[] = [];
    for (const t of tracks.slice(0, MAX_TRACKS_PER_ROOM)) {
      if (!t || typeof t.title !== 'string' || !t.title.trim()) continue;
      if (t.sourceType !== 'youtube' && t.sourceType !== 'audio' && t.sourceType !== 'synth') continue;
      const aliases = Array.isArray(t.aliases)
        ? t.aliases
            .map((a) => String(a || '').trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 12)
        : [];
      sanitized.push({
        id: String(t.id || crypto.randomBytes(6).toString('hex')).slice(0, 64),
        title: t.title.trim().slice(0, 120),
        artist: String(t.artist || 'Unknown Artist').trim().slice(0, 80),
        aliases,
        sourceType: t.sourceType,
        youtubeId: typeof t.youtubeId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(t.youtubeId) ? t.youtubeId : undefined,
        audioUrl: typeof t.audioUrl === 'string' ? t.audioUrl.slice(0, 1000) : undefined,
        durationSec: Math.max(15, Math.min(3600, Math.round(Number(t.durationSec) || 180))),
        thumbnailUrl:
          typeof t.thumbnailUrl === 'string' && t.thumbnailUrl.startsWith('https://')
            ? t.thumbnailUrl.slice(0, 500)
            : undefined,
        synthPreset: typeof t.synthPreset === 'string' ? t.synthPreset.slice(0, 32) : undefined,
      });
    }

    if (mode === 'replace') {
      room.tracks = sanitized;
      room.usedTrackIds.clear();
    } else {
      const existingIds = new Set(room.tracks.map((x) => x.id));
      for (const item of sanitized) {
        if (room.tracks.length >= MAX_TRACKS_PER_ROOM) break;
        if (!existingIds.has(item.id)) {
          room.tracks.push(item);
          existingIds.add(item.id);
        }
      }
    }

    if (settingsPatch) {
      if (
        settingsPatch.songSourceType === 'youtube' ||
        settingsPatch.songSourceType === 'audio' ||
        settingsPatch.songSourceType === 'pack'
      ) {
        room.settings.songSourceType = settingsPatch.songSourceType;
      }
      if (typeof settingsPatch.youtubeUrl === 'string') {
        room.settings.youtubeUrl = settingsPatch.youtubeUrl.trim().slice(0, 20000);
      }
    }

    this.broadcast(room);
    return { ok: true };
  }

  addUploadedTrack(
    code: string,
    playerId: string,
    token: string,
    track: TrackItem,
    asset: UploadedAudioAsset
  ): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) {
      return { ok: false, error: 'Only the host can upload audio tracks.' };
    }
    if (room.uploadedAssets.size >= 10) {
      return { ok: false, error: 'Maximum of 10 uploaded audio files per room.' };
    }
    room.uploadedAssets.set(track.id, asset);
    room.tracks.push(track);
    room.settings.songSourceType = 'audio';
    this.setNotice(room, `Added audio file "${track.title}".`, 'info');
    this.broadcast(room);
    return { ok: true };
  }

  removeTrack(code: string, playerId: string, token: string, trackId: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can remove tracks.' };
    room.tracks = room.tracks.filter((t) => t.id !== trackId);
    room.uploadedAssets.delete(trackId);
    room.usedTrackIds.delete(trackId);
    this.broadcast(room);
    return { ok: true };
  }

  updateTrackAliases(
    code: string,
    playerId: string,
    token: string,
    trackId: string,
    title: string,
    artist: string,
    aliases: string[]
  ): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can edit tracks.' };
    const track = room.tracks.find((t) => t.id === trackId);
    if (!track) return { ok: false, error: 'Track not found.' };
    if (title.trim()) track.title = title.trim().slice(0, 120);
    if (artist.trim()) track.artist = artist.trim().slice(0, 80);
    track.aliases = aliases
      .map((a) => String(a || '').trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 12);
    this.broadcast(room);
    return { ok: true };
  }


  startGame(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) {
      return { ok: false, error: 'Only the host can start the game.' };
    }
    if (room.tracks.length === 0) {
      return { ok: false, error: 'Add at least one song before starting the game.' };
    }
    if (room.settings.answerMode === 'multiple-choice' && room.tracks.length < 4) {
      return {
        ok: false,
        error: 'Multiple Choice mode needs at least 4 songs in the queue (or switch to Type Your Answer).',
      };
    }

    // Reset player scores
    for (const p of room.players.values()) {
      p.score = 0;
      p.correctCount = 0;
      p.totalSegmentSum = 0;
      p.hasGuessedCorrectly = false;
      p.guessedAtSegment = null;
      p.earnedPointsThisRound = 0;
      p.submittedSegmentIndex = null;
      p.lastAnswerText = '';
      p.lastAnswerCorrect = null;
    }

    room.usedTrackIds.clear();
    room.roundHistory = [];
    room.round = null;
    this.startNextRoundInternal(room, 1);
    return { ok: true };
  }

  private pickRandomTrack(room: ServerRoom): TrackItem {
    let available = room.tracks.filter((t) => !room.usedTrackIds.has(t.id));
    if (available.length === 0) {
      room.usedTrackIds.clear();
      available = [...room.tracks];
      if (available.length > 1 && room.round?.track.id) {
        available = available.filter((t) => t.id !== room.round?.track.id);
      }
      this.setNotice(room, 'All tracks played — reshuffled the queue.', 'info');
    }
    const chosen = available[crypto.randomInt(0, available.length)];
    room.usedTrackIds.add(chosen.id);
    return chosen;
  }

  private buildChoicesForTrack(room: ServerRoom, target: TrackItem): Array<{ id: string; trackId: string; label: string }> {
    const others = shuffle(room.tracks.filter((t) => t.id !== target.id)).slice(0, 3);
    const pool = shuffle([target, ...others]);
    return pool.map((t, idx) => ({
      id: `opt-${crypto.randomBytes(4).toString('hex')}-${idx}`,
      trackId: t.id,
      label: t.title,
    }));
  }

  private startNextRoundInternal(room: ServerRoom, roundNumber: number) {
    this.clearRoomTimer(room);

    for (const p of room.players.values()) {
      p.hasGuessedCorrectly = false;
      p.guessedAtSegment = null;
      p.earnedPointsThisRound = 0;
      p.submittedSegmentIndex = null;
      p.lastAnswerText = '';
      p.lastAnswerCorrect = null;
    }

    const track = this.pickRandomTrack(room);
    const segments = generateFourSegments(track.durationSec, room.settings.segmentDurationSec);
    const now = Date.now();
    const segmentDurationMs = room.settings.segmentDurationSec * 1000;
    const segmentEndsAt = room.settings.autoProgress ? now + segmentDurationMs : null;

    room.phase = 'PLAYING';
    room.round = {
      number: roundNumber,
      track,
      segmentIndex: 0,
      segments,
      segmentStartedAt: now,
      segmentEndsAt,
      paused: false,
      remainingPausedMs: null,
      choices: room.settings.answerMode === 'multiple-choice' ? this.buildChoicesForTrack(room, track) : [],
      correctPlayerIds: [],
      reveal: null,
      playbackError: null,
      playbackKey: crypto.randomBytes(6).toString('hex'),
    };

    if (room.settings.autoProgress && !IS_SERVERLESS) {
      room.timer = setTimeout(() => this.handleSegmentTimeout(room.code, roundNumber, 0), segmentDurationMs);
    }

    this.broadcast(room);
  }

  private handleSegmentTimeout(code: string, expectedRoundNumber: number, expectedSegmentIndex: number) {
    const room = this.rooms.get(code);
    if (!room || room.phase !== 'PLAYING' || !room.round) return;
    if (room.round.paused) return;
    if (room.round.number !== expectedRoundNumber || room.round.segmentIndex !== expectedSegmentIndex) return;

    if (room.round.segmentIndex < 3) {
      this.advanceToSegment(room, room.round.segmentIndex + 1);
    } else {
      this.endCurrentRound(room);
    }
  }

  private advanceToSegment(room: ServerRoom, nextSegmentIndex: number) {
    if (!room.round) return;
    this.clearRoomTimer(room);

    const now = Date.now();
    const segmentDurationMs = room.settings.segmentDurationSec * 1000;
    room.round.segmentIndex = Math.min(3, Math.max(0, nextSegmentIndex));
    room.round.segmentStartedAt = now;
    room.round.paused = false;
    room.round.remainingPausedMs = null;
    room.round.segmentEndsAt = room.settings.autoProgress ? now + segmentDurationMs : null;
    room.round.playbackKey = crypto.randomBytes(6).toString('hex');

    // Allow players who haven't guessed correctly yet to submit again in the new segment
    for (const p of room.players.values()) {
      if (!p.hasGuessedCorrectly) {
        p.submittedSegmentIndex = null;
        if (p.lastAnswerCorrect === false) {
          p.lastAnswerCorrect = null;
        }
      }
    }

    if (room.settings.autoProgress && !IS_SERVERLESS) {
      const roundNum = room.round.number;
      const segIdx = room.round.segmentIndex;
      room.timer = setTimeout(() => this.handleSegmentTimeout(room.code, roundNum, segIdx), segmentDurationMs);
    }

    this.broadcast(room);
  }

  nextSegment(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can advance segments.' };
    if (room.phase !== 'PLAYING' || !room.round) return { ok: false, error: 'No active round.' };
    if (!room.settings.allowManualProgress && room.settings.autoProgress) {
      return { ok: false, error: 'Manual progression is disabled in lobby settings.' };
    }

    if (room.round.segmentIndex < 3) {
      this.advanceToSegment(room, room.round.segmentIndex + 1);
    } else {
      this.endCurrentRound(room);
    }
    return { ok: true };
  }

  togglePause(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can pause playback.' };
    if (room.phase !== 'PLAYING' || !room.round) return { ok: false, error: 'No active round.' };

    const now = Date.now();
    if (!room.round.paused) {
      this.clearRoomTimer(room);
      room.round.paused = true;
      room.round.remainingPausedMs = room.round.segmentEndsAt ? Math.max(500, room.round.segmentEndsAt - now) : null;
      room.round.segmentEndsAt = null;
    } else {
      room.round.paused = false;
      room.round.segmentStartedAt = now;
      if (room.settings.autoProgress) {
        const remaining = room.round.remainingPausedMs ?? room.settings.segmentDurationSec * 1000;
        room.round.segmentEndsAt = now + remaining;
        room.round.remainingPausedMs = null;
        if (!IS_SERVERLESS) {
          const roundNum = room.round.number;
          const segIdx = room.round.segmentIndex;
          room.timer = setTimeout(() => this.handleSegmentTimeout(room.code, roundNum, segIdx), remaining);
        }
      }
      room.round.playbackKey = crypto.randomBytes(6).toString('hex');
    }

    this.broadcast(room);
    return { ok: true };
  }

  reportPlaybackError(code: string, playerId: string, token: string, message: string) {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return;
    const { room } = auth;
    if (room.phase !== 'PLAYING' || !room.round) return;
    if (!room.round.playbackError) {
      room.round.playbackError = String(message || 'This track could not be played.').slice(0, 220);
      this.broadcast(room);
    }
  }

  updateTrackDurationFromClient(code: string, playerId: string, token: string, durationSec: number) {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return;
    const { room, player } = auth;
    if (player.id !== room.hostId) return;
    if (room.phase !== 'PLAYING' || !room.round) return;
    if (!Number.isFinite(durationSec) || durationSec < 25 || durationSec > 3600) return;

    const rounded = Math.round(durationSec);
    if (Math.abs(room.round.track.durationSec - rounded) > 15 && room.round.segmentIndex === 0) {
      room.round.track.durationSec = rounded;
      // Keep current segment valid if it exceeded actual duration
      const current = room.round.segments[0];
      if (current.endSec > rounded - 2) {
        room.round.segments = generateFourSegments(rounded, room.settings.segmentDurationSec);
        room.round.playbackKey = crypto.randomBytes(6).toString('hex');
        this.broadcast(room);
      }
    }
  }

  submitGuess(
    code: string,
    playerId: string,
    token: string,
    payload: { text?: string; choiceId?: string }
  ): SubmitFeedback {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) {
      return {
        accepted: false,
        correct: false,
        locked: false,
        pointsAwarded: 0,
        segmentNumber: 1,
        message: 'Session invalid. Please rejoin the room.',
        submittedValue: '',
      };
    }

    const { room, player } = auth;
    if (room.phase !== 'PLAYING' || !room.round) {
      return {
        accepted: false,
        correct: false,
        locked: false,
        pointsAwarded: 0,
        segmentNumber: 1,
        message: 'Guesses are closed right now.',
        submittedValue: '',
      };
    }

    const segmentNumber = room.round.segmentIndex + 1;

    if (player.isSpectator) {
      return {
        accepted: false,
        correct: false,
        locked: true,
        pointsAwarded: 0,
        segmentNumber,
        message: 'Spectators cannot submit guesses.',
        submittedValue: '',
      };
    }

    if (player.hasGuessedCorrectly) {
      return {
        accepted: false,
        correct: true,
        locked: true,
        pointsAwarded: 0,
        segmentNumber,
        message: 'You already guessed this song correctly!',
        submittedValue: player.lastAnswerText,
      };
    }

    if (!room.settings.allowChangeAnswer && player.submittedSegmentIndex === room.round.segmentIndex) {
      return {
        accepted: false,
        correct: false,
        locked: true,
        pointsAwarded: 0,
        segmentNumber,
        message: 'Answer locked until the next segment.',
        submittedValue: player.lastAnswerText,
      };
    }

    let isCorrect = false;
    let submittedValue = '';

    if (room.settings.answerMode === 'multiple-choice') {
      const choice = room.round.choices.find((c) => c.id === payload.choiceId);
      if (!choice) {
        return {
          accepted: false,
          correct: false,
          locked: false,
          pointsAwarded: 0,
          segmentNumber,
          message: 'Please select a valid option.',
          submittedValue: '',
        };
      }
      submittedValue = choice.label;
      isCorrect = choice.trackId === room.round.track.id;
    } else {
      submittedValue = String(payload.text || '').trim().slice(0, 120);
      if (!submittedValue) {
        return {
          accepted: false,
          correct: false,
          locked: false,
          pointsAwarded: 0,
          segmentNumber,
          message: 'Type a song title before submitting.',
          submittedValue: '',
        };
      }
      isCorrect = isGuessMatch(submittedValue, room.round.track);
    }

    player.submittedSegmentIndex = room.round.segmentIndex;
    player.lastAnswerText = submittedValue;
    player.lastAnswerCorrect = isCorrect;

    if (isCorrect) {
      const points = POINTS_BY_SEGMENT[room.round.segmentIndex] ?? 1;
      player.hasGuessedCorrectly = true;
      player.guessedAtSegment = room.round.segmentIndex;
      player.earnedPointsThisRound = points;
      player.score += points;
      player.correctCount += 1;
      player.totalSegmentSum += segmentNumber;
      if (!room.round.correctPlayerIds.includes(player.id)) {
        room.round.correctPlayerIds.push(player.id);
      }

      const ended = this.maybeEndRoundEarlyIfAllGuessed(room);
      if (!ended) {
        this.broadcast(room);
      }

      return {
        accepted: true,
        correct: true,
        locked: true,
        pointsAwarded: points,
        segmentNumber,
        message: `Correct! +${points} ${points === 1 ? 'point' : 'points'} on Segment ${segmentNumber}.`,
        submittedValue,
      };
    }

    this.broadcast(room);
    return {
      accepted: true,
      correct: false,
      locked: !room.settings.allowChangeAnswer,
      pointsAwarded: 0,
      segmentNumber,
      message: room.settings.allowChangeAnswer
        ? 'Not quite — try again!'
        : 'Incorrect. Wait for the next segment to try again.',
      submittedValue,
    };
  }

  private maybeEndRoundEarlyIfAllGuessed(room: ServerRoom): boolean {
    if (room.phase !== 'PLAYING' || !room.round) return false;
    const activePlayers = Array.from(room.players.values()).filter((p) => !p.isSpectator && p.connected);
    if (activePlayers.length > 0 && activePlayers.every((p) => p.hasGuessedCorrectly)) {
      this.endCurrentRound(room);
      return true;
    }
    return false;
  }

  forceEndRound(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can reveal the round.' };
    if (room.phase !== 'PLAYING' || !room.round) return { ok: false, error: 'No active round.' };
    this.endCurrentRound(room);
    return { ok: true };
  }

  private endCurrentRound(room: ServerRoom, shouldBroadcast = true) {
    if (!room.round) return;
    this.clearRoomTimer(room);

    const track = room.round.track;
    const results = Array.from(room.players.values())
      .filter((p) => !p.isSpectator)
      .map((p) => ({
        playerId: p.id,
        playerName: p.name,
        avatarId: p.avatarId,
        correct: p.hasGuessedCorrectly,
        segmentNumber: p.guessedAtSegment !== null ? p.guessedAtSegment + 1 : null,
        pointsEarned: p.earnedPointsThisRound,
        lastAnswerText: p.lastAnswerText || undefined,
      }))
      .sort((a, b) => b.pointsEarned - a.pointsEarned || (a.segmentNumber ?? 99) - (b.segmentNumber ?? 99));

    const correctCount = results.filter((r) => r.correct).length;
    room.roundHistory.push({
      roundNumber: room.round.number,
      title: room.settings.revealCorrectAnswer ? track.title : 'Hidden Track',
      artist: room.settings.revealCorrectAnswer ? track.artist : '',
      correctCount,
    });

    room.round.reveal = room.settings.revealCorrectAnswer
      ? {
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          aliases: track.aliases,
          sourceType: track.sourceType,
          youtubeId: track.youtubeId,
          thumbnailUrl: track.thumbnailUrl,
          results,
        }
      : {
          trackId: track.id,
          title: 'Answer Hidden by Host',
          artist: '',
          aliases: [],
          sourceType: track.sourceType,
          results,
        };

    room.phase = 'ROUND_REVEAL';
    if (shouldBroadcast) {
      this.broadcast(room);
    }
  }

  nextRound(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can start the next round.' };
    if (room.phase !== 'ROUND_REVEAL' || !room.round) {
      return { ok: false, error: 'Not waiting between rounds.' };
    }

    const total = room.settings.totalRounds;
    if (total > 0 && room.round.number >= total) {
      room.phase = 'GAME_OVER';
      this.broadcast(room);
      return { ok: true };
    }

    this.startNextRoundInternal(room, room.round.number + 1);
    return { ok: true };
  }

  endGameNow(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can end the game.' };
    this.clearRoomTimer(room);
    room.phase = 'GAME_OVER';
    this.broadcast(room);
    return { ok: true };
  }

  resetToLobby(code: string, playerId: string, token: string): { ok: boolean; error?: string } {
    const auth = this.authenticatePlayer(code, playerId, token);
    if (!auth) return { ok: false, error: 'Unauthorized' };
    const { room, player } = auth;
    if (player.id !== room.hostId) return { ok: false, error: 'Only the host can reset the lobby.' };
    this.clearRoomTimer(room);
    room.phase = 'LOBBY';
    room.round = null;
    for (const p of room.players.values()) {
      p.score = 0;
      p.correctCount = 0;
      p.totalSegmentSum = 0;
      p.hasGuessedCorrectly = false;
      p.guessedAtSegment = null;
      p.earnedPointsThisRound = 0;
      p.submittedSegmentIndex = null;
      p.lastAnswerText = '';
      p.lastAnswerCorrect = null;
    }
    this.broadcast(room);
    return { ok: true };
  }

  getUploadedAsset(code: string, trackId: string): UploadedAudioAsset | undefined {
    const room = this.getRoom(code);
    if (!room) return undefined;
    return room.uploadedAssets.get(trackId);
  }

  getRoundAudioTrack(code: string, roundNumber: number): { room: ServerRoom; track: TrackItem } | null {
    const room = this.getRoom(code);
    if (!room || !room.round || room.round.number !== roundNumber) return null;
    return { room, track: room.round.track };
  }

  buildSnapshot(room: ServerRoom): RoomSnapshot {
    const players: PublicPlayer[] = Array.from(room.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatarId: p.avatarId,
        score: p.score,
        correctCount: p.correctCount,
        totalSegmentSum: p.totalSegmentSum,
        connected: p.connected,
        isSpectator: p.isSpectator,
        isHost: p.id === room.hostId,
        hasGuessedCorrectly: p.hasGuessedCorrectly,
        guessedAtSegment: p.guessedAtSegment,
        earnedPointsThisRound: p.earnedPointsThisRound,
        hasSubmittedThisSegment:
          room.round !== null && p.submittedSegmentIndex === room.round.segmentIndex,
        lastAnswerCorrect: p.lastAnswerCorrect,
      }))
      .sort((a, b) => {
        if (a.isSpectator !== b.isSpectator) return a.isSpectator ? 1 : -1;
        if (b.score !== a.score) return b.score - a.score;
        return a.name.localeCompare(b.name);
      });

    // CRITICAL ANTI-SPOILER: Never expose the track list while a round is actively PLAYING
    const tracks: PublicTrackSummary[] =
      room.phase === 'PLAYING'
        ? []
        : room.tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            aliases: t.aliases,
            sourceType: t.sourceType,
            youtubeId: t.youtubeId,
            durationSec: t.durationSec,
            thumbnailUrl: t.thumbnailUrl,
            unavailableReason: t.unavailableReason,
          }));

    let roundState: PublicRoundState | null = null;
    if (room.round) {
      const r = room.round;
      const seg = r.segments[r.segmentIndex] || { startSec: 0, endSec: room.settings.segmentDurationSec };
      const choices: ChoiceOption[] = r.choices.map((c) => ({ id: c.id, label: c.label }));

      // Opaque audio endpoint hides real song URL / filename during active round
      const audioEndpoint =
        r.track.sourceType === 'audio'
          ? `/api/rooms/${encodeURIComponent(room.code)}/round-audio/${r.number}`
          : undefined;

      roundState = {
        number: r.number,
        totalRounds: room.settings.totalRounds,
        segmentIndex: r.segmentIndex,
        segmentStartedAt: r.segmentStartedAt,
        segmentEndsAt: r.segmentEndsAt,
        paused: r.paused,
        remainingPausedMs: r.remainingPausedMs,
        playback: {
          sourceType: r.track.sourceType,
          youtubeId: r.track.sourceType === 'youtube' ? r.track.youtubeId : undefined,
          audioEndpoint,
          synthPreset: r.track.sourceType === 'synth' ? r.track.synthPreset : undefined,
          segmentStartSec: seg.startSec,
          segmentEndSec: seg.endSec,
          durationSec: r.track.durationSec,
          playbackKey: r.playbackKey,
        },
        choices,
        correctPlayerIds: [...r.correctPlayerIds],
        reveal: r.reveal,
        playbackError: r.playbackError,
      };
    }

    return {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      serverNow: Date.now(),
      settings: { ...room.settings },
      players,
      tracks,
      trackCount: room.tracks.length,
      usedTrackCount: room.usedTrackIds.size,
      round: roundState,
      roundHistory: [...room.roundHistory],
      lastNotice: room.lastNotice ? { ...room.lastNotice } : null,
    };
  }

  private broadcast(room: ServerRoom) {
    this.saveRoom(room);
    this.onBroadcast(room.code, this.buildSnapshot(room));
  }
}
