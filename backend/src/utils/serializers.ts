import type { Types } from 'mongoose';
import type { IUser } from '../models/User';
import type { IWatchRoom } from '../models/WatchRoom';
import type { IQueueItem } from '../models/RoomQueueItem';
import type { IMessage } from '../models/Message';
import type { IConversation } from '../models/Conversation';
import type { MediaItem } from '../types';

const str = (v: unknown): string => (v == null ? '' : String(v));

/** Id of a reference that may have been `.populate()`d into a full document. */
const refId = (v: unknown): string => {
  if (v && typeof v === 'object' && '_id' in (v as Record<string, unknown>)) {
    return str((v as { _id?: unknown })._id);
  }
  return str(v);
};

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatar?: string;
  bio: string;
  isOnline: boolean;
  lastSeen?: string;
  createdAt?: string;
  relation?: 'self' | 'friend' | 'request_sent' | 'request_received' | 'none' | 'blocked';
}

export interface PublicUserInput {
  _id: unknown;
  username?: string;
  displayName?: string;
  avatar?: string;
  bio?: string;
  isOnline?: boolean;
  lastSeen?: Date | string;
  createdAt?: Date | string;
  deletedAt?: Date | null;
  settings?: {
    privacy?: {
      showOnlineStatus?: boolean;
      showLastSeen?: boolean;
      shareWatchHistory?: boolean;
      allowRoomInvitesFrom?: 'everyone' | 'friends' | 'nobody';
      discoverableByUsername?: boolean;
    };
  };
}

export function publicUser(
  user: PublicUserInput,
  opts: { includeLastSeen?: boolean; relation?: PublicUser['relation'] } = {},
): PublicUser {
  const privacy = user.settings?.privacy;
  const showOnline = privacy ? privacy.showOnlineStatus : true;
  const showLastSeen = (privacy ? privacy.showLastSeen : true) && opts.includeLastSeen !== false;
  return {
    id: str(user._id),
    username: user.username ?? '',
    displayName: user.displayName ?? user.username ?? '',
    avatar: user.avatar,
    bio: user.bio ?? '',
    isOnline: showOnline ? Boolean(user.isOnline) : false,
    lastSeen: showLastSeen && user.lastSeen ? new Date(user.lastSeen).toISOString() : undefined,
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : undefined,
    relation: opts.relation,
  };
}

export function mediaDto(m: MediaItem | null | undefined) {
  if (!m) return null;
  return {
    provider: m.provider,
    mediaType: m.mediaType,
    mediaId: m.mediaId,
    url: m.url,
    title: m.title,
    thumbnail: m.thumbnail,
    duration: m.duration,
    channel: m.channel,
    artist: m.artist,
    description: m.description,
    embeddable: m.embeddable,
  };
}

export function roomMemberDto(m: IWatchRoom['members'][number]) {
  const populated = m.userId as unknown as Partial<IUser> & { _id?: unknown };
  return {
    userId: str(populated?._id ?? m.userId),
    role: m.role,
    joinedAt: new Date(m.joinedAt).toISOString(),
    muted: Boolean(m.muted),
    username: populated?.username ?? null,
    displayName: populated?.displayName ?? null,
    avatar: populated?.avatar ?? null,
    isOnline: Boolean(populated?.isOnline),
  };
}

export function roomDto(room: IWatchRoom, opts: { includeCode?: boolean; viewerId?: string } = {}) {
  const members = (room.members ?? []).map(roomMemberDto);
  const viewerId = opts.viewerId;
  return {
    id: str(room._id),
    name: room.name,
    description: room.description,
    category: room.category,
    language: room.language,
    thumbnail: room.thumbnail,
    ownerId: str(room.ownerId),
    members,
    participantCount: members.length,
    moderators: (room.moderators ?? []).map(str),
    roomCode: opts.includeCode === false ? undefined : room.roomCode,
    privacy: room.privacy,
    isLocked: room.isLocked,
    isPrivate: room.isPrivate,
    currentMedia: room.currentMedia
      ? {
          provider: room.currentMedia.provider,
          mediaType: room.currentMedia.mediaType,
          mediaId: room.currentMedia.mediaId,
          url: room.currentMedia.url,
          title: room.currentMedia.title,
          thumbnail: room.currentMedia.thumbnail,
          duration: room.currentMedia.duration,
          channel: room.currentMedia.channel,
          artist: room.currentMedia.artist,
        }
      : null,
    playback: {
      state: room.playbackState,
      position: room.playbackPosition,
      rate: room.playbackRate,
      updatedAt: new Date(room.playbackUpdatedAt).getTime(),
      revision: room.playbackRevision,
    },
    roomPermissions: room.roomPermissions,
    maximumParticipants: room.maximumParticipants,
    lastActiveAt: new Date(room.lastActiveAt).toISOString(),
    endedAt: room.endedAt ? new Date(room.endedAt).toISOString() : null,
    createdAt: new Date(room.createdAt).toISOString(),
    isMine: viewerId ? str(room.ownerId) === viewerId : undefined,
  };
}

