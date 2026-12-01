import { Types } from 'mongoose';
import { cache } from '../config/cache';
import { Playlist } from '../models/Playlist';
import { UserWatchHistory } from '../models/UserWatchHistory';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { cleanSingleLine, cleanText } from '../utils/sanitize';
import { catalogVideo, searchCatalog, trendingCatalog } from './media/providers';
import { fetchYouTubeOEmbed, parseYouTubeId } from './media/youtube';
import type { MediaItem } from '../types';

const SEARCH_TTL = 5 * 60 * 1000;
const VIDEO_TTL = 60 * 60 * 1000;

export const mediaService = {
  /**
   * Search uses the keyless catalog chain (Piped → Invidious → YouTube search
   * page). Results are cached briefly to protect the public instances.
   */
  async searchYouTube(params: {
    q: string;
    limit?: number;
    mediaType?: 'video' | 'audio';
  }): Promise<{ items: MediaItem[]; source: string; cached: boolean }> {
    const q = params.q.trim().slice(0, 120);
    if (!q) throw badRequest('Search query is required');
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 30);
    const key = `yt:search:${params.mediaType ?? 'video'}:${limit}:${q.toLowerCase()}`;
    const cached = await cache.getJson<{ items: MediaItem[]; source: string }>(key);
    if (cached) return { ...cached, cached: true };

    const result = await searchCatalog(q, limit);
    const items =
      params.mediaType === 'audio'
        ? result.items.map((i) => ({ ...i, mediaType: 'audio' as const }))
        : result.items;
    const payload = { items, source: result.source ?? 'unavailable' };
    if (items.length) await cache.setJson(key, payload, SEARCH_TTL);
    return { ...payload, cached: false };
  },

  async trending(limit = 20): Promise<{ items: MediaItem[]; source: string }> {
    const key = `yt:trending:${limit}`;
    const cached = await cache.getJson<{ items: MediaItem[]; source: string }>(key);
    if (cached) return cached;
    const result = await trendingCatalog(Math.min(Math.max(limit, 1), 30));
    const payload = { items: result.items, source: result.source ?? 'unavailable' };
    if (result.items.length) await cache.setJson(key, payload, 15 * 60 * 1000);
    return payload;
  },

  async video(idOrUrl: string): Promise<MediaItem> {
    const id = parseYouTubeId(idOrUrl);
    if (!id) throw badRequest('Not a valid YouTube video id or URL');
    const key = `yt:video:${id}`;
    const cached = await cache.getJson<MediaItem>(key);
    if (cached) return cached;
    const fromCatalog = await catalogVideo(id);
    const item = fromCatalog ?? (await fetchYouTubeOEmbed(id));
    if (!item) {
      // Still playable through the embed; metadata will be resolved on the client.
      throw notFound('Could not load details for this video');
    }
    await cache.setJson(key, item, VIDEO_TTL);
    return item;
  },

  async includeBrowserUrl(url: string): Promise<MediaItem> {
    const yt = parseYouTubeId(url);
    if (yt) return this.video(yt);
    let parsed: URL;
    try {
      parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    } catch {
      throw badRequest('Enter a valid URL');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw badRequest('Only http(s) URLs are supported');
    return {
      provider: 'browser',
      mediaType: 'video',
      mediaId: parsed.toString(),
      url: parsed.toString(),
      title: parsed.hostname + parsed.pathname.slice(0, 60),
      embeddable: false,
    };
  },

  async recordHistory(
    userId: string,
    media: MediaItem,
    opts: { roomId?: string; position?: number } = {},
  ) {
    if (!media?.mediaId) return null;
    const row = await UserWatchHistory.findOneAndUpdate(
      { userId, 'media.provider': media.provider, 'media.mediaId': media.mediaId },
      {
        $set: {
          'media.mediaType': media.mediaType,
          'media.url': media.url,
          'media.title': media.title,
          'media.thumbnail': media.thumbnail,
          'media.duration': media.duration,
          'media.channel': media.channel,
          'media.artist': media.artist,
          roomId: opts.roomId,
          watchedAt: new Date(),
          playbackPosition: Math.max(0, opts.position ?? 0),
        },
        $setOnInsert: { userId, 'media.provider': media.provider, 'media.mediaId': media.mediaId },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    return { id: String(row?._id) };
  },

  async history(userId: string, limit = 30) {
    const rows = await UserWatchHistory.find({ userId })
      .sort({ watchedAt: -1 })
      .limit(Math.min(limit, 50))
      .lean();
    return rows.map((r) => ({
      id: String(r._id),
      media: r.media,
      roomId: r.roomId ? String(r.roomId) : null,
      watchedAt: new Date(r.watchedAt).toISOString(),
      playbackPosition: r.playbackPosition,
    }));
  },

  async clearHistory(userId: string) {
    await UserWatchHistory.deleteMany({ userId });
    return { cleared: true };
  },

  async listPlaylists(userId: string, opts: { roomId?: string } = {}) {
    const filter: Record<string, unknown> = {
      $or: [{ ownerId: userId }, { visibility: { $in: ['public', 'friends'] } }],
    };
    if (opts.roomId) {
      filter.$or = [{ ownerId: userId }, { roomId: opts.roomId }];
    }
    const rows = await Playlist.find(filter).sort({ updatedAt: -1 }).limit(50).lean();
    return rows.map((p) => ({
      id: String(p._id),
      name: p.name,
      description: p.description,
      visibility: p.visibility,
      trackCount: p.tracks.length,
      roomId: p.roomId ? String(p.roomId) : null,
      ownerId: String(p.ownerId),
      isMine: String(p.ownerId) === userId,
      updatedAt: new Date(p.updatedAt).toISOString(),
    }));
  },

  async getPlaylist(userId: string, playlistId: string) {
    if (!Types.ObjectId.isValid(playlistId)) throw notFound('Playlist not found');
    const playlist = await Playlist.findById(playlistId).lean();
    if (!playlist) throw notFound('Playlist not found');
    const isOwner = String(playlist.ownerId) === userId;
    if (!isOwner && playlist.visibility === 'private') throw forbidden('Playlist is private');
    return {
      id: String(playlist._id),
      name: playlist.name,
      description: playlist.description,
      visibility: playlist.visibility,
      tracks: playlist.tracks,
      ownerId: String(playlist.ownerId),
      isMine: isOwner,
      roomId: playlist.roomId ? String(playlist.roomId) : null,
    };
  },

  async createPlaylist(userId: string, input: { name: string; description?: string; visibility?: 'private' | 'friends' | 'public' }) {
    const playlist = await Playlist.create({
      ownerId: userId,
      name: cleanSingleLine(input.name, 80),
      description: cleanText(input.description ?? '', 500),
      visibility: input.visibility ?? 'private',
      tracks: [],
    });
    return this.getPlaylist(userId, String(playlist._id));
  },

  async updatePlaylist(
    userId: string,
    playlistId: string,
    patch: { name?: string; description?: string; visibility?: 'private' | 'friends' | 'public' },
  ) {
    const playlist = await Playlist.findById(playlistId);
    if (!playlist) throw notFound('Playlist not found');
    if (String(playlist.ownerId) !== userId) throw forbidden('Not your playlist');
    if (patch.name !== undefined) playlist.name = cleanSingleLine(patch.name, 80);
    if (patch.description !== undefined) playlist.description = cleanText(patch.description, 500);
    if (patch.visibility) playlist.visibility = patch.visibility;
    await playlist.save();
    return this.getPlaylist(userId, playlistId);
  },

  async addTrack(userId: string, playlistId: string, media: MediaItem | { url: string }) {
    const playlist = await Playlist.findById(playlistId);
    if (!playlist) throw notFound('Playlist not found');
    if (String(playlist.ownerId) !== userId) throw forbidden('Not your playlist');

    const resolved = 'provider' in media ? media : await this.video(media.url);
    playlist.tracks.push({
      provider: resolved.provider,
      mediaType: resolved.mediaType,
      mediaId: resolved.mediaId,
      url: resolved.url,
      title: resolved.title,
      thumbnail: resolved.thumbnail,
      duration: resolved.duration,
      artist: resolved.artist,
      channel: resolved.channel,
    });
    await playlist.save();
    return this.getPlaylist(userId, playlistId);
  },

  async removeTrack(userId: string, playlistId: string, index: number) {
    const playlist = await Playlist.findById(playlistId);
    if (!playlist) throw notFound('Playlist not found');
    if (String(playlist.ownerId) !== userId) throw forbidden('Not your playlist');
    if (index < 0 || index >= playlist.tracks.length) throw badRequest('Invalid track index');
    playlist.tracks.splice(index, 1);
    await playlist.save();
    return this.getPlaylist(userId, playlistId);
  },

  async deletePlaylist(userId: string, playlistId: string) {
    const playlist = await Playlist.findById(playlistId);
    if (!playlist) throw notFound('Playlist not found');
    if (String(playlist.ownerId) !== userId) throw forbidden('Not your playlist');
    await Playlist.deleteOne({ _id: playlistId });
    return { deleted: true };
  },
};
