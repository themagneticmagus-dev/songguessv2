import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import type { TrackItem } from '../src/shared/types.js';

const YOUTUBE_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{10,64}$/;

export interface ResolvedMediaResult {
  tracks: TrackItem[];
  warnings: string[];
  errors: string[];
  requiresApiKeyForPlaylist: boolean;
  playlistDetected: boolean;
  totalFound: number;
}

export function extractYouTubeIdentifiers(rawUrl: string): {
  videoId: string | null;
  playlistId: string | null;
  validUrl: boolean;
} {
  let trimmed = rawUrl.trim();
  if (!trimmed) return { videoId: null, playlistId: null, validUrl: false };

  // Forgivingly add https:// when user omits scheme on youtube.com or youtu.be links
  if (!/^https?:\/\//i.test(trimmed) && /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { videoId: null, playlistId: null, validUrl: false };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { videoId: null, playlistId: null, validUrl: false };
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_ALLOWED_HOSTS.has(host)) {
    return { videoId: null, playlistId: null, validUrl: false };
  }

  let videoId: string | null = null;
  let playlistId: string | null = null;

  const listParam = parsed.searchParams.get('list');
  if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
    playlistId = listParam;
  }

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
    if (VIDEO_ID_REGEX.test(candidate)) {
      videoId = candidate;
    }
  } else if (parsed.pathname === '/watch') {
    const vParam = parsed.searchParams.get('v') || '';
    if (VIDEO_ID_REGEX.test(vParam)) {
      videoId = vParam;
    }
  } else if (
    parsed.pathname.startsWith('/shorts/') ||
    parsed.pathname.startsWith('/embed/') ||
    parsed.pathname.startsWith('/live/')
  ) {
    const candidate = parsed.pathname.split('/').filter(Boolean)[1] || '';
    if (VIDEO_ID_REGEX.test(candidate)) {
      videoId = candidate;
    }
  }

  return { videoId, playlistId, validUrl: Boolean(videoId || playlistId) };
}

function parseIsoDurationToSec(iso: string | undefined): number {
  if (!iso) return 180;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 180;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : 180;
}

