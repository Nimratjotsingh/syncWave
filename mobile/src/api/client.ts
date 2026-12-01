import { API_URL } from '../lib/config';
import { clearTokens, readTokens, saveTokens } from '../lib/secureStore';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  formData?: FormData;
  timeoutMs?: number;
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
let tokenRefreshHandler: ((token: string) => void) | null = null;
let refreshing: Promise<string | null> | null = null;

export function setTokens(tokens: { accessToken: string | null; refreshToken?: string | null }) {
  accessToken = tokens.accessToken;
  if (tokens.refreshToken !== undefined) refreshToken = tokens.refreshToken;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
}

/** Registered by the auth store so the live socket picks up rotated tokens. */
export function onTokenRefresh(handler: (token: string) => void) {
  tokenRefreshHandler = handler;
}

/** Loads persisted tokens once at boot. The refresh token never leaves the device. */
export async function hydrateTokens(): Promise<boolean> {
  const stored = await readTokens();
  accessToken = stored.accessToken;
  refreshToken = stored.refreshToken;
  return Boolean(stored.refreshToken);
}

async function performRefresh(): Promise<string | null> {
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { accessToken: string; refreshToken: string };
    };
    if (!json.data?.accessToken) return null;
    accessToken = json.data.accessToken;
    refreshToken = json.data.refreshToken;
    await saveTokens(accessToken, refreshToken);
    // The socket authenticates only on connect: without this it keeps retrying
    // a reconnect with the expired access token while REST keeps working.
    tokenRefreshHandler?.(accessToken);
    return accessToken;
  } catch {
    return null;
  }
}

function refreshOnce(): Promise<string | null> {
  if (!refreshing) {
    refreshing = performRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(`${API_URL}${path.startsWith('/') ? path : `/${path}`}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function rawRequest<T>(path: string, options: RequestOptions, token: string | null): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    let body: BodyInit | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const res = await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    const json = contentType.includes('application/json') ? await res.json() : null;

    if (!res.ok) {
      const error = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
      throw new ApiError(
        res.status,
        error?.code ?? 'REQUEST_FAILED',
        error?.message ?? `Request failed (${res.status})`,
        error?.details,
      );
    }
    return ((json as { data?: T } | null)?.data ?? (json as T)) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error).name === 'AbortError') {
      throw new ApiError(0, 'TIMEOUT', 'The request timed out. Check your connection.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach SyncWave. Check your connection.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await rawRequest<T>(path, options, accessToken);
  } catch (err) {
    const apiErr = err as ApiError;
    const canRefresh =
      apiErr.status === 401 &&
      (apiErr.code === 'TOKEN_EXPIRED' || apiErr.code === 'UNAUTHORIZED') &&
      Boolean(refreshToken);

    if (!canRefresh) {
      if (apiErr.status === 401) {
        accessToken = null;
        refreshToken = null;
        await clearTokens();
        unauthorizedHandler?.();
      }
      throw err;
    }

    const nextToken = await refreshOnce();
    if (!nextToken) {
      accessToken = null;
      refreshToken = null;
      await clearTokens();
      unauthorizedHandler?.();
      throw new ApiError(401, 'SESSION_EXPIRED', 'Your session expired. Please sign in again.');
    }
    return rawRequest<T>(path, options, nextToken);
  }
}

export async function apiUpload<T>(path: string, file: { uri: string; name: string; type: string }): Promise<T> {
  const form = new FormData();
  // React Native's FormData accepts this shape; TS's lib.dom types don't know it.
  form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
  return apiRequest<T>(path, { method: 'POST', formData: form, timeoutMs: 60_000 });
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query']) => apiRequest<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body: body ?? {} }),
  del: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'DELETE', body: body ?? {} }),
};
