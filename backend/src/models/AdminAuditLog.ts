import { Schema, model, type Document, type Types } from 'mongoose';

export type AdminAuditAction =
  | 'user.role'
  | 'user.suspend'
  | 'user.restore'
  | 'room.end'
  | 'report.update';

export interface IAdminAuditLog extends Document {
  _id: Types.ObjectId;
  actorId: Types.ObjectId;
  actorUsername: string;
  action: AdminAuditAction;
  targetType: 'user' | 'room' | 'report';
  targetId: string;
  detail: string;
  createdAt: Date;
}

const adminAuditLogSchema = new Schema<IAdminAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorUsername: { type: String, required: true },
    action: {
      type: String,
      enum: ['user.role', 'user.suspend', 'user.restore', 'room.end', 'report.update'],
      required: true,
    },
    targetType: { type: String, enum: ['user', 'room', 'report'], required: true },
    targetId: { type: String, required: true },
    detail: { type: String, required: true, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

adminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog = model<IAdminAuditLog>('AdminAuditLog', adminAuditLogSchema);
