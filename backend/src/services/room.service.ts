import { Types } from 'mongoose';
import { WatchRoom, type IWatchRoom, type RoomCategory, type RoomPrivacy } from '../models/WatchRoom';
import { RoomMessage } from '../models/RoomMessage';
import { RoomReport, type IRoomReport } from '../models/RoomReport';
import { RoomQueueItem } from '../models/RoomQueueItem';
import { User } from '../models/User';
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
} from '../utils/errors';
import { cleanSingleLine, cleanText } from '../utils/sanitize';
import { randomRoomCode } from '../utils/crypto';
import { roomDto, messageDto, queueItemDto } from '../utils/serializers';
import { decodeCursor, encodeCursor, parseLimit } from '../utils/pagination';
import { emitToRoom, emitToUser } from '../sockets/emitter';
import { notificationService } from './notification.service';
import { presenceService } from './presence.service';
import {
  canControlPlayback,
  canJoinRoom,
  canModerate,
  isBanned,
  isFriendOf,
  memberRole,
} from './roomAccess';
import {
  applyCommand,
  currentPosition,
  snapshotOf,
  tickSnapshot,
  type PlaybackCommand,
} from './playback';
import { classifyExternalUrl, fetchYouTubeOEmbed, parseYouTubeId, buildYouTubeItem } from './media/youtube';
import { catalogVideo } from './media/providers';
import type { MediaItem } from '../types';

const MEMBER_POPULATE = 'username displayName avatar isOnline';

async function populateRoom(room: IWatchRoom) {
  await room.populate('members.userId', MEMBER_POPULATE);
  return room;
}

/** Posts a persisted system line ("X joined") into the room chat. */
async function postSystemMessage(roomId: string, actorId: string, content: string) {
  try {
    const message = await RoomMessage.create({
      roomId,
      senderId: actorId,
      messageType: 'system',
      content,
    });
    const sender = await User.findById(actorId).select('username displayName avatar').lean();
    emitToRoom(
      roomId,
      'room:message',
      messageDto(
        {
          ...message.toObject(),
          conversationId: roomId,
          reactions: [],
          deliveredTo: [],
          readBy: [],
          deletedFor: [],
          pinned: false,
        } as never,
        sender as never,
        actorId,
      ),
    );
  } catch {
    // Presence notices are best-effort and must never fail a join/leave.
  }
}

async function generateRoomCode(): Promise<string> {
  for (let i = 0; i < 12; i += 1) {
    const code = randomRoomCode(6);
    if (!(await WatchRoom.exists({ roomCode: code }))) return code;
  }
  throw conflict('Could not allocate a room code, try again');
}

function roomQueryFor(viewerId: string) {
  return {
    endedAt: null,
    $or: [{ privacy: 'public' }, { 'members.userId': new Types.ObjectId(viewerId) }],
  };
}

export interface RoomCreateInput {
  name: string;
  description?: string;
  category?: RoomCategory;
  language?: string;
  privacy?: RoomPrivacy;
  maximumParticipants?: number;
  thumbnail?: string;
  media?: { url?: string; mediaId?: string; title?: string; thumbnail?: string; mediaType?: 'video' | 'audio' };
}

