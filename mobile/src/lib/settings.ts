import type { UserSettings } from '../types';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  notifications: {
    messages: true,
    friendRequests: true,
    roomInvites: true,
    roomActivity: true,
    pushEnabled: false,
  },
  privacy: {
    showOnlineStatus: true,
    showLastSeen: true,
    shareWatchHistory: true,
    allowRoomInvitesFrom: 'friends',
    discoverableByUsername: true,
  },
};

/**
 * The API replaces the settings object, so every update sends a complete,
 * merged value instead of a partial one.
 */
export function mergeSettings(current: UserSettings | undefined, patch: Partial<UserSettings>): UserSettings {
  return {
    theme: patch.theme ?? current?.theme ?? DEFAULT_SETTINGS.theme,
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      ...current?.notifications,
      ...patch.notifications,
    },
    privacy: {
      ...DEFAULT_SETTINGS.privacy,
      ...current?.privacy,
      ...patch.privacy,
    },
  };
}
