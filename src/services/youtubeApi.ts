import type {YouTubeSearchResult} from '../types/media';

export interface BackendConfigStatus {
  youtubeDiscoveryConfigured: boolean;
  accountSyncConfigured: boolean;
  defaultRegion: string;
}

export interface SearchResponse {
  configured: boolean;
  errorCode?: string;
  message?: string;
  items: YouTubeSearchResult[];
  nextPageToken?: string | null;
}

export interface VideoMetaResponse {
  ok: boolean;
  metadataSource?: 'youtube_api' | 'oembed' | 'fallback';
  errorCode?: string;
  message?: string;
  item?: {
    id: string;
    title: string;
    channelId: string;
    channelTitle: string;
    description?: string;
    thumbnailUrl: string;
    durationSec?: number;
    embeddable: boolean;
    blockedByRegion?: boolean;
  };
}

export interface ChannelResponse {
  configured: boolean;
  errorCode?: string;
  message?: string;
  channel?: {
    id: string;
    title: string;
    description: string;
    thumbnailUrl: string;
  };
  items?: YouTubeSearchResult[];
  nextPageToken?: string | null;
}

export interface PlaylistResponse {
  configured: boolean;
  errorCode?: string;
  message?: string;
  playlist?: {
    id: string;
    title: string;
    description: string;
    channelTitle: string;
    thumbnailUrl: string;
  };
  items?: YouTubeSearchResult[];
  nextPageToken?: string | null;
}

export async function fetchBackendStatus(): Promise<BackendConfigStatus> {
  try {
    const res = await fetch('/api/config/status');
    if (!res.ok) throw new Error('status error');
    return (await res.json()) as BackendConfigStatus;
  } catch {
    return {
      youtubeDiscoveryConfigured: false,
      accountSyncConfigured: false,
      defaultRegion: 'VN',
    };
  }
}

export async function searchYouTube(params: {
  q: string;
  type: 'video' | 'channel' | 'playlist';
  regionCode: string;
  safeSearch: 'strict' | 'moderate' | 'none';
  pageToken?: string;
  signal?: AbortSignal;
}): Promise<SearchResponse> {
  const qs = new URLSearchParams({
    q: params.q,
    type: params.type,
    regionCode: params.regionCode,
    safeSearch: params.safeSearch,
  });
  if (params.pageToken) qs.set('pageToken', params.pageToken);

  const res = await fetch(`/api/youtube/search?${qs.toString()}`, {signal: params.signal});
  return (await res.json()) as SearchResponse;
}

export async function fetchYouTubeVideoMeta(
  videoId: string,
  regionCode: string,
  signal?: AbortSignal,
): Promise<VideoMetaResponse> {
  const qs = new URLSearchParams({id: videoId, regionCode});
  const res = await fetch(`/api/youtube/video?${qs.toString()}`, {signal});
  return (await res.json()) as VideoMetaResponse;
}

export async function fetchYouTubeChannel(
  channelId: string,
  pageToken?: string,
  signal?: AbortSignal,
): Promise<ChannelResponse> {
  const qs = new URLSearchParams({id: channelId});
  if (pageToken) qs.set('pageToken', pageToken);
  const res = await fetch(`/api/youtube/channel?${qs.toString()}`, {signal});
  return (await res.json()) as ChannelResponse;
}

export async function fetchYouTubePlaylist(
  playlistId: string,
  pageToken?: string,
  signal?: AbortSignal,
): Promise<PlaylistResponse> {
  const qs = new URLSearchParams({id: playlistId});
  if (pageToken) qs.set('pageToken', pageToken);
  const res = await fetch(`/api/youtube/playlist?${qs.toString()}`, {signal});
  return (await res.json()) as PlaylistResponse;
}

export async function fetchRecommendedVideos(params: {
  regionCode: string;
  categoryId?: string;
  pageToken?: string;
  signal?: AbortSignal;
}): Promise<SearchResponse> {
  const qs = new URLSearchParams({regionCode: params.regionCode});
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.pageToken) qs.set('pageToken', params.pageToken);
  const res = await fetch(`/api/youtube/recommended?${qs.toString()}`, {signal: params.signal});
  return (await res.json()) as SearchResponse;
}
