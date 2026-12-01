import type { Request, Response } from '../types/http';
import { authId } from '../middleware/auth';
import { mediaService } from '../services/media.service';
import { badRequest } from '../utils/errors';

export const mediaController = {
  async youtubeSearch(req: Request, res: Response) {
    const data = await mediaService.searchYouTube({
      q: String(req.query.q ?? ''),
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      mediaType: (req.query.type as 'video' | 'audio' | undefined) ?? 'video',
    });
    res.json({ success: true, data });
  },

  async youtubeTrending(req: Request, res: Response) {
    const data = await mediaService.trending(req.query.limit ? Number(req.query.limit) : 20);
    res.json({ success: true, data });
  },

  async youtubeVideo(req: Request, res: Response) {
    res.json({ success: true, data: await mediaService.video(req.params.id) });
  },

  async history(req: Request, res: Response) {
    const limit = req.query.limit ? Number(req.query.limit) : 30;
    res.json({ success: true, data: { items: await mediaService.history(authId(req), limit) } });
  },

  async recordHistory(req: Request, res: Response) {
    const { media, roomId, position } = req.body;
    const resolved = media?.url && !media.provider ? await mediaService.video(media.url) : media;
    if (!resolved?.mediaId) throw badRequest('Invalid media');
    res.status(201).json({
      success: true,
      data: await mediaService.recordHistory(authId(req), resolved, { roomId, position }),
    });
  },

  async clearHistory(req: Request, res: Response) {
    res.json({ success: true, data: await mediaService.clearHistory(authId(req)) });
  },

  async playlists(req: Request, res: Response) {
    res.json({
      success: true,
      data: {
        items: await mediaService.listPlaylists(authId(req), {
          roomId: req.query.roomId as string | undefined,
        }),
      },
    });
  },

  async createPlaylist(req: Request, res: Response) {
    res.status(201).json({
      success: true,
      data: await mediaService.createPlaylist(authId(req), req.body),
    });
  },

  async getPlaylist(req: Request, res: Response) {
    res.json({ success: true, data: await mediaService.getPlaylist(authId(req), req.params.id) });
  },

  async updatePlaylist(req: Request, res: Response) {
    res.json({
      success: true,
      data: await mediaService.updatePlaylist(authId(req), req.params.id, req.body),
    });
  },

  async deletePlaylist(req: Request, res: Response) {
    res.json({ success: true, data: await mediaService.deletePlaylist(authId(req), req.params.id) });
  },

  async addTrack(req: Request, res: Response) {
    res.status(201).json({
      success: true,
      data: await mediaService.addTrack(authId(req), req.params.id, { url: req.body.url }),
    });
  },

  async removeTrack(req: Request, res: Response) {
    res.json({
      success: true,
      data: await mediaService.removeTrack(
        authId(req),
        req.params.id,
        Number(req.params.index),
      ),
    });
  },
};