function parseDurationTextToSec(text: string | undefined): number {
  if (!text) return 180;
  const parts = text.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 180;
  if (parts.length === 2) return Math.max(15, parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.max(15, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return 180;
}

function splitArtistTitle(rawTitle: string, channelName: string): { title: string; artist: string; aliases: string[] } {
  const cleaned = rawTitle
    .replace(/\((official|lyric|lyrics|audio|music|hd|4k|remaster(ed)?|visualizer|mv)[^)]*\)/gi, '')
    .replace(/\[(official|lyric|lyrics|audio|music|hd|4k|remaster(ed)?|visualizer|mv)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const aliases: string[] = [];
  if (cleaned && cleaned !== rawTitle) {
    aliases.push(rawTitle.trim());
  }

  const dashMatch = cleaned.match(/^(.{2,48}?)\s+[-–—]\s+(.{2,80})$/);
  if (dashMatch) {
    const artist = dashMatch[1].trim();
    const title = dashMatch[2].trim();
    aliases.push(cleaned);
    return { title, artist, aliases: Array.from(new Set(aliases)) };
  }

  const fallbackArtist = channelName.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim() || 'YouTube';
  return { title: cleaned || rawTitle.trim(), artist: fallbackArtist, aliases: Array.from(new Set(aliases)) };
}

function isPlaceholderTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  return t === 'deleted video' || t === 'private video' || t === '[deleted video]' || t === '[private video]';
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 10000,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'SongGuess/1.0',
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 12000): Promise<{ ok: boolean; status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      return { ok: false, status: res.status, text: '' };
    }
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch {
    return { ok: false, status: 0, text: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveVideoViaOEmbed(videoId: string): Promise<{ track?: TrackItem; error?: string }> {
  const canonicalUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const result = await fetchJsonWithTimeout(oembedUrl);

  if (!result.ok || !result.data || typeof result.data !== 'object') {
    if (result.status === 401 || result.status === 403) {
      return { error: `Video ${videoId} restricts embedding or is private.` };
    }
    if (result.status === 404) {
      return { error: `Video ${videoId} was not found or has been deleted.` };
    }
    return { error: `Could not verify video ${videoId}. It may be unavailable or region-restricted.` };
  }

  const info = result.data as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  const rawTitle = String(info.title || '').trim();
  if (!rawTitle) {
    return { error: `Video ${videoId} returned incomplete metadata.` };
  }

  const { title, artist, aliases } = splitArtistTitle(rawTitle, String(info.author_name || ''));
  return {
    track: {
      id: `yt-${videoId}`,
      title,
      artist,
      aliases,
      sourceType: 'youtube',
      youtubeId: videoId,
      durationSec: 210, // Updated live by YouTube IFrame API when loaded
      thumbnailUrl:
        typeof info.thumbnail_url === 'string' && info.thumbnail_url.startsWith('https://')
          ? info.thumbnail_url
          : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    },
  };
}

async function resolveVideoViaDataApi(videoId: string, apiKey: string): Promise<{ track?: TrackItem; error?: string }> {
  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
  const result = await fetchJsonWithTimeout(url);
  if (!result.ok || !result.data || typeof result.data !== 'object') {
    return resolveVideoViaOEmbed(videoId);
  }
  const items = (result.data as { items?: Array<Record<string, unknown>> }).items || [];
  if (items.length === 0) {
    return { error: `Video ${videoId} is unavailable, private, or deleted.` };
  }
  const item = items[0];
  const status = (item.status as Record<string, unknown>) || {};
  if (status.embeddable === false) {
    return { error: `Video ${videoId} cannot be embedded by its owner.` };
  }
  const snippet = (item.snippet as Record<string, unknown>) || {};
  const contentDetails = (item.contentDetails as Record<string, unknown>) || {};
  const rawTitle = String(snippet.title || '').trim();
  const channelTitle = String(snippet.channelTitle || '').trim();
  const thumbs = (snippet.thumbnails as Record<string, { url?: string }>) || {};
  const thumbUrl = thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url;
  const { title, artist, aliases } = splitArtistTitle(rawTitle, channelTitle);

  return {
    track: {
      id: `yt-${videoId}`,
      title,
      artist,
      aliases,
      sourceType: 'youtube',
      youtubeId: videoId,
      durationSec: parseIsoDurationToSec(String(contentDetails.duration || '')),
      thumbnailUrl: thumbUrl && thumbUrl.startsWith('https://') ? thumbUrl : undefined,
    },
  };
}

/**
 * Full YouTube Data API v3 playlist loader.
 * Paginates across ALL pages (up to 1000 videos, capped at 500 tracks per room)
 * instead of stopping after 2 pages.
 */
async function resolvePlaylistViaDataApi(
  playlistId: string,
  apiKey: string
): Promise<{ tracks: TrackItem[]; warnings: string[]; errors: string[]; apiDenied: boolean }> {
  const tracks: TrackItem[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const basicItems = new Map<string, { rawTitle: string; channelTitle: string; thumbUrl?: string }>();
  const videoIds: string[] = [];
  const seen = new Set<string>();

  let pageToken = '';
  // Paginate up to 20 pages * 50 = 1,000 items max
  for (let page = 0; page < 20; page++) {
    const tokenPart = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,status&maxResults=50&playlistId=${encodeURIComponent(playlistId)}${tokenPart}&key=${encodeURIComponent(apiKey)}`;
    const result = await fetchJsonWithTimeout(url);

    if (!result.ok || !result.data || typeof result.data !== 'object') {
      if (page === 0) {
        if (result.status === 404) {
          errors.push('Playlist not found or set to private.');
        } else if (result.status === 403) {
          return { tracks, warnings, errors, apiDenied: true };
        } else {
          errors.push('Could not retrieve playlist items from YouTube Data API.');
        }
        return { tracks, warnings, errors, apiDenied: result.status === 403 };
      }
      warnings.push(`Stopped loading additional playlist pages after ${videoIds.length} songs.`);
      break;
    }

    const body = result.data as {
      items?: Array<{
        snippet?: {
          resourceId?: { videoId?: string };
          title?: string;
          videoOwnerChannelTitle?: string;
          channelTitle?: string;
          thumbnails?: Record<string, { url?: string }>;
        };
        status?: { privacyStatus?: string };
      }>;
      nextPageToken?: string;
    };

    for (const item of body.items || []) {
      const vid = item.snippet?.resourceId?.videoId;
      const privacy = item.status?.privacyStatus;
      const rawTitle = String(item.snippet?.title || '').trim();
      if (!vid || !VIDEO_ID_REGEX.test(vid) || seen.has(vid)) continue;
      if (privacy === 'private' || isPlaceholderTitle(rawTitle)) {
        warnings.push(`Skipped unavailable/private video in playlist (${vid}).`);
        continue;
      }
      seen.add(vid);
      videoIds.push(vid);
      const thumbs = item.snippet?.thumbnails || {};
      basicItems.set(vid, {
        rawTitle,
        channelTitle: String(item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || '').trim(),
        thumbUrl: thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url,
      });
    }

    if (!body.nextPageToken || videoIds.length >= 500) {
      if (body.nextPageToken && videoIds.length >= 500) {
        warnings.push('Loaded the first 500 songs from this playlist (room queue limit).');
      }
      break;
    }
    pageToken = body.nextPageToken;
  }

  // Batch fetch full video details in parallel batches (max 50 IDs per request)
  const chunks: string[][] = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    chunks.push(videoIds.slice(i, i + 50));
  }

  const fetchedIds = new Set<string>();
  const batchSize = 4;
  for (let b = 0; b < chunks.length; b += batchSize) {
    const slice = chunks.slice(b, b + batchSize);
    const results = await Promise.all(
      slice.map(async (chunk) => {
        const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${chunk.map(encodeURIComponent).join(',')}&key=${encodeURIComponent(apiKey)}`;
        return { chunk, res: await fetchJsonWithTimeout(detailsUrl) };
      })
    );

    for (const { chunk, res } of results) {
      if (!res.ok || !res.data || typeof res.data !== 'object') {
        // Fallback to playlistItem metadata instead of dropping all 50 songs!
        for (const id of chunk) {
          const fallback = basicItems.get(id);
          if (fallback && fallback.rawTitle && !isPlaceholderTitle(fallback.rawTitle)) {
            const { title, artist, aliases } = splitArtistTitle(fallback.rawTitle, fallback.channelTitle);
            fetchedIds.add(id);
            tracks.push({
              id: `yt-${id}`,
              title,
              artist,
              aliases,
              sourceType: 'youtube',
              youtubeId: id,
              durationSec: 210,
              thumbnailUrl:
                fallback.thumbUrl && fallback.thumbUrl.startsWith('https://')
                  ? fallback.thumbUrl
                  : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            });
          }
        }
        continue;
      }

      const items = (res.data as { items?: Array<Record<string, unknown>> }).items || [];
      for (const item of items) {
        const id = String(item.id || '');
        if (!VIDEO_ID_REGEX.test(id)) continue;
        fetchedIds.add(id);
        const status = (item.status as Record<string, unknown>) || {};
        const snippet = (item.snippet as Record<string, unknown>) || {};
        const contentDetails = (item.contentDetails as Record<string, unknown>) || {};
        const rawTitle = String(snippet.title || '').trim();
        if (status.embeddable === false) {
          warnings.push(`Skipped non-embeddable video: ${rawTitle || id}.`);
          continue;
        }
        if (status.privacyStatus === 'private' || isPlaceholderTitle(rawTitle)) {
          warnings.push(`Skipped private/deleted video: ${rawTitle || id}.`);
          continue;
        }
        const channelTitle = String(snippet.channelTitle || '').trim();
        const thumbs = (snippet.thumbnails as Record<string, { url?: string }>) || {};
        const thumbUrl = thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url;
        const { title, artist, aliases } = splitArtistTitle(rawTitle, channelTitle);
        tracks.push({
          id: `yt-${id}`,
          title,
          artist,
          aliases,
          sourceType: 'youtube',
          youtubeId: id,
          durationSec: parseIsoDurationToSec(String(contentDetails.duration || '')),
          thumbnailUrl: thumbUrl && thumbUrl.startsWith('https://') ? thumbUrl : undefined,
        });
      }
    }
  }

  // Flag any video IDs missing from the videos endpoint
  for (const id of videoIds) {
    if (!fetchedIds.has(id)) {
      const info = basicItems.get(id);
      warnings.push(`Skipped unavailable video: ${info?.rawTitle || id}.`);
    }
  }

  return { tracks, warnings, errors, apiDenied: false };
}

/**
 * Helper to recursively walk YouTube's public ytInitialData / continuation JSON
 * and collect every playlistVideoRenderer entry and next continuation token.
 */
function extractPlaylistItemsFromNode(
  root: unknown,
  seen: Set<string>,
  tracks: TrackItem[],
  warnings: string[]
): string | null {
  let nextContinuation: string | null = null;
  const stack: unknown[] = [root];

  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        stack.push(node[i]);
      }
      continue;
    }

    const obj = node as Record<string, unknown>;

    // Standard playlist video item renderer
    if (obj.playlistVideoRenderer && typeof obj.playlistVideoRenderer === 'object') {
      const pvr = obj.playlistVideoRenderer as Record<string, unknown>;
      const vid = String(pvr.videoId || '');
      if (VIDEO_ID_REGEX.test(vid) && !seen.has(vid)) {
        const titleObj = pvr.title as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
        const rawTitle = String(
          titleObj?.runs?.map((r) => r.text || '').join('') || titleObj?.simpleText || ''
        ).trim();
        if (!rawTitle || isPlaceholderTitle(rawTitle)) {
          warnings.push(`Skipped deleted/private video (${vid}).`);
          seen.add(vid);
        } else {
          const bylineObj = pvr.shortBylineText as { runs?: Array<{ text?: string }> } | undefined;
          const channelName = String(bylineObj?.runs?.[0]?.text || 'YouTube').trim();
          const lenSec = Number(pvr.lengthSeconds);
          const lenTextObj = pvr.lengthText as { simpleText?: string } | undefined;
          const durationSec =
            Number.isFinite(lenSec) && lenSec >= 15
              ? Math.round(lenSec)
              : parseDurationTextToSec(lenTextObj?.simpleText);
          const thumbObj = pvr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined;
          const thumbs = thumbObj?.thumbnails || [];
          const bestThumb = thumbs[thumbs.length - 1]?.url;

          const { title, artist, aliases } = splitArtistTitle(rawTitle, channelName);
          seen.add(vid);
          tracks.push({
            id: `yt-${vid}`,
            title,
            artist,
            aliases,
            sourceType: 'youtube',
            youtubeId: vid,
            durationSec,
            thumbnailUrl:
              typeof bestThumb === 'string' && bestThumb.startsWith('https://')
                ? bestThumb
                : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          });
        }
      }
      continue;
    }

    // Continuation token for loading songs past the first 100 items
    if (obj.continuationItemRenderer && typeof obj.continuationItemRenderer === 'object' && !nextContinuation) {
      const cir = obj.continuationItemRenderer as Record<string, unknown>;
      const ep = cir.continuationEndpoint as Record<string, unknown> | undefined;
      const cmd = ep?.continuationCommand as { token?: string } | undefined;
      if (cmd?.token && typeof cmd.token === 'string') {
        nextContinuation = cmd.token;
      }
      continue;
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        stack.push(val);
      }
    }
  }

  return nextContinuation;
}

