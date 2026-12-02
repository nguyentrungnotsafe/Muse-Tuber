import React, {useEffect, useRef, useState} from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  Download,
  Edit3,
  FileAudio,
  Info,
  ListPlus,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  Share2,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {DownloadTask, MediaItem, Playlist, TimestampNote} from '../types/media';
import {formatDuration, formatFileSize, getMediaKey} from '../utils/youtube';
import {ModalDialog} from './ModalDialog';
import {NativeMediaPlayer, type NativePlayerHandle} from './NativeMediaPlayer';
import {YouTubePlayer, type YouTubePlayerHandle} from './YouTubePlayer';

interface WatchShellProps {
  item: MediaItem;
  mediaSrc: string | null;
  missingLocalFile: boolean;
  initialSeekSec: number;
  savedResumeSec?: number;
  queue: MediaItem[];
  isExpanded: boolean;
  isOnline: boolean;
  isInWatchLater: boolean;
  isOfflineSaved: boolean;
  downloadTask?: DownloadTask;
  playlists: Playlist[];
  notesForMedia: TimestampNote[];
  subtitlesEnabled: boolean;
  volumeGestureEnabled: boolean;
  onExpand: () => void;
  onMinimize: () => void;
  onClose: () => void;
  onSelectQueueItem: (next: MediaItem) => void;
  onToggleWatchLater: (item: MediaItem) => void;
  onAddToPlaylist: (playlistId: string, item: MediaItem) => void;
  onCreateAndAddPlaylist: (name: string, item: MediaItem) => void;
  onSaveNote: (timestampSec: number, text: string) => void;
  onEditNote: (noteId: string, text: string) => void;
  onDeleteNote: (noteId: string) => void;
  onSaveOffline: (item: MediaItem) => void;
  onToggleSubtitles: () => void;
  onAttachSubtitleFile: (file: File) => void;
  onReconnectLocalFile: () => void;
  onTimeUpdate: (currentSec: number, durationSec?: number) => void;
  onDurationDetected: (durationSec: number) => void;
  strings: Record<string, string>;
}

