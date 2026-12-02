import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FolderHeart, Home, Search, Settings, User, WifiOff} from 'lucide-react';
import {BrandMark} from './components/BrandMark';
import {HomeView} from './components/HomeView';
import {LibraryView} from './components/LibraryView';
import {ModalDialog} from './components/ModalDialog';
import {SearchView} from './components/SearchView';
import {SettingsView} from './components/SettingsView';
import {WatchShell} from './components/WatchShell';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {getStrings} from './services/i18n';
import {
  deleteOfflineMedia,
  getOfflineMediaBlob,
  getOfflineStorageUsage,
  getSubtitleText,
  listOfflineRecords,
  loadHistory,
  loadLocalFilesMeta,
  loadNotes,
  loadPlaylists,
  loadSettings,
  loadWatchLater,
  saveHistory,
  saveLocalFilesMeta,
  saveNotes,
  saveOfflineMedia,
  savePlaylists,
  saveSettings,
  saveSubtitleText,
  saveWatchLater,
} from './services/storage';
import {fetchBackendStatus} from './services/youtubeApi';
import type {
  AppSettings,
  DownloadTask,
  HistoryEntry,
  LibrarySection,
  MediaItem,
  NavTab,
  OfflineRecord,
  Playlist,
  TimestampNote,
} from './types/media';
import {DEMO_COLLECTION} from './utils/demoCatalog';
import {
  addItemToPlaylist,
  addTimestampNote,
  getResumeItems,
  movePlaylistItem,
  sortNotesForMedia,
  toggleWatchLaterList,
  upsertHistoryEntry,
} from './utils/libraryLogic';
import {getMediaKey} from './utils/youtube';

