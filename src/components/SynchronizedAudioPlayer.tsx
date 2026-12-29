import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Play, RotateCcw, AlertCircle, Disc3 } from 'lucide-react';
import type { RoundPlaybackPayload } from '../shared/types';
import { synthEngine } from '../lib/synthEngine';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (opts: { videoId: string; startSeconds?: number; endSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number; endSeconds?: number }) => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  getDuration: () => number;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const existing = document.getElementById('yt-iframe-api');
    if (!existing) {
      const script = document.createElement('script');
      script.id = 'yt-iframe-api';
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
  });
  return ytApiPromise;
}

interface SynchronizedAudioPlayerProps {
  playback: RoundPlaybackPayload;
  segmentIndex: number;
  segmentStartedAt: number;
  paused: boolean;
  serverOffsetMs: number;
  isHost: boolean;
  playbackError: string | null;
  onReportError: (msg: string) => void;
  onReportDuration: (durationSec: number) => void;
  audioUnlocked: boolean;
  onUnlockAudio: () => void;
}

const YT_ERROR_MAP: Record<number, string> = {
  2: 'Invalid YouTube video identifier.',
  5: 'This video cannot be played inside the embedded HTML5 player.',
  100: 'This YouTube video was removed or marked private.',
  101: 'Embedding is disabled for this YouTube video by its owner.',
  150: 'Embedding is disabled or region-restricted for this YouTube video.',
};

