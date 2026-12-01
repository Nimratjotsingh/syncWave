import { Types } from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Message, type MessageType } from '../models/Message';
import { User } from '../models/User';
import {
  badRequest,
  forbidden,
  notFound,
} from '../utils/errors';
import { cleanText } from '../utils/sanitize';
import {
  conversationDto,
  messageDto,
  publicUser,
  type PublicUser,
} from '../utils/serializers';
import { decodeCursor, encodeCursor, parseLimit } from '../utils/pagination';
import {
  conversationRoom,
  emitToConversation,
  emitToUsers,
  userRoom,
} from '../sockets/emitter';
import { presenceService } from './presence.service';
import { notificationService } from './notification.service';
import { getSocketServer } from '../sockets/emitter';

const POPULATE_USER = 'username displayName avatar bio isOnline lastSeen settings';

async function participantIds(conversationId: string): Promise<string[]> {
  const conv = await Conversation.findById(conversationId).select('participants').lean();
  return (conv?.participants ?? []).map(String);
}

async function assertParticipant(conversationId: string, userId: string) {
  if (!Types.ObjectId.isValid(conversationId)) throw notFound('Conversation not found');
  const conv = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conv) throw notFound('Conversation not found');
  return conv;
}

async function assertNotBlocked(a: string, b: string) {
  const [ua, ub] = await Promise.all([
    User.findById(a).select('blockedUsers').lean(),
    User.findById(b).select('blockedUsers').lean(),
  ]);
  if ((ua?.blockedUsers ?? []).some((id) => String(id) === b)) throw forbidden('You blocked this user');
  if ((ub?.blockedUsers ?? []).some((id) => String(id) === a)) throw forbidden('This user is unavailable');
}

function previewFor(type: MessageType, content: string) {
  if (type === 'text') return content.slice(0, 120);
  const labels: Record<string, string> = {
    image: '📷 Photo',
    video: '🎬 Video',
    audio: '🎙️ Voice message',
    file: '📎 Attachment',
    system: content.slice(0, 120),
  };
  return labels[type] ?? 'Message';
}

async function emitMessageNew(message: InstanceType<typeof Message>, sender: PublicUser | null) {
  const dto = messageDto(message, sender as never);
  emitToConversation(String(message.conversationId), 'message:new', dto);
  return dto;
}

