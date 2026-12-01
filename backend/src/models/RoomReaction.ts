import { Schema, model, type Document, type Types } from 'mongoose';

/** Aggregated reaction counters only — individual floating animations are ephemeral. */
export interface IRoomReaction extends Document {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  reactionType: string;
  totalCount: number;
  lastReactionAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const roomReactionSchema = new Schema<IRoomReaction>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'WatchRoom', required: true },
    reactionType: { type: String, required: true, maxlength: 16 },
    totalCount: { type: Number, default: 0, min: 0 },
    lastReactionAt: { type: Date, default: Date.now },
  },
  { timestamps: true, versionKey: false },
);

roomReactionSchema.index({ roomId: 1, reactionType: 1 }, { unique: true });
roomReactionSchema.index({ roomId: 1, totalCount: -1 });

export const RoomReaction = model<IRoomReaction>('RoomReaction', roomReactionSchema);