export const WatchShell: React.FC<WatchShellProps> = ({
  item,
  mediaSrc,
  missingLocalFile,
  initialSeekSec,
  savedResumeSec,
  queue,
  isExpanded,
  isOnline,
  isInWatchLater,
  isOfflineSaved,
  downloadTask,
  playlists,
  notesForMedia,
  subtitlesEnabled,
  volumeGestureEnabled,
  onExpand,
  onMinimize,
  onClose,
  onSelectQueueItem,
  onToggleWatchLater,
  onAddToPlaylist,
  onCreateAndAddPlaylist,
  onSaveNote,
  onEditNote,
  onDeleteNote,
  onSaveOffline,
  onToggleSubtitles,
  onAttachSubtitleFile,
  onReconnectLocalFile,
  onTimeUpdate,
  onDurationDetected,
  strings,
}) => {
  const ytHandleRef = useRef<YouTubePlayerHandle | null>(null);
  const nativeHandleRef = useRef<NativePlayerHandle | null>(null);
  const latestTimeRef = useRef<number>(initialSeekSec || 0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1024,
  );

  // Note editor state (captures timestamp BEFORE opening)
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [capturedTimestampSec, setCapturedTimestampSec] = useState(0);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNote, setEditingNote] = useState<{id: string; text: string} | null>(null);

  // Sheets / Modals
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [sourceInfoOpen, setSourceInfoOpen] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    latestTimeRef.current = initialSeekSec || 0;
  }, [item.id, initialSeekSec]);

  const showFeedback = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const getActiveCurrentTime = (): number => {
    if (item.source === 'youtube' && ytHandleRef.current) {
      return ytHandleRef.current.getCurrentTime();
    }
    if (item.source !== 'youtube' && nativeHandleRef.current) {
      return nativeHandleRef.current.getCurrentTime();
    }
    return latestTimeRef.current;
  };

  const seekActivePlayer = (seconds: number) => {
    if (item.source === 'youtube') {
      ytHandleRef.current?.seekTo(seconds);
    } else {
      nativeHandleRef.current?.seekTo(seconds);
    }
    latestTimeRef.current = seconds;
  };

  const handleOpenNoteEditor = () => {
    const snap = Math.max(0, Math.floor(getActiveCurrentTime()));
    setCapturedTimestampSec(snap);
    setNoteDraft('');
    setNoteEditorOpen(true);
  };

  const handleShare = async () => {
    const currentSec = Math.floor(getActiveCurrentTime());
    if (item.source === 'youtube' && item.youtubeId) {
      const shareUrl = `https://www.youtube.com/watch?v=${item.youtubeId}${currentSec > 0 ? `&t=${currentSec}s` : ''}`;
      if (navigator.share) {
        try {
          await navigator.share({title: item.title, url: shareUrl});
          return;
        } catch {
          // Fallback to clipboard
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        showFeedback('Đã sao chép liên kết YouTube kèm mốc thời gian.');
      } catch {
        showFeedback(shareUrl);
      }
      return;
    }

    // Private / Demo local media: never generate a public URL
    const summaryText = `${item.title} · Mốc ${formatDuration(currentSec)}${
      notesForMedia[0] ? `\nGhi chú: ${notesForMedia[0].text}` : ''
    }`;
    if (navigator.share) {
      try {
        await navigator.share({title: item.title, text: summaryText});
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(summaryText);
      showFeedback('Tệp riêng tư trên thiết bị: đã sao chép tên và mốc thời gian.');
    } catch {
      showFeedback(`Đã tạo nội dung chia sẻ: ${item.title} (${formatDuration(currentSec)})`);
    }
  };

  const handlePiPFromSheet = async () => {
    setMoreSheetOpen(false);
    if (!nativeHandleRef.current) return;
    const res = await nativeHandleRef.current.requestPiP();
    if (!res.ok && res.reason) {
      showFeedback(res.reason);
    }
  };

  const mediaKey = getMediaKey(item);
  const canSaveOffline =
    item.source !== 'youtube' &&
    !isOfflineSaved &&
    (item.downloadable || (item.source === 'local' && Boolean(mediaSrc)));

  const canPiP =
    item.source !== 'youtube' &&
    item.mediaKind === 'video' &&
    typeof document !== 'undefined' &&
    Boolean(document.pictureInPictureEnabled);

  const currentIndex = queue.findIndex((q) => getMediaKey(q) === mediaKey);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < queue.length - 1;

  const watchContainerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isExpanded && watchContainerRef.current) {
      watchContainerRef.current.scrollTop = 0;
    }
  }, [isExpanded, item.id]);

  const compactTooSmallForYouTubeMini = viewportWidth < 360;

  return (
    <>
      <section
        ref={watchContainerRef}
        data-testid={isExpanded ? 'watch-expanded' : 'watch-mini'}
        aria-label={isExpanded ? `Đang phát: ${item.title}` : `Trình phát thu nhỏ: ${item.title}`}
        className={
          isExpanded
            ? 'fixed inset-0 z-40 md:left-60 bg-[#FAF9F6] dark:bg-[#0B0B0C] overflow-y-auto pb-[calc(2rem+env(safe-area-inset-bottom))]'
            : 'fixed z-40 left-2 right-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:left-auto md:right-6 md:bottom-5 md:w-[400px] bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] rounded-xl shadow-xl overflow-hidden'
        }
      >
        {/* Top bar when expanded */}
        {isExpanded && (
          <header className="sticky top-0 z-10 h-13 px-4 bg-[#FAF9F6]/95 dark:bg-[#0B0B0C]/95 backdrop-blur-md border-b border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onMinimize}
              aria-label={strings.minimizeInApp}
              className="min-h-[44px] px-2 -ml-2 inline-flex items-center gap-1.5 rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-xs font-semibold"
            >
              <ChevronDown className="w-4 h-4" />
              <span>{strings.minimizeInApp}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng trình phát"
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
            >
              <X className="w-5 h-5" />
            </button>
          </header>
        )}

        {/* Layout container: Full Watch Page vs Compact Mini Dock */}
        <div
          className={
            isExpanded
              ? 'max-w-6xl mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start'
              : 'p-2 flex items-center gap-2.5'
          }
        >
          {/* Primary Column (Single Player Instance + Info/Notes when expanded) */}
          <div className={isExpanded ? 'space-y-4 min-w-0' : 'flex items-center gap-2.5 min-w-0 flex-1'}>
            {/* THE SINGLE PLAYER INSTANCE */}
            <div
              className={
                isExpanded
                  ? 'w-full'
                  : item.source === 'youtube'
                  ? compactTooSmallForYouTubeMini
                    ? 'w-[140px] h-[79px] shrink-0'
                    : 'w-[200px] h-[113px] shrink-0'
                  : item.mediaKind === 'video'
                  ? 'w-24 aspect-video shrink-0'
                  : 'w-12 h-12 shrink-0 rounded-lg overflow-hidden bg-[#1C1C1F] flex items-center justify-center'
              }
            >
              {item.source === 'youtube' && item.youtubeId ? (
                <div className="w-full aspect-video h-full">
                  <YouTubePlayer
                    videoId={item.youtubeId}
                    startSec={initialSeekSec}
                    isOnline={isOnline}
                    isMinimized={!isExpanded}
                    compactTooSmallForMini={compactTooSmallForYouTubeMini}
                    embeddable={item.embeddable}
                    blockedByRegion={item.blockedByRegion}
                    title={item.title}
                    onTimeUpdate={(sec, dur) => {
                      latestTimeRef.current = sec;
                      onTimeUpdate(sec, dur);
                    }}
                    onPlayStateChange={setIsPlaying}
                    onPlayerHandle={(h) => {
                      ytHandleRef.current = h;
                    }}
                    onExpandFromPausedMini={onExpand}
                  />
                </div>
              ) : !isExpanded && item.mediaKind === 'audio' ? (
                <>
                  {/* Keep NativeMediaPlayer mounted inside sr-only/hidden visual shell while rendering compact audio artwork */}
                  <div className="sr-only">
                    <NativeMediaPlayer
                      item={item}
                      mediaSrc={mediaSrc}
                      missingLocalFile={missingLocalFile}
                      isMinimized={true}
                      initialSeekSec={initialSeekSec}
                      savedResumeSec={savedResumeSec}
                      subtitlesEnabled={subtitlesEnabled}
                      volumeGestureEnabled={volumeGestureEnabled}
                      onToggleSubtitles={onToggleSubtitles}
                      onAttachSubtitleFile={onAttachSubtitleFile}
                      onReconnectFile={onReconnectLocalFile}
                      onTimeUpdate={(sec, dur) => {
                        latestTimeRef.current = sec;
                        onTimeUpdate(sec, dur);
                      }}
                      onPlayStateChange={setIsPlaying}
                      onDurationDetected={onDurationDetected}
                      onPlayerHandle={(h) => {
                        nativeHandleRef.current = h;
                      }}
                      onEnded={hasNext ? () => onSelectQueueItem(queue[currentIndex + 1]) : undefined}
                      onPrevTrack={hasPrev ? () => onSelectQueueItem(queue[currentIndex - 1]) : undefined}
                      onNextTrack={hasNext ? () => onSelectQueueItem(queue[currentIndex + 1]) : undefined}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onExpand}
                    aria-label={`Mở trình phát ${item.title}`}
                    className="w-full h-full flex items-center justify-center"
                  >
                    {item.thumbnailUrl ? (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <FileAudio className="w-5 h-5 text-[#F4F4F5]" />
                    )}
                  </button>
                </>
              ) : (
                <NativeMediaPlayer
                  item={item}
                  mediaSrc={mediaSrc}
                  missingLocalFile={missingLocalFile}
                  isMinimized={!isExpanded}
                  initialSeekSec={initialSeekSec}
                  savedResumeSec={savedResumeSec}
                  subtitlesEnabled={subtitlesEnabled}
                  volumeGestureEnabled={volumeGestureEnabled}
                  onToggleSubtitles={onToggleSubtitles}
                  onAttachSubtitleFile={onAttachSubtitleFile}
                  onReconnectFile={onReconnectLocalFile}
                  onTimeUpdate={(sec, dur) => {
                    latestTimeRef.current = sec;
                    onTimeUpdate(sec, dur);
                  }}
                  onPlayStateChange={setIsPlaying}
                  onDurationDetected={onDurationDetected}
                  onPlayerHandle={(h) => {
                    nativeHandleRef.current = h;
                  }}
                  onEnded={hasNext ? () => onSelectQueueItem(queue[currentIndex + 1]) : undefined}
                  onPrevTrack={hasPrev ? () => onSelectQueueItem(queue[currentIndex - 1]) : undefined}
                  onNextTrack={hasNext ? () => onSelectQueueItem(queue[currentIndex + 1]) : undefined}
                />
              )}
            </div>

            {/* Minimized Info + Transport Controls */}
            {!isExpanded && (
              <>
                <button
                  type="button"
                  onClick={onExpand}
                  className="min-w-0 flex-1 text-left py-1"
                  aria-label={`Mở lại ${item.title}`}
                >
                  <p className="text-xs font-semibold truncate text-[#111113] dark:text-[#F4F4F5]">{item.title}</p>
                  <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] truncate">{item.creator}</p>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  {item.source !== 'youtube' && (
                    <button
                      type="button"
                      onClick={() => nativeHandleRef.current?.togglePlay()}
                      aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExpand}
                    aria-label="Mở rộng trình phát"
                    className="min-w-[40px] min-h-[44px] hidden sm:flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Đóng trình phát thu nhỏ"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}

            {/* Expanded Metadata, Actions, Feedback, and Notes */}
            {isExpanded && (
              <>
                <div className="space-y-1.5">
                  <h1 className="font-display text-lg sm:text-xl font-bold leading-snug text-[#111113] dark:text-[#F4F4F5]">
                    {item.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                    <span>{item.creator}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.source === 'youtube'
                        ? 'YouTube'
                        : item.source === 'demo'
                        ? strings.demoBadge
                        : strings.deviceOnlyTag}
                    </span>
                    {item.fileSize && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{formatFileSize(item.fileSize)}</span>
                      </>
                    )}
                    {isOfflineSaved && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{strings.savedOffline}</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Primary Action Row */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleWatchLater(item)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isInWatchLater
                        ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] border-transparent'
                        : 'bg-[#FFFFFF] dark:bg-[#141416] border-[#E4E2DC] dark:border-[#27272A]'
                    }`}
                  >
                    {isInWatchLater ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                    <span>{isInWatchLater ? strings.savedWatchLater : strings.watchLater}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlaylistModalOpen(true)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ListPlus className="w-4 h-4" />
                    <span>{strings.addToPlaylist}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenNoteEditor}
                    data-testid="open-note-editor-btn"
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <StickyNote className="w-4 h-4" />
                    <span>{strings.noteAction}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{strings.shareAction}</span>
                  </button>

                  {canSaveOffline && (
                    <button
                      type="button"
                      disabled={downloadTask?.status === 'downloading'}
                      onClick={() => onSaveOffline(item)}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {downloadTask?.status === 'downloading'
                          ? strings.savingOffline
                          : strings.saveOffline}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setMoreSheetOpen(true)}
                    aria-label={strings.moreActions}
                    className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] inline-flex items-center justify-center"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                {feedbackBanner && (
                  <p className="text-xs px-3 py-2 rounded-lg bg-[#F1F0EC] dark:bg-[#1C1C1F] text-[#111113] dark:text-[#F4F4F5]">
                    {feedbackBanner}
                  </p>
                )}

                {/* Timestamped Notes Section */}
                <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">{strings.notesSectionTitle}</h2>
                    <button
                      type="button"
                      onClick={handleOpenNoteEditor}
                      className="min-h-[36px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
                    >
                      + Lưu mốc hiện tại
                    </button>
                  </div>

                  {/* Inline Note Editor (keeps capturedTimestampSec fixed even if playback continues) */}
                  {noteEditorOpen && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!noteDraft.trim()) return;
                        onSaveNote(capturedTimestampSec, noteDraft.trim());
                        setNoteDraft('');
                        setNoteEditorOpen(false);
                      }}
                      className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                          Mốc đã chụp:{' '}
                          <strong className="font-mono-tabular text-[#111113] dark:text-[#F4F4F5]">
                            {formatDuration(capturedTimestampSec)}
                          </strong>
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        autoFocus
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder={strings.noteInputPlaceholder}
                        aria-label="Nội dung ghi chú theo thời gian"
                        className="w-full p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setNoteEditorOpen(false)}
                          className="min-h-[40px] px-3.5 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
                        >
                          {strings.cancel}
                        </button>
                        <button
                          type="submit"
                          className="min-h-[40px] px-4 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
                        >
                          {strings.save}
                        </button>
                      </div>
                    </form>
                  )}

                  {notesForMedia.length === 0 ? (
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{strings.noNotesYet}</p>
                  ) : (
                    <div className="space-y-2">
                      {notesForMedia.map((note) => (
                        <div
                          key={note.id}
                          className="p-3 rounded-lg bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <button
                              type="button"
                              onClick={() => seekActivePlayer(note.timestampSec)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-mono-tabular font-semibold"
                              aria-label={`Nhảy tới mốc ${formatDuration(note.timestampSec)}`}
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>{formatDuration(note.timestampSec)}</span>
                            </button>
                            <p className="text-sm text-[#111113] dark:text-[#F4F4F5] whitespace-pre-wrap">
                              {note.text}
                            </p>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditingNote({id: note.id, text: note.text})}
                              aria-label="Sửa ghi chú"
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteNote(note.id)}
                              aria-label="Xóa ghi chú"
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Column on Desktop / Below on Mobile: Queue */}
          {isExpanded && queue.length > 0 && (
            <aside className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-3">
              <h2 className="text-sm font-semibold">{strings.queueTitle}</h2>
              <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                {queue.map((qItem) => {
                  const qKey = getMediaKey(qItem);
                  const active = qKey === mediaKey;
                  return (
                    <button
                      key={qKey}
                      type="button"
                      onClick={() => onSelectQueueItem(qItem)}
                      className={`w-full p-2.5 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
                        active
                          ? 'bg-[#F1F0EC] dark:bg-[#1C1C1F] border-[#111113] dark:border-[#F4F4F5]'
                          : 'border-[#E4E2DC] dark:border-[#27272A] hover:bg-[#FAF9F6] dark:hover:bg-[#1C1C1F]'
                      }`}
                    >
                      <div className="w-16 aspect-video rounded overflow-hidden bg-[#1C1C1F] shrink-0">
                        {qItem.thumbnailUrl && (
                          <img
                            src={qItem.thumbnailUrl}
                            alt={qItem.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold line-clamp-2">{qItem.title}</p>
                        <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] truncate">{qItem.creator}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}
        </div>
      </section>

      {/* Overflow Bottom Sheet */}
      <ModalDialog
        isOpen={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="Tùy chọn phát"
        variant="sheet"
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              onMinimize();
            }}
            className="w-full min-h-[48px] px-3 rounded-xl hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] flex items-center gap-3 text-sm font-medium text-left"
          >
            <Minimize2 className="w-4 h-4 shrink-0" />
            <span>{strings.minimizeInApp}</span>
          </button>

          {canPiP && (
            <button
              type="button"
              onClick={handlePiPFromSheet}
              className="w-full min-h-[48px] px-3 rounded-xl hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] flex items-center gap-3 text-sm font-medium text-left"
            >
              <PictureInPicture2 className="w-4 h-4 shrink-0" />
              <span>{strings.pictureInPicture}</span>
            </button>
          )}

          {canSaveOffline && (
            <button
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onSaveOffline(item);
              }}
              className="w-full min-h-[48px] px-3 rounded-xl hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] flex items-center gap-3 text-sm font-medium text-left"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{strings.saveOffline}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              setSourceInfoOpen(true);
            }}
            className="w-full min-h-[48px] px-3 rounded-xl hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] flex items-center gap-3 text-sm font-medium text-left"
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>{strings.sourceInfo}</span>
          </button>
        </div>
      </ModalDialog>

      {/* Add to Playlist Modal */}
      <ModalDialog
        isOpen={playlistModalOpen}
        onClose={() => setPlaylistModalOpen(false)}
        title={strings.addToPlaylist}
        variant="sheet"
      >
        <div className="space-y-4">
          {playlists.length > 0 && (
            <div className="space-y-2">
              {playlists.map((pl) => {
                const alreadyIn = pl.items.some((x) => getMediaKey(x) === mediaKey);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddToPlaylist(pl.id, item);
                      setPlaylistModalOpen(false);
                      showFeedback(`Đã thêm vào “${pl.name}”.`);
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-2 text-left text-sm"
                  >
                    <span className="truncate font-medium">{pl.name}</span>
                    <span className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                      {alreadyIn ? 'Đã có' : '+ Thêm'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newPlaylistName.trim()) return;
              onCreateAndAddPlaylist(newPlaylistName.trim(), item);
              setNewPlaylistName('');
              setPlaylistModalOpen(false);
              showFeedback('Đã tạo danh sách mới và thêm mục này.');
            }}
            className="flex items-center gap-2 pt-2 border-t border-[#E4E2DC] dark:border-[#27272A]"
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="Tên danh sách mới..."
              aria-label="Tên danh sách mới"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-sm"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
            >
              Tạo &amp; Thêm
            </button>
          </form>
        </div>
      </ModalDialog>

      {/* Edit Note Modal inside Watch */}
      <ModalDialog
        isOpen={Boolean(editingNote)}
        onClose={() => setEditingNote(null)}
        title="Sửa ghi chú"
      >
        {editingNote && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingNote.text.trim()) return;
              onEditNote(editingNote.id, editingNote.text.trim());
              setEditingNote(null);
            }}
            className="space-y-4"
          >
            <textarea
              rows={3}
              value={editingNote.text}
              onChange={(e) => setEditingNote({...editingNote, text: e.target.value})}
              aria-label="Nội dung ghi chú"
              className="w-full p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingNote(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
              >
                {strings.cancel}
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
              >
                {strings.save}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Source Info Sheet */}
      <ModalDialog
        isOpen={sourceInfoOpen}
        onClose={() => setSourceInfoOpen(false)}
        title={strings.sourceInfo}
        variant="sheet"
      >
        <div className="space-y-3 text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
          {item.source === 'youtube' ? (
            <>
              <p>
                <strong className="text-[#111113] dark:text-[#F4F4F5]">Trình phát YouTube chính thức:</strong> Nội dung này được phát trực tiếp qua khung nhúng của YouTube.
              </p>
              <p>
                Quảng cáo (nếu xuất hiện trong video), chất lượng hình ảnh và phụ đề bên trong trình phát do YouTube kiểm soát. Muse Tuber không chèn quảng cáo riêng và không tải xuống bản sao ngoại tuyến của video YouTube.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong className="text-[#111113] dark:text-[#F4F4F5]">
                  {item.source === 'demo' ? 'Nội dung mẫu tích hợp' : 'Tệp cá nhân trên thiết bị'}
                </strong>
              </p>
              <p>
                Tệp được phát trực tiếp bằng trình phát gốc của thiết bị. Nếu bạn chọn “Lưu trên thiết bị”, bản sao được lưu trong bộ nhớ ngoại tuyến riêng của trình duyệt và không tải lên máy chủ nào.
              </p>
            </>
          )}
        </div>
      </ModalDialog>
    </>
  );
};