export const chatService = {
  async findOrCreatePrivate(userId: string, otherUserId: string) {
    if (userId === otherUserId) throw badRequest('Cannot create a conversation with yourself');
    if (!Types.ObjectId.isValid(otherUserId)) throw notFound('User not found');
    const other = await User.findOne({ _id: otherUserId, deletedAt: null }).select('_id');
    if (!other) throw notFound('User not found');
    await assertNotBlocked(userId, otherUserId);

    let conv = await Conversation.findOne({
      type: 'private',
      participants: { $all: [userId, otherUserId], $size: 2 },
    });
    if (!conv) {
      conv = await Conversation.create({
        type: 'private',
        participants: [userId, otherUserId],
        createdBy: userId,
        admins: [],
      });
    }
    return this.getConversation(String(conv._id), userId);
  },

  async createGroup(
    creatorId: string,
    input: { name: string; participantIds: string[]; avatar?: string },
  ) {
    const unique = Array.from(new Set(input.participantIds.filter((id) => id !== creatorId)));
    if (unique.length === 0) throw badRequest('Add at least one participant');
    const found = await User.countDocuments({ _id: { $in: unique }, deletedAt: null });
    if (found !== unique.length) throw badRequest('One or more participants were not found');
    const conv = await Conversation.create({
      type: 'group',
      participants: [creatorId, ...unique],
      groupName: cleanText(input.name, 60),
      groupAvatar: input.avatar,
      createdBy: creatorId,
      admins: [creatorId],
    });
    const dto = await this.getConversation(String(conv._id), creatorId);
    await Promise.all(
      unique.map((id) => emitToUsers([id], 'conversation:new', dto)),
    );
    return dto;
  },

  async listConversations(userId: string, opts: { archived?: boolean } = {}) {
    const query: Record<string, unknown> = { participants: userId };
    if (opts.archived) query.archivedBy = userId;
    else query.archivedBy = { $ne: new Types.ObjectId(userId) };

    const convs = await Conversation.find(query)
      .sort({ updatedAt: -1 })
      .limit(100)
      .populate('participants', POPULATE_USER)
      .lean();
    if (convs.length === 0) return [];

    const readMap = new Map<string, Date>();
    for (const conv of convs) {
      const state = (conv.readState ?? []).find((s) => String(s.userId) === userId);
      readMap.set(String(conv._id), state?.lastReadAt ?? new Date(0));
    }

    // One aggregation gives every unread count instead of N counts.
    const unreadRows = await Message.aggregate([
      {
        $match: {
          conversationId: { $in: convs.map((c) => c._id) },
          senderId: { $ne: new Types.ObjectId(userId) },
          deletedAt: null,
        },
      },
      {
        $group: {
          _id: '$conversationId',
          latest: { $max: '$createdAt' },
        },
      },
    ]);
    const unreadCounts = await Promise.all(
      unreadRows.map(async (row) => {
        const convId = String(row._id);
        const since = readMap.get(convId) ?? new Date(0);
        const count = await Message.countDocuments({
          conversationId: row._id,
          senderId: { $ne: new Types.ObjectId(userId) },
          deletedAt: null,
          createdAt: { $gt: since },
        });
        return [convId, count] as const;
      }),
    );
    const unreadMap = new Map(unreadCounts);

    return convs.map((conv) => {
      const participants = (conv.participants as unknown as Record<string, any>[]).map((p) =>
        publicUser(p as never),
      );
      const dto = conversationDto(conv, {
        viewerId: userId,
        unreadCount: unreadMap.get(String(conv._id)) ?? 0,
        participants,
      });
      const other = participants.find((p) => p.id !== userId);
      return { ...dto, title: conv.type === 'group' ? conv.groupName : other?.displayName ?? 'Conversation' };
    });
  },

  async getConversation(conversationId: string, userId: string) {
    const conv = await assertParticipant(conversationId, userId);
    await conv.populate('participants', POPULATE_USER);
    const participants = (conv.participants as unknown as Record<string, any>[]).map((p) =>
      publicUser(p as never),
    );
    const state = (conv.readState ?? []).find((s) => String(s.userId) === userId);
    const unreadCount = await Message.countDocuments({
      conversationId: conv._id,
      senderId: { $ne: new Types.ObjectId(userId) },
      deletedAt: null,
      createdAt: { $gt: state?.lastReadAt ?? new Date(0) },
    });
    const other = participants.find((p) => p.id !== userId);
    return {
      ...conversationDto(conv, { viewerId: userId, unreadCount, participants }),
      title: conv.type === 'group' ? conv.groupName : other?.displayName ?? 'Conversation',
    };
  },

  async updateGroup(
    conversationId: string,
    userId: string,
    patch: {
      name?: string;
      avatar?: string;
      addParticipantIds?: string[];
      removeParticipantIds?: string[];
    },
  ) {
    const conv = await assertParticipant(conversationId, userId);
    if (conv.type !== 'group') throw badRequest('Not a group conversation');
    const isAdmin = (conv.admins ?? []).some((id) => String(id) === userId);
    if (!isAdmin) throw forbidden('Only group admins can change this conversation');

    if (patch.name !== undefined) conv.groupName = cleanText(patch.name, 60);
    if (patch.avatar !== undefined) conv.groupAvatar = patch.avatar;

    if (patch.addParticipantIds?.length) {
      const ids = patch.addParticipantIds.filter(
        (id) => Types.ObjectId.isValid(id) && !conv.participants.some((p) => String(p) === id),
      );
      if (ids.length) {
        const found = await User.countDocuments({ _id: { $in: ids }, deletedAt: null });
        if (found !== ids.length) throw badRequest('One or more participants were not found');
        conv.participants.push(...ids.map((id) => new Types.ObjectId(id)));
        await Message.create({
          conversationId: conv._id,
          senderId: userId,
          messageType: 'system',
          content: `${ids.length} participant(s) added`,
        });
      }
    }
    if (patch.removeParticipantIds?.length) {
      const ids = patch.removeParticipantIds.filter((id) => id !== userId);
      conv.participants = conv.participants.filter((p) => !ids.includes(String(p)));
      conv.admins = conv.admins.filter((a) => !ids.includes(String(a)));
    }
    await conv.save();
    const dto = await this.getConversation(conversationId, userId);
    emitToConversation(conversationId, 'conversation:updated', dto);
    return dto;
  },

  /** Rising order (oldest → newest) for rendering; cursor navigates backwards. */
  async listMessages(
    conversationId: string,
    userId: string,
    opts: { cursor?: string; limit?: number },
  ) {
    await assertParticipant(conversationId, userId);
    const limit = parseLimit(opts.limit, 30, 100);
    const cursor = decodeCursor(opts.cursor);
    const query: Record<string, unknown> = {
      conversationId,
      deletedFor: { $ne: new Types.ObjectId(userId) },
    };
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: new Date(cursor.createdAt) } },
        { createdAt: new Date(cursor.createdAt), _id: { $lt: cursor.id } },
      ];
    }
    const rows = await Message.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('senderId', 'username displayName avatar')
      .lean();

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const oldest = page[page.length - 1];
    const senders = new Map<string, Record<string, any>>();
    for (const row of page) {
      const sender = row.senderId as unknown as Record<string, any>;
      if (sender?._id) senders.set(String(sender._id), sender);
    }

    return {
      items: page
        .slice()
        .reverse()
        .map((row) => messageDto(row as never, (row.senderId as never) ?? undefined, userId)),
      nextCursor: hasMore && oldest ? encodeCursor(new Date(oldest.createdAt), String(oldest._id)) : null,
      hasMore,
    };
  },

  async sendMessage(input: {
    conversationId: string;
    senderId: string;
    clientId?: string;
    messageType?: MessageType;
    content?: string;
    mediaUrl?: string;
    mediaMeta?: Record<string, unknown>;
    replyToId?: string;
  }) {
    const conv = await assertParticipant(input.conversationId, input.senderId);
    const others = conv.participants.map(String).filter((id) => id !== input.senderId);
    if (conv.type === 'private' && others[0]) await assertNotBlocked(input.senderId, others[0]);

    const messageType: MessageType = input.messageType ?? 'text';
    const content = cleanText(input.content ?? '', 4000);
    if (messageType === 'text' && !content) throw badRequest('Message cannot be empty');
    if (messageType !== 'text' && !input.mediaUrl) throw badRequest('Media URL is required');

    let replyTo;
    if (input.replyToId) {
      if (!Types.ObjectId.isValid(input.replyToId)) throw badRequest('Invalid reply target');
      const parent = await Message.findOne({
        _id: input.replyToId,
        conversationId: input.conversationId,
      })
        .populate('senderId', 'username displayName')
        .lean();
      if (!parent) throw notFound('Replied message not found');
      replyTo = {
        messageId: parent._id,
        senderId: parent.senderId,
        senderName:
          (parent.senderId as unknown as { displayName?: string })?.displayName ?? 'Unknown',
        content: parent.messageType === 'text' ? parent.content : previewFor(parent.messageType as MessageType, ''),
        messageType: parent.messageType as MessageType,
      };
    }

    const sender = await User.findById(input.senderId).select('username displayName avatar');
    const message = await Message.create({
      conversationId: input.conversationId,
      senderId: input.senderId,
      clientId: input.clientId,
      messageType,
      content,
      mediaUrl: input.mediaUrl,
      mediaMeta: input.mediaMeta,
      replyTo,
      // Sender implicitly has delivered/read their own message.
      deliveredTo: [input.senderId],
      readBy: [input.senderId],
    });

    const preview = previewFor(messageType, content);
    conv.lastMessage = {
      messageId: message._id,
      senderId: message.senderId,
      content: preview,
      messageType,
      createdAt: message.createdAt,
    };
    conv.updatedAt = new Date();
    // New activity un-archives the conversation for everyone.
    conv.archivedBy = [];
    await conv.save();

    const dto = await emitMessageNew(message, publicUser(sender as never));

    // Offline participants get a notification (respecting their preferences).
    const readState = (conv.readState ?? []).find((s) => String(s.userId) === input.senderId);
    if (!readState) conv.readState.push({ userId: new Types.ObjectId(input.senderId), lastReadAt: new Date() });
    else readState.lastReadAt = new Date();

    await Promise.all(
      others.map(async (recipientId) => {
        const online = await presenceService.isOnline(recipientId);
        if (!online) {
          void notificationService.create({
            userId: recipientId,
            type: 'message',
            title: sender?.displayName ?? 'New message',
            body: preview,
            data: { conversationId: input.conversationId, messageId: String(message._id) },
          });
        }
      }),
    );

    return dto;
  },

  async editMessage(messageId: string, userId: string, content: string) {
    if (!Types.ObjectId.isValid(messageId)) throw notFound('Message not found');
    const message = await Message.findById(messageId);
    if (!message) throw notFound('Message not found');
    if (String(message.senderId) !== userId) throw forbidden('You can only edit your own messages');
    if (message.deletedAt) throw badRequest('Message was deleted');
    if (message.messageType !== 'text') throw badRequest('Only text messages can be edited');
    await assertParticipant(String(message.conversationId), userId);

    const cleaned = cleanText(content, 4000);
    if (!cleaned) throw badRequest('Message cannot be empty');
    message.content = cleaned;
    message.editedAt = new Date();
    await message.save();

    const sender = await User.findById(userId).select('username displayName avatar').lean();
    const dto = messageDto(message, sender as never, userId);
    emitToConversation(String(message.conversationId), 'message:edit', dto);
    return dto;
  },

  async deleteMessage(messageId: string, userId: string, scope: 'me' | 'everyone') {
    if (!Types.ObjectId.isValid(messageId)) throw notFound('Message not found');
    const message = await Message.findById(messageId);
    if (!message) throw notFound('Message not found');
    await assertParticipant(String(message.conversationId), userId);

    if (scope === 'me') {
      await Message.updateOne({ _id: messageId }, { $addToSet: { deletedFor: new Types.ObjectId(userId) } });
      emitToUsers([userId], 'message:deleted', {
        messageId,
        conversationId: String(message.conversationId),
        scope: 'me',
      });
      return { deleted: true, scope };
    }

    if (String(message.senderId) !== userId) {
      const conv = await Conversation.findById(message.conversationId).select('admins').lean();
      const isAdmin = (conv?.admins ?? []).some((id) => String(id) === userId);
      if (!isAdmin) throw forbidden('You can only delete your own messages');
    }
    message.deletedAt = new Date();
    message.content = '';
    message.mediaUrl = undefined;
    await message.save();
    emitToConversation(String(message.conversationId), 'message:delete', {
      messageId,
      conversationId: String(message.conversationId),
      scope: 'everyone',
    });
    return { deleted: true, scope };
  },

  async toggleReaction(messageId: string, userId: string, emoji: string) {
    if (!Types.ObjectId.isValid(messageId)) throw notFound('Message not found');
    const message = await Message.findById(messageId);
    if (!message) throw notFound('Message not found');
    await assertParticipant(String(message.conversationId), userId);
    if (message.deletedAt) throw badRequest('Message was deleted');

    const existingIndex = message.reactions.findIndex(
      (r) => String(r.userId) === userId && r.emoji === emoji,
    );
    if (existingIndex >= 0) message.reactions.splice(existingIndex, 1);
    else {
      // one reaction per emoji per user, max 8 distinct emoji
      if (message.reactions.filter((r) => String(r.userId) === userId).length >= 8) {
        throw badRequest('Too many reactions on this message');
      }
      message.reactions.push({ userId: new Types.ObjectId(userId), emoji, createdAt: new Date() });
    }
    await message.save();
    const payload = {
      messageId,
      conversationId: String(message.conversationId),
      reactions: message.reactions.map((r) => ({
        userId: String(r.userId),
        emoji: r.emoji,
        mine: String(r.userId) === userId,
      })),
    };
    emitToConversation(String(message.conversationId), 'message:reaction', payload);
    return payload;
  },

  async markDelivered(conversationId: string, userId: string) {
    await assertParticipant(conversationId, userId);
    const result = await Message.updateMany(
      {
        conversationId,
        senderId: { $ne: userId },
        deliveredTo: { $ne: new Types.ObjectId(userId) },
        deletedAt: null,
      },
      { $addToSet: { deliveredTo: new Types.ObjectId(userId) } },
    );
    if (result.modifiedCount > 0) {
      emitToConversation(conversationId, 'message:delivered', { conversationId, userId });
    }
    return { updated: result.modifiedCount };
  },

  async markRead(conversationId: string, userId: string, upToMessageId?: string) {
    const conv = await assertParticipant(conversationId, userId);
    const now = new Date();
    const result = await Message.updateMany(
      {
        conversationId,
        senderId: { $ne: userId },
        readBy: { $ne: new Types.ObjectId(userId) },
        deletedAt: null,
      },
      { $addToSet: { readBy: new Types.ObjectId(userId), deliveredTo: new Types.ObjectId(userId) } },
    );
    const existing = (conv.readState ?? []).find((s) => String(s.userId) === userId);
    if (existing) {
      existing.lastReadAt = now;
      if (upToMessageId && Types.ObjectId.isValid(upToMessageId)) {
        existing.lastReadMessageId = new Types.ObjectId(upToMessageId);
      }
    } else {
      conv.readState.push({
        userId: new Types.ObjectId(userId),
        lastReadAt: now,
        lastReadMessageId:
          upToMessageId && Types.ObjectId.isValid(upToMessageId)
            ? new Types.ObjectId(upToMessageId)
            : undefined,
      });
    }
    await conv.save();
    emitToConversation(conversationId, 'message:read', {
      conversationId,
      userId,
      readAt: now.toISOString(),
    });
    return { updated: result.modifiedCount, readAt: now.toISOString() };
  },

  async searchMessages(userId: string, query: string, conversationId?: string) {
    const q = query.trim();
    if (q.length < 2) return [];
    const convs = await Conversation.find({ participants: userId }).select('_id').lean();
    const ids = convs.map((c) => c._id);
    const filter: Record<string, unknown> = {
      conversationId: conversationId ? new Types.ObjectId(conversationId) : { $in: ids },
      deletedAt: null,
      deletedFor: { $ne: new Types.ObjectId(userId) },
      $text: { $search: q },
    };
    const rows = await Message.find(filter, { score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' }, createdAt: -1 })
      .limit(30)
      .populate('senderId', 'username displayName avatar')
      .lean();
    return rows.map((r) => messageDto(r as never, r.senderId as never, userId));
  },

  async forwardMessage(messageId: string, userId: string, targetConversationIds: string[]) {
    if (!Types.ObjectId.isValid(messageId)) throw notFound('Message not found');
    const original = await Message.findById(messageId).lean();
    if (!original) throw notFound('Message not found');
    await assertParticipant(String(original.conversationId), userId);
    const targets = Array.from(new Set(targetConversationIds)).slice(0, 5);
    const results = [];
    for (const conversationId of targets) {
      const dto = await this.sendMessage({
        conversationId,
        senderId: userId,
        messageType: original.messageType as MessageType,
        content: original.content,
        mediaUrl: original.mediaUrl,
        mediaMeta: original.mediaMeta as Record<string, unknown> | undefined,
      });
      results.push(dto);
    }
    return { forwarded: results.length, messages: results };
  },

  async setPinned(messageId: string, userId: string, pinned: boolean) {
    if (!Types.ObjectId.isValid(messageId)) throw notFound('Message not found');
    const message = await Message.findById(messageId);
    if (!message) throw notFound('Message not found');
    await assertParticipant(String(message.conversationId), userId);
    message.pinned = pinned;
    await message.save();
    emitToConversation(String(message.conversationId), 'message:pinned', {
      messageId,
      conversationId: String(message.conversationId),
      pinned,
    });
    return { pinned };
  },

  async setConversationFlag(
    conversationId: string,
    userId: string,
    flag: 'mute' | 'archive' | 'pin',
  ) {
    const conv = await assertParticipant(conversationId, userId);
    const field = flag === 'mute' ? 'mutedBy' : flag === 'archive' ? 'archivedBy' : 'pinnedBy';
    const list = conv[field] as Types.ObjectId[];
    const has = list.some((id) => String(id) === userId);
    if (has) conv[field] = list.filter((id) => String(id) !== userId) as never;
    else (conv[field] as Types.ObjectId[]).push(new Types.ObjectId(userId));
    await conv.save();
    return { [flag]: !has };
  },

  /** Removes the conversation from this user's list only. */
  async deleteForMe(conversationId: string, userId: string) {
    await assertParticipant(conversationId, userId);
    await Conversation.updateOne(
      { _id: conversationId },
      { $addToSet: { deletedFor: new Types.ObjectId(userId) } },
    );
    emitToUsers([userId], 'conversation:deleted', { conversationId });
    return { deleted: true };
  },

  async joinConversationRooms(socketId: string, userId: string) {
    const io = getSocketServer();
    if (!io) return 0;
    const convs = await Conversation.find({ participants: userId }).select('_id').lean();
    for (const conv of convs) {
      io.sockets.sockets.get(socketId)?.join(conversationRoom(String(conv._id)));
    }
    return convs.length;
  },

  async participantIdsOf(conversationId: string) {
    return participantIds(conversationId);
  },

  userRoom,
};
