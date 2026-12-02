import React, {useEffect, useRef, useState} from 'react';
import {AlertCircle, ArrowLeft, ExternalLink, ListVideo, Search, User, WifiOff} from 'lucide-react';
import type {MediaItem, YouTubeSearchResult} from '../types/media';
import {
  fetchYouTubeChannel,
  fetchYouTubePlaylist,
  fetchYouTubeVideoMeta,
  searchYouTube,
} from '../services/youtubeApi';
import {formatDuration, parseYouTubeInput} from '../utils/youtube';

interface SearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  regionCode: string;
  strictSafeSearch: boolean;
  isOnline: boolean;
  youtubeDiscoveryConfigured: boolean;
  onOpenMedia: (item: MediaItem, startSec?: number, queue?: MediaItem[]) => void;
  strings: Record<string, string>;
}

type SearchFilter = 'video' | 'channel' | 'playlist';

function toMediaItem(result: YouTubeSearchResult): MediaItem {
  return {
    id: result.id,
    youtubeId: result.id,
    source: 'youtube',
    mediaKind: 'video',
    title: result.title,
    creator: result.channelTitle || 'YouTube',
    channelId: result.channelId,
    thumbnailUrl: result.thumbnailUrl,
    durationSec: result.durationSec,
    embeddable: result.embeddable ?? true,
  };
}

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  regionCode,
  strictSafeSearch,
  isOnline,
  youtubeDiscoveryConfigured,
  onOpenMedia,
  strings,
}) => {
  const [filter, setFilter] = useState<SearchFilter>('video');
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unconfiguredNotice, setUnconfiguredNotice] = useState<string | null>(null);

  const [activeChannel, setActiveChannel] = useState<{
    id: string;
    title: string;
    description: string;
    thumbnailUrl: string;
    items: YouTubeSearchResult[];
    nextPageToken: string | null;
  } | null>(null);

  const [activePlaylist, setActivePlaylist] = useState<{
    id: string;
    title: string;
    description: string;
    channelTitle: string;
    items: YouTubeSearchResult[];
    nextPageToken: string | null;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastSubmittedRef = useRef<string>('');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const openDirectVideoById = async (videoId: string, startSec?: number, playlistId?: string) => {
    setErrorMsg(null);
    if (!isOnline) {
      setErrorMsg('Video này cần kết nối mạng. Hãy kiểm tra Wi-Fi hoặc dữ liệu di động.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const res = await fetchYouTubeVideoMeta(videoId, regionCode, controller.signal);
      if (!res.ok || !res.item) {
        setErrorMsg(res.message || 'Không thể mở video YouTube này.');
        return;
      }
      const item: MediaItem = {
        id: res.item.id,
        youtubeId: res.item.id,
        source: 'youtube',
        mediaKind: 'video',
        title: res.item.title,
        creator: res.item.channelTitle || 'YouTube',
        channelId: res.item.channelId,
        playlistId,
        thumbnailUrl: res.item.thumbnailUrl,
        durationSec: res.item.durationSec,
        startSec: startSec || 0,
        embeddable: res.item.embeddable,
        blockedByRegion: res.item.blockedByRegion,
      };
      onOpenMedia(item, startSec || 0);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        // Direct player fallback even if metadata endpoint timed out
        onOpenMedia(
          {
            id: videoId,
            youtubeId: videoId,
            source: 'youtube',
            mediaKind: 'video',
            title: `Video YouTube (${videoId})`,
            creator: 'YouTube',
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            startSec: startSec || 0,
            embeddable: true,
          },
          startSec || 0,
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const openPlaylistById = async (playlistId: string, pageToken?: string) => {
    if (!isOnline) {
      setErrorMsg('Cần kết nối mạng để mở danh sách phát YouTube.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchYouTubePlaylist(playlistId, pageToken, controller.signal);
      if (!res.configured) {
        setUnconfiguredNotice(res.message || 'Chưa cấu hình YOUTUBE_API_KEY để tải danh sách phát.');
        return;
      }
      if (res.errorCode || !res.playlist) {
        setErrorMsg(res.message || 'Không thể tải danh sách phát.');
        return;
      }
      setActiveChannel(null);
      setActivePlaylist((prev) => ({
        id: res.playlist!.id,
        title: res.playlist!.title,
        description: res.playlist!.description,
        channelTitle: res.playlist!.channelTitle,
        items: pageToken && prev ? [...prev.items, ...(res.items || [])] : res.items || [],
        nextPageToken: res.nextPageToken || null,
      }));
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg('Không thể tải danh sách phát lúc này.');
      }
    } finally {
      setLoading(false);
    }
  };

  const openChannelById = async (channelId: string, pageToken?: string) => {
    if (!isOnline) {
      setErrorMsg('Cần kết nối mạng để mở kênh YouTube.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchYouTubeChannel(channelId, pageToken, controller.signal);
      if (!res.configured) {
        setUnconfiguredNotice(res.message || 'Chưa cấu hình YOUTUBE_API_KEY để xem trang kênh.');
        return;
      }
      if (res.errorCode || !res.channel) {
        setErrorMsg(res.message || 'Không thể tải thông tin kênh.');
        return;
      }
      setActivePlaylist(null);
      setActiveChannel((prev) => ({
        ...res.channel!,
        items: pageToken && prev ? [...prev.items, ...(res.items || [])] : res.items || [],
        nextPageToken: res.nextPageToken || null,
      }));
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg('Không thể tải kênh lúc này.');
      }
    } finally {
      setLoading(false);
    }
  };

  const executeKeywordSearch = async (searchText: string, searchFilter: SearchFilter, pageToken?: string) => {
    const signature = `${searchText}::${searchFilter}::${pageToken || ''}`;
    if (loading && lastSubmittedRef.current === signature) {
      return;
    }
    lastSubmittedRef.current = signature;

    if (!isOnline) {
      setErrorMsg('Không thể tìm kiếm YouTube khi đang ngoại tuyến. Hãy dùng mục Ngoại tuyến trong Thư viện.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorMsg(null);
    setUnconfiguredNotice(null);

    try {
      const res = await searchYouTube({
        q: searchText,
        type: searchFilter,
        regionCode,
        safeSearch: strictSafeSearch ? 'strict' : 'moderate',
        pageToken,
        signal: controller.signal,
      });

      if (!res.configured) {
        setUnconfiguredNotice(
          res.message ||
            'Chưa cấu hình YOUTUBE_API_KEY trên máy chủ. Bạn vẫn có thể dán trực tiếp liên kết YouTube ở ô tìm kiếm trên.',
        );
        setResults([]);
        setNextPageToken(null);
        return;
      }

      if (res.errorCode) {
        setErrorMsg(res.message || 'Không thể tìm kiếm lúc này.');
        if (!pageToken) setResults([]);
        return;
      }

      setResults((prev) => (pageToken ? [...prev, ...res.items] : res.items));
      setNextPageToken(res.nextPageToken || null);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg('Lỗi kết nối khi tìm kiếm YouTube.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveChannel(null);
    setActivePlaylist(null);
    setErrorMsg(null);
    setUnconfiguredNotice(null);

    const parsed = parseYouTubeInput(query);
    if (parsed.kind === 'invalid_url') {
      setErrorMsg(parsed.errorMessage || 'Liên kết không hợp lệ.');
      return;
    }
    if (parsed.kind === 'video' && parsed.videoId) {
      openDirectVideoById(parsed.videoId, parsed.startSec, parsed.playlistId);
      return;
    }
    if (parsed.kind === 'playlist' && parsed.playlistId) {
      openPlaylistById(parsed.playlistId);
      return;
    }
    if (!parsed.query) {
      setErrorMsg('Hãy nhập từ khóa tiếng Việt, tiếng Anh hoặc dán liên kết YouTube.');
      return;
    }
    executeKeywordSearch(parsed.query, filter);
  };

  const handleFilterChange = (nextFilter: SearchFilter) => {
    setFilter(nextFilter);
    setActiveChannel(null);
    setActivePlaylist(null);
    const parsed = parseYouTubeInput(query);
    if (parsed.kind === 'search_query' && parsed.query) {
      executeKeywordSearch(parsed.query, nextFilter);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & URL Paste Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <label htmlFor="muse-search-input" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
          {strings.searchInputLabel}
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52525B] dark:text-[#A1A1AA] pointer-events-none" />
            <input
              id="muse-search-input"
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Ví dụ: học tiếng Việt hoặc https://youtu.be/..."
              className="w-full min-h-[46px] pl-10 pr-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-sm text-[#111113] dark:text-[#F4F4F5] placeholder:text-[#71717A]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[46px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold whitespace-nowrap disabled:opacity-60"
          >
            {loading ? 'Đang tìm...' : 'Tìm / Mở'}
          </button>
        </div>

        {/* Filter tabs */}
        <div className="inline-flex items-center p-1 rounded-lg bg-[#F1F0EC] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A]" role="tablist" aria-label="Bộ lọc tìm kiếm">
          {([
            ['video', strings.filterVideo],
            ['channel', strings.filterChannel],
            ['playlist', strings.filterPlaylist],
          ] as [SearchFilter, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => handleFilterChange(key)}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                filter === key
                  ? 'bg-[#FFFFFF] dark:bg-[#27272A] text-[#111113] dark:text-[#F4F4F5] shadow-xs'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F5]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </form>

      {/* Offline indicator */}
      {!isOnline && (
        <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-start gap-3">
          <WifiOff className="w-5 h-5 shrink-0 text-[#52525B] dark:text-[#A1A1AA] mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold">Đang ngoại tuyến</p>
            <p className="text-[#52525B] dark:text-[#A1A1AA]">
              {strings.offlineNeedNetwork}. Bạn vẫn có thể phát các tệp đã lưu trong mục Thư viện &gt; Ngoại tuyến.
            </p>
          </div>
        </div>
      )}

      {/* Validation / API Error */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#111113] dark:border-[#52525B] flex items-start gap-3" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold">Không thể thực hiện yêu cầu</p>
            <p className="text-[#52525B] dark:text-[#A1A1AA]">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Unconfigured Discovery Key Banner */}
      {(unconfiguredNotice || !youtubeDiscoveryConfigured) && !errorMsg && (
        <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-2 text-xs">
          <p className="font-semibold text-[#111113] dark:text-[#F4F4F5]">
            {unconfiguredNotice || 'Tìm kiếm từ khóa cần YOUTUBE_API_KEY trên máy chủ'}
          </p>
          <p className="text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
            Không cần khóa API để xem video: bạn có thể dán trực tiếp liên kết YouTube (youtube.com/watch, youtu.be, Shorts, kèm mốc thời gian ?t=) vào ô trên để phát qua trình phát chính thức.
          </p>
          <div className="pt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const sample = 'https://youtu.be/dQw4w9WgXcQ?t=42';
                onQueryChange(sample);
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] font-medium"
            >
              Điền liên kết mẫu (?t=42)
            </button>
          </div>
        </div>
      )}

      {/* Channel Detail View */}
      {activeChannel && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setActiveChannel(null)}
            className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F5]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại kết quả</span>
          </button>

          <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-start gap-4">
            {activeChannel.thumbnailUrl ? (
              <img
                src={activeChannel.thumbnailUrl}
                alt={activeChannel.title}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-[#F1F0EC] dark:bg-[#1C1C1F] flex items-center justify-center shrink-0">
                <User className="w-6 h-6" />
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-bold">{activeChannel.title}</h2>
              {activeChannel.description && (
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] line-clamp-3">
                  {activeChannel.description}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeChannel.items.map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => openDirectVideoById(vid.id)}
                className="text-left space-y-2 group"
              >
                <div className="aspect-video rounded-xl overflow-hidden bg-[#1C1C1F] border border-[#E4E2DC] dark:border-[#27272A]">
                  {vid.thumbnailUrl && (
                    <img
                      src={vid.thumbnailUrl}
                      alt={vid.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <p className="text-sm font-semibold line-clamp-2">{vid.title}</p>
              </button>
            ))}
          </div>

          {activeChannel.nextPageToken && (
            <button
              type="button"
              disabled={loading}
              onClick={() => openChannelById(activeChannel.id, activeChannel.nextPageToken || undefined)}
              className="w-full min-h-[44px] rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
            >
              {loading ? 'Đang tải...' : strings.loadMore}
            </button>
          )}
        </div>
      )}

      {/* Playlist Detail View */}
      {activePlaylist && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setActivePlaylist(null)}
            className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F5]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại kết quả</span>
          </button>

          <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-1">
            <h2 className="text-base font-bold">{activePlaylist.title}</h2>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              {activePlaylist.channelTitle} · {activePlaylist.items.length} mục
            </p>
          </div>

          <div className="space-y-2">
            {activePlaylist.items.map((vid, idx) => (
              <button
                key={`${vid.id}_${idx}`}
                type="button"
                onClick={() => {
                  const queue = activePlaylist.items.map(toMediaItem);
                  onOpenMedia(queue[idx], 0, queue);
                }}
                className="w-full p-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] hover:border-[#111113] dark:hover:border-[#52525B] flex items-center gap-3 text-left"
              >
                <span className="w-6 text-center text-xs font-mono-tabular text-[#52525B] dark:text-[#A1A1AA]">
                  {idx + 1}
                </span>
                <div className="w-24 aspect-video rounded-lg overflow-hidden bg-[#1C1C1F] shrink-0">
                  {vid.thumbnailUrl && (
                    <img
                      src={vid.thumbnailUrl}
                      alt={vid.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium line-clamp-2">{vid.title}</p>
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] truncate">{vid.channelTitle}</p>
                </div>
              </button>
            ))}
          </div>

          {activePlaylist.nextPageToken && (
            <button
              type="button"
              disabled={loading}
              onClick={() => openPlaylistById(activePlaylist.id, activePlaylist.nextPageToken || undefined)}
              className="w-full min-h-[44px] rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
            >
              {loading ? 'Đang tải...' : strings.loadMore}
            </button>
          )}
        </div>
      )}

      {/* Search Results List */}
      {!activeChannel && !activePlaylist && results.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {results.map((item) => (
              <button
                key={`${item.kind}_${item.id}`}
                type="button"
                onClick={() => {
                  if (item.kind === 'channel') {
                    openChannelById(item.id);
                  } else if (item.kind === 'playlist') {
                    openPlaylistById(item.id);
                  } else {
                    openDirectVideoById(item.id);
                  }
                }}
                className="text-left flex flex-col gap-2 group"
              >
                <div
                  className={`relative overflow-hidden bg-[#E8E6E1] dark:bg-[#1C1C1F] border border-[#E4E2DC] dark:border-[#27272A] ${
                    item.kind === 'channel' ? 'aspect-video flex items-center justify-center rounded-xl' : 'aspect-video rounded-xl'
                  }`}
                >
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className={
                        item.kind === 'channel'
                          ? 'w-20 h-20 rounded-full object-cover'
                          : 'w-full h-full object-cover'
                      }
                    />
                  )}
                  {item.kind === 'video' && item.durationSec !== undefined && (
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono-tabular">
                      {formatDuration(item.durationSec)}
                    </span>
                  )}
                  {item.kind === 'playlist' && (
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-white text-[11px] inline-flex items-center gap-1">
                      <ListVideo className="w-3 h-3" />
                      Danh sách phát
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold line-clamp-2">{item.title}</p>
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] truncate">
                    {item.channelTitle}
                    {item.embeddable === false && ' · Chỉ xem trên YouTube'}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {nextPageToken && (
            <button
              type="button"
              disabled={loading}
              onClick={() => executeKeywordSearch(query.trim(), filter, nextPageToken)}
              className="w-full min-h-[44px] rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
            >
              {loading ? 'Đang tải...' : strings.loadMore}
            </button>
          )}
        </div>
      )}

      {/* Helpful YouTube Attribution note */}
      <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] flex items-center gap-1.5 pt-2">
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        <span>Video YouTube được phát qua trình phát nhúng chính thức của YouTube.</span>
      </p>
    </div>
  );
};
