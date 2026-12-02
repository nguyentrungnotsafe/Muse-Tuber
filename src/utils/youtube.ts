import type {MediaItem} from '../types/media';

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;

export interface ParsedYouTubeInput {
  kind: 'video' | 'playlist' | 'invalid_url' | 'search_query';
  videoId?: string;
  playlistId?: string;
  startSec?: number;
  query?: string;
  errorMessage?: string;
}

export function parseYouTubeTimestamp(raw: string | null | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().toLowerCase();
  if (/^\d+$/.test(cleaned)) {
    return Math.max(0, Number.parseInt(cleaned, 10));
  }
  const match = cleaned.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match) return 0;
  const h = Number.parseInt(match[1] || '0', 10);
  const m = Number.parseInt(match[2] || '0', 10);
  const s = Number.parseInt(match[3] || '0', 10);
  const total = h * 3600 + m * 60 + s;
  return Number.isFinite(total) && total > 0 ? total : 0;
}

export function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^(?:www\.|m\.|music\.)?youtu(?:\.be|be\.com)\//i.test(trimmed) ||
    /^[a-z0-9-]+\.[a-z]{2,}\//i.test(trimmed)
  );
}

export function parseYouTubeInput(rawInput: string): ParsedYouTubeInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {kind: 'search_query', query: ''};
  }

  if (!looksLikeUrl(trimmed)) {
    return {kind: 'search_query', query: trimmed};
  }

  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return {
      kind: 'invalid_url',
      errorMessage: 'Liên kết không đúng định dạng. Vui lòng dán liên kết YouTube hợp lệ.',
    };
  }

  const host = url.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return {
      kind: 'invalid_url',
      errorMessage: 'Chỉ hỗ trợ liên kết từ tên miền YouTube chính thức (youtube.com hoặc youtu.be).',
    };
  }

  const startSec = parseYouTubeTimestamp(url.searchParams.get('t') || url.searchParams.get('start'));
  const listParam = url.searchParams.get('list')?.trim() || '';
  const validListId = YOUTUBE_PLAYLIST_ID_RE.test(listParam) ? listParam : undefined;

  if (host === 'youtu.be') {
    const seg = url.pathname.replace(/^\/+/, '').split('/')[0] || '';
    if (YOUTUBE_VIDEO_ID_RE.test(seg)) {
      return {
        kind: 'video',
        videoId: seg,
        playlistId: validListId,
        startSec,
      };
    }
    return {
      kind: 'invalid_url',
      errorMessage: 'Mã video trong liên kết youtu.be không hợp lệ (cần đúng 11 ký tự).',
    };
  }

  const pathParts = url.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
  const vParam = url.searchParams.get('v')?.trim() || '';

  if (url.pathname === '/watch' || pathParts[0] === 'watch') {
    if (YOUTUBE_VIDEO_ID_RE.test(vParam)) {
      return {
        kind: 'video',
        videoId: vParam,
        playlistId: validListId,
        startSec,
      };
    }
    return {
      kind: 'invalid_url',
      errorMessage: 'Liên kết xem YouTube thiếu hoặc sai mã video (?v=...).',
    };
  }

  if (pathParts[0] === 'shorts' || pathParts[0] === 'embed' || pathParts[0] === 'live') {
    const seg = pathParts[1] || '';
    if (YOUTUBE_VIDEO_ID_RE.test(seg)) {
      return {
        kind: 'video',
        videoId: seg,
        playlistId: validListId,
        startSec,
      };
    }
    return {
      kind: 'invalid_url',
      errorMessage: 'Không nhận diện được mã video hợp lệ từ liên kết YouTube này.',
    };
  }

  if (pathParts[0] === 'playlist') {
    if (validListId) {
      return {
        kind: 'playlist',
        playlistId: validListId,
      };
    }
    return {
      kind: 'invalid_url',
      errorMessage: 'Liên kết danh sách phát YouTube thiếu hoặc sai mã list=...',
    };
  }

  return {
    kind: 'invalid_url',
    errorMessage: 'Liên kết YouTube chưa được hỗ trợ. Hãy dùng liên kết video, Shorts hoặc danh sách phát.',
  };
}

export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export function formatFileSize(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getMediaKey(item: Pick<MediaItem, 'source' | 'id' | 'youtubeId'>): string {
  if (item.source === 'youtube') {
    return `yt:${item.youtubeId || item.id}`;
  }
  if (item.source === 'demo') {
    return `demo:${item.id}`;
  }
  return `local:${item.id}`;
}
