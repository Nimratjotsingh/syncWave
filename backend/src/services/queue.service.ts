import { Types } from 'mongoose';
import { RoomQueueItem } from '../models/RoomQueueItem';
import { WatchRoom } from '../models/WatchRoom';
import { User } from '../models/User';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { queueItemDto, roomDto } from '../utils/serializers';
import { emitToRoom } from '../sockets/emitter';
import {
  canAddMedia,
  canControlPlayback,
  canManageQueue,
  canVote,
  isFriendOf,
  memberRole,
} from './roomAccess';
import { applyReorder, nextPosition, toggleVote } from './queue.logic';
import { resolveMediaInput } from './room.service';
import type { IQueueItem } from '../models/RoomQueueItem';

const ITEM_POPULATE = 'username displayName avatar';

async function loadRoom(roomId: string) {
  if (!Types.ObjectId.isValid(roomId)) throw notFound('Room not found');
  const room = await WatchRoom.findOne({ _id: roomId, endedAt: null });
  if (!room) throw notFound('Room not found');
  return room;
}

async function snapshot(roomId: string, viewerId: string) {
  const items = await RoomQueueItem.find({ roomId, status: { $in: ['queued', 'playing'] } })
    .sort({ position: 1 })
    .limit(200)
    .populate('addedBy', ITEM_POPULATE)
    .lean();
  return items.map((item) => queueItemDto(item as never, viewerId));
}

async function broadcast(roomId: string, event: string, viewerId: string) {
  // One full snapshot per mutation keeps every client consistent (the queue is
  // small and mutations are user-driven, not high frequency).
  const items = await snapshot(roomId, viewerId);
  emitToRoom(roomId, 'queue:update', { roomId, queue: items, event });
  return items;
}