export const roomService = {
  async create(ownerId: string, input: RoomCreateInput) {
    const roomCode = await generateRoomCode();
    let currentMedia = null;
    if (input.media?.url || input.media?.mediaId) {
      const resolved = await resolveMediaInput(input.media);
      if (resolved) {
        currentMedia = {
          provider: resolved.provider,
          mediaType: resolved.mediaType,
          mediaId: resolved.mediaId,
          url: resolved.url,
          title: resolved.title,
          thumbnail: resolved.thumbnail,
          duration: resolved.duration,
          channel: resolved.channel,
          artist: resolved.artist,
        };
      }
    }
    const room = await WatchRoom.create({
      name: cleanSingleLine(input.name, 80),
      description: input.description ? cleanText(input.description, 500) : '',
      category: input.category ?? 'other',
      language: input.language ?? 'en',
      thumbnail: input.thumbnail ?? currentMedia?.thumbnail,
      ownerId: ownerId,
      members: [{ userId: ownerId, role: 'owner', joinedAt: new Date(), muted: false }],
      moderators: [],
      roomCode,
      privacy: input.privacy ?? 'private',
      currentMedia,
      playbackState: 'paused',
      playbackPosition: 0,
      playbackUpdatedAt: new Date(),
      maximumParticipants: Math.min(Math.max(input.maximumParticipants ?? 50, 2), 500),
      lastActiveAt: new Date(),
    });
    await populateRoom(room);
    return roomDto(room, { viewerId: ownerId });
  },

  async get(roomId: string, viewerId: string) {
    if (!Types.ObjectId.isValid(roomId)) throw notFound('Room not found');
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    const role = memberRole(room, viewerId);
    if (!role && room.privacy !== 'public') {
      const invited = (room.invitedUserIds ?? []).some((id) => String(id) === viewerId);
      if (!invited) throw forbidden('You do not have access to this room');
    }
    await populateRoom(room);
    return {
      ...roomDto(room, { viewerId, includeCode: Boolean(role) }),
      viewerRole: role,
      queue: await this.listQueue(roomId, viewerId),
    };
  },

  /**
   * Discovery listing. Scans only active public rooms with a covering index and
   * paginates by lastActiveAt (stable while rooms stay active).
   */
  async discover(
    viewerId: string,
    opts: {
      q?: string;
      category?: RoomCategory;
      mediaType?: 'video' | 'audio';
      language?: string;
      sort?: 'trending' | 'recent' | 'active';
      minParticipants?: number;
      cursor?: string;
      limit?: number;
    },
  ) {
    const limit = parseLimit(opts.limit, 20, 50);
    const filter: Record<string, unknown> = { privacy: 'public', endedAt: null, isLocked: false };
    if (opts.category) filter.category = opts.category;
    if (opts.language) filter.language = opts.language;
    if (opts.mediaType) filter['currentMedia.mediaType'] = opts.mediaType;
    if (opts.minParticipants) filter['members.10'] = { $exists: true }; // ≥11 members
    if (opts.q) {
      const safe = opts.q.trim().slice(0, 60);
      filter.$or = [
        { name: { $regex: safe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
        { description: { $regex: safe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      ];
    }
    const cursor = decodeCursor(opts.cursor);
    if (cursor && opts.sort !== 'trending') filter.lastActiveAt = { $lt: new Date(cursor.createdAt) };

    // Trending is ranked by audience in the aggregation; recency uses the index.
    if (opts.sort === 'trending') {
      const rows = await WatchRoom.aggregate([
        { $match: filter },
        { $addFields: { audience: { $size: '$members' } } },
        { $sort: { audience: -1, lastActiveAt: -1 } },
        { $skip: cursor ? Number(cursor.id) || 0 : 0 },
        { $limit: limit + 1 },
      ]);
      const page = rows.slice(0, limit);
      const populated = await this.populateMany(page);
      return {
        items: populated.map((r) => roomDto(r as never, { viewerId, includeCode: false })),
        nextCursor:
          rows.length > limit ? encodeCursor(new Date(page[page.length - 1].lastActiveAt), String(page.length)) : null,
      };
    }

    const rows = await WatchRoom.find(filter)
      .sort({ lastActiveAt: -1 })
      .limit(limit + 1)
      .populate('members.userId', MEMBER_POPULATE)
      .lean();
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map((r) => roomDto(r as never, { viewerId, includeCode: false })),
      nextCursor:
        hasMore && last ? encodeCursor(new Date(last.lastActiveAt), String(last._id)) : null,
    };
  },

  async populateMany(rows: Record<string, any>[]) {
    const ids = rows.flatMap((r) => (r.members ?? []).map((m: { userId: unknown }) => m.userId));
    const users = await User.find({ _id: { $in: ids } })
      .select(MEMBER_POPULATE)
      .lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    return rows.map((r) => ({
      ...r,
      members: (r.members ?? []).map((m: { userId: unknown }) => ({
        ...m,
        userId: byId.get(String(m.userId)) ?? m.userId,
      })),
    }));
  },

  async myRooms(userId: string) {
    const rooms = await WatchRoom.find({ 'members.userId': userId, endedAt: null })
      .sort({ lastActiveAt: -1 })
      .limit(50)
      .populate('members.userId', MEMBER_POPULATE)
      .lean();
    return rooms.map((r) => ({ ...roomDto(r as never, { viewerId: userId }), viewerRole: memberRole(r as never, userId) }));
  },

  async roomOfFriends(userId: string) {
    const user = await User.findById(userId).select('friends').lean();
    const friends = (user?.friends ?? []).map(String);
    if (friends.length === 0) return { items: [] };
    const rows = await WatchRoom.find({
      'members.userId': { $in: friends },
      endedAt: null,
      privacy: { $in: ['public', 'friends'] },
    })
      .sort({ lastActiveAt: -1 })
      .limit(20)
      .populate('members.userId', MEMBER_POPULATE)
      .lean();

    const seen = new Map<string, ReturnType<typeof roomDto> & { friendsInside: unknown[] }>();
    for (const row of rows) {
      const room = row as never as IWatchRoom;
      const friendMembers = (row.members ?? [])
        .map((m: { userId: unknown }) => m.userId as Record<string, any>)
        .filter((u: Record<string, any>) => u?._id && friends.includes(String(u._id)))
        .map((u: Record<string, any>) => ({
          id: String(u._id),
          username: u.username,
          displayName: u.displayName,
          avatar: u.avatar,
        }));
      if (friendMembers.length === 0) continue;
      const id = String(row._id);
      if (!seen.has(id)) {
        seen.set(id, { ...roomDto(room, { viewerId: userId, includeCode: false }), friendsInside: friendMembers });
      }
    }
    return { items: [...seen.values()] };
  },

  async joinByCode(userId: string, code: string) {
    const room = await WatchRoom.findOne({ roomCode: code.trim().toUpperCase(), endedAt: null });
    if (!room) throw notFound('No room with that code');
    return this.join(String(room._id), userId);
  },

  async join(roomId: string, userId: string) {
    if (!Types.ObjectId.isValid(roomId)) throw notFound('Room not found');
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (isBanned(room, userId)) throw forbidden('You are banned from this room');

    const existing = room.members.find((m) => String(m.userId) === userId);
    if (existing) {
      // Re-joining an existing membership just refreshes presence/activity.
      room.lastActiveAt = new Date();
      await room.save();
      await populateRoom(room);
      return { room: roomDto(room, { viewerId: userId }), joined: false };
    }

    const owner = await User.findById(room.ownerId).select('friends settings').lean();
    const invited = (room.invitedUserIds ?? []).some((id) => String(id) === userId);
    const check = canJoinRoom(room, userId, {
      isFriendOfHost: isFriendOf(owner?.friends ?? [], userId),
      invited,
    });
    if (!check.allowed) throw forbidden(check.reason ?? 'Cannot join this room');

    room.members.push({ userId: new Types.ObjectId(userId), role: 'member', joinedAt: new Date(), muted: false });
    room.invitedUserIds = room.invitedUserIds.filter((id) => String(id) !== userId);
    room.lastActiveAt = new Date();
    await room.save();
    await populateRoom(room);

    const user = await User.findById(userId).select('username displayName avatar isOnline').lean();
    emitToRoom(roomId, 'room:member-joined', {
      roomId,
      member: {
        userId,
        role: 'member',
        joinedAt: new Date().toISOString(),
        muted: false,
        username: user?.username ?? null,
        displayName: user?.displayName ?? null,
        avatar: user?.avatar ?? null,
        isOnline: true,
      },
      participantCount: room.members.length,
    });

    emitToRoom(roomId, 'room:updated', {
      roomId,
      participantCount: room.members.length,
      lastActiveAt: room.lastActiveAt.toISOString(),
    });

    await postSystemMessage(
      roomId,
      userId,
      `${user?.displayName ?? user?.username ?? 'Someone'} joined the room`,
    );

    return {
      room: {
        ...roomDto(room, { viewerId: userId }),
        viewerRole: 'member' as const,
        queue: await this.listQueue(roomId, userId),
        playback: await this.playbackSnapshot(roomId),
      },
      joined: true,
    };
  },

  async leave(roomId: string, userId: string) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    const member = room.members.find((m) => String(m.userId) === userId);
    if (!member) return { joined: false };
    if (member.role === 'owner') throw badRequest('Transfer ownership or end the room instead');

    const user = await User.findById(userId).select('username displayName').lean();
    room.members = room.members.filter((m) => String(m.userId) !== userId);
    room.moderators = room.moderators.filter((id) => String(id) !== userId);
    room.lastActiveAt = new Date();
    await room.save();
    emitToRoom(roomId, 'room:member-left', { roomId, userId, participantCount: room.members.length });
    await postSystemMessage(
      roomId,
      userId,
      `${user?.displayName ?? user?.username ?? 'Someone'} left the room`,
    );
    return { joined: false };
  },

  async update(
    roomId: string,
    userId: string,
    patch: Partial<{
      name: string;
      description: string;
      category: RoomCategory;
      language: string;
      thumbnail: string;
      privacy: RoomPrivacy;
      isLocked: boolean;
      maximumParticipants: number;
      roomPermissions: Record<string, unknown>;
    }>,
  ) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (!canModerate(room, userId)) throw forbidden('Only the host or moderators can change room settings');

    if (patch.name !== undefined) room.name = cleanSingleLine(patch.name, 80);
    if (patch.description !== undefined) room.description = cleanText(patch.description, 500);
    if (patch.category !== undefined) room.category = patch.category;
    if (patch.language !== undefined) room.language = patch.language.slice(0, 12);
    if (patch.thumbnail !== undefined) room.thumbnail = patch.thumbnail;
    if (patch.privacy !== undefined) {
      if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can change privacy');
      room.privacy = patch.privacy;
    }
    if (patch.isLocked !== undefined) {
      if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can lock the room');
      room.isLocked = patch.isLocked;
    }
    if (patch.maximumParticipants !== undefined) {
      room.maximumParticipants = Math.min(Math.max(patch.maximumParticipants, 2), 500);
    }
    if (patch.roomPermissions) {
      const p = patch.roomPermissions as Record<string, unknown>;
      if (typeof p.everyoneControls === 'boolean') room.roomPermissions.everyoneControls = p.everyoneControls;
      if (typeof p.everyoneCanVote === 'boolean') room.roomPermissions.everyoneCanVote = p.everyoneCanVote;
      if (typeof p.hostOnlyQueueManagement === 'boolean') {
        room.roomPermissions.hostOnlyQueueManagement = p.hostOnlyQueueManagement;
      }
      if (['everyone', 'friends', 'moderators', 'host'].includes(String(p.addPermission))) {
        room.roomPermissions.addPermission = p.addPermission as typeof room.roomPermissions.addPermission;
      }
    }
    room.lastActiveAt = new Date();
    await room.save();
    await populateRoom(room);
    const dto = roomDto(room, { viewerId: userId });
    emitToRoom(roomId, 'room:updated', { roomId, room: dto });
    return dto;
  },

  async end(roomId: string, userId: string) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can end the room');
    room.endedAt = new Date();
    room.playbackState = 'paused';
    room.playbackUpdatedAt = new Date();
    await room.save();
    emitToRoom(roomId, 'room:ended', { roomId });
    return { ended: true };
  },

  /**
   * Ends a room once nobody is connected to it any more. Unlike `end` there is
   * no owner check — nobody is left to ask — so the caller passes the live
   * socket count, which is re-checked here to let a racing reconnect win.
   */
  async endIfEmpty(roomId: string, connectedSockets: number) {
    if (connectedSockets > 0) return { ended: false };
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null }).select('_id');
    if (!room) return { ended: false };
    const result = await WatchRoom.updateOne(
      { _id: room._id, endedAt: null },
      { $set: { endedAt: new Date(), playbackState: 'paused', playbackUpdatedAt: new Date() } },
    );
    if (!result.modifiedCount) return { ended: false };
    emitToRoom(roomId, 'room:ended', { roomId, reason: 'empty' });
    return { ended: true };
  },

  async transferOwnership(roomId: string, userId: string, targetUserId: string) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can transfer ownership');
    const target = room.members.find((m) => String(m.userId) === targetUserId);
    if (!target) throw badRequest('Target must be in the room');

    room.ownerId = new Types.ObjectId(targetUserId);
    target.role = 'owner';
    const me = room.members.find((m) => String(m.userId) === userId);
    if (me) {
      me.role = 'member';
      room.moderators = room.moderators.filter((id) => String(id) !== userId);
      room.moderators.push(new Types.ObjectId(userId));
    }
    await room.save();
    emitToRoom(roomId, 'room:updated', { roomId, ownerId: targetUserId });
    return { ownerId: targetUserId };
  },

  async kick(roomId: string, userId: string, targetUserId: string, ban = false) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (!canModerate(room, userId)) throw forbidden('Not allowed');
    if (targetUserId === userId) throw badRequest('Use leave instead');
    if (memberRole(room, targetUserId) === 'owner') throw forbidden('Cannot remove the host');

    room.members = room.members.filter((m) => String(m.userId) !== targetUserId);
    room.moderators = room.moderators.filter((id) => String(id) !== targetUserId);
    if (ban) {
      if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can ban');
      if (!room.bannedUserIds.some((id) => String(id) === targetUserId)) {
        room.bannedUserIds.push(new Types.ObjectId(targetUserId));
      }
    }
    await room.save();
    const target = await User.findById(targetUserId).select('username displayName').lean();
    emitToUser(targetUserId, 'room:removed', { roomId, banned: ban });
    emitToRoom(roomId, 'room:member-left', { roomId, userId: targetUserId });
    await postSystemMessage(
      roomId,
      userId,
      `${target?.displayName ?? target?.username ?? 'Someone'} was removed from the room`,
    );
    return { removed: true, banned: ban };
  },

  async unban(roomId: string, userId: string, targetUserId: string) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can unban');
    room.bannedUserIds = room.bannedUserIds.filter((id) => String(id) !== targetUserId);
    await room.save();
    return { banned: false };
  },

  async setModerator(roomId: string, userId: string, targetUserId: string, makeModerator: boolean) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (memberRole(room, userId) !== 'owner') throw forbidden('Only the host can manage moderators');
    const member = room.members.find((m) => String(m.userId) === targetUserId);
    if (!member || member.role === 'owner') throw badRequest('Invalid member');

    member.role = makeModerator ? 'moderator' : 'member';
    room.moderators = room.moderators.filter((id) => String(id) !== targetUserId);
    if (makeModerator) room.moderators.push(new Types.ObjectId(targetUserId));
    await room.save();
    emitToRoom(roomId, 'room:updated', { roomId, moderators: room.moderators.map(String) });
    return { role: member.role };
  },

  async invite(roomId: string, inviterId: string, userIds: string[]) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (!memberRole(room, inviterId)) throw forbidden('Join the room before inviting others');
    const targets = Array.from(new Set(userIds)).filter(
      (id) => Types.ObjectId.isValid(id) && id !== inviterId,
    );
    const inviter = await User.findById(inviterId).select('username displayName friends').lean();
    let invited = 0;

    for (const targetId of targets) {
      const target = await User.findById(targetId).select('settings blockedUsers friends').lean();
      if (!target) continue;
      if ((target.blockedUsers ?? []).some((id) => String(id) === inviterId)) continue;
      const pref = target.settings?.privacy?.allowRoomInvitesFrom ?? 'friends';
      const inviterIsFriend = (target.friends ?? []).some((id) => String(id) === inviterId);
      if (pref === 'nobody') continue;
      if (pref === 'friends' && !inviterIsFriend) continue;

      await WatchRoom.updateOne({ _id: roomId }, { $addToSet: { invitedUserIds: targetId } });
      await notificationService.create({
        userId: targetId,
        type: 'room_invite',
        title: 'Room invitation',
        body: `${inviter?.displayName ?? 'A friend'} invited you to “${room.name}”`,
        data: { roomId, roomCode: room.roomCode },
      });
      emitToUser(targetId, 'room:invite', {
        roomId,
        roomName: room.name,
        roomCode: room.roomCode,
        from: { id: inviterId, displayName: inviter?.displayName, username: inviter?.username },
        invitedAt: new Date().toISOString(),
      });
      invited += 1;
    }
    return { invited };
  },

  async listRoomMessages(roomId: string, userId: string, opts: { cursor?: string; limit?: number }) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null }).select('members ownerId');
    if (!room) throw notFound('Room not found');
    if (!memberRole(room as never, userId)) throw forbidden('Join the room to read its chat');
    const limit = parseLimit(opts.limit, 40, 100);
    const cursor = decodeCursor(opts.cursor);
    const query: Record<string, unknown> = { roomId };
    if (cursor) {
      query.$or = [
        { createdAt: { $lt: new Date(cursor.createdAt) } },
        { createdAt: new Date(cursor.createdAt), _id: { $lt: cursor.id } },
      ];
    }
    const rows = await RoomMessage.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('senderId', 'username displayName avatar')
      .lean();
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page
        .slice()
        .reverse()
        .map((r) =>
          messageDto(
            {
              ...r,
              conversationId: r.roomId,
              reactions: [],
              deliveredTo: [],
              readBy: [],
              deletedFor: [],
              pinned: false,
            } as never,
            r.senderId as never,
            userId,
          ),
        ),
      nextCursor: hasMore && last ? encodeCursor(new Date(last.createdAt), String(last._id)) : null,
    };
  },

  async sendRoomMessage(
    roomId: string,
    senderId: string,
    input: { content?: string; messageType?: 'text' | 'image' | 'audio' | 'video' | 'file'; mediaUrl?: string; clientId?: string },
  ) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (!memberRole(room, senderId)) throw forbidden('Join the room to chat');
    const content = cleanText(input.content ?? '', 2000);
    if (!content && !input.mediaUrl) throw badRequest('Message cannot be empty');

    let message;
    try {
      message = await RoomMessage.create({
        roomId,
        senderId,
        clientId: input.clientId,
        messageType: input.messageType ?? 'text',
        content,
        mediaUrl: input.mediaUrl,
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        // Duplicate clientId: return the stored message (at-least-once delivery).
        message = await RoomMessage.findOne({ roomId, senderId, clientId: input.clientId });
        if (!message) throw err;
      } else throw err;
    }

    const sender = await User.findById(senderId).select('username displayName avatar').lean();
    const dto = messageDto(
      {
        ...message.toObject(),
        conversationId: roomId,
        reactions: [],
        deliveredTo: [],
        readBy: [],
        deletedFor: [],
        pinned: false,
      } as never,
      sender as never,
      senderId,
    );
    emitToRoom(roomId, 'room:message', dto);
    room.lastActiveAt = new Date();
    await WatchRoom.updateOne({ _id: roomId }, { $set: { lastActiveAt: room.lastActiveAt } });
    return dto;
  },

  async listQueue(roomId: string, viewerId: string) {
    const items = await RoomQueueItem.find({ roomId, status: { $in: ['queued', 'playing'] } })
      .sort({ position: 1 })
      .limit(200)
      .populate('addedBy', 'username displayName avatar')
      .lean();
    return items.map((item) => queueItemDto(item as never, viewerId));
  },

  async playbackSnapshot(roomId: string) {
    const room = await WatchRoom.findById(roomId).select(
      'playbackState playbackPosition playbackUpdatedAt playbackRate playbackRevision currentMedia',
    );
    if (!room) throw notFound('Room not found');
    return snapshotOf(room, Date.now(), room.currentMedia?.duration);
  },

  /** Server-authoritative playback command. Only authorised members may apply. */
  async applyPlaybackCommand(
    roomId: string,
    userId: string,
    command: PlaybackCommand & { clientAt?: number; revision?: number },
  ) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (!memberRole(room, userId)) throw forbidden('Join the room first');
    if (!canControlPlayback(room, userId)) throw forbidden('Only the host can control playback');

    // Reject stale commands (e.g. from a lagging client after a newer seek).
    if (
      typeof command.revision === 'number' &&
      command.revision < room.playbackRevision &&
      command.type !== 'seek'
    ) {
      return { ...(await this.playbackSnapshot(roomId)), ignored: true };
    }

    const result = applyCommand(
      {
        playbackState: room.playbackState,
        playbackPosition: room.playbackPosition,
        playbackUpdatedAt: room.playbackUpdatedAt,
        playbackRate: room.playbackRate,
        playbackRevision: room.playbackRevision,
        currentMedia: room.currentMedia,
      },
      command,
    );
    if (!result.changed) {
      return { ...(await this.playbackSnapshot(roomId)), unchanged: true };
    }

    room.playbackState = result.state;
    room.playbackPosition = result.position;
    room.playbackRate = result.rate;
    room.playbackUpdatedAt = new Date();
    room.playbackRevision = result.revision + 1;
    room.lastActiveAt = new Date();
    await room.save();

    const snapshot = snapshotOf(room, Date.now(), room.currentMedia?.duration);
    emitToRoom(roomId, 'playback:sync', snapshot);
    emitToRoom(roomId, 'playback:state-update', snapshot);
    return snapshot;
  },

  /** Switch the room's media (host/mod). Resets playback to the start, paused. */
  async changeMedia(roomId: string, userId: string, mediaInput: { url?: string; mediaId?: string }) {
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
    if (!room) throw notFound('Room not found');
    if (!canControlPlayback(room, userId)) throw forbidden('Only the host can change media');
    const media = await resolveMediaInput(mediaInput);
    if (!media) throw badRequest('Could not resolve that media link');

    room.currentMedia = {
      provider: media.provider,
      mediaType: media.mediaType,
      mediaId: media.mediaId,
      url: media.url,
      title: media.title,
      thumbnail: media.thumbnail,
      duration: media.duration,
      channel: media.channel,
      artist: media.artist,
    };
    room.playbackState = 'paused';
    room.playbackPosition = 0;
    room.playbackUpdatedAt = new Date();
    room.playbackRevision += 1;
    if (!room.thumbnail) room.thumbnail = media.thumbnail;
    room.lastActiveAt = new Date();
    await room.save();

    const payload = {
      roomId,
      media: room.currentMedia,
      playback: snapshotOf(room, Date.now(), room.currentMedia.duration),
      changedBy: userId,
    };
    emitToRoom(roomId, 'playback:media-change', payload);
    emitToRoom(roomId, 'playback:sync', payload.playback);
    return payload;
  },

  /** Reconciliation tick sent by the server while a room is playing. */
  async reconcile(roomId: string) {
    const room = await WatchRoom.findById(roomId).select(
      'playbackState playbackPosition playbackUpdatedAt playbackRate playbackRevision currentMedia endedAt',
    );
    if (!room || room.endedAt || room.playbackState !== 'playing') return null;
    return tickSnapshot(room, Date.now());
  },

  async report(
    roomId: string,
    reportedBy: string,
    input: { targetUserId?: string; reason: IRoomReport['reason']; description?: string },
  ) {
    if (!Types.ObjectId.isValid(roomId)) throw notFound('Room not found');
    const room = await WatchRoom.exists({ _id: roomId });
    if (!room) throw notFound('Room not found');
    try {
      const report = await RoomReport.create({
        roomId,
        reportedBy,
        targetUserId: input.targetUserId,
        reason: input.reason,
        description: cleanText(input.description ?? '', 1000),
      });
      return { id: String(report._id), status: report.status };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw conflict('You already reported this room; our team is reviewing it');
      }
      throw err;
    }
  },

  async touch(roomId: string) {
    await WatchRoom.updateOne({ _id: roomId }, { $set: { lastActiveAt: new Date() } });
  },

  currentPosition,
};