export function SynchronizedAudioPlayer({
  playback,
  segmentIndex,
  segmentStartedAt,
  paused,
  serverOffsetMs,
  isHost,
  playbackError,
  onReportError,
  onReportDuration,
  audioUnlocked,
  onUnlockAudio,
}: SynchronizedAudioPlayerProps) {
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [isActuallyPlaying, setIsActuallyPlaying] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytStopTimerRef = useRef<number | null>(null);
  const htmlStopTimerRef = useRef<number | null>(null);

  const segmentLengthSec = Math.max(4, playback.segmentEndSec - playback.segmentStartSec);

  const stopAll = useCallback(() => {
    synthEngine.stop();
    if (ytStopTimerRef.current) {
      window.clearTimeout(ytStopTimerRef.current);
      ytStopTimerRef.current = null;
    }
    if (htmlStopTimerRef.current) {
      window.clearTimeout(htmlStopTimerRef.current);
      htmlStopTimerRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    try {
      ytPlayerRef.current?.pauseVideo();
    } catch {
      // Player might not be initialized yet
    }
    setIsActuallyPlaying(false);
  }, []);

  // Apply volume & mute across all 3 engines
  useEffect(() => {
    synthEngine.setVolume(volume);
    synthEngine.setMuted(muted);
    if (audioElRef.current) {
      audioElRef.current.volume = volume;
      audioElRef.current.muted = muted;
    }
    try {
      if (ytPlayerRef.current) {
        ytPlayerRef.current.setVolume(Math.round(volume * 100));
        if (muted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      }
    } catch {
      // ignore before ready
    }
  }, [volume, muted]);

  const startPlaybackForCurrentSegment = useCallback(
    async (fromBeginning = false) => {
      setLocalError(null);
      if (paused) {
        stopAll();
        return;
      }

      const estServerNow = Date.now() + serverOffsetMs;
      const elapsedSec = fromBeginning ? 0 : Math.max(0, (estServerNow - segmentStartedAt) / 1000);
      const remainingSec = Math.max(1, segmentLengthSec - elapsedSec);
      const seekPos = playback.segmentStartSec + Math.min(segmentLengthSec - 0.5, elapsedSec);

      // 1. Built-in Studio Synth Engine
      if (playback.sourceType === 'synth' && playback.synthPreset) {
        const ok = await synthEngine.unlock();
        if (!ok) {
          setNeedsGesture(true);
          setIsActuallyPlaying(false);
          return;
        }
        setNeedsGesture(false);
        setIsActuallyPlaying(true);
        synthEngine.playSegment(playback.synthPreset, seekPos, remainingSec, () => {
          setIsActuallyPlaying(false);
        });
        return;
      }

      // 2. Licensed Audio URL / Uploaded Audio File
      if (playback.sourceType === 'audio' && playback.audioEndpoint) {
        const el = audioElRef.current;
        if (!el) return;
        try {
          if (el.getAttribute('data-endpoint') !== playback.audioEndpoint) {
            el.setAttribute('data-endpoint', playback.audioEndpoint);
            el.src = playback.audioEndpoint;
            el.load();
          }
          const applySeekAndPlay = () => {
            try {
              if (Number.isFinite(el.duration) && el.duration > 20 && isHost) {
                onReportDuration(el.duration);
              }
              el.currentTime = Math.min(seekPos, Math.max(0, (el.duration || seekPos + 10) - 1));
            } catch {
              // ignore seek before ready
            }
            el.volume = volume;
            el.muted = muted;
            el.play()
              .then(() => {
                setNeedsGesture(false);
                setIsActuallyPlaying(true);
                if (htmlStopTimerRef.current) window.clearTimeout(htmlStopTimerRef.current);
                htmlStopTimerRef.current = window.setTimeout(() => {
                  el.pause();
                  setIsActuallyPlaying(false);
                }, remainingSec * 1000);
              })
              .catch(() => {
                setNeedsGesture(true);
                setIsActuallyPlaying(false);
              });
          };

          if (el.readyState >= 1) {
            applySeekAndPlay();
          } else {
            el.onloadedmetadata = () => applySeekAndPlay();
          }
        } catch {
          const msg = 'Unable to play this audio source.';
          setLocalError(msg);
          onReportError(msg);
        }
        return;
      }

      // 3. Official YouTube IFrame Player API
      if (playback.sourceType === 'youtube' && playback.youtubeId) {
        await loadYouTubeIframeApi();
        if (!ytContainerRef.current) return;

        const playOnPlayer = (player: YTPlayerInstance) => {
          try {
            player.setVolume(Math.round(volume * 100));
            if (muted) player.mute();
            else player.unMute();
            player.loadVideoById({
              videoId: playback.youtubeId!,
              startSeconds: Math.floor(seekPos),
              endSeconds: Math.ceil(playback.segmentEndSec),
            });
            setNeedsGesture(false);
            setIsActuallyPlaying(true);
            if (ytStopTimerRef.current) window.clearTimeout(ytStopTimerRef.current);
            ytStopTimerRef.current = window.setTimeout(() => {
              try {
                player.pauseVideo();
              } catch {
                // ignore
              }
              setIsActuallyPlaying(false);
            }, remainingSec * 1000 + 300);
          } catch {
            // ignore
          }
        };

        if (ytPlayerRef.current) {
          playOnPlayer(ytPlayerRef.current);
        } else if (window.YT?.Player) {
          ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
            width: 320,
            height: 180,
            videoId: playback.youtubeId,
            playerVars: {
              autoplay: 1,
              controls: 0,
              disablekb: 1,
              modestbranding: 1,
              rel: 0,
              playsinline: 1,
              start: Math.floor(seekPos),
              end: Math.ceil(playback.segmentEndSec),
            },
            events: {
              onReady: (e) => {
                const dur = e.target.getDuration();
                if (dur > 20 && isHost) onReportDuration(dur);
                playOnPlayer(e.target);
              },
              onStateChange: (e) => {
                // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
                if (e.data === 1) {
                  setIsActuallyPlaying(true);
                  const dur = e.target.getDuration();
                  if (dur > 20 && isHost) onReportDuration(dur);
                } else if (e.data === 2 || e.data === 0) {
                  setIsActuallyPlaying(false);
                }
              },
              onError: (e) => {
                const message = YT_ERROR_MAP[e.data] || 'This YouTube track could not be played.';
                setLocalError(message);
                setIsActuallyPlaying(false);
                onReportError(message);
              },
            },
          });
        }
      }
    },
    [
      isHost,
      muted,
      onReportDuration,
      onReportError,
      paused,
      playback.audioEndpoint,
      playback.segmentEndSec,
      playback.segmentStartSec,
      playback.sourceType,
      playback.synthPreset,
      playback.youtubeId,
      segmentLengthSec,
      segmentStartedAt,
      serverOffsetMs,
      stopAll,
      volume,
    ]
  );

  // Sync playback whenever server issues a new playbackKey or pause state toggles
  useEffect(() => {
    if (paused) {
      stopAll();
      return;
    }
    startPlaybackForCurrentSegment(false);
    return () => {
      stopAll();
    };
  }, [playback.playbackKey, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup YouTube iframe on unmount
  useEffect(() => {
    return () => {
      stopAll();
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [stopAll]);

  const handleManualUnlockAndPlay = async () => {
    onUnlockAudio();
    await synthEngine.unlock();
    setNeedsGesture(false);
    startPlaybackForCurrentSegment(false);
  };

  const handleReplayClip = async () => {
    onUnlockAudio();
    await synthEngine.unlock();
    setNeedsGesture(false);
    startPlaybackForCurrentSegment(true);
  };

  const displayError = localError || playbackError;
  const sourceLabel =
    playback.sourceType === 'youtube'
      ? 'YouTube Blind Deck'
      : playback.sourceType === 'audio'
        ? 'Licensed Audio Stream'
        : 'Studio Synth Deck';

  return (
    <div className="rounded-2xl bg-[#121622] border border-white/[0.08] p-5 md:p-6">
      {/* Hidden audio elements (never display YouTube video title during active round!) */}
      <audio
        ref={audioElRef}
        preload="metadata"
        onError={() => {
          const msg = 'Unable to stream this audio file. Check its link or format.';
          setLocalError(msg);
          setIsActuallyPlaying(false);
          onReportError(msg);
        }}
        className="hidden"
      />
      {playback.sourceType === 'youtube' && (
        <div
          aria-hidden="true"
          className="fixed -left-[9999px] -top-[9999px] w-[320px] h-[180px] opacity-0 pointer-events-none overflow-hidden"
        >
          <div ref={ytContainerRef} />
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-6">
        {/* Vinyl Deck Visual Anchor */}
        <div className="relative shrink-0 w-28 h-28 md:w-32 md:h-32">
          <div
            className={`w-full h-full rounded-full border border-white/10 bg-[#090B12] flex items-center justify-center relative overflow-hidden ${
              isActuallyPlaying && !paused ? 'animate-vinyl-spin' : ''
            }`}
            style={{
              backgroundImage:
                'repeating-radial-gradient(circle at center, #111524 0px, #111524 2px, #090B12 3px, #090B12 5px)',
            }}
          >
            {/* Subtle neon rim sheen */}
            <div
              className="absolute inset-0 rounded-full opacity-35"
              style={{
                background:
                  'conic-gradient(from 0deg, transparent 0deg, rgba(163,230,53,0.4) 40deg, transparent 90deg, rgba(34,211,238,0.3) 200deg, transparent 260deg)',
              }}
            />
            <div className="relative z-10 w-12 h-12 rounded-full bg-[#A3E635] text-[#090B12] flex flex-col items-center justify-center font-display font-bold shadow-lg">
              <span className="text-lg leading-none tabular-nums">{segmentIndex + 1}/4</span>
            </div>
          </div>
          {!isActuallyPlaying && !paused && (
            <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#191E2F] border border-white/15 flex items-center justify-center text-[#94A3B8]">
              <Disc3 className="w-4 h-4" />
            </div>
          )}
        </div>

        {/* Center: Status + Live Equalizer Bars */}
        <div className="flex-1 min-w-0 w-full text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-[#94A3B8] mb-2">
            <span>{sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Excerpt {Math.floor(playback.segmentStartSec)}s–{Math.ceil(playback.segmentEndSec)}s
            </span>
            <span aria-hidden="true">·</span>
            <span>{paused ? 'Paused by host' : isActuallyPlaying ? 'Playing segment' : 'Segment ready'}</span>
          </div>

          {/* Animated Waveform Equalizer */}
          <div className="h-14 flex items-end justify-center sm:justify-start gap-1.5 my-2" aria-hidden="true">
            {Array.from({ length: 24 }).map((_, i) => {
              const heightPct = 25 + ((i * 37) % 70);
              const delayMs = (i * 75) % 900;
              const isActive = isActuallyPlaying && !paused;
              return (
                <div
                  key={i}
                  className={`w-1.5 rounded-full transition-opacity duration-200 ${
                    isActive ? 'animate-eq-bar opacity-100' : 'opacity-25'
                  }`}
                  style={{
                    height: `${heightPct}%`,
                    backgroundColor: i % 5 === 0 ? '#22D3EE' : i % 7 === 0 ? '#FF4D6D' : '#A3E635',
                    animationDelay: `${delayMs}ms`,
                    animationDuration: `${0.7 + (i % 4) * 0.18}s`,
                  }}
                />
              );
            })}
          </div>

          {/* Audio controls */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-3">
            {needsGesture || !audioUnlocked ? (
              <button
                type="button"
                onClick={handleManualUnlockAndPlay}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#A3E635] text-[#090B12] text-sm font-semibold hover:bg-[#bef264] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                Enable & Play Audio
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReplayClip}
                disabled={paused}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191E2F] border border-white/10 text-[#F5F7FA] text-xs font-medium hover:bg-[#232A40] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay Excerpt
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F5F7FA] hover:bg-white/5 transition-colors cursor-pointer"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  if (val > 0 && muted) setMuted(false);
                }}
                aria-label="Volume"
                className="w-24 accent-[#A3E635] cursor-pointer"
              />
            </div>
          </div>

          {displayError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg bg-[#FF4D6D]/10 border border-[#FF4D6D]/30 px-3 py-2 text-xs text-[#fda4af] text-left">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {displayError}
                {isHost ? ' Use Reveal Answer or Skip to continue.' : ' Waiting for the host.'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
