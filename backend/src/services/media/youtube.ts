import type { MediaItem } from '../../types';
import { env } from '../../config/env';

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** Extracts a YouTube video id from any common URL shape, or a bare id. */
export function parseYouTubeId(input: string): string | null {
  const value = input.trim();
  if (YT_ID.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value.startsWith('http') ? value : `https://${value}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && YT_ID.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    const v = url.searchParams.get('v');
    if (v && YT_ID.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    if (['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '') && parts[1] && YT_ID.test(parts[1])) {
      return parts[1];
    }
  }
  return null;
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function youtubeEmbedUrl(id: string, opts: { autoplay?: boolean; start?: number } = {}): string {
  const params = new URLSearchParams({
    autoplay: opts.autoplay ? '1' : '0',
    rel: '0',
    playsinline: '1',
    modestbranding: '1',
    enablejsapi: '1',
    origin: env.PUBLIC_URL,
  });
  if (opts.start && opts.start > 0) params.set('start', String(Math.floor(opts.start)));
  return `https://${env.YOUTUBE_EMBED_HOST}/embed/${id}?${params.toString()}`;
}

export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function buildYouTubeItem(params: {
  id: string;
  title?: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  description?: string;
  viewCount?: number;
  publishedAt?: string;
  mediaType?: 'video' | 'audio';
}): MediaItem {
  return {
    provider: 'youtube',
    mediaType: params.mediaType ?? 'video',
    mediaId: params.id,
    url: youtubeWatchUrl(params.id),
    title: params.title?.trim() || 'YouTube video',
    thumbnail: params.thumbnail || youtubeThumbnail(params.id),
    duration: params.duration,
    channel: params.channel,
    description: params.description,
    embeddable: true,
    viewCount: params.viewCount,
    publishedAt: params.publishedAt,
  };
}

/**
 * Metadata without any API key: YouTube's public oEmbed endpoint.
 * Used when a user pastes a link and the catalog instances are unavailable.
 */
export async function fetchYouTubeOEmbed(
  id: string,
  timeoutMs = env.YOUTUBE_CATALOG_TIMEOUT_MS,
): Promise<MediaItem | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      youtubeWatchUrl(id),
    )}&format=json`;
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return buildYouTubeItem({
      id,
      title: json.title,
      channel: json.author_name,
      thumbnail: json.thumbnail_url,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Classifies an arbitrary URL for the browser/direct-media adapters. */
export function classifyExternalUrl(rawUrl: string): MediaItem | null {
  const yt = parseYouTubeId(rawUrl);
  if (yt) return buildYouTubeItem({ id: yt });
  let url: URL;
  try {
    url = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
  } catch {
    return null;
  }
  const path = url.pathname.toLowerCase();
  const isDirectMedia = /\.(mp4|webm|m4v|mov|mp3|m4a|aac|ogg|wav|flac)$/.test(path);
  const isAudio = /\.(mp3|m4a|aac|ogg|wav|flac)$/.test(path);
  const host = url.hostname.replace(/^www\./, '');
  const title = decodeURIComponent(path.split('/').filter(Boolean).pop() ?? host);
  if (isDirectMedia) {
    return {
      provider: 'direct',
      mediaType: isAudio ? 'audio' : 'video',
      mediaId: url.toString(),
      url: url.toString(),
      title,
      embeddable: true,
    };
  }
  return {
    provider: 'browser',
    mediaType: 'video',
    mediaId: url.toString(),
    url: url.toString(),
    title: host,
    embeddable: false,
  };
}
