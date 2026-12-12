import { api, apiUpload } from './client';
import type {
  AuthResult,
  Conversation,
  FriendRequestItem,
  HistoryItem,
  MediaItem,
  Message,
  NotificationItem,
  Page,
  PlaylistDetail,
  PlaylistSummary,
  QueueItem,
  Room,
  RoomCategory,
  User,
  UserSettings,
} from '../types';

export interface RegisterResult {
  user: User;
  requiresVerification: true;
  email: string;
  devTokens?: { emailVerificationCode?: string };
}

export const authApi = {
  login: (email: string, password: string) =>
    api.post<AuthResult>('/auth/login', { email, password }),
  register: (input: { email: string; password: string; username: string; displayName: string }) =>
    api.post<RegisterResult>('/auth/register', input),
  google: (idToken: string) => api.post<AuthResult>('/auth/google', { idToken }),
  logout: (refreshToken?: string, allDevices = false) =>
    api.post<{ loggedOut: boolean }>('/auth/logout', { refreshToken, allDevices }),
  forgotPassword: (email: string) => api.post<{ devToken?: string }>('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) =>
    api.post<null>('/auth/reset-password', { token, password }),
  verifyEmail: (email: string, code: string) =>
    api.post<null>('/auth/verify-email', { email, code }),
  resendVerification: (email: string) =>
    api.post<{ devCode?: string }>('/auth/resend-verification', { email }),
  sessions: () =>
    api.get<{ items: { id: string; createdAt: string; expiresAt: string; userAgent?: string; ip?: string }[] }>(
      '/auth/sessions',
    ),
  revokeSession: (id: string) => api.del<null>(`/auth/sessions/${id}`),
};

export const userApi = {
  me: () => api.get<User>('/users/me'),
  updateMe: (patch: { displayName?: string; bio?: string; avatar?: string; settings?: Partial<UserSettings> }) =>
    api.patch<User>('/users/me', patch),
  deleteAccount: (password: string) => api.del<{ deleted: boolean }>('/users/me', { password }),
  search: (q: string) => api.get<{ items: User[] }>('/users/search', { q }),
  get: (id: string) => api.get<User>(`/users/${id}`),
  block: (id: string) => api.post<{ blocked: boolean }>(`/users/${id}/block`),
  unblock: (id: string) => api.del<{ blocked: boolean }>(`/users/${id}/block`),
  blocked: () => api.get<{ items: { id: string; username: string; displayName: string; avatar?: string }[] }>('/users/me/blocked'),
  uploadAvatar: (file: { uri: string; name: string; type: string }) =>
    apiUpload<{ avatar: string }>('/users/me/avatar', file),
};

export const friendApi = {
  list: () => api.get<{ items: User[] }>('/users/me/friends'),
  requests: () => api.get<{ incoming: FriendRequestItem[]; outgoing: FriendRequestItem[] }>('/users/me/friend-requests'),
  send: (userId: string, message?: string) => api.post<{ requestId: string; status: string }>('/users/friends/request', { userId, message }),
  respond: (requestId: string, action: 'accept' | 'reject') =>
    api.post<{ status: string }>('/users/friends/respond', { requestId, action }),
  cancel: (requestId: string) => api.del<{ status: string }>(`/users/friends/requests/${requestId}`),
  remove: (id: string) => api.del<{ removed: boolean }>(`/users/friends/${id}`),
};

export const chatApi = {
  conversations: (archived = false) =>
    api.get<{ items: Conversation[] }>('/conversations', { archived }),
  conversation: (id: string) => api.get<Conversation & { viewerRole?: string }>(`/conversations/${id}`),
  createPrivate: (participantId: string) =>
    api.post<Conversation>('/conversations', { type: 'private', participantId }),
  createGroup: (name: string, participantIds: string[], avatar?: string) =>
    api.post<Conversation>('/conversations', { type: 'group', name, participantIds, avatar }),
  updateGroup: (id: string, patch: { name?: string; avatar?: string; addParticipantIds?: string[]; removeParticipantIds?: string[] }) =>
    api.patch<Conversation>(`/conversations/${id}`, patch),
  messages: (id: string, cursor?: string, limit = 30) =>
    api.get<Page<Message>>(`/conversations/${id}/messages`, { cursor, limit }),
  send: (input: {
    conversationId: string;
    content?: string;
    messageType?: string;
    mediaUrl?: string;
    mediaMeta?: Record<string, unknown>;
    replyToId?: string;
    clientId?: string;
  }) => api.post<Message>('/messages', input),
  edit: (id: string, content: string) => api.patch<Message>(`/messages/${id}`, { content }),
  remove: (id: string, scope: 'me' | 'everyone') => api.del<{ deleted: boolean }>(`/messages/${id}`, { scope }),
  react: (id: string, emoji: string) => api.post<{ reactions: Message['reactions'] }>(`/messages/${id}/reactions`, { emoji }),
  read: (conversationId: string) => api.post<{ readAt: string }>(`/conversations/${conversationId}/read`, {}),
  delivered: (conversationId: string) => api.post<{ updated: number }>(`/conversations/${conversationId}/delivered`, {}),
  search: (q: string, conversationId?: string) =>
    api.get<{ items: Message[] }>('/messages/search', { q, conversationId }),
  forward: (id: string, conversationIds: string[]) =>
    api.post<{ forwarded: number }>(`/messages/${id}/forward`, { conversationIds }),
  pin: (id: string, pinned: boolean) => api.post<{ pinned: boolean }>(`/messages/${id}/pin`, { pinned }),
  flag: (id: string, flag: 'mute' | 'archive' | 'pin') =>
    api.post<Record<string, boolean>>(`/conversations/${id}/flag`, { flag }),
  deleteConversation: (id: string) => api.del<{ deleted: boolean }>(`/conversations/${id}`),
};

export interface DiscoverParams {
  q?: string;
  category?: RoomCategory | 'all';
  mediaType?: 'video' | 'audio';
  sort?: 'trending' | 'recent';
  cursor?: string;
  limit?: number;
}

export const roomApi = {
  create: (input: {
    name: string;
    description?: string;
    category?: RoomCategory;
    privacy?: string;
    maximumParticipants?: number;
    media?: { url?: string; mediaId?: string; title?: string; thumbnail?: string; mediaType?: 'video' | 'audio' };
  }) => api.post<Room>('/rooms', input),
  discover: (params: DiscoverParams) =>
    api.get<Page<Room>>('/rooms/discover', {
      q: params.q,
      category: params.category === 'all' ? undefined : params.category,
      mediaType: params.mediaType,
      sort: params.sort ?? 'recent',
      cursor: params.cursor,
      limit: params.limit,
    }),
  mine: () => api.get<{ items: Room[] }>('/rooms/mine'),
  friendsRooms: () => api.get<{ items: Room[] }>('/rooms/friends'),
  get: (id: string) => api.get<Room>(`/rooms/${id}`),
  join: (id: string) => api.post<{ room: Room; joined: boolean }>(`/rooms/${id}/join`),
  joinByCode: (code: string) => api.post<{ room: Room; joined: boolean }>('/rooms/join', { code }),
  leave: (id: string) => api.post<{ joined: boolean }>(`/rooms/${id}/leave`),
  update: (id: string, patch: Record<string, unknown>) => api.patch<Room>(`/rooms/${id}`, patch),
  end: (id: string) => api.del<{ ended: boolean }>(`/rooms/${id}`),
  transfer: (id: string, userId: string) => api.post<{ ownerId: string }>(`/rooms/${id}/transfer`, { userId }),
  kick: (id: string, userId: string, ban = false) => api.post<{ removed: boolean }>(`/rooms/${id}/kick`, { userId, ban }),
  unban: (id: string, userId: string) => api.post<{ banned: boolean }>(`/rooms/${id}/unban`, { userId }),
  moderator: (id: string, userId: string, moderator: boolean) =>
    api.post<{ role: string }>(`/rooms/${id}/moderator`, { userId, moderator }),
  invite: (id: string, userIds: string[]) => api.post<{ invited: number }>(`/rooms/${id}/invite`, { userIds }),
  messages: (id: string, cursor?: string) => api.get<Page<Message>>(`/rooms/${id}/messages`, { cursor }),
  sendMessage: (id: string, input: { content?: string; messageType?: string; mediaUrl?: string; clientId?: string }) =>
    api.post<Message>(`/rooms/${id}/messages`, input),
  report: (id: string, input: { targetUserId?: string; reason: string; description?: string }) =>
    api.post<{ id: string; status: string }>(`/rooms/${id}/report`, input),
  playback: (id: string) => api.get<PlaybackState>(`/rooms/${id}/playback`),
  control: (id: string, command: Record<string, unknown>) =>
    api.post<PlaybackState>(`/rooms/${id}/playback`, command),
  reactions: (id: string) =>
    api.get<{ items: { reaction: string; count: number }[] }>(`/rooms/${id}/reactions`),
  react: (id: string, emoji: string) => api.post<unknown>(`/rooms/${id}/reactions`, { emoji }),
  resolve: (url: string) => api.get<MediaItem>('/rooms/resolve', { url }),
};

export interface PlaybackState {
  state: 'playing' | 'paused';
  position: number;
  rate: number;
  updatedAt: number;
  revision: number;
  media?: MediaItem | null;
  source?: string;
}

export const queueApi = {
  list: (roomId: string) => api.get<{ items: QueueItem[] }>(`/rooms/${roomId}/queue`),
  add: (roomId: string, input: { url?: string; mediaId?: string; title?: string; thumbnail?: string; mediaType?: string }) =>
    api.post<{ item: QueueItem; queue: QueueItem[] }>(`/rooms/${roomId}/queue`, input),
  remove: (roomId: string, itemId: string) =>
    api.del<{ removed: boolean; queue: QueueItem[] }>(`/rooms/${roomId}/queue/${itemId}`),
  vote: (roomId: string, itemId: string) =>
    api.post<{ votes: number; added: boolean; queue: QueueItem[] }>(`/rooms/${roomId}/queue/${itemId}/vote`),
  reorder: (roomId: string, orderedIds: string[]) =>
    api.post<{ queue: QueueItem[] }>(`/rooms/${roomId}/queue/reorder`, { orderedIds }),
  next: (roomId: string) =>
    api.post<{ media: MediaItem; item: QueueItem; queue: QueueItem[] }>(`/rooms/${roomId}/queue/next`, {}),
  clear: (roomId: string) => api.del<{ queue: QueueItem[] }>(`/rooms/${roomId}/queue`),
  setState: (roomId: string, state: 'playing' | 'paused') =>
    api.post<{ state: string; position: number }>(`/rooms/${roomId}/queue/state`, { state }),
};

export const mediaApi = {
  searchYouTube: (q: string, type: 'video' | 'audio' = 'video') =>
    api.get<{ items: MediaItem[]; source: string; cached: boolean }>('/media/youtube/search', { q, type, limit: 24 }),
  trending: () => api.get<{ items: MediaItem[]; source: string }>('/media/youtube/trending', { limit: 20 }),
  video: (id: string) => api.get<MediaItem>(`/media/youtube/video/${encodeURIComponent(id)}`),
  history: () => api.get<{ items: HistoryItem[] }>('/media/history'),
  recordHistory: (media: MediaItem, roomId?: string, position?: number) =>
    api.post<{ id: string }>('/media/history', { media, roomId, position }),
  clearHistory: () => api.del<{ cleared: boolean }>('/media/history'),
  playlists: (roomId?: string) => api.get<{ items: PlaylistSummary[] }>('/media/playlists', { roomId }),
  createPlaylist: (name: string, visibility: 'private' | 'friends' | 'public' = 'private') =>
    api.post<PlaylistDetail>('/media/playlists', { name, visibility }),
  playlist: (id: string) => api.get<PlaylistDetail>(`/media/playlists/${id}`),
  addTrack: (id: string, url: string) => api.post<PlaylistDetail>(`/media/playlists/${id}/tracks`, { url }),
  removeTrack: (id: string, index: number) => api.del<PlaylistDetail>(`/media/playlists/${id}/tracks/${index}`),
  deletePlaylist: (id: string) => api.del<{ deleted: boolean }>(`/media/playlists/${id}`),
};

export const notificationApi = {
  list: () => api.get<Page<NotificationItem>>('/notifications'),
  unread: () => api.get<{ count: number }>('/notifications/unread'),
  markRead: (id: string) => api.post<NotificationItem>(`/notifications/${id}/read`, {}),
  markAllRead: () => api.post<{ updated: number }>('/notifications/read-all', {}),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/notifications/${id}`),
  registerDevice: (token: string) => api.post<{ registered: boolean }>('/notifications/device', { token }),
};

export const uploadApi = {
  file: (file: { uri: string; name: string; type: string }) =>
    apiUpload<{ url: string; name: string; mime: string; size: number }>('/uploads', file),
};
