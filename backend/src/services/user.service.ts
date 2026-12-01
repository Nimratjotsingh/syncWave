import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { cache } from '../config/cache';
import { Conversation } from '../models/Conversation';
import { FriendRequest } from '../models/FriendRequest';
import { Message } from '../models/Message';
import { RefreshToken } from '../models/RefreshToken';
import { User } from '../models/User';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { cleanSingleLine, cleanText } from '../utils/sanitize';
import { publicUser, type PublicUser } from '../utils/serializers';

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type Relation = NonNullable<PublicUser['relation']>;

async function relationTo(viewerId: string, targetId: string): Promise<Relation> {
  if (viewerId === targetId) return 'self';
  const viewer = await User.findById(viewerId).select('friends blockedUsers').lean();
  if (!viewer) return 'none';
  const isFriend = (viewer.friends ?? []).some((id) => String(id) === targetId);
  if (isFriend) return 'friend';
  if ((viewer.blockedUsers ?? []).some((id) => String(id) === targetId)) return 'blocked';
  const pending = await FriendRequest.findOne({
    status: 'pending',
    $or: [
      { senderId: viewerId, receiverId: targetId },
      { senderId: targetId, receiverId: viewerId },
    ],
  }).select('senderId');
  if (pending) return String(pending.senderId) === viewerId ? 'request_sent' : 'request_received';
  return 'none';
}

