import { Schema, model, type Document, type Types } from 'mongoose';

export interface IRoomReport extends Document {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  reportedBy: Types.ObjectId;
  targetUserId?: Types.ObjectId;
  reason:
    | 'harassment'
    | 'spam'
    | 'inappropriate_content'
    | 'copyright'
    | 'hate_speech'
    | 'other';
  description: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  reviewedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const roomReportSchema = new Schema<IRoomReport>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'WatchRoom', required: true },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: {
      type: String,
      enum: ['harassment', 'spam', 'inappropriate_content', 'copyright', 'hate_speech', 'other'],
      required: true,
    },
    description: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['open', 'reviewing', 'resolved', 'dismissed'], default: 'open' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

roomReportSchema.index({ status: 1, createdAt: -1 });
roomReportSchema.index({ roomId: 1, reportedBy: 1, createdAt: -1 });
// One open report per user per room (prevents report spam).
roomReportSchema.index(
  { roomId: 1, reportedBy: 1, status: 1 },
  { partialFilterExpression: { status: 'open' }, name: 'report_one_open_per_user' },
);

export const RoomReport = model<IRoomReport>('RoomReport', roomReportSchema);
