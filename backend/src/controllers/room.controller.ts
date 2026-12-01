import type { Request, Response } from '../types/http';
import { authId } from '../middleware/auth';
import { mediaService } from '../services/media.service';
import { queueService } from '../services/queue.service';
import { reactionService } from '../services/reaction.service';
import { roomService } from '../services/room.service';
import { badRequest } from '../utils/errors';

export const roomController = {
  async create(req: Request, res: Response) {
    res.status(201).json({ success: true, data: await roomService.create(authId(req), req.body) });
  },

  /** Public discovery feed: ?sort=trending|recent, filters + cursor. */
  async discover(req: Request, res: Response) {
    const data = await roomService.discover(authId(req), {
      q: req.query.q as string | undefined,
      category: req.query.category as never,
      mediaType: req.query.mediaType as never,
      language: req.query.language as string | undefined,
      sort: (req.query.sort as never) ?? 'recent',
      minParticipants: req.query.minParticipants ? Number(req.query.minParticipants) : undefined,
      cursor: req.query.cursor as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, data });
  },

  async mine(req: Request, res: Response) {
    res.json({ success: true, data: { items: await roomService.myRooms(authId(req)) } });
  },

  async friendsRooms(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.roomOfFriends(authId(req)) });
  },

  async get(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.get(req.params.id, authId(req)) });
  },

  async join(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.join(req.params.id, authId(req)) });
  },

  async joinByCode(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.joinByCode(authId(req), req.body.code) });
  },

  async leave(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.leave(req.params.id, authId(req)) });
  },

  async update(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.update(req.params.id, authId(req), req.body) });
  },

  async end(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.end(req.params.id, authId(req)) });
  },

  async transfer(req: Request, res: Response) {
    res.json({
      success: true,
      data: await roomService.transferOwnership(req.params.id, authId(req), req.body.userId),
    });
  },

  async kick(req: Request, res: Response) {
    res.json({
      success: true,
      data: await roomService.kick(req.params.id, authId(req), req.body.userId, Boolean(req.body.ban)),
    });
  },

  async unban(req: Request, res: Response) {
    res.json({
      success: true,
      data: await roomService.unban(req.params.id, authId(req), req.body.userId),
    });
  },

  async moderator(req: Request, res: Response) {
    res.json({
      success: true,
      data: await roomService.setModerator(
        req.params.id,
        authId(req),
        req.body.userId,
        Boolean(req.body.moderator),
      ),
    });
  },

  async invite(req: Request, res: Response) {
    res.json({
      success: true,
      data: await roomService.invite(req.params.id, authId(req), req.body.userIds),
    });
  },

  async messages(req: Request, res: Response) {
    res.json({
      success: true,
      data: await roomService.listRoomMessages(req.params.id, authId(req), {
        cursor: req.query.cursor as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      }),
    });
  },

  async sendMessage(req: Request, res: Response) {
    res.status(201).json({
      success: true,
      data: await roomService.sendRoomMessage(req.params.id, authId(req), req.body),
    });
  },

  async report(req: Request, res: Response) {
    res.status(201).json({
      success: true,
      data: await roomService.report(req.params.id, authId(req), req.body),
    });
  },

  async playback(req: Request, res: Response) {
    res.json({ success: true, data: await roomService.playbackSnapshot(req.params.id) });
  },

  async controlPlayback(req: Request, res: Response) {
    const body = req.body as Record<string, unknown>;
    if (body.type === 'media-change') {
      if (!body.url && !body.mediaId) throw badRequest('Provide a media URL or id');
      const data = await roomService.changeMedia(req.params.id, authId(req), {
        url: body.url as string | undefined,
        mediaId: body.mediaId as string | undefined,
      });
      res.json({ success: true, data });
      return;
    }
    const data = await roomService.applyPlaybackCommand(req.params.id, authId(req), body as never);
    res.json({ success: true, data });
  },

  async reconcile(req: Request, res: Response) {
    const tick = await roomService.reconcile(req.params.id);
    res.json({ success: true, data: tick });
  },

  async reactions(req: Request, res: Response) {
    res.json({ success: true, data: { items: await reactionService.stats(req.params.id) } });
  },

  /* ------------------------------- queue -------------------------------- */

  async queue(req: Request, res: Response) {
    res.json({ success: true, data: { items: await queueService.list(req.params.id, authId(req)) } });
  },

  async queueAdd(req: Request, res: Response) {
    res.status(201).json({
      success: true,
      data: await queueService.add(req.params.id, authId(req), req.body),
    });
  },

  async queueRemove(req: Request, res: Response) {
    res.json({
      success: true,
      data: await queueService.remove(req.params.id, authId(req), req.params.itemId),
    });
  },

  async queueVote(req: Request, res: Response) {
    res.json({
      success: true,
      data: await queueService.vote(req.params.id, authId(req), req.params.itemId),
    });
  },

  async queueReorder(req: Request, res: Response) {
    res.json({
      success: true,
      data: await queueService.reorder(req.params.id, authId(req), req.body.orderedIds),
    });
  },

  async queueClear(req: Request, res: Response) {
    res.json({ success: true, data: await queueService.clear(req.params.id, authId(req)) });
  },

  async queueNext(req: Request, res: Response) {
    res.json({
      success: true,
      data: await queueService.playNext(req.params.id, authId(req), {
        forceItemId: req.body?.itemId,
        skipCurrent: true,
      }),
    });
  },

  async queuePlayback(req: Request, res: Response) {
    res.json({
      success: true,
      data: await queueService.setPlaybackState(req.params.id, authId(req), req.body.state),
    });
  },

  /* ------------------------------- media -------------------------------- */

  async resolveUrl(req: Request, res: Response) {
    const url = String(req.query.url ?? '');
    if (!url) throw badRequest('url query parameter is required');
    res.json({ success: true, data: await mediaService.includeBrowserUrl(url) });
  },
};
