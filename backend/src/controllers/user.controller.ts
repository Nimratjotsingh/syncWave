import type { Request, Response } from '../types/http';
import { authId } from '../middleware/auth';
import { friendService } from '../services/friend.service';
import { userService } from '../services/user.service';
import { storeFile } from '../services/storage.service';
import { badRequest } from '../utils/errors';
import { publicUser } from '../utils/serializers';
import type { IUser } from '../models/User';

export const userController = {
  async me(req: Request, res: Response) {
    res.json({ success: true, data: await userService.getMe(authId(req)) });
  },

  async updateMe(req: Request, res: Response) {
    res.json({ success: true, data: await userService.updateMe(authId(req), req.body) });
  },

  async search(req: Request, res: Response) {
    const viewers = await userService.search(
      authId(req),
      String(req.query.q ?? ''),
      Number(req.query.limit ?? 20),
    );
    res.json({ success: true, data: { items: viewers } });
  },

  async get(req: Request, res: Response) {
    res.json({ success: true, data: await userService.getUser(authId(req), req.params.id) });
  },

  async block(req: Request, res: Response) {
    res.json({ success: true, data: await userService.block(authId(req), req.params.id) });
  },

  async unblock(req: Request, res: Response) {
    res.json({ success: true, data: await userService.unblock(authId(req), req.params.id) });
  },

  async blocked(req: Request, res: Response) {
    res.json({ success: true, data: { items: await userService.listBlocked(authId(req)) } });
  },

  async deleteAccount(req: Request, res: Response) {
    res.json({ success: true, data: await userService.deleteAccount(authId(req), req.body.password) });
  },

  async uploadAvatar(req: Request, res: Response) {
    if (!req.file) throw badRequest('Attach an image file');
    const stored = await storeFile(req.file, authId(req));
    const result = await userService.updateAvatar(authId(req), stored.url, stored.publicId);
    res.status(201).json({ success: true, data: result });
  },

  async friends(req: Request, res: Response) {
    res.json({ success: true, data: { items: await friendService.listFriends(authId(req)) } });
  },

  async friendRequests(req: Request, res: Response) {
    res.json({ success: true, data: await friendService.pending(authId(req)) });
  },

  async sendFriendRequest(req: Request, res: Response) {
    const data = await friendService.sendRequest(
      authId(req),
      req.body.userId,
      req.body.message,
    );
    res.status(201).json({ success: true, data });
  },

  async respondFriendRequest(req: Request, res: Response) {
    const data = await friendService.respond(
      authId(req),
      req.body.requestId,
      req.body.action,
    );
    res.json({ success: true, data });
  },

  async cancelFriendRequest(req: Request, res: Response) {
    res.json({
      success: true,
      data: await friendService.cancel(authId(req), req.params.id),
    });
  },

  async removeFriend(req: Request, res: Response) {
    res.json({ success: true, data: await friendService.remove(authId(req), req.params.id) });
  },

  /** Compact profile used by room participant lists. */
  async profileLookup(req: Request, res: Response) {
    const user = await userService.getUser(authId(req), req.params.id);
    res.json({ success: true, data: user satisfies ReturnType<typeof publicUser> });
  },

  async rawUser(_req: Request, _res: Response, user: IUser) {
    return user.toJSON();
  },
};
