import type {HistoryEntry, MediaItem, Playlist, TimestampNote} from '../types/media';
import {getMediaKey} from './youtube';

export function movePlaylistItem(items: MediaItem[], index: number, direction: 'up' | 'down'): MediaItem[] {
  if (index < 0 || index >= items.length) return items;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= items.length) return items;
  const next = items.slice();
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function toggleWatchLaterList(list: MediaItem[], item: MediaItem): MediaItem[] {
  const key = getMediaKey(item);
  const exists = list.some((entry) => getMediaKey(entry) === key);
  if (exists) {
    return list.filter((entry) => getMediaKey(entry) !== key);
  }
  return [item, ...list];
}

export function addItemToPlaylist(playlists: Playlist[], playlistId: string, item: MediaItem): Playlist[] {
  const key = getMediaKey(item);
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    if (pl.items.some((existing) => getMediaKey(existing) === key)) {
      return pl;
    }
    return {
      ...pl,
      items: [...pl.items, item],
      updatedAt: Date.now(),
    };
  });
}

export function upsertHistoryEntry(
  history: HistoryEntry[],
  item: MediaItem,
  positionSec: number,
  durationSec?: number,
  now = Date.now(),
): HistoryEntry[] {
  const key = getMediaKey(item);
  const safePos = Math.max(0, Math.floor(positionSec));
  const nextEntry: HistoryEntry = {
    mediaKey: key,
    media: item,
    positionSec: safePos,
    durationSec: durationSec ?? item.durationSec,
    updatedAt: now,
  };
  const filtered = history.filter((h) => h.mediaKey !== key);
  return [nextEntry, ...filtered].slice(0, 100);
}

export function getResumeItems(history: HistoryEntry[]): HistoryEntry[] {
  return history.filter((entry) => {
    if (entry.positionSec < 2) return false;
    if (entry.durationSec && entry.durationSec > 0) {
      const ratio = entry.positionSec / entry.durationSec;
      return ratio < 0.95;
    }
    return true;
  });
}

export function addTimestampNote(
  notes: TimestampNote[],
  params: {
    item: MediaItem;
    timestampSec: number;
    text: string;
    id?: string;
    now?: number;
  },
): TimestampNote[] {
  const trimmed = params.text.trim();
  if (!trimmed) return notes;
  const now = params.now ?? Date.now();
  const note: TimestampNote = {
    id: params.id ?? `note_${now}_${Math.random().toString(36).slice(2, 7)}`,
    mediaKey: getMediaKey(params.item),
    mediaTitle: params.item.title,
    source: params.item.source,
    mediaKind: params.item.mediaKind,
    youtubeId: params.item.youtubeId,
    timestampSec: Math.max(0, Math.floor(params.timestampSec)),
    text: trimmed,
    createdAt: now,
    updatedAt: now,
  };
  return [note, ...notes];
}

export function sortNotesForMedia(notes: TimestampNote[], mediaKey: string): TimestampNote[] {
  return notes
    .filter((n) => n.mediaKey === mediaKey)
    .slice()
    .sort((a, b) => a.timestampSec - b.timestampSec || b.createdAt - a.createdAt);
}

export function mergeGuestAndAccountLibraries(
  account: {
    watchLater: MediaItem[];
    playlists: Playlist[];
    notes: TimestampNote[];
  },
  guest: {
    watchLater: MediaItem[];
    playlists: Playlist[];
    notes: TimestampNote[];
  },
): {
  watchLater: MediaItem[];
  playlists: Playlist[];
  notes: TimestampNote[];
} {
  // Deduplicate watchLater by mediaKey
  const watchMap = new Map<string, MediaItem>();
  for (const item of [...account.watchLater, ...guest.watchLater]) {
    const key = getMediaKey(item);
    if (!watchMap.has(key)) watchMap.set(key, item);
  }

  // Merge playlists by ID or exact normalized name, deduplicating items inside
  const playlistMap = new Map<string, Playlist>();
  for (const pl of account.playlists) {
    playlistMap.set(pl.name.trim().toLowerCase(), {
      ...pl,
      items: pl.items.slice(),
    });
  }
  for (const gpl of guest.playlists) {
    const normName = gpl.name.trim().toLowerCase();
    const existing = playlistMap.get(normName);
    if (!existing) {
      playlistMap.set(normName, {...gpl, items: gpl.items.slice()});
    } else {
      const seenKeys = new Set(existing.items.map((i) => getMediaKey(i)));
      const mergedItems = existing.items.slice();
      for (const item of gpl.items) {
        const key = getMediaKey(item);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          mergedItems.push(item);
        }
      }
      playlistMap.set(normName, {
        ...existing,
        items: mergedItems,
        updatedAt: Math.max(existing.updatedAt, gpl.updatedAt),
      });
    }
  }

  // Preserve distinct timestamped notes (deduplicate only exact mediaKey + timestampSec + text)
  const noteSeen = new Set<string>();
  const mergedNotes: TimestampNote[] = [];
  for (const n of [...account.notes, ...guest.notes]) {
    const sig = `${n.mediaKey}::${n.timestampSec}::${n.text.trim()}`;
    if (!noteSeen.has(sig)) {
      noteSeen.add(sig);
      mergedNotes.push(n);
    }
  }

  return {
    watchLater: Array.from(watchMap.values()),
    playlists: Array.from(playlistMap.values()),
    notes: mergedNotes,
  };
}
