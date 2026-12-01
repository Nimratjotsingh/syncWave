import { Schema, model, type Document, type Types } from 'mongoose';

/**
 * Refresh tokens are stored as SHA-256 hashes only. `family` groups a rotation
 * chain so that replay of a rotated token can revoke the whole session.
 */
export interface IRefreshToken extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  family: string;
  jti: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenHash?: string | null;
  userAgent?: string;
  ip?: string;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<IRefreshToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    jti: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { type: String, default: null },
    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 60 },
  },
  { timestamps: true, versionKey: false },
);

refreshTokenSchema.index({ userId: 1, revokedAt: 1, expiresAt: -1 });
// Expired tokens are removed automatically.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'refresh_ttl' });

export const RefreshToken = model<IRefreshToken>('RefreshToken', refreshTokenSchema);