/** Resolves a pasted URL / video id into catalog media, with metadata enrichment. */
export async function resolveMediaInput(input: {
  url?: string;
  mediaId?: string;
  title?: string;
  thumbnail?: string;
  mediaType?: 'video' | 'audio';
}): Promise<MediaItem | null> {
  const raw = input.url ?? input.mediaId ?? '';
  if (!raw) return null;
  const ytId = parseYouTubeId(raw) ?? (input.mediaId && parseYouTubeId(input.mediaId));
  if (ytId) {
    const fromCatalog = await catalogVideo(ytId).catch(() => null);
    if (fromCatalog) return { ...fromCatalog, mediaType: input.mediaType ?? fromCatalog.mediaType };
    const oembed = await fetchYouTubeOEmbed(ytId);
    if (oembed) {
      return {
        ...oembed,
        title: input.title ?? oembed.title,
        thumbnail: input.thumbnail ?? oembed.thumbnail,
        mediaType: input.mediaType ?? oembed.mediaType,
      };
    }
    return buildYouTubeItem({ id: ytId, title: input.title, thumbnail: input.thumbnail, mediaType: input.mediaType });
  }
  const external = classifyExternalUrl(raw);
  if (!external) return null;
  return { ...external, title: input.title ?? external.title };
}

export { presenceService };
