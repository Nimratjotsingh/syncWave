import { Schema, model, type Document, type Types } from 'mongoose';
import type { MediaProvider } from '../types';

export type RoomPrivacy = 'public' | 'private' | 'friends' | 'invite';
export type RoomCategory =
  | 'movies'
  | 'tv'
  | 'music'
  | 'education'
  | 'gaming'
  | 'sports'
  | 'other';
export type AddPermission = 'everyone' | 'friends' | 'moderators' | 'host';

export interface ICurrentMedia {
  provider: MediaProvider;
  mediaType: 'video' | 'audio';
  mediaId: string;
  url: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  artist?: string;
}

export interface IRoomMember {
  userId: Types.ObjectId;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: Date;
  muted: boolean;
}

export interface IRoomPermissions {
  everyoneControls: boolean;
  addPermission: AddPermission;
  everyoneCanVote: boolean;
  hostOnlyQueueManagement: boolean;
}

export interface IWatchRoom extends Document {
  _id: Types.ObjectId;
  name: string;
  description: string;
  category: RoomCategory;
  language: string;
  thumbnail?: string;
  ownerId: Types.ObjectId;
  members: IRoomMember[];
  moderators: Types.ObjectId[];
  bannedUserIds: Types.ObjectId[];
  invitedUserIds: Types.ObjectId[];
  roomCode: string;
  privacy: RoomPrivacy;
  isLocked: boolean;
  isPrivate: boolean; // mirrored from privacy for backwards compatibility
  currentMedia: ICurrentMedia | null;
  playbackState: 'playing' | 'paused';
  /** Position in seconds at playbackUpdatedAt. */
  playbackPosition: number;
  playbackUpdatedAt: Date;
  playbackRate: number;
  playbackRevision: number;
  roomPermissions: IRoomPermissions;
  maximumParticipants: number;
  categoryLabel?: string;
  lastActiveAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const currentMediaSchema = new Schema<ICurrentMedia>(
  {
    provider: {
      type: String,
      enum: ['youtube', 'browser', 'direct', 'upload', 'soundcloud'],
      required: true,
    },
    mediaType: { type: String, enum: ['video', 'audio'], default: 'video' },
    mediaId: { type: String, required: true },
    url: { type: String, required: true },
    title: { type: String, required: true, maxlength: 300 },
    thumbnail: String,
    duration: Number,
    channel: String,
    artist: String,
  },
  { _id: false },
);

const memberSchema = new Schema<IRoomMember>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['owner', 'moderator', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
    muted: { type: Boolean, default: false },
  },
  { _id: false },
);

const permissionsSchema = new Schema<IRoomPermissions>(
  {
    everyoneControls: { type: Boolean, default: false },
    addPermission: {
      type: String,
      enum: ['everyone', 'friends', 'moderators', 'host'],
      default: 'everyone',
    },
    everyoneCanVote: { type: Boolean, default: true },
    hostOnlyQueueManagement: { type: Boolean, default: false },
  },
  { _id: false },
);

const roomSchema = new Schema<IWatchRoom>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 500 },
    category: {
      type: String,
      enum: ['movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other'],
      default: 'other',
      index: true,
    },
    language: { type: String, default: 'en', maxlength: 12 },
    thumbnail: { type: String },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    members: { type: [memberSchema], default: [] },
    moderators: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    bannedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    invitedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    roomCode: { type: String, required: true, unique: true, uppercase: true, index: true },
    privacy: {
      type: String,
      enum: ['public', 'private', 'friends', 'invite'],
      default: 'private',
      index: true,
    },
    isLocked: { type: Boolean, default: false },
    isPrivate: { type: Boolean, default: true },
    currentMedia: { type: currentMediaSchema, default: null },
    playbackState: { type: String, enum: ['playing', 'paused'], default: 'paused' },
    playbackPosition: { type: Number, default: 0, min: 0 },
    playbackUpdatedAt: { type: Date, default: Date.now },
    playbackRate: { type: Number, default: 1, min: 0.25, max: 4 },
    playbackRevision: { type: Number, default: 0 },
    roomPermissions: { type: permissionsSchema, default: () => ({}) },
    maximumParticipants: { type: Number, default: 50, min: 2, max: 500 },
    lastActiveAt: { type: Date, default: Date.now, index: true },
    endedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false },
);

// Discovery: active public rooms by activity, category and recency.
roomSchema.index({ privacy: 1, endedAt: 1, lastActiveAt: -1 }, { name: 'room_discovery_recent' });
roomSchema.index({ privacy: 1, endedAt: 1, category: 1, lastActiveAt: -1 }, { name: 'room_discovery_category' });
roomSchema.index({ privacy: 1, endedAt: 1, 'members.userId': 1 }, { name: 'room_member_lookup' });
roomSchema.index({ name: 'text', description: 'text' }, { name: 'room_text_search' });
// TTL-style cleanup is done by a scheduled job; this index keeps the scan cheap.
roomSchema.index({ endedAt: 1, lastActiveAt: 1 });

// Mongoose 9 removed callback-style `next` from pre hooks; returning is enough.
roomSchema.pre('save', function syncPrivate() {
  this.isPrivate = this.privacy !== 'public';
});

export const WatchRoom = model<IWatchRoom>('WatchRoom', roomSchema);
