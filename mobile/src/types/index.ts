export type ThemeMode = 'system' | 'light' | 'dark';

export interface User {
  id: string;
  username: string;
  displayName: string;
  avatar?: string;
  bio: string;
  isOnline: boolean;
  lastSeen?: string;
  createdAt?: string;
  relation?: 'self' | 'friend' | 'request_sent' | 'request_received' | 'none' | 'blocked';
  email?: string;
  emailVerified?: boolean;
  settings?: UserSettings;
  friendsCount?: number;
}

export interface UserSettings {
  theme: ThemeMode;
  notifications: {
    messages: boolean;
    friendRequests: boolean;
    roomInvites: boolean;
    roomActivity: boolean;
    pushEnabled: boolean;
  };
  privacy: {
    showOnlineStatus: boolean;
    showLastSeen: boolean;
    shareWatchHistory: boolean;
    allowRoomInvitesFrom: 'everyone' | 'friends' | 'nobody';
    discoverableByUsername: boolean;
  };
}

export interface AuthResult {
  user: User;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  devTokens?: { emailVerificationToken?: string; passwordResetToken?: string };
}

export interface MediaItem {
  provider: 'youtube' | 'browser' | 'direct' | 'upload' | 'soundcloud';
  mediaType: 'video' | 'audio';
  mediaId: string;
  url: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  artist?: string;
  description?: string;
  embeddable?: boolean;
}

export interface Playback {
  state: 'playing' | 'paused';
  position: number;
  rate: number;
  updatedAt: number;
  revision: number;
  media?: MediaItem | null;
  source?: string;
}

export type RoomPrivacy = 'public' | 'private' | 'friends' | 'invite';
export type RoomCategory = 'movies' | 'tv' | 'music' | 'education' | 'gaming' | 'sports' | 'other';

export interface RoomMember {
  userId: string;
  username?: string | null;
  displayName?: string | null;
  avatar?: string | null;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: string;
  muted: boolean;
  isOnline?: boolean;
}

export interface RoomPermissions {
  everyoneControls: boolean;
  addPermission: 'everyone' | 'friends' | 'moderators' | 'host';
  everyoneCanVote: boolean;
  hostOnlyQueueManagement: boolean;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  category: RoomCategory;
  language: string;
  thumbnail?: string;
  ownerId: string;
  members: RoomMember[];
  participantCount: number;
  moderators: string[];
  roomCode?: string;
  privacy: RoomPrivacy;
  isLocked: boolean;
  currentMedia: MediaItem | null;
  playback: Playback;
  roomPermissions: RoomPermissions;
  maximumParticipants: number;
  lastActiveAt: string;
  endedAt: string | null;
  createdAt: string;
  isMine?: boolean;
  viewerRole?: 'owner' | 'moderator' | 'member' | null;
  queue?: QueueItem[];
  friendsInside?: { id: string; username: string; displayName: string; avatar?: string }[];
}

export interface QueueItem {
  id: string;
  roomId: string;
  mediaType: 'video' | 'audio';
  mediaProvider: string;
  mediaId: string;
  mediaUrl: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  artist?: string;
  addedBy: string;
  addedByUser?: { id: string; username: string; displayName: string; avatar?: string } | null;
  votes: number;
  votedByMe: boolean;
  position: number;
  status: 'queued' | 'playing' | 'played' | 'skipped';
  createdAt: string;
}

export interface MessageReaction {
  userId: string;
  emoji: string;
  mine: boolean;
}

export interface Message {
  id: string;
  clientId?: string;
  conversationId: string;
  sender: { id: string; username: string; displayName: string; avatar?: string };
  messageType: 'text' | 'image' | 'video' | 'audio' | 'file' | 'system';
  content: string;
  mediaUrl?: string | null;
  mediaMeta?: Record<string, unknown> | null;
  replyTo?: {
    messageId: string;
    senderId: string;
    senderName: string;
    content: string;
    messageType: string;
  } | null;
  reactions: MessageReaction[];
  deliveredTo: string[];
  readBy: string[];
  editedAt?: string | null;
  pinned: boolean;
  deleted: boolean;
  createdAt: string;
  /** Local-only optimistic state. */
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export interface Conversation {
  id: string;
  type: 'private' | 'group';
  title: string;
  groupName?: string;
  groupAvatar?: string;
  participants: (string | User)[];
  admins: string[];
  lastMessage: {
    messageId: string;
    senderId: string;
    content: string;
    messageType: string;
    createdAt: string;
  } | null;
  muted: boolean;
  archived: boolean;
  pinned: boolean;
  unreadCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: 'message' | 'friend_request' | 'friend_accepted' | 'room_invite' | 'room_activity' | 'system';
  title: string;
  body: string;
  data: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface FriendRequestItem {
  id: string;
  status: string;
  message?: string;
  createdAt: string;
  user: User;
}

export interface HistoryItem {
  id: string;
  media: MediaItem;
  roomId: string | null;
  watchedAt: string;
  playbackPosition: number;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description: string;
  visibility: 'private' | 'friends' | 'public';
  trackCount: number;
  roomId: string | null;
  ownerId: string;
  isMine: boolean;
  updatedAt: string;
}

export interface PlaylistDetail extends Omit<PlaylistSummary, 'trackCount'> {
  tracks: MediaItem[];
}

export interface Bookmark {
  url: string;
  title: string;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  nextCursor?: string | null;
  hasMore?: boolean;
}

export interface LiveReaction {
  id: string;
  emoji: string;
  userId: string;
  displayName?: string;
  avatar?: string;
  createdAt: number;
}
