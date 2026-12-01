import { Schema, model, type Document, type Types } from 'mongoose';
import type { MediaProvider } from '../types';

export interface IHistoryMedia {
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

export interface IUserWatchHistory extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  media: IHistoryMedia;
  roomId?: Types.ObjectId;
  watchedAt: Date;
  playbackPosition: number;
  createdAt: Date;
  updatedAt: Date;
}

const mediaSchema = new Schema<IHistoryMedia>(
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

const historySchema = new Schema<IUserWatchHistory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    media: { type: mediaSchema, required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'WatchRoom' },
    watchedAt: { type: Date, default: Date.now },
    playbackPosition: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

historySchema.index({ userId: 1, watchedAt: -1 });
// One history row per user/media; $set on re-watch keeps the collection small.
historySchema.index({ userId: 1, 'media.provider': 1, 'media.mediaId': 1 }, { unique: true });
historySchema.index({ watchedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 });

export const UserWatchHistory = model<IUserWatchHistory>('UserWatchHistory', historySchema);