/**
 * Fallback playlist loader that parses YouTube's public playlist page metadata
 * (`https://www.youtube.com/playlist?list=...`) and follows continuation pages
 * so ALL songs in public playlists load even when YOUTUBE_API_KEY is not configured.
 * Strictly hardcoded to youtube.com origin + regex-validated playlistId (SSRF-safe).
 */
async function resolvePlaylistViaPublicPage(
  playlistId: string
): Promise<{ tracks: TrackItem[]; warnings: string[]; errors: string[] }> {
  const tracks: TrackItem[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  if (!PLAYLIST_ID_REGEX.test(playlistId)) {
    return { tracks, warnings, errors: ['Invalid YouTube playlist ID.'] };
  }

  const pageUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  const htmlRes = await fetchTextWithTimeout(pageUrl);
  if (!htmlRes.ok || !htmlRes.text) {
    return {
      tracks,
      warnings,
      errors: ['Could not fetch this YouTube playlist. Make sure it is Public or Unlisted (not Private).'],
    };
  }

  const initialMatch =
    htmlRes.text.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ||
    htmlRes.text.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);

  if (!initialMatch?.[1]) {
    return {
      tracks,
      warnings,
      errors: [
        'Could not read playlist metadata from YouTube. Set YOUTUBE_API_KEY in server environment variables or paste individual video links.',
      ],
    };
  }

  let initialData: unknown;
  try {
    initialData = JSON.parse(initialMatch[1]);
  } catch {
    return {
      tracks,
      warnings,
      errors: ['YouTube returned an unexpected playlist format. Try adding YOUTUBE_API_KEY or individual links.'],
    };
  }

  let continuationToken = extractPlaylistItemsFromNode(initialData, seen, tracks, warnings);

  // Extract innertube key & client version for continuation pages (playlists > 100 songs)
  const innertubeKeyMatch = htmlRes.text.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const clientVerMatch = htmlRes.text.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
  const innertubeKey = innertubeKeyMatch?.[1] || '';
  const clientVersion = clientVerMatch?.[1] || '2.20240401.00.00';

  if (continuationToken && innertubeKey) {
    for (let page = 0; page < 8 && continuationToken && tracks.length < 500; page++) {
      const browseUrl = `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(innertubeKey)}`;
      const contRes = await fetchJsonWithTimeout(browseUrl, 10000, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion,
              hl: 'en',
              gl: 'US',
            },
          },
          continuation: continuationToken,
        }),
      });
      if (!contRes.ok || !contRes.data) {
        break;
      }
      const nextToken = extractPlaylistItemsFromNode(contRes.data, seen, tracks, warnings);
      if (!nextToken || nextToken === continuationToken) break;
      continuationToken = nextToken;
    }
  }

  if (tracks.length === 0 && errors.length === 0) {
    errors.push(
      'No playable videos found in this playlist. Check that the playlist is Public or Unlisted.'
    );
  } else if (tracks.length >= 500) {
    warnings.push('Loaded the first 500 songs from this playlist (room queue limit).');
  }

  return { tracks, warnings, errors };
}