export const queueService = {
  async list(roomId: string, userId: string) {
    return snapshot(roomId, userId);
  },

  async add(
    roomId: string,
    userId: string,
    input: { url?: string; mediaId?: string; title?: string; thumbnail?: string; mediaType?: 'video' | 'audio'; position?: number },
  ) {
    const room = await loadRoom(roomId);
    if (!memberRole(room, userId)) throw forbidden('Join the room first');
    const owner = await User.findById(room.ownerId).select('friends').lean();
    if (!canAddMedia(room, userId, isFriendOf(owner?.friends ?? [], userId))) {
      throw forbidden('You are not allowed to add media to this room');
    }

    const media = await resolveMediaInput(input);
    if (!media) throw badRequest('Could not resolve that media link');

    const existing = await RoomQueueItem.findOne({
      roomId,
      mediaId: media.mediaId,
      status: 'queued',
    });
    if (existing) throw conflict('That media is already in the queue');

    const all = await RoomQueueItem.find({ roomId, status: 'queued' }).select('position').lean();
    const item = await RoomQueueItem.create({
      roomId,
      mediaType: media.mediaType,
      mediaProvider: media.provider,
      mediaId: media.mediaId,
      mediaUrl: media.url,
      title: media.title,
      thumbnail: media.thumbnail,
      duration: media.duration,
      channel: media.channel,
      artist: media.artist,
      addedBy: userId,
      votes: [userId], // your own suggestion starts with your vote
      position: typeof input.position === 'number' ? input.position : nextPosition(all),
      status: 'queued',
    });
    await item.populate('addedBy', ITEM_POPULATE);

    const dto = queueItemDto(item as never, userId);
    emitToRoom(roomId, 'queue:add', { roomId, item: dto, addedBy: userId });

    // An empty room starts the first item automatically, but only for someone
    // allowed to drive playback: otherwise the item waits for the host instead
    // of letting a member bypass `everyoneControls` by adding media.
    if (!room.currentMedia && canControlPlayback(room, userId)) {
      await this.playNext(roomId, userId, { skipEmpty: true });
    }

    const queue = await broadcast(roomId, 'queue:add', userId);
    return { item: dto, queue };
  },

  async remove(roomId: string, userId: string, itemId: string) {
    const room = await loadRoom(roomId);
    if (!Types.ObjectId.isValid(itemId)) throw notFound('Queue item not found');
    const item = await RoomQueueItem.findOne({ _id: itemId, roomId });
    if (!item) throw notFound('Queue item not found');
    if (!canManageQueue(room, userId, String(item.addedBy))) {
      throw forbidden('You can only remove items you added');
    }
    if (item.status === 'playing') throw badRequest('Skip the current item instead');
    await RoomQueueItem.deleteOne({ _id: item._id });
    emitToRoom(roomId, 'queue:remove', { roomId, itemId });
    const queue = await broadcast(roomId, 'queue:remove', userId);
    return { removed: true, queue };
  },

  async vote(roomId: string, userId: string, itemId: string) {
    const room = await loadRoom(roomId);
    if (!canVote(room, userId)) throw forbidden('Voting is disabled in this room');
    const item = await RoomQueueItem.findOne({ _id: itemId, roomId, status: 'queued' });
    if (!item) throw notFound('Queue item not found');

    const votes = (item.votes ?? []).map(String);
    const result = toggleVote(votes, userId);
    item.votes = result.votes.map((id) => new Types.ObjectId(id));
    await item.save();

    emitToRoom(roomId, 'queue:vote', {
      roomId,
      itemId,
      votes: item.votes.length,
      added: result.added,
      userId,
    });
    const queue = await broadcast(roomId, 'queue:vote', userId);
    return { votes: item.votes.length, added: result.added, queue };
  },

  async reorder(roomId: string, userId: string, orderedIds: string[]) {
    const room = await loadRoom(roomId);
    const role = memberRole(room, userId);
    if (!role) throw forbidden('Join the room first');
    if (role === 'member' && room.roomPermissions.hostOnlyQueueManagement) {
      throw forbidden('Only the host can reorder the queue');
    }
    const items = await RoomQueueItem.find({ roomId, status: 'queued' }).select('_id position').lean();
    const ids = items.map((i) => String(i._id));
    const updates = applyReorder(ids, orderedIds);
    await Promise.all(
      updates.map((u) =>
        RoomQueueItem.updateOne({ _id: u.id }, { $set: { position: u.position } }),
      ),
    );
    emitToRoom(roomId, 'queue:reorder', { roomId, orderedIds: updates.map((u) => u.id) });
    const queue = await broadcast(roomId, 'queue:reorder', userId);
    return { queue };
  },

  async clear(roomId: string, userId: string) {
    const room = await loadRoom(roomId);
    const role = memberRole(room, userId);
    if (role !== 'owner' && role !== 'moderator') throw forbidden('Only the host can clear the queue');
    await RoomQueueItem.deleteMany({ roomId, status: 'queued' });
    emitToRoom(roomId, 'queue:clear', { roomId });
    const queue = await broadcast(roomId, 'queue:clear', userId);
    return { queue };
  },

  /**
   * Advances to the highest voted queued item and starts it. Host override is
   * possible by passing `forceItemId`.
   */
  async playNext(
    roomId: string,
    userId: string,
    opts: { forceItemId?: string; skipCurrent?: boolean; skipEmpty?: boolean } = {},
  ) {
    const room = await loadRoom(roomId);
    if (!memberRole(room, userId)) throw forbidden('Join the room first');
    if (!room.roomPermissions.everyoneControls && memberRole(room, userId) === 'member') {
      throw forbidden('Only the host can change the media');
    }

    if (opts.skipCurrent && room.currentMedia) {
      await RoomQueueItem.updateOne(
        { roomId, mediaId: room.currentMedia.mediaId, status: 'playing' },
        { $set: { status: 'skipped' } },
      );
    }

    const candidates = await RoomQueueItem.find({ roomId, status: 'queued' })
      .populate('addedBy', ITEM_POPULATE)
      .lean();
    if (candidates.length === 0) {
      if (opts.skipEmpty) return { media: null, queue: await snapshot(roomId, userId) };
      throw badRequest('The queue is empty');
    }

    const ranked = [...candidates].sort((a, b) => {
      if (b.votes.length !== a.votes.length) return b.votes.length - a.votes.length;
      if (a.position !== b.position) return a.position - b.position;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
    const forced = opts.forceItemId ? ranked.find((i) => String(i._id) === opts.forceItemId) : null;
    if (opts.forceItemId && !forced) throw notFound('Queue item not found');
    const chosen = forced ?? ranked[0];

    await RoomQueueItem.updateMany({ roomId, status: 'playing' }, { $set: { status: 'played' } });
    await RoomQueueItem.updateOne({ _id: chosen._id }, { $set: { status: 'playing' } });

    room.currentMedia = {
      provider: chosen.mediaProvider,
      mediaType: chosen.mediaType,
      mediaId: chosen.mediaId,
      url: chosen.mediaUrl,
      title: chosen.title,
      thumbnail: chosen.thumbnail,
      duration: chosen.duration,
      channel: chosen.channel,
      artist: chosen.artist,
    };
    room.playbackState = 'playing';
    room.playbackPosition = 0;
    room.playbackUpdatedAt = new Date();
    room.playbackRevision += 1;
    room.lastActiveAt = new Date();
    if (!room.thumbnail && chosen.thumbnail) room.thumbnail = chosen.thumbnail;
    await room.save();

    emitToRoom(roomId, 'music:track-change', {
      roomId,
      item: queueItemDto(chosen as never, userId),
      media: room.currentMedia,
    });
    emitToRoom(roomId, 'playback:media-change', {
      roomId,
      media: room.currentMedia,
      playback: {
        state: 'playing',
        position: 0,
        rate: room.playbackRate,
        updatedAt: Date.now(),
        revision: room.playbackRevision,
      },
      changedBy: userId,
    });
    emitToRoom(roomId, 'queue:next', { roomId, itemId: String(chosen._id), media: room.currentMedia });

    const queue = await broadcast(roomId, 'queue:next', userId);
    return { media: room.currentMedia, item: queueItemDto(chosen as never, userId), queue };
  },

  async setPlaybackState(roomId: string, userId: string, state: 'playing' | 'paused') {
    const room = await loadRoom(roomId);
    if (!room.currentMedia) throw badRequest('No media is playing');
    if (!memberRole(room, userId)) throw forbidden('Join the room first');
    if (!room.roomPermissions.everyoneControls && memberRole(room, userId) === 'member') {
      throw forbidden('Only the host can control playback');
    }
    // Position is derived from the clock; pausing rebases it so nothing is lost.
    const elapsed =
      room.playbackState === 'playing'
        ? ((Date.now() - new Date(room.playbackUpdatedAt).getTime()) / 1000) * room.playbackRate
        : 0;
    room.playbackPosition = Math.max(0, room.playbackPosition + elapsed);
    room.playbackState = state;
    room.playbackUpdatedAt = new Date();
    room.playbackRevision += 1;
    await room.save();

    emitToRoom(roomId, state === 'playing' ? 'music:play' : 'music:pause', {
      roomId,
      playback: {
        state,
        position: room.playbackPosition,
        rate: room.playbackRate,
        updatedAt: Date.now(),
        revision: room.playbackRevision,
      },
    });
    emitToRoom(roomId, 'playback:sync', {
      state,
      position: room.playbackPosition,
      rate: room.playbackRate,
      updatedAt: Date.now(),
      media: room.currentMedia,
      source: room.currentMedia.provider,
      revision: room.playbackRevision,
    });
    return { state, position: room.playbackPosition, room: roomDto(room, { viewerId: userId }) };
  },

  async queueItem(roomId: string, itemId: string): Promise<IQueueItem | null> {
    return RoomQueueItem.findOne({ _id: itemId, roomId });
  },
};
