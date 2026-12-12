import { Schema, model, type Document, type Types } from 'mongoose';

export interface INotificationPrefs {
  messages: boolean;
  friendRequests: boolean;
  roomInvites: boolean;
  roomActivity: boolean;
  pushEnabled: boolean;
}

export interface IPrivacyPrefs {
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  shareWatchHistory: boolean;
  allowRoomInvitesFrom: 'everyone' | 'friends' | 'nobody';
  discoverableByUsername: boolean;
}

export interface IUserSettings {
  theme: 'system' | 'light' | 'dark';
  notifications: INotificationPrefs;
  privacy: IPrivacyPrefs;
}

export interface IUser extends Document {
  _id: Types.ObjectId;
  username: string;
  displayName: string;
  email: string;
  passwordHash?: string;
  avatar?: string;
  avatarPublicId?: string;
  bio: string;
  provider: 'local' | 'google' | 'apple';
  providerId?: string;
  emailVerified: boolean;
  emailVerificationTokenHash?: string;
  emailVerificationExpires?: Date;
  emailVerificationAttempts?: number;
  passwordResetTokenHash?: string;
  passwordResetExpires?: Date;
  isOnline: boolean;
  lastSeen: Date;
  role: 'user' | 'admin';
  suspendedAt?: Date | null;
  friends: Types.ObjectId[];
  blockedUsers: Types.ObjectId[];
  settings: IUserSettings;
  tokenVersion: number;
  pushTokens: string[];
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotificationPrefs>(
  {
    messages: { type: Boolean, default: true },
    friendRequests: { type: Boolean, default: true },
    roomInvites: { type: Boolean, default: true },
    roomActivity: { type: Boolean, default: true },
    pushEnabled: { type: Boolean, default: true },
  },
  { _id: false },
);

const privacySchema = new Schema<IPrivacyPrefs>(
  {
    showOnlineStatus: { type: Boolean, default: true },
    showLastSeen: { type: Boolean, default: true },
    shareWatchHistory: { type: Boolean, default: false },
    allowRoomInvitesFrom: { type: String, enum: ['everyone', 'friends', 'nobody'], default: 'friends' },
    discoverableByUsername: { type: Boolean, default: true },
  },
  { _id: false },
);

const settingsSchema = new Schema<IUserSettings>(
  {
    theme: { type: String, enum: ['system', 'light', 'dark'], default: 'system' },
    notifications: { type: notificationSchema, default: () => ({}) },
    privacy: { type: privacySchema, default: () => ({}) },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 24,
      match: /^[a-z0-9_.]+$/,
      index: true,
    },
    displayName: { type: String, required: true, trim: true, maxlength: 48 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, select: false },
    avatar: { type: String },
    avatarPublicId: { type: String },
    bio: { type: String, default: '', maxlength: 280 },
    provider: { type: String, enum: ['local', 'google', 'apple'], default: 'local' },
    providerId: { type: String, index: true, sparse: true },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },
    emailVerificationAttempts: { type: Number, default: 0 },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    isOnline: { type: Boolean, default: false, index: true },
    lastSeen: { type: Date, default: Date.now, index: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user', index: true },
    suspendedAt: { type: Date, default: null },
    friends: [{ type: Schema.Types.ObjectId, ref: 'User', index: true }],
    blockedUsers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    settings: { type: settingsSchema, default: () => ({}) },
    tokenVersion: { type: Number, default: 0 },
    pushTokens: [{ type: String }],
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

// Partial index keeps username search fast without scanning soft-deleted users.
userSchema.index({ username: 1, deletedAt: 1 });
userSchema.index({ displayName: 'text', username: 'text' }, { name: 'user_text_search' });

userSchema.methods.toJSON = function toJSON(this: IUser) {
  const obj = this.toObject({ virtuals: false }) as Record<string, unknown>;
  delete obj.passwordHash;
  delete obj.emailVerificationTokenHash;
  delete obj.emailVerificationExpires;
  delete obj.passwordResetTokenHash;
  delete obj.passwordResetExpires;
  return obj;
};

export const User = model<IUser>('User', userSchema);
