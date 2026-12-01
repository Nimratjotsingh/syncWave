import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 10 * 60_000,
      retry: (failureCount, error) => {
        const status = (error as { status?: number }).status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
      networkMode: 'online',
    },
    mutations: {
      retry: 0,
      networkMode: 'online',
    },
  },
});

export const qk = {
  me: ['me'] as const,
  conversations: (archived = false) => ['conversations', archived] as const,
  conversation: (id: string) => ['conversation', id] as const,
  messages: (id: string) => ['messages', id] as const,
  room: (id: string) => ['room', id] as const,
  roomsMine: ['rooms', 'mine'] as const,
  roomsDiscover: (params: Record<string, unknown>) => ['rooms', 'discover', params] as const,
  roomsFriends: ['rooms', 'friends'] as const,
  queue: (roomId: string) => ['queue', roomId] as const,
  friends: ['friends'] as const,
  friendRequests: ['friend-requests'] as const,
  blocked: ['blocked'] as const,
  searchUsers: (q: string) => ['users', 'search', q] as const,
  user: (id: string) => ['user', id] as const,
  notifications: ['notifications'] as const,
  notificationsUnread: ['notifications', 'unread'] as const,
  history: ['history'] as const,
  playlists: (roomId?: string) => ['playlists', roomId ?? 'all'] as const,
  playlist: (id: string) => ['playlist', id] as const,
  ytSearch: (q: string, type: string) => ['youtube', 'search', q, type] as const,
  ytTrending: ['youtube', 'trending'] as const,
  reactionStats: (roomId: string) => ['reactions', roomId] as const,
};
