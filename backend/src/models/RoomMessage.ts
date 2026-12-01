import { Schema, model, type Document, type Types } from 'mongoose';

export interface IRoomMessage extends Document {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  senderId: Types.ObjectId;
  clientId?: string;
  messageType: 'text' | 'image' | 'audio' | 'video' | 'file' | 'system';
  content: string;
  mediaUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const roomMessageSchema = new Schema<IRoomMessage>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'WatchRoom', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    clientId: { type: String, maxlength: 80 },
    messageType: {
      type: String,
      enum: ['text', 'image', 'audio', 'video', 'file', 'system'],
      default: 'text',
    },
    content: { type: String, default: '', maxlength: 2000 },
    mediaUrl: { type: String },
  },
  { timestamps: true, versionKey: false },
);

roomMessageSchema.index({ roomId: 1, createdAt: -1, _id: -1 }, { name: 'room_msg_page' });
roomMessageSchema.index(
  { roomId: 1, senderId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } }, name: 'room_msg_dedupe' },
);
// Keep a bounded history per room.
roomMessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30, name: 'room_msg_ttl' });

export const RoomMessage = model<IRoomMessage>('RoomMessage', roomMessageSchema);
