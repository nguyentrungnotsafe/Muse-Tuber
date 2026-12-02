export type MediaSource = 'youtube' | 'local' | 'demo';
export type MediaKind = 'video' | 'audio';
export type ThemePreference = 'dark' | 'light' | 'system';
export type AppLanguage = 'vi' | 'en';
export type NavTab = 'home' | 'search' | 'library' | 'settings';
export type LibrarySection = 'watchLater' | 'playlists' | 'history' | 'notes' | 'localFiles' | 'offline';

export interface SubtitleTrack {
  id: string;
  label: string;
  lang: string;
  url?: string;
  vttText?: string;
}

export interface MediaItem {
  id: string;
  source: MediaSource;
  mediaKind: MediaKind;
  title: string;
  creator: string;
  thumbnailUrl?: string;
  durationSec?: number;
  youtubeId?: string;
  channelId?: string;
  playlistId?: string;
  startSec?: number;
  embeddable?: boolean;
  blockedByRegion?: boolean;
  demoUrl?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  downloadable?: boolean;
  isDemo?: boolean;
  persistenceMode?: 'temporary' | 'saved';
  subtitles?: SubtitleTrack[];
}

export interface TimestampNote {
  id: string;
  mediaKey: string;
  mediaTitle: string;
  source: MediaSource;
  mediaKind: MediaKind;
  youtubeId?: string;
  timestampSec: number;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  items: MediaItem[];
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  mediaKey: string;
  media: MediaItem;
  positionSec: number;
  durationSec?: number;
  updatedAt: number;
}

export interface OfflineRecord {
  mediaKey: string;
  media: MediaItem;
  fileSize: number;
  mimeType: string;
  savedAt: number;
}

export type DownloadStatus = 'downloading' | 'saved' | 'failed';

export interface DownloadTask {
  mediaKey: string;
  title: string;
  status: DownloadStatus;
  loadedBytes: number;
  totalBytes?: number;
  errorMessage?: string;
}

export interface AppSettings {
  theme: ThemePreference;
  language: AppLanguage;
  regionCode: string;
  strictSafeSearch: boolean;
  subtitleLanguage: string;
  subtitlesEnabled: boolean;
  volumeGestureEnabled: boolean;
  recordHistory: boolean;
  notificationsEnabled: boolean;
}

export interface YouTubeSearchResult {
  id: string;
  kind: 'video' | 'channel' | 'playlist';
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  durationSec?: number;
  embeddable?: boolean;
}
