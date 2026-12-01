import type { Types } from 'mongoose';

export type MediaProvider = 'youtube' | 'browser' | 'direct' | 'upload' | 'soundcloud';

export interface MediaItem {
  provider: MediaProvider;
  mediaType: 'video' | 'audio';
  /** Provider specific identifier (YouTube video id, URL hash for browser) */
  mediaId: string;
  /** Canonical URL that a client can open */
  url: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  artist?: string;
  description?: string;
  /** True when the provider can be embedded/synchronised by our adapters */
  embeddable?: boolean;
  publishedAt?: string;
  viewCount?: number;
}

export interface PlaybackSnapshot {
  state: 'playing' | 'paused';
  position: number; // seconds at `updatedAt`
  rate: number;
  updatedAt: number; // epoch ms, server clock
  media: MediaItem | null;
  source: 'youtube' | 'browser' | 'direct' | 'upload' | 'none';
  revision: number;
}

export interface JwtPayload {
  sub: string;
  typ: 'access' | 'refresh';
  jti?: string;
  ver?: number;
}

export interface AuthContext {
  userId: string;
  username: string;
}

export interface SocketAuth {
  userId: string;
  username: string;
  sessionId: string;
}

export interface Participant {
  userId: Types.ObjectId;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: Date;
  muted?: boolean;
}