export async function resolveYouTubeInput(rawInput: string): Promise<ResolvedMediaResult> {
  const lines = rawInput
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 200);

  if (lines.length === 0) {
    return {
      tracks: [],
      warnings: [],
      errors: ['Paste at least one valid YouTube video or playlist link.'],
      requiresApiKeyForPlaylist: false,
      playlistDetected: false,
      totalFound: 0,
    };
  }

  const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
  const tracks: TrackItem[] = [];
  const seenIds = new Set<string>();
  const warnings: string[] = [];
  const errors: string[] = [];
  let requiresApiKeyForPlaylist = false;
  let playlistDetected = false;

  const singleVideoIdsToFetch: string[] = [];

  for (const line of lines) {
    const parsed = extractYouTubeIdentifiers(line);
    if (!parsed.validUrl) {
      errors.push(`Unrecognized YouTube URL: "${line.slice(0, 64)}"`);
      continue;
    }

    if (parsed.playlistId) {
      playlistDetected = true;
      let loadedFromApi = false;

      if (apiKey) {
        const res = await resolvePlaylistViaDataApi(parsed.playlistId, apiKey);
        if (!res.apiDenied) {
          loadedFromApi = true;
          for (const t of res.tracks) {
            if (!seenIds.has(t.id)) {
              seenIds.add(t.id);
              tracks.push(t);
            }
          }
          warnings.push(...res.warnings);
          errors.push(...res.errors);
        } else {
          warnings.push('YouTube Data API returned access denied; trying public playlist loader.');
        }
      }

      if (!loadedFromApi) {
        const pubRes = await resolvePlaylistViaPublicPage(parsed.playlistId);
        if (pubRes.tracks.length > 0) {
          for (const t of pubRes.tracks) {
            if (!seenIds.has(t.id)) {
              seenIds.add(t.id);
              tracks.push(t);
            }
          }
          warnings.push(...pubRes.warnings);
        } else {
          requiresApiKeyForPlaylist = !apiKey;
          warnings.push(...pubRes.warnings);
          errors.push(...pubRes.errors);
          // Fallback to single video if present in watch?v=...&list=...
          if (parsed.videoId && !seenIds.has(`yt-${parsed.videoId}`)) {
            singleVideoIdsToFetch.push(parsed.videoId);
          }
        }
      }
      continue;
    }

    if (parsed.videoId && !seenIds.has(`yt-${parsed.videoId}`)) {
      singleVideoIdsToFetch.push(parsed.videoId);
    }
  }

  // Resolve individual video URLs in parallel batches of 8
  const uniqueSingleIds = Array.from(new Set(singleVideoIdsToFetch));
  for (let i = 0; i < uniqueSingleIds.length; i += 8) {
    const batch = uniqueSingleIds.slice(i, i + 8);
    const resolved = await Promise.all(
      batch.map((vid) =>
        apiKey ? resolveVideoViaDataApi(vid, apiKey) : resolveVideoViaOEmbed(vid)
      )
    );
    for (const res of resolved) {
      if (res.track && !seenIds.has(res.track.id)) {
        seenIds.add(res.track.id);
        tracks.push(res.track);
      } else if (res.error) {
        errors.push(res.error);
      }
    }
  }

  return {
    tracks,
    warnings: Array.from(new Set(warnings)),
    errors: Array.from(new Set(errors)),
    requiresApiKeyForPlaylist,
    playlistDetected,
    totalFound: tracks.length,
  };
}

/** Reject loopback, link-local, private RFC1918, and IPv6 internal addresses to prevent SSRF. */
function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80:')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIpAddress(normalized.slice(7));
    }
  }
  return false;
}

export async function validateSafeAudioUrl(rawUrl: string): Promise<{ ok: boolean; normalizedUrl?: string; error?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Enter a valid http:// or https:// audio URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// audio URLs are permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, error: 'Local or internal audio URLs are not permitted.' };
  }

  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      return { ok: false, error: 'Private network addresses are not permitted.' };
    }
  } else {
    try {
      const addresses = await dns.lookup(host, { all: true });
      if (addresses.length === 0 || addresses.some((a) => isPrivateIpAddress(a.address))) {
        return { ok: false, error: 'This hostname resolves to a restricted network address.' };
      }
    } catch {
      return { ok: false, error: 'Could not verify hostname for this audio URL.' };
    }
  }

  return { ok: true, normalizedUrl: parsed.toString() };
}

export function createTrackId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}
