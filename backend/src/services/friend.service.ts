import { Types } from 'mongoose';
import { FriendRequest } from '../models/FriendRequest';
import { Notification } from '../models/Notification';
import { User } from '../models/User';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { publicUser } from '../utils/serializers';
import { emitToUser } from '../sockets/emitter';
import { cleanSingleLine } from '../utils/sanitize';

async function assertNotBlocked(a: string, b: string) {
  const [userA, userB] = await Promise.all([
    User.findById(a).select('blockedUsers').lean(),
    User.findById(b).select('blockedUsers').lean(),
  ]);
  const blockedByA = (userA?.blockedUsers ?? []).some((id) => String(id) === b);
  const blockedByB = (userB?.blockedUsers ?? []).some((id) => String(id) === a);
  if (blockedByA || blockedByB) throw forbidden('Interaction is blocked');
}

export const friendService = {
  async sendRequest(senderId: string, receiverId: string, message?: string) {
    if (senderId === receiverId) throw badRequest('You cannot add yourself');
    if (!Types.ObjectId.isValid(receiverId)) throw notFound('User not found');
    const receiver = await User.findOne({ _id: receiverId, deletedAt: null }).select(
      'friends username displayName settings',
    );
    if (!receiver) throw notFound('User not found');
    if (receiver.friends.some((id) => String(id) === senderId)) throw conflict('Already friends');
    await assertNotBlocked(senderId, receiverId);

    const reverse = await FriendRequest.findOne({
      senderId: receiverId,
      receiverId: senderId,
      status: 'pending',
    });
    if (reverse) throw conflict('This user already sent you a request — accept it instead');

    const existing = await FriendRequest.findOne({ senderId, receiverId, status: 'pending' });
    if (existing) return { requestId: String(existing._id), status: 'pending' as const };

    // A rejected/cancelled request can be retried: reuse the row.
    const request = await FriendRequest.findOneAndUpdate(
      { senderId, receiverId },
      {
        $set: {
          status: 'pending',
          message: message ? cleanSingleLine(message, 200) : undefined,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    const sender = await User.findById(senderId).select('username displayName avatar');
    const notification = await Notification.create({
      userId: receiverId,
      type: 'friend_request',
      title: 'New friend request',
      body: `${sender?.displayName ?? 'Someone'} wants to be friends`,
      data: { requestId: String(request._id), userId: senderId },
    });
    emitToUser(receiverId, 'friend:request', {
      notification: {
        id: String(notification._id),
        type: 'friend_request',
        title: notification.title,
        body: notification.body,
        data: notification.data,
        isRead: false,
        createdAt: notification.createdAt.toISOString(),
      },
      from: publicUser(sender as never, { relation: 'none' }),
    });
    return { requestId: String(request._id), status: 'pending' as const };
  },

  async respond(receiverId: string, requestId: string, action: 'accept' | 'reject') {
    if (!Types.ObjectId.isValid(requestId)) throw notFound('Request not found');
    const request = await FriendRequest.findOne({ _id: requestId, receiverId, status: 'pending' });
    if (!request) throw notFound('Request not found');
    await assertNotBlocked(receiverId, String(request.senderId));

    if (action === 'reject') {
      request.status = 'rejected';
      await request.save();
      emitToUser(String(request.senderId), 'friend:request-responded', {
        requestId: String(request._id),
        status: 'rejected',
        by: receiverId,
      });
      return { status: 'rejected' as const };
    }

    request.status = 'accepted';
    await request.save();
    await Promise.all([
      User.updateOne({ _id: request.senderId }, { $addToSet: { friends: request.receiverId } }),
      User.updateOne({ _id: request.receiverId }, { $addToSet: { friends: request.senderId } }),
      FriendRequest.deleteMany({
        status: 'pending',
        $or: [
          { senderId: request.senderId, receiverId: request.receiverId },
          { senderId: request.receiverId, receiverId: request.senderId },
        ],
      }),
      Notification.deleteMany({ userId: receiverId, type: 'friend_request', 'data.requestId': requestId }),
    ]);

    const [sender, receiver] = await Promise.all([
      User.findById(request.senderId).select('username displayName avatar isOnline lastSeen settings'),
      User.findById(request.receiverId).select('username displayName avatar isOnline lastSeen settings'),
    ]);

    const payload = {
      status: 'accepted' as const,
      requestId,
      user: publicUser((receiver as never) ?? {}, { relation: 'friend' }),
    };
    emitToUser(String(request.senderId), 'friend:request-responded', payload);
    emitToUser(receiverId, 'friend:request-responded', {
      status: 'accepted' as const,
      requestId,
      user: publicUser((sender as never) ?? {}, { relation: 'friend' }),
    });

    await Notification.create({
      userId: request.senderId,
      type: 'friend_accepted',
      title: 'Friend request accepted',
      body: `${receiver?.displayName ?? 'Someone'} accepted your request`,
      data: { userId: String(request.receiverId) },
    });
    return { status: 'accepted' as const };
  },

  async cancel(senderId: string, requestId: string) {
    const deleted = await FriendRequest.findOneAndUpdate(
      { _id: requestId, senderId, status: 'pending' },
      { $set: { status: 'cancelled' } },
    );
    if (!deleted) throw notFound('Request not found');
    return { status: 'cancelled' as const };
  },

  async listFriends(userId: string) {
    const user = await User.findById(userId)
      .populate('friends', 'username displayName avatar bio isOnline lastSeen settings')
      .lean();
    if (!user) throw notFound('User not found');
    const friends = (user.friends ?? []) as unknown as Record<string, any>[];
    return friends
      .map((f) => ({ ...publicUser(f as never, { relation: 'friend' }), isOnline: Boolean(f.isOnline) }))
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || a.username.localeCompare(b.username));
  },

  async pending(userId: string) {
    const [incoming, outgoing] = await Promise.all([
      FriendRequest.find({ receiverId: userId, status: 'pending' })
        .sort({ createdAt: -1 })
        .populate('senderId', 'username displayName avatar bio isOnline lastSeen settings')
        .lean(),
      FriendRequest.find({ senderId: userId, status: 'pending' })
        .sort({ createdAt: -1 })
        .populate('receiverId', 'username displayName avatar bio isOnline lastSeen settings')
        .lean(),
    ]);
    const map = (rows: typeof incoming, key: 'senderId' | 'receiverId') =>
      rows.map((r) => ({
        id: String(r._id),
        status: r.status,
        message: r.message,
        createdAt: new Date(r.createdAt).toISOString(),
        user: publicUser((r as Record<string, any>)[key], { relation: key === 'senderId' ? 'request_received' : 'request_sent' }),
      }));
    return {
      incoming: map(incoming, 'senderId'),
      outgoing: map(outgoing, 'receiverId'),
    };
  },

  async remove(userId: string, friendId: string) {
    if (!Types.ObjectId.isValid(friendId)) throw notFound('Friend not found');
    await Promise.all([
      User.updateOne({ _id: userId }, { $pull: { friends: friendId } }),
      User.updateOne({ _id: friendId }, { $pull: { friends: userId } }),
    ]);
    emitToUser(friendId, 'friend:removed', { userId });
    return { removed: true };
  },

  async areFriends(a: string, b: string): Promise<boolean> {
    const user = await User.findById(a).select('friends').lean();
    return (user?.friends ?? []).some((id) => String(id) === b);
  },
};
