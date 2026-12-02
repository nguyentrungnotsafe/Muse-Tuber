import type {
  AppSettings,
  HistoryEntry,
  MediaItem,
  OfflineRecord,
  Playlist,
  TimestampNote,
} from '../types/media';
import {getMediaKey} from '../utils/youtube';

const SETTINGS_KEY = 'muse_tuber_settings';
const WATCH_LATER_KEY = 'muse_tuber_watch_later';
const PLAYLISTS_KEY = 'muse_tuber_playlists';
const HISTORY_KEY = 'muse_tuber_history';
const NOTES_KEY = 'muse_tuber_notes';
const LOCAL_META_KEY = 'muse_tuber_local_files_meta';

const DB_NAME = 'muse_tuber_offline_db';
const DB_VERSION = 1;
const STORE_BLOBS = 'offlineBlobs';
const STORE_META = 'offlineMeta';
const STORE_SUBTITLES = 'subtitleTexts';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  language: 'vi',
  regionCode: 'VN',
  strictSafeSearch: true,
  subtitleLanguage: 'vi',
  subtitlesEnabled: true,
  volumeGestureEnabled: true,
  recordHistory: true,
  notificationsEnabled: false,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors on metadata writes
  }
}

export function loadSettings(): AppSettings {
  return {...DEFAULT_SETTINGS, ...safeReadJson<Partial<AppSettings>>(SETTINGS_KEY, {})};
}

export function saveSettings(settings: AppSettings): void {
  safeWriteJson(SETTINGS_KEY, settings);
}

export function loadWatchLater(): MediaItem[] {
  return safeReadJson<MediaItem[]>(WATCH_LATER_KEY, []);
}

export function saveWatchLater(items: MediaItem[]): void {
  safeWriteJson(WATCH_LATER_KEY, items);
}

export function loadPlaylists(): Playlist[] {
  return safeReadJson<Playlist[]>(PLAYLISTS_KEY, []);
}

export function savePlaylists(playlists: Playlist[]): void {
  safeWriteJson(PLAYLISTS_KEY, playlists);
}

export function loadHistory(): HistoryEntry[] {
  return safeReadJson<HistoryEntry[]>(HISTORY_KEY, []);
}

export function saveHistory(history: HistoryEntry[]): void {
  safeWriteJson(HISTORY_KEY, history);
}

export function loadNotes(): TimestampNote[] {
  return safeReadJson<TimestampNote[]>(NOTES_KEY, []);
}

export function saveNotes(notes: TimestampNote[]): void {
  safeWriteJson(NOTES_KEY, notes);
}

export function loadLocalFilesMeta(): MediaItem[] {
  return safeReadJson<MediaItem[]>(LOCAL_META_KEY, []);
}

export function saveLocalFilesMeta(items: MediaItem[]): void {
  safeWriteJson(LOCAL_META_KEY, items);
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB không khả dụng trên trình duyệt này.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, {keyPath: 'mediaKey'});
      }
      if (!db.objectStoreNames.contains(STORE_SUBTITLES)) {
        db.createObjectStore(STORE_SUBTITLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Không thể mở bộ nhớ ngoại tuyến.'));
  });
}

export async function listOfflineRecords(): Promise<OfflineRecord[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const store = tx.objectStore(STORE_META);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as OfflineRecord[]) || [];
        list.sort((a, b) => b.savedAt - a.savedAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getOfflineMediaBlob(
  mediaKey: string,
): Promise<{ok: true; blob: Blob} | {ok: false; reason: 'missing_blob' | 'db_error'}> {
  try {
    const db = await openOfflineDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(mediaKey);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!blob || !(blob instanceof Blob) || blob.size === 0) {
      return {ok: false, reason: 'missing_blob'};
    }
    return {ok: true, blob};
  } catch {
    return {ok: false, reason: 'db_error'};
  }
}

