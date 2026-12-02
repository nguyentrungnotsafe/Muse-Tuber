import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Compass,
  FolderOpen,
  Link2,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import {fetchRecommendedVideos, fetchYouTubeVideoMeta} from '../services/youtubeApi';
import type {HistoryEntry, MediaItem, YouTubeSearchResult} from '../types/media';
import {formatDuration, getMediaKey, parseYouTubeInput} from '../utils/youtube';
import {MediaCard} from './MediaCard';

interface HomeViewProps {
  personalRecommendations: MediaItem[];
  resumeEntries: HistoryEntry[];
  watchLaterKeys: Set<string>;
  offlineKeys: Set<string>;
  isOnline: boolean;
  regionCode: string;
  youtubeDiscoveryConfigured: boolean;
  backendStatusLoaded: boolean;
  onNavigateToSearch: (initialQuery?: string) => void;
  onOpenMedia: (item: MediaItem, startSec?: number, queue?: MediaItem[]) => void;
  onToggleWatchLater: (item: MediaItem) => void;
  onImportLocalFiles: (files: FileList, persistOffline: boolean) => void;
  strings: Record<string, string>;
}

type RecommendedCategory = '' | '10' | '27' | '28';

const CATEGORY_TABS: {id: RecommendedCategory; label: string}[] = [
  {id: '', label: 'Tất cả'},
  {id: '10', label: 'Âm nhạc'},
  {id: '27', label: 'Giáo dục'},
  {id: '28', label: 'Công nghệ'},
];

const TOPIC_SUGGESTIONS: {category: RecommendedCategory; label: string; query: string}[] = [
  {category: '27', label: 'Những điều thú vị về tiếng Việt', query: 'Những điều thú vị về tiếng Việt'},
  {category: '10', label: 'Nhạc acoustic tập trung không lời', query: 'Nhạc acoustic tập trung không lời'},
  {category: '27', label: 'Kỹ năng ghi chú khi tự học', query: 'Kỹ năng ghi chú khi tự học'},
  {category: '28', label: 'Khoa học và công nghệ đời sống', query: 'Khoa học công nghệ đời sống'},
  {category: '27', label: 'Podcast luyện nghe tiếng Anh', query: 'Podcast luyện nghe tiếng Anh'},
  {category: '10', label: 'Nhạc dân tộc và ngũ cung Việt Nam', query: 'Nhạc ngũ cung Việt Nam'},
];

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

