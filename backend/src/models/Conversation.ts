import { Schema, model, type Document, type Types } from 'mongoose';

export interface ILastMessage {
  messageId: Types.ObjectId;
  senderId: Types.ObjectId;
  content: string;
  messageType: string;
  createdAt: Date;
}

export interface IConversation extends Document {
  _id: Types.ObjectId;
  participants: Types.ObjectId[];
  type: 'private' | 'group';
  groupName?: string;
  groupAvatar?: string;
  admins: Types.ObjectId[];
  createdBy: Types.ObjectId;
  lastMessage?: ILastMessage;
  /** Per-user conversation state. Storing maps keeps reads single-query. */
  mutedBy: Types.ObjectId[];
  archivedBy: Types.ObjectId[];
  pinnedBy: Types.ObjectId[];
  deletedFor: Types.ObjectId[];
  readState: { userId: Types.ObjectId; lastReadAt: Date; lastReadMessageId?: Types.ObjectId }[];
  createdAt: Date;
  updatedAt: Date;
}

const lastMessageSchema = new Schema<ILastMessage>(
  {
    messageId: { type: Schema.Types.ObjectId, ref: 'Message', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, default: '' },
    messageType: { type: String, default: 'text' },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const readStateSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastReadAt: { type: Date, required: true },
    lastReadMessageId: { type: Schema.Types.ObjectId, ref: 'Message' },
  },
  { _id: false },
);

const conversationSchema = new Schema<IConversation>(
  {
    participants: [{ type: Schema.Types.ObjectId, ref: 'User', required: true, index: true }],
    type: { type: String, enum: ['private', 'group'], required: true },
    groupName: { type: String, trim: true, maxlength: 60 },
    groupAvatar: { type: String },
    admins: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastMessage: { type: lastMessageSchema },
    mutedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    archivedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    pinnedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    deletedFor: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    readState: { type: [readStateSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

// Listing a user's conversations sorted by latest activity.
conversationSchema.index({ participants: 1, updatedAt: -1 }, { name: 'conv_participant_recent' });
// Idempotent private-conversation lookup.
conversationSchema.index({ type: 1, participants: 1 }, { name: 'conv_type_participants' });
conversationSchema.index({ updatedAt: -1 });

export const Conversation = model<IConversation>('Conversation', conversationSchema);