export const userService = {
  async getMe(userId: string) {
    const user = await User.findById(userId).lean();
    if (!user) throw notFound('User not found');
    return {
      ...publicUser(user, { relation: 'self' }),
      email: user.email,
      emailVerified: user.emailVerified,
      settings: user.settings,
      provider: user.provider,
      friendsCount: (user.friends ?? []).length,
      createdAt: new Date(user.createdAt).toISOString(),
    };
  },

  async updateMe(
    userId: string,
    patch: Partial<{
      displayName: string;
      bio: string;
      avatar: string;
      settings: Record<string, unknown>;
    }>,
  ) {
    const update: Record<string, unknown> = {};
    if (patch.displayName !== undefined) update.displayName = cleanSingleLine(patch.displayName, 48);
    if (patch.bio !== undefined) update.bio = cleanText(patch.bio, 280);
    if (patch.avatar !== undefined) update.avatar = patch.avatar;
    if (patch.settings) {
      const user = await User.findById(userId).select('settings');
      if (!user) throw notFound('User not found');
      const current = user.settings ?? {};
      const incoming = patch.settings as Record<string, any>;
      update.settings = {
        theme: ['system', 'light', 'dark'].includes(incoming?.theme) ? incoming.theme : current.theme,
        notifications: { ...(current.notifications ?? {}), ...(incoming?.notifications ?? {}) },
        privacy: { ...(current.privacy ?? {}), ...(incoming?.privacy ?? {}) },
      };
    }
    const updated = await User.findByIdAndUpdate(userId, { $set: update }, { new: true }).lean();
    if (!updated) throw notFound('User not found');
    return userService.getMe(String(updated._id));
  },

  async getUser(viewerId: string, targetId: string) {
    if (!Types.ObjectId.isValid(targetId)) throw notFound('User not found');
    const user = await User.findById(targetId).lean();
    if (!user || user.deletedAt) throw notFound('User not found');
    const relation = await relationTo(viewerId, targetId);
    if (relation === 'blocked') throw forbidden('This profile is unavailable');
    return {
      ...publicUser(user, { relation }),
      friendsCount: (user.friends ?? []).length,
    };
  },

  async search(viewerId: string, query: string, limit = 20) {
    const q = query.trim();
    if (q.length < 2) return [];
    const pattern = new RegExp(`^${escapeRegex(q)}`, 'i');
    const viewer = await User.findById(viewerId).select('blockedUsers friends').lean();
    const blocked = new Set([
      ...((viewer?.blockedUsers ?? []).map(String) as string[]),
      viewerId,
    ]);

    const users = await User.aggregate([
      {
        $match: {
          deletedAt: null,
          $or: [{ username: pattern }, { displayName: pattern }],
          _id: { $nin: [...blocked].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)) },
        },
      },
      { $sort: { isOnline: -1, username: 1 } },
      { $limit: Math.min(limit, 30) },
      {
        $project: {
          username: 1,
          displayName: 1,
          avatar: 1,
          bio: 1,
          isOnline: 1,
          lastSeen: 1,
          settings: 1,
          createdAt: 1,
        },
      },
    ]);

    const friends = new Set(((viewer?.friends ?? []) as Types.ObjectId[]).map(String));
    const candidates = users.map((u) => String(u._id));
    const pending = await FriendRequest.find({
      status: 'pending',
      $or: [
        { senderId: viewerId, receiverId: { $in: candidates } },
        { receiverId: viewerId, senderId: { $in: candidates } },
      ],
    }).lean();
    const pendingOut = new Set(pending.filter((p) => String(p.senderId) === viewerId).map((p) => String(p.receiverId)));
    const pendingIn = new Set(pending.filter((p) => String(p.receiverId) === viewerId).map((p) => String(p.senderId)));

    return users.map((u) => {
      const id = String(u._id);
      let relation: Relation = 'none';
      if (friends.has(id)) relation = 'friend';
      else if (pendingOut.has(id)) relation = 'request_sent';
      else if (pendingIn.has(id)) relation = 'request_received';
      return {
        ...publicUser(u, { relation }),
        isOnline: u.isOnline,
      };
    });
  },

  async block(viewerId: string, targetId: string) {
    if (viewerId === targetId) throw badRequest('You cannot block yourself');
    if (!Types.ObjectId.isValid(targetId)) throw notFound('User not found');
    const target = await User.exists({ _id: targetId, deletedAt: null });
    if (!target) throw notFound('User not found');

    await Promise.all([
      User.updateOne({ _id: viewerId }, { $addToSet: { blockedUsers: targetId } }),
      User.updateOne({ _id: viewerId }, { $pull: { friends: targetId } }),
      User.updateOne({ _id: targetId }, { $pull: { friends: viewerId } }),
      FriendRequest.deleteMany({
        status: 'pending',
        $or: [
          { senderId: viewerId, receiverId: targetId },
          { senderId: targetId, receiverId: viewerId },
        ],
      }),
    ]);
    return { blocked: true };
  },

  async unblock(viewerId: string, targetId: string) {
    await User.updateOne({ _id: viewerId }, { $pull: { blockedUsers: targetId } });
    return { blocked: false };
  },

  async listBlocked(viewerId: string) {
    const user = await User.findById(viewerId).populate('blockedUsers', 'username displayName avatar').lean();
    const blocked = (user?.blockedUsers ?? []) as unknown as { _id: unknown; username: string; displayName: string; avatar?: string }[];
    return blocked.map((b) => ({
      id: String(b._id),
      username: b.username,
      displayName: b.displayName,
      avatar: b.avatar,
    }));
  },

  /** Soft-deletes the account, anonymises PII and revokes every session. */
  async deleteAccount(userId: string, password: string) {
    const user = await User.findById(userId).select('+passwordHash');
    if (!user) throw notFound('User not found');
    if (user.passwordHash) {
      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) throw forbidden('Password is incorrect');
    }
    const tombstone = `deleted_${String(user._id).slice(-12)}_${Date.now().toString(36)}`;
    user.email = `${tombstone}@removed.invalid`;
    user.username = tombstone.slice(0, 24);
    user.displayName = 'Deleted user';
    user.bio = '';
    user.avatar = undefined;
    user.passwordHash = undefined;
    user.deletedAt = new Date();
    user.isOnline = false;
    user.friends = [];
    user.blockedUsers = [];
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();

    await Promise.all([
      RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }),
      Conversation.updateMany({ participants: userId }, { $pull: { participants: userId } }),
      Message.updateMany({ senderId: userId, deletedAt: null }, { $set: { deletedAt: new Date(), content: '' } }),
      cache.del(`auth:user:${userId}`),
    ]);
    return { deleted: true };
  },

  async updateAvatar(userId: string, url: string, publicId?: string) {
    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { avatar: url, avatarPublicId: publicId } },
      { new: true },
    ).lean();
    if (!updated) throw notFound('User not found');
    return { avatar: updated.avatar };
  },
};

export { relationTo };