export const HomeView: React.FC<HomeViewProps> = ({
  personalRecommendations,
  resumeEntries,
  watchLaterKeys,
  offlineKeys,
  isOnline,
  regionCode,
  youtubeDiscoveryConfigured,
  backendStatusLoaded,
  onNavigateToSearch,
  onOpenMedia,
  onToggleWatchLater,
  onImportLocalFiles,
  strings,
}) => {
  const fileInputPlayRef = useRef<HTMLInputElement | null>(null);
  const fileInputSaveRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [category, setCategory] = useState<RecommendedCategory>('');
  const [recommendedVideos, setRecommendedVideos] = useState<MediaItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  const [quickLink, setQuickLink] = useState('');
  const [quickLinkError, setQuickLinkError] = useState<string | null>(null);
  const [openingQuickLink, setOpeningQuickLink] = useState(false);

  const loadRecommendations = async (
    cat: RecommendedCategory,
    pageToken?: string,
    append = false,
  ) => {
    if (!youtubeDiscoveryConfigured || !isOnline) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (!append) {
      setRecommendedVideos([]);
      setNextPageToken(null);
    }
    setLoadingRec(true);
    setRecError(null);
    try {
      const res = await fetchRecommendedVideos({
        regionCode,
        categoryId: cat || undefined,
        pageToken,
        signal: controller.signal,
      });
      if (!res.configured) {
        setRecommendedVideos([]);
        setNextPageToken(null);
        return;
      }
      if (res.errorCode) {
        setRecError(res.message || 'Không thể tải đề xuất video.');
        return;
      }
      const mapped = res.items.map(toMediaItem);
      setRecommendedVideos((prev) => (append ? [...prev, ...mapped] : mapped));
      setNextPageToken(res.nextPageToken || null);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setRecError('Không thể kết nối máy chủ để tải đề xuất video.');
      }
    } finally {
      setLoadingRec(false);
    }
  };

  useEffect(() => {
    loadRecommendations(category, undefined, false);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [youtubeDiscoveryConfigured, isOnline, regionCode, category]);

  const handleOpenQuickLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickLinkError(null);
    const parsed = parseYouTubeInput(quickLink);
    if (parsed.kind === 'invalid_url') {
      setQuickLinkError(parsed.errorMessage || 'Liên kết YouTube không hợp lệ.');
      return;
    }
    if (parsed.kind === 'search_query') {
      if (!parsed.query) {
        setQuickLinkError('Hãy dán một liên kết YouTube hoặc nhập từ khóa.');
        return;
      }
      onNavigateToSearch(parsed.query);
      return;
    }
    if (parsed.kind === 'playlist' && parsed.playlistId) {
      onNavigateToSearch(quickLink.trim());
      return;
    }
    if (parsed.kind === 'video' && parsed.videoId) {
      setOpeningQuickLink(true);
      try {
        const res = await fetchYouTubeVideoMeta(parsed.videoId, regionCode);
        if (res.ok && res.item) {
          onOpenMedia(
            {
              id: res.item.id,
              youtubeId: res.item.id,
              source: 'youtube',
              mediaKind: 'video',
              title: res.item.title,
              creator: res.item.channelTitle || 'YouTube',
              channelId: res.item.channelId,
              playlistId: parsed.playlistId,
              thumbnailUrl: res.item.thumbnailUrl,
              durationSec: res.item.durationSec,
              startSec: parsed.startSec || 0,
              embeddable: res.item.embeddable,
              blockedByRegion: res.item.blockedByRegion,
            },
            parsed.startSec || 0,
          );
          setQuickLink('');
        } else {
          setQuickLinkError(res.message || 'Không thể mở video YouTube này.');
        }
      } catch {
        onOpenMedia(
          {
            id: parsed.videoId,
            youtubeId: parsed.videoId,
            source: 'youtube',
            mediaKind: 'video',
            title: `Video YouTube (${parsed.videoId})`,
            creator: 'YouTube',
            thumbnailUrl: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
            startSec: parsed.startSec || 0,
            embeddable: true,
          },
          parsed.startSec || 0,
        );
        setQuickLink('');
      } finally {
        setOpeningQuickLink(false);
      }
    }
  };

  const filteredTopics = category
    ? TOPIC_SUGGESTIONS.filter((t) => t.category === category)
    : TOPIC_SUGGESTIONS;

  return (
    <div className="space-y-8">
      {/* Search entry */}
      <section aria-label={strings.searchPlaceholder}>
        <button
          type="button"
          onClick={() => onNavigateToSearch()}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center gap-3 text-left text-sm text-[#52525B] dark:text-[#A1A1AA] hover:border-[#111113] dark:hover:border-[#52525B] transition-colors"
        >
          <Search className="w-4 h-4 shrink-0 text-[#111113] dark:text-[#F4F4F5]" />
          <span className="truncate">{strings.searchPlaceholder}</span>
        </button>
      </section>

      {/* Xem tiếp (Resume watching/listening) */}
      {resumeEntries.length > 0 && (
        <section className="space-y-3.5" aria-labelledby="heading-resume">
          <h2 id="heading-resume" className="font-display text-lg font-semibold tracking-tight">
            {strings.continueWatching}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {resumeEntries.slice(0, 6).map((entry) => (
              <div
                key={entry.mediaKey}
                className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenMedia(entry.media, entry.positionSec)}
                  className="w-24 aspect-video shrink-0 rounded-lg overflow-hidden bg-[#E8E6E1] dark:bg-[#1C1C1F] relative"
                  aria-label={`Tiếp tục phát ${entry.media.title} từ ${formatDuration(entry.positionSec)}`}
                >
                  {entry.media.thumbnailUrl ? (
                    <img
                      src={entry.media.thumbnailUrl}
                      alt={entry.media.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center">
                      <Play className="w-4 h-4" />
                    </span>
                  )}
                  {entry.durationSec && entry.durationSec > 0 && (
                    <span className="absolute bottom-0 left-0 right-0 h-1 bg-black/40">
                      <span
                        className="block h-full bg-white"
                        style={{
                          width: `${Math.min(100, Math.round((entry.positionSec / entry.durationSec) * 100))}%`,
                        }}
                      />
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1 space-y-1">
                  <button
                    type="button"
                    onClick={() => onOpenMedia(entry.media, entry.positionSec)}
                    className="text-left w-full"
                  >
                    <p className="text-sm font-semibold line-clamp-2 text-[#111113] dark:text-[#F4F4F5]">
                      {entry.media.title}
                    </p>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular mt-0.5">
                      {strings.resumeFrom} {formatDuration(entry.positionSec)}
                    </p>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mở tệp trên máy (Quick local file entry + drag & drop) */}
      <section
        aria-label={strings.openLocalFile}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            onImportLocalFiles(e.dataTransfer.files, false);
          }
        }}
        className={`p-4 sm:p-5 rounded-xl border transition-colors ${
          isDragging
            ? 'bg-[#F1F0EC] dark:bg-[#1C1C1F] border-[#111113] dark:border-[#F4F4F5]'
            : 'bg-[#FFFFFF] dark:bg-[#141416] border-[#E4E2DC] dark:border-[#27272A]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>{strings.openLocalFile}</span>
            </h2>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] max-w-xl">
              {strings.openLocalFileDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputPlayRef}
              type="file"
              accept="video/*,audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) onImportLocalFiles(e.target.files, false);
                e.target.value = '';
              }}
            />
            <input
              ref={fileInputSaveRef}
              type="file"
              accept="video/*,audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) onImportLocalFiles(e.target.files, true);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputPlayRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold whitespace-nowrap"
            >
              {strings.openToPlayOnly}
            </button>
            <button
              type="button"
              onClick={() => fileInputSaveRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-xs font-semibold whitespace-nowrap"
            >
              {strings.saveOffline}
            </button>
          </div>
        </div>
      </section>

      {/* Đề xuất video (Video Recommendations) */}
      <section className="space-y-4" aria-labelledby="heading-recommended">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="heading-recommended" className="font-display text-lg font-semibold tracking-tight flex items-center gap-2">
            <Compass className="w-4 h-4 shrink-0" />
            <span>{strings.recommendedVideos}</span>
          </h2>

          {youtubeDiscoveryConfigured && isOnline && (
            <button
              type="button"
              disabled={loadingRec}
              onClick={() => loadRecommendations(category, undefined, false)}
              className="min-h-[44px] px-3.5 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRec ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Chủ đề đề xuất video"
          className="flex flex-wrap items-center gap-1.5"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] border-transparent'
                    : 'bg-[#FFFFFF] dark:bg-[#141416] text-[#52525B] dark:text-[#A1A1AA] border-[#E4E2DC] dark:border-[#27272A] hover:text-[#111113] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Initial loading skeleton while backend capability check is in flight */}
        {!backendStatusLoaded && isOnline && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-2.5">
                <div className="aspect-video rounded-xl bg-[#E8E6E1] dark:bg-[#1C1C1F] animate-pulse" />
                <div className="h-4 w-4/5 rounded bg-[#E8E6E1] dark:bg-[#1C1C1F] animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-[#E8E6E1] dark:bg-[#1C1C1F] animate-pulse" />
              </div>
            ))}
          </div>
        )}

        {/* Live YouTube Recommendations when API key is configured */}
        {backendStatusLoaded && youtubeDiscoveryConfigured && isOnline && (
          <>
            {recError && (
              <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{recError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadRecommendations(category, undefined, false)}
                  className="min-h-[44px] px-3.5 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold shrink-0"
                >
                  Thử lại
                </button>
              </div>
            )}

            {loadingRec && recommendedVideos.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="space-y-2.5">
                    <div className="aspect-video rounded-xl bg-[#E8E6E1] dark:bg-[#1C1C1F] animate-pulse" />
                    <div className="h-4 w-4/5 rounded bg-[#E8E6E1] dark:bg-[#1C1C1F] animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-[#E8E6E1] dark:bg-[#1C1C1F] animate-pulse" />
                  </div>
                ))}
              </div>
            ) : (
              recommendedVideos.length > 0 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6">
                    {recommendedVideos.map((item) => {
                      const key = getMediaKey(item);
                      const inWatchLater = watchLaterKeys.has(key);
                      return (
                        <MediaCard
                          key={key}
                          item={item}
                          isOnline={isOnline}
                          onSelect={(selected) => onOpenMedia(selected, 0, recommendedVideos)}
                          actionSlot={
                            <button
                              type="button"
                              onClick={() => onToggleWatchLater(item)}
                              aria-label={inWatchLater ? `Bỏ Xem sau ${item.title}` : `Lưu Xem sau ${item.title}`}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-[#52525B] dark:text-[#A1A1AA]"
                            >
                              {inWatchLater ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                            </button>
                          }
                        />
                      );
                    })}
                  </div>

                  {nextPageToken && (
                    <button
                      type="button"
                      disabled={loadingRec}
                      onClick={() => loadRecommendations(category, nextPageToken, true)}
                      className="w-full min-h-[44px] rounded-xl border border-[#E4E2DC] dark:border-[#27272A] hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-xs font-semibold"
                    >
                      {loadingRec ? 'Đang tải...' : strings.loadMore}
                    </button>
                  )}
                </div>
              )
            )}
          </>
        )}

        {/* Personalized library recommendations when available */}
        {personalRecommendations.length > 0 && (
          <div className="space-y-3 pt-1">
            <h3 className="text-sm font-semibold text-[#52525B] dark:text-[#A1A1AA]">
              Từ thư viện của bạn
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6">
              {personalRecommendations.slice(0, 6).map((item) => {
                const key = getMediaKey(item);
                return (
                  <MediaCard
                    key={key}
                    item={item}
                    isOfflineSaved={offlineKeys.has(key)}
                    isOnline={isOnline}
                    onSelect={(selected) => onOpenMedia(selected, 0, personalRecommendations)}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive topic & quick YouTube URL opener when discovery key is not configured or offline */}
        {(!isOnline || (backendStatusLoaded && !youtubeDiscoveryConfigured)) && (
          <div className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {!isOnline
                  ? 'Đang ngoại tuyến — Chọn nội dung đã lưu trong Thư viện hoặc mở tệp trên máy'
                  : 'Gợi ý chủ đề & Mở nhanh liên kết YouTube'}
              </p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                {!isOnline
                  ? 'Khi có mạng trở lại, bạn có thể mở liên kết YouTube hoặc tìm kiếm từ khóa.'
                  : 'Dán liên kết YouTube bất kỳ để phát ngay qua trình phát chính thức, hoặc chọn một chủ đề gợi ý bên dưới. Cấu hình YOUTUBE_API_KEY trên máy chủ sẽ tự động nạp danh sách video thịnh hành theo khu vực Việt Nam.'}
              </p>
            </div>

            {isOnline && (
              <>
                <form onSubmit={handleOpenQuickLink} className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#52525B] dark:text-[#A1A1AA] pointer-events-none" />
                    <input
                      type="text"
                      value={quickLink}
                      onChange={(e) => {
                        setQuickLink(e.target.value);
                        if (quickLinkError) setQuickLinkError(null);
                      }}
                      placeholder="Dán liên kết YouTube (youtube.com, youtu.be, Shorts)..."
                      aria-label="Dán liên kết YouTube để phát ngay"
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-xs sm:text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={openingQuickLink}
                    className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                  >
                    {openingQuickLink ? 'Đang mở...' : 'Phát ngay'}
                  </button>
                </form>

                {quickLinkError && (
                  <p className="text-xs text-[#111113] dark:text-[#F4F4F5]" role="alert">
                    {quickLinkError}
                  </p>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                    Chủ đề gợi ý
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {filteredTopics.map((topic) => (
                      <button
                        key={topic.query}
                        type="button"
                        onClick={() => onNavigateToSearch(topic.query)}
                        className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0B0B0C] hover:border-[#111113] dark:hover:border-[#52525B] text-xs font-medium inline-flex items-center gap-2 text-left"
                      >
                        <Search className="w-3.5 h-3.5 shrink-0" />
                        <span>{topic.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
