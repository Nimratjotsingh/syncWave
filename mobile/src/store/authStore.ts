import { create } from 'zustand';
import {
  ApiError,
  apiRequest,
  getAccessToken,
  hydrateTokens,
  onTokenRefresh,
  onUnauthorized,
  setTokens,
} from '../api/client';
import { authApi, userApi } from '../api/endpoints';
import { clearTokens, saveTokens } from '../lib/secureStore';
import { connectSocket, disconnectSocket, updateSocketToken } from '../realtime/socket';
import type { AuthResult, User } from '../types';

interface AuthState {
  status: 'booting' | 'signedOut' | 'signedIn';
  user: User | null;
  error: string | null;
  busy: boolean;
  devVerificationToken: string | null;

  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  register: (input: { email: string; password: string; username: string; displayName: string }) => Promise<void>;
  signOut: (allDevices?: boolean) => Promise<void>;
  setUser: (user: User) => void;
  refreshUser: () => Promise<void>;
  applyAuth: (result: AuthResult) => Promise<void>;
  clearError: () => void;
}

let bootstrapped = false;

function messageFor(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong. Please try again.';
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'booting',
  user: null,
  error: null,
  busy: false,
  devVerificationToken: null,

  async applyAuth(result) {
    setTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });
    await saveTokens(result.accessToken, result.refreshToken);
    connectSocket(result.accessToken);
    set({
      status: 'signedIn',
      user: result.user,
      devVerificationToken: result.devTokens?.emailVerificationToken ?? null,
      error: null,
    });
  },

  async bootstrap() {
    if (bootstrapped) return;
    bootstrapped = true;
    try {
      const hasRefresh = await hydrateTokens();
      if (!hasRefresh) {
        set({ status: 'signedOut' });
        return;
      }
      const user = await userApi.me();
      const token = getAccessToken();
      if (token) connectSocket(token);
      set({ status: 'signedIn', user });
    } catch {
      await clearTokens();
      setTokens({ accessToken: null, refreshToken: null });
      set({ status: 'signedOut' });
    }
  },

  async signIn(email, password) {
    set({ busy: true, error: null });
    try {
      const result = await authApi.login(email.trim(), password);
      await get().applyAuth(result);
    } catch (err) {
      set({ error: messageFor(err) });
      throw err;
    } finally {
      set({ busy: false });
    }
  },

  async register(input) {
    set({ busy: true, error: null });
    try {
      const result = await authApi.register(input);
      await get().applyAuth(result);
    } catch (err) {
      set({ error: messageFor(err) });
      throw err;
    } finally {
      set({ busy: false });
    }
  },

  async signOut(allDevices = false) {
    try {
      if (allDevices) await authApi.logout(undefined, true);
      else await authApi.logout();
    } catch {
      /* Best effort: local sign-out must always succeed. */
    }
    await clearTokens();
    setTokens({ accessToken: null, refreshToken: null });
    disconnectSocket();
    set({ status: 'signedOut', user: null, error: null });
  },

  setUser(user) {
    set({ user });
  },

  async refreshUser() {
    try {
      const user = await userApi.me();
      set({ user });
    } catch {
      /* ignore transient errors */
    }
  },

  clearError() {
    set({ error: null });
  },
}));

// Token refresh rotation hands us a new access token; keep the socket current.
onTokenRefresh((token) => updateSocketToken(token));

// When any request finally fails refresh, drop to the signed-out state.
onUnauthorized(() => {
  useAuthStore.setState({ status: 'signedOut', user: null });
  disconnectSocket();
});

/** Exposed for callers that need to attach an auth header to a one-off request. */
export function withAuth<T>(fn: (token: string | null) => Promise<T>): Promise<T> {
  return fn(getAccessToken());
}

export { apiRequest };
