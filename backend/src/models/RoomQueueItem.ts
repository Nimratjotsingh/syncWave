import { Schema, model, type Document, type Types } from 'mongoose';
import type { MediaProvider } from '../types';

export interface IQueueItem extends Document {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  mediaType: 'video' | 'audio';
  mediaProvider: MediaProvider;
  mediaId: string;
  mediaUrl: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  artist?: string;
  addedBy: Types.ObjectId;
  votes: Types.ObjectId[];
  position: number;
  status: 'queued' | 'playing' | 'played' | 'skipped';
  createdAt: Date;
  updatedAt: Date;
}

const queueItemSchema = new Schema<IQueueItem>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'WatchRoom', required: true },
    mediaType: { type: String, enum: ['video', 'audio'], default: 'video' },
    mediaProvider: {
      type: String,
      enum: ['youtube', 'browser', 'direct', 'upload', 'soundcloud'],
      required: true,
    },
    mediaId: { type: String, required: true },
    mediaUrl: { type: String, required: true },
    title: { type: String, required: true, maxlength: 300 },
    thumbnail: String,
    duration: Number,
    channel: String,
    artist: String,
    addedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    votes: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    position: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['queued', 'playing', 'played', 'skipped'],
      default: 'queued',
      index: true,
    },
  },
  { timestamps: true, versionKey: false },
);

// Queue reads are always "this room, queued, in order".
queueItemSchema.index({ roomId: 1, status: 1, position: 1 }, { name: 'queue_room_order' });
queueItemSchema.index({ roomId: 1, createdAt: -1 });
// A participant cannot queue the same media twice while it is still pending.
queueItemSchema.index(
  { roomId: 1, mediaId: 1, status: 1 },
  { partialFilterExpression: { status: 'queued' }, name: 'queue_dupe_pending' },
);

export const RoomQueueItem = model<IQueueItem>('RoomQueueItem', queueItemSchema);
