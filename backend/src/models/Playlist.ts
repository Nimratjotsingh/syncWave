import { Schema, model, type Document, type Types } from 'mongoose';
import type { MediaProvider } from '../types';

export interface IPlaylistTrack {
  provider: MediaProvider;
  mediaType: 'video' | 'audio';
  mediaId: string;
  url: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  artist?: string;
  channel?: string;
}

export interface IPlaylist extends Document {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  description: string;
  tracks: IPlaylistTrack[];
  visibility: 'private' | 'friends' | 'public';
  roomId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const trackSchema = new Schema<IPlaylistTrack>(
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
    artist: String,
    channel: String,
  },
  { _id: false },
);

const playlistSchema = new Schema<IPlaylist>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 500 },
    tracks: { type: [trackSchema], default: [] },
    visibility: { type: String, enum: ['private', 'friends', 'public'], default: 'private' },
    roomId: { type: Schema.Types.ObjectId, ref: 'WatchRoom', default: null },
  },
  { timestamps: true, versionKey: false },
);

playlistSchema.index({ ownerId: 1, updatedAt: -1 });
playlistSchema.index({ roomId: 1 });

export const Playlist = model<IPlaylist>('Playlist', playlistSchema);