export function queueItemDto(item: IQueueItem, viewerId?: string) {
  const addedBy = item.addedBy as unknown as Partial<IUser> & { _id?: unknown };
  return {
    id: str(item._id),
    roomId: str(item.roomId),
    mediaType: item.mediaType,
    mediaProvider: item.mediaProvider,
    mediaId: item.mediaId,
    mediaUrl: item.mediaUrl,
    title: item.title,
    thumbnail: item.thumbnail,
    duration: item.duration,
    channel: item.channel,
    artist: item.artist,
    addedBy: str(addedBy?._id ?? item.addedBy),
    addedByUser: addedBy?.username
      ? { id: str(addedBy._id), username: addedBy.username, displayName: addedBy.displayName, avatar: addedBy.avatar }
      : null,
    votes: (item.votes ?? []).length,
    votedByMe: viewerId ? (item.votes ?? []).some((v) => str(v) === viewerId) : false,
    position: item.position,
    status: item.status,
    createdAt: new Date(item.createdAt).toISOString(),
  };
}

export function messageDto(
  message: IMessage,
  sender?: Partial<IUser>,
  viewerId?: string,
) {
  const deleted = Boolean(message.deletedAt);
  return {
    id: str(message._id),
    clientId: message.clientId,
    conversationId: refId(message.conversationId),
    sender: {
      id: refId(message.senderId),
      username: sender?.username ?? 'unknown',
      displayName: sender?.displayName ?? sender?.username ?? 'Unknown',
      avatar: sender?.avatar,
    },
    messageType: message.messageType,
    content: deleted ? '' : message.content,
    mediaUrl: deleted ? null : message.mediaUrl,
    mediaMeta: deleted ? null : message.mediaMeta,
    replyTo: message.replyTo
      ? {
          messageId: refId(message.replyTo.messageId),
          senderId: refId(message.replyTo.senderId),
          senderName: message.replyTo.senderName,
          content: message.replyTo.content,
          messageType: message.replyTo.messageType,
        }
      : null,
    reactions: (message.reactions ?? []).map((r) => ({
      userId: str(r.userId),
      emoji: r.emoji,
      mine: viewerId ? str(r.userId) === viewerId : false,
    })),
    deliveredTo: (message.deliveredTo ?? []).map(str),
    readBy: (message.readBy ?? []).map(str),
    editedAt: message.editedAt ? new Date(message.editedAt).toISOString() : null,
    pinned: message.pinned,
    deleted: deleted,
    createdAt: new Date(message.createdAt).toISOString(),
  };
}

export interface ConversationLike {
  _id: unknown;
  type: 'private' | 'group';
  groupName?: string;
  groupAvatar?: string;
  participants?: unknown[];
  admins?: unknown[];
  lastMessage?: IConversation['lastMessage'] | null;
  mutedBy?: unknown[];
  archivedBy?: unknown[];
  pinnedBy?: unknown[];
  updatedAt: Date | string;
  createdAt: Date | string;
}

export function conversationDto(
  conv: ConversationLike,
  opts: { viewerId: string; unreadCount?: number; participants?: PublicUser[] },
) {
  const viewer = opts.viewerId;
  return {
    id: str(conv._id),
    type: conv.type,
    groupName: conv.groupName,
    groupAvatar: conv.groupAvatar,
    participants: opts.participants ?? (conv.participants ?? []).map(str),
    admins: (conv.admins ?? []).map(str),
    lastMessage: conv.lastMessage
      ? {
          messageId: str(conv.lastMessage.messageId),
          senderId: str(conv.lastMessage.senderId),
          content: conv.lastMessage.content,
          messageType: conv.lastMessage.messageType,
          createdAt: new Date(conv.lastMessage.createdAt).toISOString(),
        }
      : null,
    muted: (conv.mutedBy ?? []).some((id) => str(id) === viewer),
    archived: (conv.archivedBy ?? []).some((id) => str(id) === viewer),
    pinned: (conv.pinnedBy ?? []).some((id) => str(id) === viewer),
    unreadCount: opts.unreadCount ?? 0,
    updatedAt: new Date(conv.updatedAt).toISOString(),
    createdAt: new Date(conv.createdAt).toISOString(),
  };
}
