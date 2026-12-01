import * as SecureStore from 'expo-secure-store';
import { STORAGE_KEYS } from './config';

/**
 * Access/refresh tokens live in the platform keystore (Keychain / Keystore) —
 * never in AsyncStorage and never in the JS bundle. If the keystore is
 * unavailable we fail closed: the user simply has to sign in again.
 */
export async function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  try {
    await Promise.all([
      SecureStore.setItemAsync(STORAGE_KEYS.accessToken, accessToken),
      SecureStore.setItemAsync(STORAGE_KEYS.refreshToken, refreshToken),
    ]);
  } catch {
    /* Non-fatal: session simply won't persist across restarts. */
  }
}

export async function readTokens(): Promise<{ accessToken: string | null; refreshToken: string | null }> {
  try {
    const [accessToken, refreshToken] = await Promise.all([
      SecureStore.getItemAsync(STORAGE_KEYS.accessToken),
      SecureStore.getItemAsync(STORAGE_KEYS.refreshToken),
    ]);
    return { accessToken, refreshToken };
  } catch {
    return { accessToken: null, refreshToken: null };
  }
}

export async function clearTokens(): Promise<void> {
  try {
    await Promise.all([
      SecureStore.deleteItemAsync(STORAGE_KEYS.accessToken),
      SecureStore.deleteItemAsync(STORAGE_KEYS.refreshToken),
    ]);
  } catch {
    /* noop */
  }
}