export async function saveSubtitleText(mediaKey: string, vttText: string, label: string, lang: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SUBTITLES, 'readwrite');
    tx.objectStore(STORE_SUBTITLES).put({vttText, label, lang}, mediaKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSubtitleText(
  mediaKey: string,
): Promise<{vttText: string; label: string; lang: string} | null> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SUBTITLES, 'readonly');
      const req = tx.objectStore(STORE_SUBTITLES).get(mediaKey);
      req.onsuccess = () => resolve((req.result as {vttText: string; label: string; lang: string}) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineMedia(params: {
  item: MediaItem;
  sourceBlob?: Blob;
  sourceUrl?: string;
  onProgress?: (loadedBytes: number, totalBytes?: number) => void;
  signal?: AbortSignal;
}): Promise<OfflineRecord> {
  const {item, sourceBlob, sourceUrl, onProgress, signal} = params;
  const mediaKey = getMediaKey(item);

  let finalBlob: Blob;
  if (sourceBlob) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    onProgress?.(sourceBlob.size, sourceBlob.size);
    finalBlob = sourceBlob;
  } else if (sourceUrl) {
    const response = await fetch(sourceUrl, {signal});
    if (!response.ok) {
      throw new Error(`Không thể tải tệp (mã ${response.status}).`);
    }
    const contentLengthHeader = response.headers.get('content-length');
    const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : undefined;
    const validTotal = totalBytes && Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : undefined;

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      onProgress?.(0, validTotal);
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          onProgress?.(loaded, validTotal);
        }
      }
      finalBlob = new Blob(chunks, {type: item.mimeType || response.headers.get('content-type') || 'application/octet-stream'});
    } else {
      onProgress?.(0, validTotal);
      finalBlob = await response.blob();
      onProgress?.(finalBlob.size, finalBlob.size);
    }
  } else {
    throw new Error('Không có nguồn tệp hợp lệ để lưu ngoại tuyến.');
  }

  // Also cache any .vtt subtitles attached to demo/local item so captions work offline
  if (item.subtitles && item.subtitles.length > 0) {
    const firstSub = item.subtitles[0];
    if (firstSub.vttText) {
      await saveSubtitleText(mediaKey, firstSub.vttText, firstSub.label, firstSub.lang);
    } else if (firstSub.url) {
      try {
        const subRes = await fetch(firstSub.url, {signal});
        if (subRes.ok) {
          const text = await subRes.text();
          await saveSubtitleText(mediaKey, text, firstSub.label, firstSub.lang);
        }
      } catch {
        // Subtitle caching is best-effort
      }
    }
  }

  const record: OfflineRecord = {
    mediaKey,
    media: {
      ...item,
      persistenceMode: 'saved',
      fileSize: finalBlob.size,
      mimeType: finalBlob.type || item.mimeType || 'application/octet-stream',
    },
    fileSize: finalBlob.size,
    mimeType: finalBlob.type || item.mimeType || 'application/octet-stream',
    savedAt: Date.now(),
  };

  const db = await openOfflineDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_BLOBS, STORE_META], 'readwrite');
      tx.objectStore(STORE_BLOBS).put(finalBlob, mediaKey);
      tx.objectStore(STORE_META).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Lỗi ghi bộ nhớ ngoại tuyến.'));
      tx.onabort = () => reject(tx.error || new Error('Lưu ngoại tuyến bị gián đoạn.'));
    });
  } catch (err: any) {
    if (err?.name === 'QuotaExceededError' || String(err?.message || '').toLowerCase().includes('quota')) {
      throw new Error('Bộ nhớ trình duyệt không đủ dung lượng. Hãy xóa bớt tệp ngoại tuyến cũ và thử lại.');
    }
    throw err;
  }

  return record;
}

export async function deleteOfflineMedia(mediaKey: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_BLOBS, STORE_META, STORE_SUBTITLES], 'readwrite');
    tx.objectStore(STORE_BLOBS).delete(mediaKey);
    tx.objectStore(STORE_META).delete(mediaKey);
    tx.objectStore(STORE_SUBTITLES).delete(mediaKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineStorageUsage(): Promise<{
  totalSavedBytes: number;
  count: number;
  quotaBytes?: number;
  usageBytes?: number;
}> {
  const records = await listOfflineRecords();
  const totalSavedBytes = records.reduce((acc, rec) => acc + (rec.fileSize || 0), 0);
  let quotaBytes: number | undefined;
  let usageBytes: number | undefined;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota;
      usageBytes = est.usage;
    }
  } catch {
    // Ignore unsupported storage estimate
  }
  return {
    totalSavedBytes,
    count: records.length,
    quotaBytes,
    usageBytes,
  };
}
