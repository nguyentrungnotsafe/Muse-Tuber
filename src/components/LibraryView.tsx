import React, {useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Download,
  Edit3,
  FileAudio,
  Film,
  FolderOpen,
  HardDrive,
  History,
  ListMusic,
  Pause,
  Play,
  Plus,
  StickyNote,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  DownloadTask,
  HistoryEntry,
  LibrarySection,
  MediaItem,
  OfflineRecord,
  Playlist,
  TimestampNote,
} from '../types/media';
import {formatDuration, formatFileSize, getMediaKey} from '../utils/youtube';
import {ModalDialog} from './ModalDialog';

interface LibraryViewProps {
  activeSection: LibrarySection;
  onSectionChange: (section: LibrarySection) => void;
  isOnline: boolean;
  watchLater: MediaItem[];
  playlists: Playlist[];
  history: HistoryEntry[];
  notes: TimestampNote[];
  localFiles: MediaItem[];
  activeLocalUrlMap: Record<string, string>;
  offlineRecords: OfflineRecord[];
  downloadTasks: Record<string, DownloadTask>;
  storageUsage: {totalSavedBytes: number; count: number; quotaBytes?: number; usageBytes?: number};
  recordHistory: boolean;
  onToggleRecordHistory: () => void;
  onOpenMedia: (item: MediaItem, startSec?: number, queue?: MediaItem[]) => void;
  onRemoveWatchLater: (mediaKey: string) => void;
  onCreatePlaylist: (name: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onMovePlaylistItem: (playlistId: string, index: number, dir: 'up' | 'down') => void;
  onRemovePlaylistItem: (playlistId: string, mediaKey: string) => void;
  onRemoveHistoryItem: (mediaKey: string) => void;
  onClearHistory: () => void;
  onEditNote: (noteId: string, newText: string) => void;
  onDeleteNote: (noteId: string) => void;
  onJumpToNote: (note: TimestampNote) => void;
  onImportLocalFiles: (files: FileList, persistOffline: boolean) => void;
  onSaveLocalToOffline: (item: MediaItem) => void;
  onCancelDownload: (mediaKey: string) => void;
  onDeleteOfflineRecord: (mediaKey: string, alsoRemoveFromLocalList: boolean) => void;
  onReconnectLocalFile: (targetMediaKey: string, resumeSec?: number) => void;
  strings: Record<string, string>;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  activeSection,
  onSectionChange,
  isOnline,
  watchLater,
  playlists,
  history,
  notes,
  localFiles,
  activeLocalUrlMap,
  offlineRecords,
  downloadTasks,
  storageUsage,
  recordHistory,
  onToggleRecordHistory,
  onOpenMedia,
  onRemoveWatchLater,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onMovePlaylistItem,
  onRemovePlaylistItem,
  onRemoveHistoryItem,
  onClearHistory,
  onEditNote,
  onDeleteNote,
  onJumpToNote,
  onImportLocalFiles,
  onSaveLocalToOffline,
  onCancelDownload,
  onDeleteOfflineRecord,
  onReconnectLocalFile,
  strings,
}) => {
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renamingPlaylist, setRenamingPlaylist] = useState<{id: string; name: string} | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [editingNote, setEditingNote] = useState<{id: string; text: string} | null>(null);
  const [confirmDeleteOffline, setConfirmDeleteOffline] = useState<OfflineRecord | null>(null);
  const [alsoRemoveLocal, setAlsoRemoveLocal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const filePlayInputRef = useRef<HTMLInputElement | null>(null);
  const fileSaveInputRef = useRef<HTMLInputElement | null>(null);

  const offlineKeySet = new Set(offlineRecords.map((r) => r.mediaKey));

  const sections: {id: LibrarySection; label: string; icon: React.ReactNode; count?: number}[] = [
    {id: 'watchLater', label: strings.libraryWatchLater, icon: <Clock className="w-4 h-4" />, count: watchLater.length},
    {id: 'playlists', label: strings.libraryPlaylists, icon: <ListMusic className="w-4 h-4" />, count: playlists.length},
    {id: 'notes', label: strings.libraryNotes, icon: <StickyNote className="w-4 h-4" />, count: notes.length},
    {id: 'localFiles', label: strings.libraryLocalFiles, icon: <FolderOpen className="w-4 h-4" />, count: localFiles.length},
    {id: 'offline', label: strings.libraryOffline, icon: <HardDrive className="w-4 h-4" />, count: offlineRecords.length},
    {id: 'history', label: strings.libraryHistory, icon: <History className="w-4 h-4" />, count: history.length},
  ];

  // Put offline / local sections easily reachable when offline
  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;
  const taskList = Object.values(downloadTasks);

  const isItemPlayableOffline = (item: MediaItem): boolean => {
    const key = getMediaKey(item);
    if (offlineKeySet.has(key)) return true;
    if (item.source === 'local' && Boolean(activeLocalUrlMap[key])) return true;
    return false;
  };

  const renderMediaListRow = (item: MediaItem, opts?: {extraMeta?: string; onRemove?: () => void}) => {
    const key = getMediaKey(item);
    const offlineOnlyBlocked = !isOnline && !isItemPlayableOffline(item);
    const missingLocal = item.source === 'local' && !activeLocalUrlMap[key] && !offlineKeySet.has(key);

    return (
      <div
        key={key}
        className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center gap-3"
      >
        <button
          type="button"
          onClick={() => (missingLocal ? onReconnectLocalFile(key) : onOpenMedia(item))}
          className="w-24 aspect-video shrink-0 rounded-lg overflow-hidden bg-[#E8E6E1] dark:bg-[#1C1C1F] flex items-center justify-center relative"
          aria-label={`Phát ${item.title}`}
        >
          {item.thumbnailUrl ? (
            <img
              src={item.thumbnailUrl}
              alt={item.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : item.mediaKind === 'audio' ? (
            <FileAudio className="w-5 h-5 text-[#52525B] dark:text-[#A1A1AA]" />
          ) : (
            <Film className="w-5 h-5 text-[#52525B] dark:text-[#A1A1AA]" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <button
            type="button"
            onClick={() => (missingLocal ? onReconnectLocalFile(key) : onOpenMedia(item))}
            className="text-left w-full"
          >
            <p className="text-sm font-semibold line-clamp-2 text-[#111113] dark:text-[#F4F4F5]">{item.title}</p>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] truncate">
              {item.creator}
              {item.source === 'local' && ` · ${strings.deviceOnlyTag}`}
              {opts?.extraMeta ? ` · ${opts.extraMeta}` : ''}
              {offlineOnlyBlocked ? ` · ${strings.offlineNeedNetwork}` : ''}
              {missingLocal ? ' · Cần chọn lại tệp' : ''}
            </p>
          </button>
        </div>

        {opts?.onRemove && (
          <button
            type="button"
            onClick={opts.onRemove}
            aria-label={`Xóa ${item.title}`}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-[#52525B] dark:text-[#A1A1AA]"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs: 2x3 grid on small screens so every section is immediately reachable */}
      <nav aria-label="Các mục trong Thư viện" className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
        {sections.map((sec) => {
          const active = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => {
                onSectionChange(sec.id);
                setSelectedPlaylistId(null);
              }}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-between sm:justify-start gap-2 whitespace-nowrap border transition-colors ${
                active
                  ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] border-transparent'
                  : 'bg-[#FFFFFF] dark:bg-[#141416] text-[#52525B] dark:text-[#A1A1AA] border-[#E4E2DC] dark:border-[#27272A] hover:text-[#111113] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                {sec.icon}
                <span className="truncate">{sec.label}</span>
              </span>
              {typeof sec.count === 'number' && sec.count > 0 && (
                <span className="font-mono-tabular opacity-75 shrink-0">{sec.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {!isOnline && (
        <div className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Đang ngoại tuyến — Tệp cá nhân và mục Ngoại tuyến vẫn phát bình thường.</span>
          </div>
          {activeSection !== 'offline' && (
            <button
              type="button"
              onClick={() => onSectionChange('offline')}
              className="min-h-[36px] px-3 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold whitespace-nowrap"
            >
              Mở Ngoại tuyến
            </button>
          )}
        </div>
      )}

      {/* 1. WATCH LATER */}
      {activeSection === 'watchLater' && (
        <section className="space-y-3" aria-label={strings.libraryWatchLater}>
          {watchLater.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-center space-y-1">
              <p className="text-sm font-semibold">Danh sách Xem sau đang trống</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Chạm nút “Xem sau” trên bất kỳ video hay tệp nào để lưu lại xem khi rảnh.
              </p>
            </div>
          ) : (
            watchLater.map((item) =>
              renderMediaListRow(item, {
                onRemove: () => onRemoveWatchLater(getMediaKey(item)),
              }),
            )
          )}
        </section>
      )}

      {/* 2. PLAYLISTS */}
      {activeSection === 'playlists' && (
        <section className="space-y-4" aria-label={strings.libraryPlaylists}>
          {!activePlaylist ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newPlaylistName.trim()) return;
                  onCreatePlaylist(newPlaylistName.trim());
                  setNewPlaylistName('');
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Tên danh sách phát mới..."
                  aria-label="Tên danh sách phát mới"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{strings.createPlaylist}</span>
                </button>
              </form>

              {playlists.length === 0 ? (
                <div className="p-8 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-center space-y-1">
                  <p className="text-sm font-semibold">Chưa có danh sách phát cá nhân</p>
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                    Tạo danh sách để gom video YouTube và tệp cá nhân theo chủ đề học tập hoặc giải trí.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {playlists.map((pl) => (
                    <div
                      key={pl.id}
                      className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPlaylistId(pl.id)}
                        className="flex-1 min-w-0 text-left space-y-0.5"
                      >
                        <p className="text-sm font-semibold truncate">{pl.name}</p>
                        <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular">
                          {pl.items.length} mục
                        </p>
                      </button>
                      <div className="flex items-center gap-1">
                        {pl.items.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenMedia(pl.items[0], 0, pl.items)}
                            aria-label={`Phát danh sách ${pl.name}`}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                          >
                            <Play className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setRenamingPlaylist({id: pl.id, name: pl.name})}
                          aria-label={`Đổi tên ${pl.name}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePlaylist(pl.id)}
                          aria-label={`Xóa danh sách ${pl.name}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistId(null)}
                  className="min-h-[40px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium"
                >
                  ← Tất cả danh sách phát
                </button>
                {activePlaylist.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenMedia(activePlaylist.items[0], 0, activePlaylist.items)}
                    className="min-h-[40px] px-4 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Phát tất cả</span>
                  </button>
                )}
              </div>

              <h3 className="text-base font-bold">{activePlaylist.name}</h3>

              {activePlaylist.items.length === 0 ? (
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  Danh sách này chưa có mục nào. Mở một video hoặc tệp và chọn “Thêm vào danh sách”.
                </p>
              ) : (
                <div className="space-y-2">
                  {activePlaylist.items.map((item, idx) => {
                    const key = getMediaKey(item);
                    return (
                      <div
                        key={key}
                        className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center gap-3"
                      >
                        <span className="w-5 text-xs font-mono-tabular text-[#52525B] dark:text-[#A1A1AA] text-center">
                          {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenMedia(item, 0, activePlaylist.items)}
                          className="flex-1 min-w-0 text-left space-y-0.5"
                        >
                          <p className="text-sm font-semibold line-clamp-1">{item.title}</p>
                          <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] truncate">
                            {item.creator}
                            {item.source === 'local' && ` · ${strings.deviceOnlyTag}`}
                          </p>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMovePlaylistItem(activePlaylist.id, idx, 'up')}
                            aria-label={`Di chuyển ${item.title} lên`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] disabled:opacity-30"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activePlaylist.items.length - 1}
                            onClick={() => onMovePlaylistItem(activePlaylist.id, idx, 'down')}
                            aria-label={`Di chuyển ${item.title} xuống`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] disabled:opacity-30"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemovePlaylistItem(activePlaylist.id, key)}
                            aria-label={`Xóa ${item.title} khỏi danh sách`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. TIMESTAMPED NOTES */}
      {activeSection === 'notes' && (
        <section className="space-y-3" aria-label={strings.libraryNotes}>
          {notes.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-center space-y-1">
              <p className="text-sm font-semibold">Chưa có ghi chú theo thời gian</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{strings.noNotesYet}</p>
            </div>
          ) : (
            notes.map((note) => {
              const missingLocal =
                note.source === 'local' && !activeLocalUrlMap[note.mediaKey] && !offlineKeySet.has(note.mediaKey);

              return (
                <div
                  key={note.id}
                  className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] truncate">
                        {note.mediaTitle}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          missingLocal
                            ? onReconnectLocalFile(note.mediaKey, note.timestampSec)
                            : onJumpToNote(note)
                        }
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-md bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-mono-tabular font-semibold"
                        aria-label={`Mở tại mốc ${formatDuration(note.timestampSec)}`}
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{formatDuration(note.timestampSec)}</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingNote({id: note.id, text: note.text})}
                        aria-label="Sửa ghi chú"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(note.id)}
                        aria-label="Xóa ghi chú"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-[#111113] dark:text-[#F4F4F5] whitespace-pre-wrap">{note.text}</p>
                  {missingLocal && (
                    <button
                      type="button"
                      onClick={() => onReconnectLocalFile(note.mediaKey, note.timestampSec)}
                      className="text-xs font-semibold underline underline-offset-2 text-[#111113] dark:text-[#F4F4F5]"
                    >
                      Tệp cá nhân chưa nạp lại · Chọn lại tệp trên máy để nhảy tới {formatDuration(note.timestampSec)}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* 4. LOCAL FILES */}
      {activeSection === 'localFiles' && (
        <section className="space-y-4" aria-label={strings.libraryLocalFiles}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) onImportLocalFiles(e.dataTransfer.files, false);
            }}
            className={`p-5 rounded-xl border space-y-3 ${
              isDragging
                ? 'bg-[#F1F0EC] dark:bg-[#1C1C1F] border-[#111113] dark:border-[#F4F4F5]'
                : 'bg-[#FFFFFF] dark:bg-[#141416] border-[#E4E2DC] dark:border-[#27272A]'
            }`}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">Thêm tệp âm thanh hoặc video từ thiết bị</h3>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Kéo thả tệp vào đây (trên máy tính) hoặc chọn từ thiết bị. “Mở để phát” chỉ giữ trong phiên hiện tại; “Lưu trên thiết bị” chép bản sao vào bộ nhớ ngoại tuyến.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={filePlayInputRef}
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
                ref={fileSaveInputRef}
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
                onClick={() => filePlayInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
              >
                {strings.openToPlayOnly}
              </button>
              <button
                type="button"
                onClick={() => fileSaveInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
              >
                {strings.saveOffline}
              </button>
            </div>
          </div>

          {localFiles.length === 0 ? (
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] px-1">
              Chưa có tệp cá nhân nào được mở. Tệp bạn nhập luôn được giữ riêng tư trên thiết bị này.
            </p>
          ) : (
            <div className="space-y-2.5">
              {localFiles.map((item) => {
                const key = getMediaKey(item);
                const isSaved = offlineKeySet.has(key);
                const isLoadedInSession = Boolean(activeLocalUrlMap[key]);
                return (
                  <div
                    key={key}
                    className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        isLoadedInSession || isSaved ? onOpenMedia(item) : onReconnectLocalFile(key)
                      }
                      className="flex-1 min-w-0 text-left space-y-1"
                    >
                      <p className="text-sm font-semibold truncate">{item.title}</p>
                      <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular truncate">
                        {item.mediaKind === 'audio' ? 'Âm thanh' : 'Video'}
                        {item.mimeType ? ` · ${item.mimeType}` : ''}
                        {item.fileSize ? ` · ${formatFileSize(item.fileSize)}` : ''}
                        {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ''}
                        {isSaved ? ' · Đã lưu trên thiết bị' : isLoadedInSession ? ' · Đang mở tạm thời' : ' · Cần chọn lại tệp'}
                      </p>
                    </button>
                    <div className="flex items-center gap-2">
                      {!isSaved && isLoadedInSession && (
                        <button
                          type="button"
                          onClick={() => onSaveLocalToOffline(item)}
                          className="min-h-[40px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Lưu ngoại tuyến</span>
                        </button>
                      )}
                      {!isSaved && !isLoadedInSession && (
                        <button
                          type="button"
                          onClick={() => onReconnectLocalFile(key)}
                          className="min-h-[40px] px-3 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
                        >
                          Chọn lại tệp
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 5. OFFLINE DOWNLOADS */}
      {activeSection === 'offline' && (
        <section className="space-y-4" aria-label={strings.libraryOffline}>
          <div className="p-4 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Bộ nhớ ngoại tuyến trên thiết bị</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular">
                Đã lưu {storageUsage.count} tệp · {formatFileSize(storageUsage.totalSavedBytes)}
                {storageUsage.quotaBytes ? ` / ${formatFileSize(storageUsage.quotaBytes)} khả dụng` : ''}
              </p>
            </div>
          </div>

          {/* Active or failed tasks */}
          {taskList.length > 0 && (
            <div className="space-y-2">
              {taskList.map((task) => {
                const pct =
                  task.totalBytes && task.totalBytes > 0
                    ? Math.min(100, Math.round((task.loadedBytes / task.totalBytes) * 100))
                    : null;
                return (
                  <div
                    key={task.mediaKey}
                    className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{task.title}</p>
                        <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular">
                          {task.status === 'downloading' &&
                            `${strings.savingOffline}${pct !== null ? ` · ${pct}% (${formatFileSize(task.loadedBytes)} / ${formatFileSize(task.totalBytes)})` : '...'}`}
                          {task.status === 'saved' && strings.savedOffline}
                          {task.status === 'failed' && `${strings.saveOfflineFailed}: ${task.errorMessage || ''}`}
                        </p>
                      </div>
                      {task.status === 'downloading' && (
                        <button
                          type="button"
                          onClick={() => onCancelDownload(task.mediaKey)}
                          aria-label={`Hủy lưu ${task.title}`}
                          className="min-h-[36px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium"
                        >
                          {strings.cancel}
                        </button>
                      )}
                    </div>
                    {task.status === 'downloading' && (
                      <div className="w-full h-1.5 rounded-full bg-[#E4E2DC] dark:bg-[#27272A] overflow-hidden">
                        {pct !== null ? (
                          <div
                            className="h-full bg-[#111113] dark:bg-[#F4F4F5] transition-all"
                            style={{width: `${pct}%`}}
                          />
                        ) : (
                          <div className="h-full w-1/3 bg-[#111113] dark:bg-[#F4F4F5] animate-pulse" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {offlineRecords.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] text-center space-y-1">
              <p className="text-sm font-semibold">Chưa có tệp nào được lưu ngoại tuyến</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Lưu các bản mẫu ở Trang chủ hoặc nhập tệp cá nhân với tùy chọn “Lưu trên thiết bị” để nghe xem ngay cả khi bật chế độ máy bay.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {offlineRecords.map((rec) => (
                <div
                  key={rec.mediaKey}
                  className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenMedia(rec.media)}
                    className="w-24 aspect-video shrink-0 rounded-lg overflow-hidden bg-[#E8E6E1] dark:bg-[#1C1C1F] flex items-center justify-center"
                    aria-label={`Phát ngoại tuyến ${rec.media.title}`}
                  >
                    {rec.media.thumbnailUrl ? (
                      <img
                        src={rec.media.thumbnailUrl}
                        alt={rec.media.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : rec.media.mediaKind === 'audio' ? (
                      <FileAudio className="w-5 h-5" />
                    ) : (
                      <Film className="w-5 h-5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMedia(rec.media)}
                    className="flex-1 min-w-0 text-left space-y-0.5"
                  >
                    <p className="text-sm font-semibold line-clamp-2">{rec.media.title}</p>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular">
                      {strings.savedOffline} · {formatFileSize(rec.fileSize)}
                      {rec.media.durationSec ? ` · ${formatDuration(rec.media.durationSec)}` : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlsoRemoveLocal(false);
                      setConfirmDeleteOffline(rec);
                    }}
                    aria-label={`Xóa bản ngoại tuyến ${rec.media.title}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. HISTORY */}
      {activeSection === 'history' && (
        <section className="space-y-4" aria-label={strings.libraryHistory}>
          <div className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleRecordHistory}
              className="min-h-[40px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium inline-flex items-center gap-2"
            >
              {recordHistory ? <Pause className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
              <span>{recordHistory ? 'Tạm dừng ghi lịch sử' : 'Đã tạm dừng · Bật lại lịch sử'}</span>
            </button>

            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearHistory(true)}
                className="min-h-[40px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F]"
              >
                Xóa toàn bộ lịch sử
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] px-1">
              Lịch sử phát đang trống.
            </p>
          ) : (
            <div className="space-y-2.5">
              {history.map((entry) =>
                renderMediaListRow(entry.media, {
                  extraMeta: `Đã phát ${formatDuration(entry.positionSec)}`,
                  onRemove: () => onRemoveHistoryItem(entry.mediaKey),
                }),
              )}
            </div>
          )}
        </section>
      )}

      {/* Rename Playlist Modal */}
      <ModalDialog
        isOpen={Boolean(renamingPlaylist)}
        onClose={() => setRenamingPlaylist(null)}
        title="Đổi tên danh sách phát"
      >
        {renamingPlaylist && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!renamingPlaylist.name.trim()) return;
              onRenamePlaylist(renamingPlaylist.id, renamingPlaylist.name.trim());
              setRenamingPlaylist(null);
            }}
            className="space-y-4"
          >
            <input
              type="text"
              value={renamingPlaylist.name}
              onChange={(e) => setRenamingPlaylist({...renamingPlaylist, name: e.target.value})}
              aria-label="Tên danh sách phát"
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingPlaylist(null)}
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

      {/* Edit Note Modal */}
      <ModalDialog
        isOpen={Boolean(editingNote)}
        onClose={() => setEditingNote(null)}
        title="Chỉnh sửa ghi chú"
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

      {/* Confirm Clear History */}
      <ModalDialog
        isOpen={confirmClearHistory}
        onClose={() => setConfirmClearHistory(false)}
        title="Xóa toàn bộ lịch sử xem?"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
            Hành động này sẽ xóa toàn bộ danh sách lịch sử phát và vị trí xem tiếp trên thiết bị này. Các ghi chú theo thời gian và danh sách phát vẫn được giữ nguyên.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearHistory(false)}
              className="min-h-[44px] px-4 rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
            >
              {strings.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                onClearHistory();
                setConfirmClearHistory(false);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
            >
              Xóa lịch sử
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Delete Offline */}
      <ModalDialog
        isOpen={Boolean(confirmDeleteOffline)}
        onClose={() => setConfirmDeleteOffline(null)}
        title="Xóa bản lưu ngoại tuyến?"
      >
        {confirmDeleteOffline && (
          <div className="space-y-4">
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
              Xóa bản lưu của “{confirmDeleteOffline.media.title}” sẽ giải phóng{' '}
              <span className="font-mono-tabular font-semibold">{formatFileSize(confirmDeleteOffline.fileSize)}</span> dữ liệu đã lưu trên thiết bị. Các ghi chú theo thời gian vẫn được giữ nguyên.
            </p>
            {confirmDeleteOffline.media.source === 'local' && (
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoRemoveLocal}
                  onChange={(e) => setAlsoRemoveLocal(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Đồng thời xóa mục này khỏi danh sách “Tệp của tôi”</span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOffline(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[#E4E2DC] dark:border-[#27272A] text-xs font-semibold"
              >
                {strings.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteOfflineRecord(confirmDeleteOffline.mediaKey, alsoRemoveLocal);
                  setConfirmDeleteOffline(null);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
              >
                {strings.delete}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
