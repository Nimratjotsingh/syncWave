import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Resolution order for the API base URL:
 * 1. EXPO_PUBLIC_API_URL (recommended, set in mobile/.env)
 * 2. app.json -> expo.extra.apiUrl
 * 3. Development fallbacks per platform (Android emulator uses 10.0.2.2)
 *
 * Only public configuration belongs here. No API keys ship in the app: the
 * YouTube catalog and playback work without any key, and all secrets live on
 * the backend.
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  const extra = Constants.expoConfig?.extra as { apiUrl?: string } | undefined;
  if (extra?.apiUrl) {
    const configured = extra.apiUrl.replace(/\/$/, '');
    // 127.0.0.1 from an Android emulator points at the emulator itself.
    if (Platform.OS === 'android' && /127\.0\.0\.1|localhost/.test(configured)) {
      return configured.replace(/127\.0\.0\.1|localhost/, '10.0.2.2');
    }
    return configured;
  }
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://127.0.0.1:4000';
}

export const API_ORIGIN = resolveApiUrl();
export const API_URL = `${API_ORIGIN}/api`;

/** Socket.IO shares the HTTP origin. */
export const SOCKET_URL = API_ORIGIN;

export const APP_NAME = 'SyncWave';
export const APP_TAGLINE = 'Watch and listen, together.';

export const STORAGE_KEYS = {
  accessToken: 'syncwave.accessToken',
  refreshToken: 'syncwave.refreshToken',
  user: 'syncwave.user',
  theme: 'syncwave.theme',
  bookmarks: 'syncwave.bookmarks',
  browserHistory: 'syncwave.browserHistory',
  recentSearches: 'syncwave.recentSearches',
  notificationPrefs: 'syncwave.notificationPrefs',
} as const;
