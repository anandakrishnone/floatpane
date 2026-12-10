import { mediaFileKey, type MediaFileFingerprint } from './player-prefs';

export const RECENT_DB_NAME = 'floatpane-local-player-v1';
export const RECENT_STORE_NAME = 'recent-files';
export const RECENT_FALLBACK_KEY = 'floatpane:recent-files:v1';
export const MAX_RECENT_FILES = 10;

export interface FileSystemHandlePermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

export interface StoredFileHandle {
  kind?: 'file';
  name: string;
  getFile: () => Promise<File>;
  queryPermission?: (desc?: FileSystemHandlePermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (desc?: FileSystemHandlePermissionDescriptor) => Promise<PermissionState>;
}

export interface RecentFileRecord {
  key: string;
  name: string;
  size: number;
  isAudioOnly: boolean;
  duration?: number;
  lastTime?: number;
  thumbnail?: string;
  audioLabel?: string;
  subtitleLabel?: string;
  handle?: StoredFileHandle;
  updatedAt: number;
}

export interface RecentFileUpdate extends MediaFileFingerprint {
  isAudioOnly?: boolean;
  duration?: number;
  lastTime?: number;
  thumbnail?: string;
  audioLabel?: string;
  subtitleLabel?: string;
  handle?: StoredFileHandle;
  updatedAt?: number;
}

function sortAndTrim(records: RecentFileRecord[]): RecentFileRecord[] {
  return [...records]
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, MAX_RECENT_FILES);
}

function readFallbackList(): RecentFileRecord[] {
  try {
    const raw = window.localStorage?.getItem(RECENT_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentFileRecord[];
    return Array.isArray(parsed) ? sortAndTrim(parsed) : [];
  } catch {
    return [];
  }
}

function writeFallbackList(records: RecentFileRecord[]): void {
  try {
    const serializable = sortAndTrim(records).map(({ handle: _h, ...rest }) => rest);
    window.localStorage?.setItem(RECENT_FALLBACK_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore restricted storage environments
  }
}

function openRecentDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(RECENT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECENT_STORE_NAME)) {
          db.createObjectStore(RECENT_STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGetAll(db: IDBDatabase): Promise<RecentFileRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(RECENT_STORE_NAME, 'readonly');
      const store = tx.objectStore(RECENT_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as RecentFileRecord[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function mergeRecord(
  existing: RecentFileRecord | undefined,
  update: RecentFileUpdate,
): RecentFileRecord {
  const key = mediaFileKey(update);
  return {
    key,
    name: update.name,
    size: update.size,
    isAudioOnly: update.isAudioOnly ?? existing?.isAudioOnly ?? false,
    duration: update.duration ?? existing?.duration,
    lastTime: update.lastTime !== undefined ? update.lastTime : existing?.lastTime,
    thumbnail: update.thumbnail ?? existing?.thumbnail,
    audioLabel: update.audioLabel !== undefined ? update.audioLabel : existing?.audioLabel,
    subtitleLabel:
      update.subtitleLabel !== undefined ? update.subtitleLabel : existing?.subtitleLabel,
    handle: update.handle ?? existing?.handle,
    updatedAt: update.updatedAt ?? Date.now(),
  };
}

export function loadRecentFilesSync(): RecentFileRecord[] {
  return readFallbackList();
}

export async function loadRecentFiles(): Promise<RecentFileRecord[]> {
  const db = await openRecentDb();
  if (!db) {
    return readFallbackList();
  }
  try {
    const all = await idbGetAll(db);
    db.close();
    if (all.length === 0) {
      return readFallbackList();
    }
    return sortAndTrim(all);
  } catch {
    db.close();
    return readFallbackList();
  }
}

export async function upsertRecentFile(update: RecentFileUpdate): Promise<RecentFileRecord[]> {
  const key = mediaFileKey(update);
  const db = await openRecentDb();

  if (!db) {
    const existingList = readFallbackList();
    const existing = existingList.find((r) => r.key === key);
    const merged = mergeRecord(existing, update);
    const next = sortAndTrim([merged, ...existingList.filter((r) => r.key !== key)]);
    writeFallbackList(next);
    return next;
  }

  try {
    const all = await idbGetAll(db);
    const existing = all.find((r) => r.key === key);
    const merged = mergeRecord(existing, update);
    const sorted = sortAndTrim([merged, ...all.filter((r) => r.key !== key)]);
    const keepKeys = new Set(sorted.map((r) => r.key));
    const evictKeys = all.map((r) => r.key).filter((k) => !keepKeys.has(k));

    await new Promise<void>((resolve) => {
      const tx = db.transaction(RECENT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(RECENT_STORE_NAME);
      try {
        store.put(merged);
      } catch {
        // Fallback if handle cannot be structured-cloned in this browser
        const { handle: _h, ...withoutHandle } = merged;
        store.put(withoutHandle);
      }
      for (const k of evictKeys) {
        store.delete(k);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    db.close();
    writeFallbackList(sorted);
    return sorted;
  } catch {
    db.close();
    const existingList = readFallbackList();
    const existing = existingList.find((r) => r.key === key);
    const merged = mergeRecord(existing, update);
    const next = sortAndTrim([merged, ...existingList.filter((r) => r.key !== key)]);
    writeFallbackList(next);
    return next;
  }
}

export async function removeRecentFile(key: string): Promise<RecentFileRecord[]> {
  const db = await openRecentDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(RECENT_STORE_NAME, 'readwrite');
        tx.objectStore(RECENT_STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      const remaining = sortAndTrim(await idbGetAll(db));
      db.close();
      writeFallbackList(remaining);
      return remaining;
    } catch {
      db.close();
    }
  }
  const next = readFallbackList().filter((r) => r.key !== key);
  writeFallbackList(next);
  return next;
}

export async function clearRecentFiles(): Promise<void> {
  const db = await openRecentDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(RECENT_STORE_NAME, 'readwrite');
        tx.objectStore(RECENT_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore
    } finally {
      db.close();
    }
  }
  try {
    window.localStorage?.removeItem(RECENT_FALLBACK_KEY);
  } catch {
    // Ignore
  }
}

export async function reopenRecentFileHandle(record: RecentFileRecord): Promise<File | null> {
  const handle = record.handle;
  if (!handle || typeof handle.getFile !== 'function') return null;

  try {
    if (typeof handle.queryPermission === 'function') {
      const current = await handle.queryPermission({ mode: 'read' });
      if (current !== 'granted') {
        if (typeof handle.requestPermission !== 'function') return null;
        const requested = await handle.requestPermission({ mode: 'read' });
        if (requested !== 'granted') return null;
      }
    }
    return await handle.getFile();
  } catch {
    return null;
  }
}
