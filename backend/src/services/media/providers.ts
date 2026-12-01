import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { MediaItem } from '../../types';
import { buildYouTubeItem, youtubeThumbnail } from './youtube';

/**
 * Media catalog adapters.
 *
 * No YouTube Data API key is used anywhere. Discovery works through public
 * Piped/Invidious instances (which expose a documented JSON API) with a
 * YouTube search-page parser as a final fallback. Playback always happens in
 * the official YouTube IFrame embed, so ads/restrictions/terms are respected.
 */

const timeoutSignal = (ms: number) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
};

interface CatalogProvider {
  kind: 'piped' | 'invidious';
  baseUrl: string;
  search(query: string, limit: number): Promise<MediaItem[]>;
  trending(limit: number): Promise<MediaItem[]>;
  video(id: string): Promise<MediaItem | null>;
}

const stripHtml = (value: string) =>
  value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

function guessKind(baseUrl: string): 'piped' | 'invidious' {
  if (/piped/i.test(baseUrl)) return 'piped';
  if (/invidious|inv\./i.test(baseUrl)) return 'invidious';
  return 'piped';
}

function makePiped(baseUrl: string): CatalogProvider {
  return {
    kind: 'piped',
    baseUrl,
    async search(query, limit) {
      const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS);
      try {
        const res = await fetch(
          `${baseUrl}/search?q=${encodeURIComponent(query)}&filter=videos`,
          { signal, headers: { accept: 'application/json' } },
        );
        if (!res.ok) throw new Error(`piped ${res.status}`);
        const json = (await res.json()) as {
          items?: { url?: string; title?: string; thumbnail?: string; uploaderName?: string; duration?: number }[];
        };
        return (json.items ?? [])
          .map((item) => {
            const id = item.url?.split('v=')[1]?.split('&')[0];
            if (!id) return null;
            return buildYouTubeItem({
              id,
              title: stripHtml(item.title ?? ''),
              thumbnail: item.thumbnail,
              channel: item.uploaderName,
              duration: item.duration,
            });
          })
          .filter((x): x is MediaItem => Boolean(x))
          .slice(0, limit);
      } finally {
        done();
      }
    },
    async trending(limit) {
      const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS);
      try {
        const res = await fetch(`${baseUrl}/trending?region=US`, {
          signal,
          headers: { accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`piped ${res.status}`);
        const json = (await res.json()) as {
          items?: { url?: string; title?: string; thumbnail?: string; uploaderName?: string; duration?: number }[];
        };
        return (json.items ?? [])
          .map((item) => {
            const id = item.url?.split('v=')[1]?.split('&')[0];
            if (!id) return null;
            return buildYouTubeItem({
              id,
              title: stripHtml(item.title ?? ''),
              thumbnail: item.thumbnail,
              channel: item.uploaderName,
              duration: item.duration,
            });
          })
          .filter((x): x is MediaItem => Boolean(x))
          .slice(0, limit);
      } finally {
        done();
      }
    },
    async video(id) {
      const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS);
      try {
        const res = await fetch(`${baseUrl}/streams/${id}`, {
          signal,
          headers: { accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`piped ${res.status}`);
        const json = (await res.json()) as {
          title?: string;
          thumbnailUrl?: string;
          uploader?: string;
          duration?: number;
          description?: string;
        };
        if (!json?.title) return null;
        return buildYouTubeItem({
          id,
          title: stripHtml(json.title),
          thumbnail: json.thumbnailUrl,
          channel: json.uploader,
          duration: json.duration,
          description: stripHtml(json.description ?? '').slice(0, 800),
        });
      } finally {
        done();
      }
    },
  };
}

function makeInvidious(baseUrl: string): CatalogProvider {
  return {
    kind: 'invidious',
    baseUrl,
    async search(query, limit) {
      const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS);
      try {
        const res = await fetch(
          `${baseUrl}/api/v1/search?q=${encodeURIComponent(query)}&type=video&sort_by=relevance`,
          { signal, headers: { accept: 'application/json' } },
        );
        if (!res.ok) throw new Error(`invidious ${res.status}`);
        const json = (await res.json()) as {
          type?: string;
          videoId?: string;
          title?: string;
          author?: string;
          lengthSeconds?: number;
          viewCount?: number;
          published?: number;
          videoThumbnails?: { url: string; quality?: string }[];
        }[];
        return (Array.isArray(json) ? json : [])
          .filter((item) => item.type === 'video' && item.videoId)
          .map((item) =>
            buildYouTubeItem({
              id: item.videoId as string,
              title: stripHtml(item.title ?? ''),
              channel: item.author,
              duration: item.lengthSeconds,
              viewCount: item.viewCount,
              publishedAt: item.published ? new Date(item.published * 1000).toISOString() : undefined,
              thumbnail:
                item.videoThumbnails?.find((t) => t.quality === 'high')?.url ??
                item.videoThumbnails?.[0]?.url ??
                youtubeThumbnail(item.videoId as string),
            }),
          )
          .slice(0, limit);
      } finally {
        done();
      }
    },
    async trending(limit) {
      const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS);
      try {
        const res = await fetch(`${baseUrl}/api/v1/popular`, {
          signal,
          headers: { accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`invidious ${res.status}`);
        const json = (await res.json()) as {
          videoId?: string;
          title?: string;
          author?: string;
          lengthSeconds?: number;
          videoThumbnails?: { url: string }[];
        }[];
        return (Array.isArray(json) ? json : [])
          .filter((item) => item.videoId)
          .map((item) =>
            buildYouTubeItem({
              id: item.videoId as string,
              title: stripHtml(item.title ?? ''),
              channel: item.author,
              duration: item.lengthSeconds,
              thumbnail: item.videoThumbnails?.[0]?.url,
            }),
          )
          .slice(0, limit);
      } finally {
        done();
      }
    },
    async video(id) {
      const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS);
      try {
        const res = await fetch(`${baseUrl}/api/v1/videos/${id}`, {
          signal,
          headers: { accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`invidious ${res.status}`);
        const json = (await res.json()) as {
          title?: string;
          author?: string;
          lengthSeconds?: number;
          description?: string;
          videoThumbnails?: { url: string; quality?: string }[];
        };
        if (!json?.title) return null;
        return buildYouTubeItem({
          id,
          title: stripHtml(json.title),
          channel: json.author,
          duration: json.lengthSeconds,
          description: stripHtml(json.description ?? '').slice(0, 800),
          thumbnail:
            json.videoThumbnails?.find((t) => t.quality === 'high')?.url ??
            json.videoThumbnails?.[0]?.url,
        });
      } finally {
        done();
      }
    },
  };
}

/* ------------------------------------------------------------------------- */
/* Fallback: parse YouTube's public search/trending page (no API key).        */
/* ------------------------------------------------------------------------- */

const YT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36';

function extractInitialData(html: string): unknown | null {
  const marker = /(?:var ytInitialData|window\["ytInitialData"\])\s*=\s*/.exec(html);
  if (!marker) return null;
  const start = html.indexOf('{', marker.index + marker[0].length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function collectVideoRenderers(node: unknown, out: Record<string, unknown>[], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 40 || out.length >= 40) return;
  if (Array.isArray(node)) {
    for (const child of node) collectVideoRenderers(child, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as Record<string, unknown>);
  }
  for (const key of Object.keys(obj)) collectVideoRenderers(obj[key], out, depth + 1);
}

function parseDuration(text?: string): number | undefined {
  if (!text) return undefined;
  const parts = text.split(':').map((p) => Number(p));
  if (parts.some((p) => Number.isNaN(p))) return undefined;
  return parts.reduce((acc, part) => acc * 60 + part, 0);
}

async function scrapeYouTube(path: string, limit: number): Promise<MediaItem[]> {
  const { signal, done } = timeoutSignal(env.YOUTUBE_CATALOG_TIMEOUT_MS + 2000);
  try {
    const res = await fetch(`https://www.youtube.com${path}`, {
      signal,
      headers: {
        'user-agent': YT_UA,
        'accept-language': 'en-US,en;q=0.9',
        accept: 'text/html',
      },
    });
    if (!res.ok) throw new Error(`youtube page ${res.status}`);
    const html = await res.text();
    const data = extractInitialData(html);
    if (!data) return [];
    const renderers: Record<string, unknown>[] = [];
    collectVideoRenderers(data, renderers);
    const items: MediaItem[] = [];
    const seen = new Set<string>();
    for (const r of renderers) {
      const id = r.videoId as string | undefined;
      if (!id || seen.has(id)) continue;
      const title =
        (r.title as { runs?: { text: string }[]; simpleText?: string } | undefined)?.runs?.[0]?.text ??
        (r.title as { simpleText?: string } | undefined)?.simpleText;
      if (!title) continue;
      seen.add(id);
      const thumb = r.thumbnail as
        | { thumbnails?: { url: string; width?: number }[] }
        | undefined;
      const bestThumb = thumb?.thumbnails?.slice().sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;
      const channel =
        (r.ownerText as { runs?: { text: string }[] } | undefined)?.runs?.[0]?.text ??
        (r.longBylineText as { runs?: { text: string }[] } | undefined)?.runs?.[0]?.text;
      const lengthText = (r.lengthText as { simpleText?: string } | undefined)?.simpleText;
      items.push(
        buildYouTubeItem({
          id,
          title: stripHtml(title),
          thumbnail: bestThumb,
          channel,
          duration: parseDuration(lengthText),
        }),
      );
      if (items.length >= limit) break;
    }
    return items;
  } finally {
    done();
  }
}

const providers: CatalogProvider[] = env.catalogUrls.map((url) =>
  guessKind(url) === 'piped' ? makePiped(url) : makeInvidious(url),
);

export const catalogProviders = providers;

/**
 * Runs a task across providers in order, returning the first non-empty result.
 * Failures are logged at debug level and never leak upstream error details to
 * the client.
 */
export async function withCatalogFallback<T>(
  attempt: (provider: CatalogProvider) => Promise<T>,
  isEmpty: (value: T) => boolean,
): Promise<{ value: T | null; source: string | null }> {
  for (const provider of providers) {
    try {
      const value = await attempt(provider);
      if (!isEmpty(value)) return { value, source: provider.kind };
    } catch (err) {
      logger.debug({ provider: provider.baseUrl, err: (err as Error).message }, 'catalog provider failed');
    }
  }
  return { value: null, source: null };
}

export async function searchCatalog(query: string, limit: number) {
  const cleaned = query.trim();
  const viaProviders = await withCatalogFallback(
    (p) => p.search(cleaned, limit),
    (items) => items.length === 0,
  );
  if (viaProviders.value?.length) {
    return { items: viaProviders.value, source: `catalog:${viaProviders.source}` };
  }
  if (env.YOUTUBE_SCRAPE_FALLBACK) {
    try {
      const items = await scrapeYouTube(`/results?search_query=${encodeURIComponent(cleaned)}`, limit);
      if (items.length) return { items, source: 'youtube-html' };
    } catch (err) {
      logger.debug({ err: (err as Error).message }, 'youtube html search failed');
    }
  }
  return { items: [] as MediaItem[], source: null };
}

export async function trendingCatalog(limit: number) {
  const viaProviders = await withCatalogFallback(
    (p) => p.trending(limit),
    (items) => items.length === 0,
  );
  if (viaProviders.value?.length) {
    return { items: viaProviders.value, source: `catalog:${viaProviders.source}` };
  }
  if (env.YOUTUBE_SCRAPE_FALLBACK) {
    try {
      const items = await scrapeYouTube('/feed/trending', limit);
      if (items.length) return { items, source: 'youtube-html' };
    } catch (err) {
      logger.debug({ err: (err as Error).message }, 'youtube html trending failed');
    }
  }
  return { items: [] as MediaItem[], source: null };
}

export async function catalogVideo(id: string): Promise<MediaItem | null> {
  const viaProviders = await withCatalogFallback(
    (p) => p.video(id),
    (item) => item === null,
  );
  return viaProviders.value ?? null;
}