export default function App() {
  const isOnline = useOnlineStatus();

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [librarySection, setLibrarySection] = useState<LibrarySection>('watchLater');
  const [searchQuery, setSearchQuery] = useState('');

  const [watchLater, setWatchLater] = useState<MediaItem[]>(() => loadWatchLater());
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadPlaylists());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [notes, setNotes] = useState<TimestampNote[]>(() => loadNotes());
  const [localFiles, setLocalFiles] = useState<MediaItem[]>(() => loadLocalFilesMeta());

  // Session object URLs for temporary local files & loaded offline blobs
  const [sessionLocalUrls, setSessionLocalUrls] = useState<Record<string, string>>({});
  const sessionLocalBlobsRef = useRef<Record<string, File>>({});
  const [offlineRecords, setOfflineRecords] = useState<OfflineRecord[]>([]);
  const [offlineBlobUrls, setOfflineBlobUrls] = useState<Record<string, string>>({});
  const [downloadTasks, setDownloadTasks] = useState<Record<string, DownloadTask>>({});
  const downloadAbortRef = useRef<Record<string, AbortController>>({});
  const [storageUsage, setStorageUsage] = useState<{
    totalSavedBytes: number;
    count: number;
    quotaBytes?: number;
    usageBytes?: number;
  }>({totalSavedBytes: 0, count: 0});

  const [backendStatus, setBackendStatus] = useState({
    youtubeDiscoveryConfigured: false,
    accountSyncConfigured: false,
    defaultRegion: 'VN',
  });
  const [backendStatusLoaded, setBackendStatusLoaded] = useState(false);

  // Active single-instance player state
  const [activeItem, setActiveItem] = useState<MediaItem | null>(null);
  const [activeQueue, setActiveQueue] = useState<MediaItem[]>([]);
  const [activeStartSec, setActiveStartSec] = useState<number>(0);
  const [isWatchExpanded, setIsWatchExpanded] = useState<boolean>(false);
  const [missingLocalForActive, setMissingLocalForActive] = useState<boolean>(false);

  // Account modal & reconnect local file input
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const reconnectInputRef = useRef<HTMLInputElement | null>(null);
  const reconnectTargetRef = useRef<{mediaKey: string; resumeSec?: number} | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const strings = useMemo(() => getStrings(settings.language), [settings.language]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3800);
  }, []);

  // Theme application (Dark default on first visit, Light, or System)
  useEffect(() => {
    const applyTheme = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const useDark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', useDark);
      document.documentElement.lang = settings.language;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', useDark ? '#0B0B0C' : '#FAF9F6');
      }
    };

    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [settings.theme, settings.language]);

  // Persist core collections
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveWatchLater(watchLater), [watchLater]);
  useEffect(() => savePlaylists(playlists), [playlists]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveNotes(notes), [notes]);
  useEffect(() => saveLocalFilesMeta(localFiles), [localFiles]);

  // Refresh offline metadata & storage stats
  const refreshOfflineState = useCallback(async () => {
    const [records, usage] = await Promise.all([listOfflineRecords(), getOfflineStorageUsage()]);
    setOfflineRecords(records);
    setStorageUsage(usage);
  }, []);

  useEffect(() => {
    refreshOfflineState();
    fetchBackendStatus().then((status) => {
      setBackendStatus(status);
      setBackendStatusLoaded(true);
    });
  }, [refreshOfflineState]);

  // Cleanup all object URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(sessionLocalUrls).forEach((u) => URL.revokeObjectURL(u));
      Object.values(offlineBlobUrls).forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle system/browser Back to minimize Watch View without losing active tab/search
  useEffect(() => {
    const onPopState = () => {
      if (isWatchExpanded) {
        setIsWatchExpanded(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isWatchExpanded]);

  const offlineKeys = useMemo(() => new Set(offlineRecords.map((r) => r.mediaKey)), [offlineRecords]);
  const resumeEntries = useMemo(() => getResumeItems(history), [history]);
  const watchLaterKeys = useMemo(
    () => new Set(watchLater.map((item) => getMediaKey(item))),
    [watchLater],
  );
  const personalRecommendations = useMemo(() => {
    const seen = new Set<string>();
    const combined: MediaItem[] = [];
    const pushUnique = (item: MediaItem) => {
      const key = getMediaKey(item);
      if (seen.has(key)) return;
      seen.add(key);
      combined.push(item);
    };
    watchLater.forEach(pushUnique);
    playlists.forEach((pl) => pl.items.forEach(pushUnique));
    offlineRecords.forEach((rec) => pushUnique(rec.media));
    localFiles.forEach(pushUnique);
    return combined;
  }, [watchLater, playlists, offlineRecords, localFiles]);

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({...prev, ...patch}));
  };

  // Resolve playable source for active item (checking IndexedDB offline copy first!)
  const resolveMediaForPlayback = useCallback(
    async (item: MediaItem): Promise<{itemWithSubs: MediaItem; missingLocal: boolean}> => {
      const key = getMediaKey(item);
      let enriched = item;

      // Check persisted subtitle text in IndexedDB
      const savedSub = await getSubtitleText(key);
      if (savedSub) {
        enriched = {
          ...item,
          subtitles: [
            {
              id: `saved_${key}`,
              label: savedSub.label,
              lang: savedSub.lang,
              vttText: savedSub.vttText,
            },
          ],
        };
      }

      if (item.source === 'youtube') {
        return {itemWithSubs: enriched, missingLocal: false};
      }

      // Check if an offline blob is stored in IndexedDB
      if (offlineKeys.has(key)) {
        if (!offlineBlobUrls[key]) {
          const blobRes = await getOfflineMediaBlob(key);
          if (blobRes.ok) {
            const url = URL.createObjectURL(blobRes.blob);
            setOfflineBlobUrls((prev) => ({...prev, [key]: url}));
          } else {
            // Blob was evicted by browser storage cleanup
            await deleteOfflineMedia(key);
            await refreshOfflineState();
            if (item.source === 'local' && !sessionLocalUrls[key]) {
              showToast('Bản lưu ngoại tuyến đã bị trình duyệt dọn dẹp. Hãy chọn lại tệp trên máy.');
              return {itemWithSubs: enriched, missingLocal: true};
            }
          }
        }
        return {itemWithSubs: enriched, missingLocal: false};
      }

      if (item.source === 'demo') {
        return {itemWithSubs: enriched, missingLocal: false};
      }

      // Local temporary file
      if (sessionLocalUrls[key]) {
        return {itemWithSubs: enriched, missingLocal: false};
      }

      return {itemWithSubs: enriched, missingLocal: true};
    },
    [offlineKeys, offlineBlobUrls, sessionLocalUrls, refreshOfflineState, showToast],
  );

  const handleOpenMedia = useCallback(
    async (item: MediaItem, startSec = 0, queue: MediaItem[] = []) => {
      const {itemWithSubs, missingLocal} = await resolveMediaForPlayback(item);
      setActiveItem(itemWithSubs);
      setActiveQueue(queue);
      setActiveStartSec(startSec);
      setMissingLocalForActive(missingLocal);
      setIsWatchExpanded(true);
      try {
        window.history.pushState({museWatch: true}, '');
      } catch {
        // ignore
      }
    },
    [resolveMediaForPlayback],
  );

  const handleCloseWatch = () => {
    setActiveItem(null);
    setActiveQueue([]);
    setIsWatchExpanded(false);
    setMissingLocalForActive(false);
  };

  const handleImportLocalFiles = async (files: FileList, persistOffline: boolean) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    let firstOpenedItem: MediaItem | null = null;

    for (const file of fileArray) {
      const isVideo =
        file.type.startsWith('video/') || /\.(mp4|webm|mkv|mov|m4v|ogv)$/i.test(file.name);
      const isAudio =
        file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(file.name);

      if (!isVideo && !isAudio) {
        showToast(`Không hỗ trợ định dạng tệp “${file.name}”. Hãy chọn tệp video hoặc âm thanh.`);
        continue;
      }

      const id = `${file.name}_${file.size}_${file.lastModified}`.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const mediaKind = isVideo ? 'video' : 'audio';
      const item: MediaItem = {
        id,
        source: 'local',
        mediaKind,
        title: file.name.replace(/\.[^.]+$/, ''),
        creator: 'Tệp trên thiết bị',
        fileName: file.name,
        mimeType: file.type || (isVideo ? 'video/mp4' : 'audio/mpeg'),
        fileSize: file.size,
        persistenceMode: persistOffline ? 'saved' : 'temporary',
      };
      const key = getMediaKey(item);

      const prevUrl = sessionLocalUrls[key];
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      const objectUrl = URL.createObjectURL(file);
      sessionLocalBlobsRef.current[key] = file;
      setSessionLocalUrls((prev) => ({...prev, [key]: objectUrl}));

      setLocalFiles((prev) => {
        const filtered = prev.filter((x) => getMediaKey(x) !== key);
        return [item, ...filtered];
      });

      if (persistOffline) {
        await handleSaveOffline(item, file);
      }

      if (!firstOpenedItem) {
        firstOpenedItem = item;
      }
    }

    if (firstOpenedItem) {
      handleOpenMedia(firstOpenedItem);
    }
  };

  const handleSaveOffline = async (item: MediaItem, explicitFile?: Blob) => {
    const key = getMediaKey(item);
    if (item.source === 'youtube') return;
    if (downloadTasks[key]?.status === 'downloading') return;

    const controller = new AbortController();
    downloadAbortRef.current[key] = controller;

    setDownloadTasks((prev) => ({
      ...prev,
      [key]: {
        mediaKey: key,
        title: item.title,
        status: 'downloading',
        loadedBytes: 0,
        totalBytes: item.fileSize,
      },
    }));

    try {
      const sourceBlob = explicitFile || sessionLocalBlobsRef.current[key];
      const sourceUrl = item.source === 'demo' ? item.demoUrl : undefined;
      const record = await saveOfflineMedia({
        item,
        sourceBlob,
        sourceUrl,
        signal: controller.signal,
        onProgress: (loadedBytes, totalBytes) => {
          setDownloadTasks((prev) => ({
            ...prev,
            [key]: {
              mediaKey: key,
              title: item.title,
              status: 'downloading',
              loadedBytes,
              totalBytes,
            },
          }));
        },
      });

      setDownloadTasks((prev) => ({
        ...prev,
        [key]: {
          mediaKey: key,
          title: item.title,
          status: 'saved',
          loadedBytes: record.fileSize,
          totalBytes: record.fileSize,
        },
      }));

      setLocalFiles((prev) =>
        prev.map((f) => (getMediaKey(f) === key ? {...f, persistenceMode: 'saved'} : f)),
      );

      await refreshOfflineState();
      showToast(`Đã lưu “${item.title}” để dùng ngoại tuyến.`);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setDownloadTasks((prev) => {
          const next = {...prev};
          delete next[key];
          return next;
        });
        showToast('Đã hủy lưu ngoại tuyến.');
        return;
      }
      setDownloadTasks((prev) => ({
        ...prev,
        [key]: {
          mediaKey: key,
          title: item.title,
          status: 'failed',
          loadedBytes: 0,
          errorMessage: err?.message || 'Lưu không thành công.',
        },
      }));
      showToast(err?.message || 'Lưu ngoại tuyến không thành công.');
    } finally {
      delete downloadAbortRef.current[key];
    }
  };

  const handleCancelDownload = (mediaKey: string) => {
    downloadAbortRef.current[mediaKey]?.abort();
  };

  const handleDeleteOfflineRecord = async (mediaKey: string, alsoRemoveFromLocalList: boolean) => {
    await deleteOfflineMedia(mediaKey);
    if (offlineBlobUrls[mediaKey]) {
      URL.revokeObjectURL(offlineBlobUrls[mediaKey]);
      setOfflineBlobUrls((prev) => {
        const next = {...prev};
        delete next[mediaKey];
        return next;
      });
    }
    if (alsoRemoveFromLocalList) {
      setLocalFiles((prev) => prev.filter((item) => getMediaKey(item) !== mediaKey));
    } else {
      setLocalFiles((prev) =>
        prev.map((item) =>
          getMediaKey(item) === mediaKey ? {...item, persistenceMode: 'temporary'} : item,
        ),
      );
    }
    await refreshOfflineState();
    showToast('Đã xóa bản lưu ngoại tuyến khỏi thiết bị.');
  };

  const handleReconnectLocalFile = (targetMediaKey: string, resumeSec?: number) => {
    reconnectTargetRef.current = {mediaKey: targetMediaKey, resumeSec};
    reconnectInputRef.current?.click();
  };

  const handleReconnectInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = reconnectTargetRef.current;
    reconnectTargetRef.current = null;
    if (!file || !target) return;

    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mkv|mov|m4v)$/i.test(file.name);
    const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(file.name);
    if (!isVideo && !isAudio) {
      showToast('Vui lòng chọn tệp video hoặc âm thanh hợp lệ.');
      return;
    }

    const url = URL.createObjectURL(file);
    const prevUrl = sessionLocalUrls[target.mediaKey];
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    sessionLocalBlobsRef.current[target.mediaKey] = file;
    setSessionLocalUrls((prev) => ({...prev, [target.mediaKey]: url}));

    const matchedLocal =
      localFiles.find((f) => getMediaKey(f) === target.mediaKey) ||
      history.find((h) => h.mediaKey === target.mediaKey)?.media;

    const restoredItem: MediaItem = matchedLocal || {
      id: target.mediaKey.replace(/^local:/, ''),
      source: 'local',
      mediaKind: isVideo ? 'video' : 'audio',
      title: file.name.replace(/\.[^.]+$/, ''),
      creator: 'Tệp trên thiết bị',
      fileName: file.name,
      mimeType: file.type,
      fileSize: file.size,
      persistenceMode: 'temporary',
    };

    const savedPos =
      target.resumeSec ??
      history.find((h) => h.mediaKey === target.mediaKey)?.positionSec ??
      0;

    setMissingLocalForActive(false);
    await handleOpenMedia(restoredItem, savedPos);
  };

  // Active Media URL resolution (prefers offline IndexedDB blob -> session file -> demo URL)
  const activeMediaSrc = useMemo(() => {
    if (!activeItem) return null;
    if (activeItem.source === 'youtube') return null;
    const key = getMediaKey(activeItem);
    return offlineBlobUrls[key] || sessionLocalUrls[key] || activeItem.demoUrl || null;
  }, [activeItem, offlineBlobUrls, sessionLocalUrls]);

  const activeMediaKey = activeItem ? getMediaKey(activeItem) : '';
  const activeSavedResumeSec = useMemo(() => {
    if (!activeItem) return undefined;
    const entry = history.find((h) => h.mediaKey === activeMediaKey);
    if (!entry || entry.positionSec < 2) return undefined;
    if (entry.durationSec && entry.durationSec > 0 && entry.positionSec / entry.durationSec >= 0.95) {
      return undefined;
    }
    return entry.positionSec;
  }, [activeItem, activeMediaKey, history]);

  const lastHistorySaveRef = useRef<number>(0);
  const handleActiveTimeUpdate = useCallback(
    (currentSec: number, durationSec?: number) => {
      if (!activeItem || !settings.recordHistory) return;
      const now = Date.now();
      if (now - lastHistorySaveRef.current < 1500 && currentSec > 1) return;
      lastHistorySaveRef.current = now;
      setHistory((prev) => upsertHistoryEntry(prev, activeItem, currentSec, durationSec, now));
    },
    [activeItem, settings.recordHistory],
  );

  const handleDurationDetected = useCallback(
    (durationSec: number) => {
      if (!activeItem) return;
      const key = getMediaKey(activeItem);
      setActiveItem((prev) => (prev && getMediaKey(prev) === key ? {...prev, durationSec} : prev));
      setLocalFiles((prev) =>
        prev.map((f) => (getMediaKey(f) === key ? {...f, durationSec} : f)),
      );
    },
    [activeItem],
  );

  const handleAttachSubtitleFile = async (file: File) => {
    if (!activeItem) return;
    const text = await file.text();
    if (!text.trim().startsWith('WEBVTT')) {
      showToast('Tệp phụ đề cần đúng định dạng WebVTT (.vtt).');
      return;
    }
    const key = getMediaKey(activeItem);
    const label = file.name.replace(/\.vtt$/i, '');
    await saveSubtitleText(key, text, label, settings.subtitleLanguage);
    setActiveItem((prev) =>
      prev
        ? {
            ...prev,
            subtitles: [{id: `sub_${Date.now()}`, label, lang: settings.subtitleLanguage, vttText: text}],
          }
        : prev,
    );
    updateSettings({subtitlesEnabled: true});
    showToast(`Đã nạp phụ đề “${label}”.`);
  };

  const handleJumpToNote = async (note: TimestampNote) => {
    const existingItem =
      DEMO_COLLECTION.find((d) => getMediaKey(d) === note.mediaKey) ||
      localFiles.find((f) => getMediaKey(f) === note.mediaKey) ||
      watchLater.find((w) => getMediaKey(w) === note.mediaKey) ||
      history.find((h) => h.mediaKey === note.mediaKey)?.media ||
      offlineRecords.find((o) => o.mediaKey === note.mediaKey)?.media;

    if (existingItem) {
      await handleOpenMedia(existingItem, note.timestampSec);
      return;
    }

    if (note.source === 'youtube' && note.youtubeId) {
      await handleOpenMedia(
        {
          id: note.youtubeId,
          youtubeId: note.youtubeId,
          source: 'youtube',
          mediaKind: 'video',
          title: note.mediaTitle,
          creator: 'YouTube',
          startSec: note.timestampSec,
          embeddable: true,
        },
        note.timestampSec,
      );
      return;
    }

    handleReconnectLocalFile(note.mediaKey, note.timestampSec);
  };

  const activeLocalUrlMap = useMemo(() => {
    return {...sessionLocalUrls, ...offlineBlobUrls};
  }, [sessionLocalUrls, offlineBlobUrls]);

  const navItems: {id: NavTab; label: string; icon: React.ReactNode}[] = [
    {id: 'home', label: strings.navHome, icon: <Home className="w-5 h-5" />},
    {id: 'search', label: strings.navSearch, icon: <Search className="w-5 h-5" />},
    {id: 'library', label: strings.navLibrary, icon: <FolderHeart className="w-5 h-5" />},
    {id: 'settings', label: strings.navSettings, icon: <Settings className="w-5 h-5" />},
  ];

  // Bottom padding reserves space for bottom nav + optional minimized player dock so last list item is always reachable!
  const mainBottomPadding =
    activeItem && !isWatchExpanded
      ? 'pb-[calc(10rem+env(safe-area-inset-bottom))] md:pb-24'
      : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-12';

  return (
    <div className="min-h-dvh bg-[#FAF9F6] dark:bg-[#0B0B0C] text-[#111113] dark:text-[#F4F4F5] flex flex-col md:flex-row">
      {/* Hidden input for reconnecting temporary local files */}
      <input
        ref={reconnectInputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={handleReconnectInputChange}
      />

      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:sticky md:top-0 md:h-dvh border-r border-[#E4E2DC] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#141416] p-4 justify-between">
        <div className="space-y-6">
          <div className="px-2 pt-1">
            <BrandMark size={28} />
          </div>
          <nav aria-label="Điều hướng chính" className="space-y-1">
            {navItems.map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(nav.id);
                    if (isWatchExpanded) setIsWatchExpanded(false);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C]'
                      : 'text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] hover:text-[#111113] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  {nav.icon}
                  <span>{nav.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setAccountSheetOpen(true)}
          className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#E4E2DC] dark:border-[#27272A] hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] flex items-center gap-2.5 text-left"
        >
          <span className="w-8 h-8 rounded-full bg-[#F1F0EC] dark:bg-[#1C1C1F] flex items-center justify-center shrink-0">
            <User className="w-4 h-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold truncate">Chế độ khách</span>
            <span className="block text-[11px] text-[#52525B] dark:text-[#A1A1AA] truncate">
              {strings.guestModeLabel}
            </span>
          </span>
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 pt-safe bg-[#FAF9F6]/90 dark:bg-[#0B0B0C]/90 backdrop-blur-md border-b border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden">
              <BrandMark size={26} />
            </div>
            <h1 className="hidden md:block font-display text-base font-bold truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] px-2">
                <WifiOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ngoại tuyến</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setAccountSheetOpen(true)}
              aria-label="Tài khoản và chế độ lưu trữ"
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] inline-flex items-center gap-2 text-xs font-medium"
            >
              <User className="w-4 h-4" />
              <span className="hidden sm:inline">{strings.guestModeLabel}</span>
            </button>
          </div>
        </header>

        <main className={`flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 ${mainBottomPadding}`}>
          {activeTab === 'home' && (
            <HomeView
              personalRecommendations={personalRecommendations}
              resumeEntries={resumeEntries}
              watchLaterKeys={watchLaterKeys}
              offlineKeys={offlineKeys}
              isOnline={isOnline}
              regionCode={settings.regionCode}
              youtubeDiscoveryConfigured={backendStatus.youtubeDiscoveryConfigured}
              backendStatusLoaded={backendStatusLoaded}
              onNavigateToSearch={(initialQuery) => {
                if (typeof initialQuery === 'string') {
                  setSearchQuery(initialQuery);
                }
                setActiveTab('search');
              }}
              onOpenMedia={(item, startSec, queue) => handleOpenMedia(item, startSec, queue)}
              onToggleWatchLater={(item) => setWatchLater((prev) => toggleWatchLaterList(prev, item))}
              onImportLocalFiles={handleImportLocalFiles}
              strings={strings}
            />
          )}

          {activeTab === 'search' && (
            <SearchView
              query={searchQuery}
              onQueryChange={setSearchQuery}
              regionCode={settings.regionCode}
              strictSafeSearch={settings.strictSafeSearch}
              isOnline={isOnline}
              youtubeDiscoveryConfigured={backendStatus.youtubeDiscoveryConfigured}
              onOpenMedia={handleOpenMedia}
              strings={strings}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              activeSection={librarySection}
              onSectionChange={setLibrarySection}
              isOnline={isOnline}
              watchLater={watchLater}
              playlists={playlists}
              history={history}
              notes={notes}
              localFiles={localFiles}
              activeLocalUrlMap={activeLocalUrlMap}
              offlineRecords={offlineRecords}
              downloadTasks={downloadTasks}
              storageUsage={storageUsage}
              recordHistory={settings.recordHistory}
              onToggleRecordHistory={() => updateSettings({recordHistory: !settings.recordHistory})}
              onOpenMedia={handleOpenMedia}
              onRemoveWatchLater={(key) =>
                setWatchLater((prev) => prev.filter((item) => getMediaKey(item) !== key))
              }
              onCreatePlaylist={(name) => {
                const now = Date.now();
                setPlaylists((prev) => [
                  {id: `pl_${now}`, name, items: [], createdAt: now, updatedAt: now},
                  ...prev,
                ]);
              }}
              onRenamePlaylist={(id, name) =>
                setPlaylists((prev) =>
                  prev.map((pl) => (pl.id === id ? {...pl, name, updatedAt: Date.now()} : pl)),
                )
              }
              onDeletePlaylist={(id) =>
                setPlaylists((prev) => prev.filter((pl) => pl.id !== id))
              }
              onMovePlaylistItem={(playlistId, index, dir) =>
                setPlaylists((prev) =>
                  prev.map((pl) =>
                    pl.id === playlistId
                      ? {...pl, items: movePlaylistItem(pl.items, index, dir), updatedAt: Date.now()}
                      : pl,
                  ),
                )
              }
              onRemovePlaylistItem={(playlistId, mediaKey) =>
                setPlaylists((prev) =>
                  prev.map((pl) =>
                    pl.id === playlistId
                      ? {
                          ...pl,
                          items: pl.items.filter((x) => getMediaKey(x) !== mediaKey),
                          updatedAt: Date.now(),
                        }
                      : pl,
                  ),
                )
              }
              onRemoveHistoryItem={(key) =>
                setHistory((prev) => prev.filter((h) => h.mediaKey !== key))
              }
              onClearHistory={() => setHistory([])}
              onEditNote={(noteId, newText) =>
                setNotes((prev) =>
                  prev.map((n) =>
                    n.id === noteId ? {...n, text: newText, updatedAt: Date.now()} : n,
                  ),
                )
              }
              onDeleteNote={(noteId) => setNotes((prev) => prev.filter((n) => n.id !== noteId))}
              onJumpToNote={handleJumpToNote}
              onImportLocalFiles={handleImportLocalFiles}
              onSaveLocalToOffline={(item) => handleSaveOffline(item)}
              onCancelDownload={handleCancelDownload}
              onDeleteOfflineRecord={handleDeleteOfflineRecord}
              onReconnectLocalFile={handleReconnectLocalFile}
              strings={strings}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={updateSettings}
              storageUsage={storageUsage}
              accountSyncConfigured={backendStatus.accountSyncConfigured}
              youtubeDiscoveryConfigured={backendStatus.youtubeDiscoveryConfigured}
              onOpenOfflineLibrary={() => {
                setLibrarySection('offline');
                setActiveTab('library');
              }}
              onClearHistory={() => {
                setHistory([]);
                showToast('Đã xóa lịch sử xem.');
              }}
              onOpenAccountSheet={() => setAccountSheetOpen(true)}
              strings={strings}
            />
          )}
        </main>
      </div>

      {/* Single-Instance Active Watch Shell (Full Watch Page or Floating Mini Player) */}
      {activeItem && (
        <WatchShell
          item={activeItem}
          mediaSrc={activeMediaSrc}
          missingLocalFile={missingLocalForActive}
          initialSeekSec={activeStartSec}
          savedResumeSec={activeSavedResumeSec}
          queue={activeQueue}
          isExpanded={isWatchExpanded}
          isOnline={isOnline}
          isInWatchLater={watchLater.some((w) => getMediaKey(w) === activeMediaKey)}
          isOfflineSaved={offlineKeys.has(activeMediaKey)}
          downloadTask={downloadTasks[activeMediaKey]}
          playlists={playlists}
          notesForMedia={sortNotesForMedia(notes, activeMediaKey)}
          subtitlesEnabled={settings.subtitlesEnabled}
          volumeGestureEnabled={settings.volumeGestureEnabled}
          onExpand={() => setIsWatchExpanded(true)}
          onMinimize={() => setIsWatchExpanded(false)}
          onClose={handleCloseWatch}
          onSelectQueueItem={(next) => handleOpenMedia(next, 0, activeQueue)}
          onToggleWatchLater={(item) => setWatchLater((prev) => toggleWatchLaterList(prev, item))}
          onAddToPlaylist={(playlistId, item) =>
            setPlaylists((prev) => addItemToPlaylist(prev, playlistId, item))
          }
          onCreateAndAddPlaylist={(name, item) => {
            const now = Date.now();
            setPlaylists((prev) => [
              {id: `pl_${now}`, name, items: [item], createdAt: now, updatedAt: now},
              ...prev,
            ]);
          }}
          onSaveNote={(timestampSec, text) => {
            setNotes((prev) => addTimestampNote(prev, {item: activeItem, timestampSec, text}));
          }}
          onEditNote={(noteId, newText) =>
            setNotes((prev) =>
              prev.map((n) => (n.id === noteId ? {...n, text: newText, updatedAt: Date.now()} : n)),
            )
          }
          onDeleteNote={(noteId) => setNotes((prev) => prev.filter((n) => n.id !== noteId))}
          onSaveOffline={(item) => handleSaveOffline(item)}
          onToggleSubtitles={() => updateSettings({subtitlesEnabled: !settings.subtitlesEnabled})}
          onAttachSubtitleFile={handleAttachSubtitleFile}
          onReconnectLocalFile={() => handleReconnectLocalFile(activeMediaKey, activeSavedResumeSec)}
          onTimeUpdate={handleActiveTimeUpdate}
          onDurationDetected={handleDurationDetected}
          strings={strings}
        />
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng ứng dụng"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FFFFFF]/95 dark:bg-[#141416]/95 backdrop-blur-md border-t border-[#E4E2DC] dark:border-[#27272A] pb-safe"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {navItems.map((nav) => {
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => {
                  setActiveTab(nav.id);
                  if (isWatchExpanded) setIsWatchExpanded(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-[#111113] dark:text-[#F4F4F5] font-semibold'
                    : 'text-[#52525B] dark:text-[#A1A1AA]'
                }`}
              >
                <span className={active ? 'scale-105' : ''}>{nav.icon}</span>
                <span className="text-[11px] leading-none whitespace-nowrap">{nav.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Account & Sync Sheet */}
      <ModalDialog
        isOpen={accountSheetOpen}
        onClose={() => setAccountSheetOpen(false)}
        title="Tài khoản và đồng bộ"
        variant="sheet"
      >
        <div className="space-y-3 text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
          <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] space-y-1">
            <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {strings.guestModeLabel}
            </p>
            <p>
              Toàn bộ Xem sau, Danh sách phát, Ghi chú theo thời gian, Tệp của tôi và Ngoại tuyến hiện được lưu cục bộ trên trình duyệt này mà không cần đăng nhập.
            </p>
          </div>
          {!backendStatus.accountSyncConfigured ? (
            <p>
              Máy chủ đồng bộ tài khoản chưa được cấu hình trong bản cài đặt này (<code>SYNC_API_URL</code> đang trống). Khi kết nối máy chủ xác thực, bạn có thể đăng nhập bằng email/mật khẩu, gộp thư viện khách lên tài khoản và đồng bộ ghi chú giữa các thiết bị. Tệp cá nhân và bản lưu ngoại tuyến vẫn luôn giữ riêng trên thiết bị gốc.
            </p>
          ) : (
            <p>Máy chủ đồng bộ đã sẵn sàng.</p>
          )}
        </div>
      </ModalDialog>

      {/* Non-intrusive toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2.5 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-medium shadow-lg text-center"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
