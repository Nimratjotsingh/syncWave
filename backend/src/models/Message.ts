import { Schema, model, type Document, type Types } from 'mongoose';

export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'file' | 'system';

export interface IReaction {
  userId: Types.ObjectId;
  emoji: string;
  createdAt: Date;
}

export interface IReplySnapshot {
  messageId: Types.ObjectId;
  senderId: Types.ObjectId;
  senderName: string;
  content: string;
  messageType: MessageType;
}

export interface IMediaMeta {
  name?: string;
  mime?: string;
  size?: number;
  duration?: number;
  width?: number;
  height?: number;
  url?: string;
  thumbnail?: string;
}

export interface IMessage extends Document {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  /** Client-generated id used for optimistic send + dedupe. */
  clientId?: string;
  messageType: MessageType;
  content: string;
  mediaUrl?: string;
  mediaMeta?: IMediaMeta;
  replyTo?: IReplySnapshot;
  forwardedFrom?: Types.ObjectId;
  reactions: IReaction[];
  deliveredTo: Types.ObjectId[];
  readBy: Types.ObjectId[];
  editedAt?: Date | null;
  deletedAt?: Date | null;
  deletedFor: Types.ObjectId[];
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const reactionSchema = new Schema<IReaction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    emoji: { type: String, required: true, maxlength: 16 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const replySchema = new Schema<IReplySnapshot>(
  {
    messageId: { type: Schema.Types.ObjectId, ref: 'Message', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true },
    content: { type: String, default: '' },
    messageType: { type: String, default: 'text' },
  },
  { _id: false },
);

const mediaMetaSchema = new Schema<IMediaMeta>(
  {
    name: String,
    mime: String,
    size: Number,
    duration: Number,
    width: Number,
    height: Number,
    url: String,
    thumbnail: String,
  },
  { _id: false },
);

const messageSchema = new Schema<IMessage>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    clientId: { type: String, maxlength: 80 },
    messageType: {
      type: String,
      enum: ['text', 'image', 'video', 'audio', 'file', 'system'],
      default: 'text',
    },
    content: { type: String, default: '', maxlength: 4000 },
    mediaUrl: { type: String },
    mediaMeta: { type: mediaMetaSchema },
    replyTo: { type: replySchema },
    forwardedFrom: { type: Schema.Types.ObjectId, ref: 'Message' },
    reactions: { type: [reactionSchema], default: [] },
    deliveredTo: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    readBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    editedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    deletedFor: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

// Primary pagination index: newest-first scan per conversation.
messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 }, { name: 'msg_conv_page' });
// Dedupe index for optimistic sends. Sparse so messages without clientId are fine.
messageSchema.index(
  { conversationId: 1, senderId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } }, name: 'msg_dedupe' },
);
messageSchema.index({ content: 'text' }, { name: 'msg_text_search' });
messageSchema.index({ conversationId: 1, pinned: 1, createdAt: -1 });

export const Message = model<IMessage>('Message', messageSchema);
