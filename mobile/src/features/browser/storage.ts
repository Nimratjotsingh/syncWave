import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../../lib/config';

export interface BrowserBookmark {
  url: string;
  title: string;
  createdAt: string;
}

export interface BrowserHistoryEntry {
  url: string;
  title: string;
  visitedAt: string;
}

/** Browser data is device-local: no account sync, nothing sent to the backend. */
async function readList<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function writeList<T>(key: string, items: T[]): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* storage full or unavailable; browsing still works */
  }
}

export const loadBookmarks = () => readList<BrowserBookmark>(STORAGE_KEYS.bookmarks);
export const loadHistory = () => readList<BrowserHistoryEntry>(STORAGE_KEYS.browserHistory);

export async function addBookmark(url: string, title: string): Promise<BrowserBookmark[]> {
  const existing = await loadBookmarks();
  const without = existing.filter((item) => item.url !== url);
  const next = [{ url, title: title || url, createdAt: new Date().toISOString() }, ...without].slice(0, 200);
  await writeList(STORAGE_KEYS.bookmarks, next);
  return next;
}

export async function removeBookmark(url: string): Promise<BrowserBookmark[]> {
  const next = (await loadBookmarks()).filter((item) => item.url !== url);
  await writeList(STORAGE_KEYS.bookmarks, next);
  return next;
}

export async function addHistory(url: string, title: string): Promise<void> {
  if (!/^https?:/i.test(url)) return;
  const existing = await loadHistory();
  const without = existing.filter((item) => item.url !== url);
  const next = [{ url, title: title || url, visitedAt: new Date().toISOString() }, ...without].slice(0, 300);
  await writeList(STORAGE_KEYS.browserHistory, next);
}

export async function clearHistory(): Promise<void> {
  await writeList(STORAGE_KEYS.browserHistory, []);
}

export async function removeHistoryEntry(url: string): Promise<BrowserHistoryEntry[]> {
  const next = (await loadHistory()).filter((item) => item.url !== url);
  await writeList(STORAGE_KEYS.browserHistory, next);
  return next;
}
