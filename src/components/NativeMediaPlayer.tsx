import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Captions,
  FileAudio,
  FolderOpen,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {MediaItem, SubtitleTrack} from '../types/media';
import {formatDuration, formatFileSize} from '../utils/youtube';

export interface NativePlayerHandle {
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  pause: () => void;
  play: () => void;
  togglePlay: () => void;
  requestPiP: () => Promise<{ok: boolean; reason?: string}>;
}

interface NativeMediaPlayerProps {
  item: MediaItem;
  mediaSrc: string | null;
  missingLocalFile?: boolean;
  isMinimized: boolean;
  initialSeekSec?: number;
  savedResumeSec?: number;
  subtitlesEnabled: boolean;
  volumeGestureEnabled: boolean;
  onToggleSubtitles: () => void;
  onAttachSubtitleFile: (file: File) => void;
  onReconnectFile: () => void;
  onTimeUpdate: (currentSec: number, durationSec?: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onDurationDetected: (durationSec: number) => void;
  onPlayerHandle: (handle: NativePlayerHandle | null) => void;
  onEnded?: () => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export const NativeMediaPlayer: React.FC<NativeMediaPlayerProps> = ({
  item,
  mediaSrc,
  missingLocalFile = false,
  isMinimized,
  initialSeekSec = 0,
  savedResumeSec,
  subtitlesEnabled,
  volumeGestureEnabled,
  onToggleSubtitles,
  onAttachSubtitleFile,
  onReconnectFile,
  onTimeUpdate,
  onPlayStateChange,
  onDurationDetected,
  onPlayerHandle,
  onEnded,
  onPrevTrack,
  onNextTrack,
}) => {
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const subInputRef = useRef<HTMLInputElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(item.durationSec || 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [volumeWritable, setVolumeWritable] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPiPActive, setIsPiPActive] = useState(false);
  const [pipFeedback, setPipFeedback] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [gestureHudPercent, setGestureHudPercent] = useState<number | null>(null);
  const [resumeBannerSec, setResumeBannerSec] = useState<number | null>(null);
  const [subtitleBlobUrls, setSubtitleBlobUrls] = useState<Record<string, string>>({});

  const appliedInitialSeekRef = useRef(false);
  const gestureRef = useRef<{
    active: boolean;
    startY: number;
    startVol: number;
  } | null>(null);

  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onPlayStateChangeRef = useRef(onPlayStateChange);
  const onDurationDetectedRef = useRef(onDurationDetected);
  const onEndedRef = useRef(onEnded);
  onTimeUpdateRef.current = onTimeUpdate;
  onPlayStateChangeRef.current = onPlayStateChange;
  onDurationDetectedRef.current = onDurationDetected;
  onEndedRef.current = onEnded;

  // Detect iOS hardware-locked volume
  useEffect(() => {
    const ua = navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua) && !(window as any).MSStream;
    if (isIOS) {
      setVolumeWritable(false);
    } else if (mediaRef.current) {
      try {
        const prev = mediaRef.current.volume;
        mediaRef.current.volume = prev === 0.5 ? 0.51 : 0.5;
        const changed = Math.abs(mediaRef.current.volume - (prev === 0.5 ? 0.51 : 0.5)) < 0.02;
        mediaRef.current.volume = prev;
        setVolumeWritable(changed);
      } catch {
        setVolumeWritable(false);
      }
    }
  }, [mediaSrc]);

  // Convert inline vttText subtitles to object URLs cleanly and revoke on cleanup
  useEffect(() => {
    const created: Record<string, string> = {};
    const urlsToRevoke: string[] = [];
    for (const sub of item.subtitles || []) {
      if (sub.vttText && !sub.url) {
        const blob = new Blob([sub.vttText], {type: 'text/vtt'});
        const url = URL.createObjectURL(blob);
        created[sub.id] = url;
        urlsToRevoke.push(url);
      }
    }
    setSubtitleBlobUrls(created);
    return () => {
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [item.id, item.subtitles]);

  // Reset per-item state ONLY when item or source changes (never re-open resume banner mid-playback)
  const initialResumeRef = useRef(savedResumeSec);
  initialResumeRef.current = savedResumeSec;

  useEffect(() => {
    setMediaError(null);
    setPipFeedback(null);
    setCurrentTime(0);
    setDuration(item.durationSec || 0);
    appliedInitialSeekRef.current = false;
    const resumeAtOpen = initialResumeRef.current;
    if (resumeAtOpen && resumeAtOpen >= 2 && !initialSeekSec) {
      setResumeBannerSec(resumeAtOpen);
    } else {
      setResumeBannerSec(null);
    }
  }, [item.id, mediaSrc, initialSeekSec, item.durationSec]);

  // Expose handle
  useEffect(() => {
    const handle: NativePlayerHandle = {
      seekTo: (sec: number) => {
        const el = mediaRef.current;
        if (!el) return;
        const clamped = Math.max(0, Math.min(sec, el.duration || sec));
        el.currentTime = clamped;
        setCurrentTime(clamped);
        onTimeUpdateRef.current(clamped, Number.isFinite(el.duration) ? el.duration : undefined);
      },
      getCurrentTime: () => mediaRef.current?.currentTime || 0,
      pause: () => {
        mediaRef.current?.pause();
      },
      play: () => {
        mediaRef.current?.play().catch(() => {});
      },
      togglePlay: () => {
        const el = mediaRef.current;
        if (!el) return;
        if (el.paused) el.play().catch(() => {});
        else el.pause();
      },
      requestPiP: async () => {
        const el = mediaRef.current;
        if (!el || item.mediaKind !== 'video' || !(el instanceof HTMLVideoElement)) {
          return {ok: false, reason: 'Hình trong hình chỉ hỗ trợ video trên thiết bị.'};
        }
        if (!document.pictureInPictureEnabled || el.disablePictureInPicture) {
          return {ok: false, reason: 'Trình duyệt hiện tại chưa hỗ trợ Hình trong hình.'};
        }
        try {
          if (document.pictureInPictureElement === el) {
            await document.exitPictureInPicture();
          } else {
            await el.requestPictureInPicture();
          }
          return {ok: true};
        } catch {
          return {ok: false, reason: 'Không thể bật Hình trong hình. Hãy phát video trước rồi thử lại.'};
        }
      },
    };
    onPlayerHandle(handle);
    return () => onPlayerHandle(null);
  }, [item.mediaKind, onPlayerHandle]);

  // Sync textTrack mode
  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !el.textTracks) return;
    for (let i = 0; i < el.textTracks.length; i++) {
      el.textTracks[i].mode = subtitlesEnabled ? 'showing' : 'hidden';
    }
  }, [subtitlesEnabled, item.subtitles, subtitleBlobUrls, mediaSrc]);

  // Media Session integration for lock-screen / background audio controls
  useEffect(() => {
    if (!('mediaSession' in navigator) || !mediaSrc) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: item.title,
        artist: item.creator || 'Muse Tuber',
        album: item.source === 'demo' ? 'Nội dung mẫu' : 'Tệp của tôi',
        artwork: item.thumbnailUrl
          ? [{src: item.thumbnailUrl, sizes: '512x512', type: 'image/jpeg'}]
          : [{src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png'}],
      });
      navigator.mediaSession.setActionHandler('play', () => mediaRef.current?.play().catch(() => {}));
      navigator.mediaSession.setActionHandler('pause', () => mediaRef.current?.pause());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const el = mediaRef.current;
        if (el) el.currentTime = Math.max(0, el.currentTime - (details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const el = mediaRef.current;
        if (el) el.currentTime = Math.min(el.duration || el.currentTime + 10, el.currentTime + (details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        const el = mediaRef.current;
        if (el && typeof details.seekTime === 'number') el.currentTime = details.seekTime;
      });
      navigator.mediaSession.setActionHandler('previoustrack', onPrevTrack || null);
      navigator.mediaSession.setActionHandler('nexttrack', onNextTrack || null);
    } catch {
      // Ignore MediaSession errors on restricted browsers
    }
    return () => {
      try {
        const actions: MediaSessionAction[] = [
          'play',
          'pause',
          'seekbackward',
          'seekforward',
          'seekto',
          'previoustrack',
          'nexttrack',
        ];
        actions.forEach((act) => navigator.mediaSession.setActionHandler(act, null));
      } catch {
        // ignore
      }
    };
  }, [item.title, item.creator, item.source, item.thumbnailUrl, mediaSrc, onPrevTrack, onNextTrack]);

  // Fullscreen & PiP listeners
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const el = mediaRef.current;
    const onEnterPiP = () => setIsPiPActive(true);
    const onLeavePiP = () => setIsPiPActive(false);

    document.addEventListener('fullscreenchange', onFsChange);
    el?.addEventListener('enterpictureinpicture', onEnterPiP);
    el?.addEventListener('leavepictureinpicture', onLeavePiP);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      el?.removeEventListener('enterpictureinpicture', onEnterPiP);
      el?.removeEventListener('leavepictureinpicture', onLeavePiP);
    };
  }, [mediaSrc]);

  const handleTogglePlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {
        setMediaError('Trình duyệt chặn tự động phát hoặc tệp chưa sẵn sàng. Chạm Phát để thử lại.');
      });
    } else {
      el.pause();
    }
  };

  const handleSeekOffset = (delta: number) => {
    const el = mediaRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min((el.currentTime || 0) + delta, el.duration || Infinity));
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(nextRate);
    if (mediaRef.current) mediaRef.current.playbackRate = nextRate;
  };

  const handleVolumeChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(1, nextVal));
    setVolume(clamped);
    setMuted(clamped === 0);
    if (mediaRef.current && volumeWritable) {
      try {
        mediaRef.current.volume = clamped;
        mediaRef.current.muted = clamped === 0;
      } catch {
        setVolumeWritable(false);
      }
    }
  };

  const handleToggleMute = () => {
    const el = mediaRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (el) el.muted = nextMuted;
  };

  const handleFullscreen = async () => {
    const target = containerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      }
    } catch {
      // Fallback ignored
    }
  };

  const handlePiPButton = async () => {
    const el = mediaRef.current;
    if (!el || !(el instanceof HTMLVideoElement)) return;
    if (!document.pictureInPictureEnabled) {
      setPipFeedback('Trình duyệt này không hỗ trợ Hình trong hình.');
      return;
    }
    try {
      if (document.pictureInPictureElement === el) {
        await document.exitPictureInPicture();
      } else {
        await el.requestPictureInPicture();
      }
      setPipFeedback(null);
    } catch {
      setPipFeedback('Không thể bật Hình trong hình lúc này. Hãy phát video trước.');
    }
  };

  // Vertical volume gesture on right 35% of local video
  const handlePointerDownVideo = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!volumeGestureEnabled || !volumeWritable || item.mediaKind !== 'video' || isMinimized) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.65) return;
    gestureRef.current = {
      active: false,
      startY: e.clientY,
      startVol: muted ? 0 : volume,
    };
  };

  const handlePointerMoveVideo = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gestureRef.current) return;
    const dy = gestureRef.current.startY - e.clientY;
    if (!gestureRef.current.active && Math.abs(dy) > 10) {
      gestureRef.current.active = true;
    }
    if (gestureRef.current.active) {
      const delta = dy / 160;
      const next = Math.max(0, Math.min(1, gestureRef.current.startVol + delta));
      handleVolumeChange(next);
      setGestureHudPercent(Math.round(next * 100));
    }
  };

  const handlePointerEndVideo = () => {
    gestureRef.current = null;
    if (gestureHudPercent !== null) {
      setTimeout(() => setGestureHudPercent(null), 600);
    }
  };

  const subtitles: SubtitleTrack[] = item.subtitles || [];
  const activeSubtitle = subtitles[0];
  const activeSubtitleSrc = activeSubtitle
    ? activeSubtitle.url || subtitleBlobUrls[activeSubtitle.id]
    : undefined;

  if (missingLocalFile || !mediaSrc) {
    return (
      <div className="w-full aspect-video bg-[#141416] text-[#F4F4F5] flex flex-col items-center justify-center p-5 text-center gap-3 rounded-xl border border-[#27272A]">
        <FolderOpen className="w-8 h-8 text-[#A1A1AA]" />
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-semibold">Cần chọn lại tệp trên thiết bị</p>
          <p className="text-xs text-[#A1A1AA]">
            Tệp cá nhân mở tạm thời không được sao chép vào bộ nhớ. Hãy chọn lại tệp để tiếp tục phát
            {savedResumeSec && savedResumeSec >= 2 ? ` từ ${formatDuration(savedResumeSec)}` : ''}.
          </p>
        </div>
        <button
          type="button"
          onClick={onReconnectFile}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#F4F4F5] text-[#0B0B0C] text-xs font-semibold"
        >
          Chọn lại tệp trên máy
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full flex flex-col bg-[#141416] text-[#F4F4F5] rounded-xl overflow-hidden border border-[#27272A]">
      {/* Media Viewport */}
      {item.mediaKind === 'video' ? (
        <div
          className="relative w-full aspect-video bg-black select-none"
          onPointerDown={handlePointerDownVideo}
          onPointerMove={handlePointerMoveVideo}
          onPointerUp={handlePointerEndVideo}
          onPointerCancel={handlePointerEndVideo}
        >
          <video
            ref={mediaRef as React.RefObject<HTMLVideoElement>}
            src={mediaSrc}
            playsInline
            preload="metadata"
            crossOrigin="anonymous"
            className="w-full h-full object-contain"
            onClick={() => !isMinimized && handleTogglePlay()}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
                onDurationDetectedRef.current(el.duration);
              }
              if (!appliedInitialSeekRef.current && initialSeekSec > 0) {
                appliedInitialSeekRef.current = true;
                el.currentTime = initialSeekSec;
                setCurrentTime(initialSeekSec);
              }
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              setCurrentTime(el.currentTime);
              const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined;
              onTimeUpdateRef.current(el.currentTime, d);
            }}
            onPlay={() => {
              setIsPlaying(true);
              onPlayStateChangeRef.current(true);
            }}
            onPause={() => {
              setIsPlaying(false);
              onPlayStateChangeRef.current(false);
            }}
            onEnded={() => {
              setIsPlaying(false);
              onPlayStateChangeRef.current(false);
              onEndedRef.current?.();
            }}
            onError={() => {
              setMediaError('Không thể phát tệp này (định dạng không được trình duyệt hỗ trợ hoặc tệp bị hỏng).');
            }}
          >
            {activeSubtitleSrc && (
              <track
                kind="subtitles"
                src={activeSubtitleSrc}
                srcLang={activeSubtitle.lang || 'vi'}
                label={activeSubtitle.label || 'Phụ đề'}
                default={subtitlesEnabled}
              />
            )}
          </video>

          {gestureHudPercent !== null && (
            <div className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-black/80 text-white text-xs font-mono-tabular pointer-events-none">
              Âm lượng {gestureHudPercent}%
            </div>
          )}

          {isPiPActive && (
            <div className="absolute inset-0 bg-[#141416] flex flex-col items-center justify-center gap-2 text-center p-4">
              <PictureInPicture2 className="w-6 h-6 text-[#A1A1AA]" />
              <p className="text-xs text-[#A1A1AA]">Video đang phát ở chế độ Hình trong hình</p>
            </div>
          )}
        </div>
      ) : (
        <div className={`relative w-full ${isMinimized ? 'hidden' : 'p-4 sm:p-5 flex items-center gap-4 bg-[#141416]'}`}>
          <div className="w-24 sm:w-32 aspect-video sm:aspect-square shrink-0 rounded-lg overflow-hidden bg-[#1C1C1F] border border-[#27272A] flex items-center justify-center">
            {item.thumbnailUrl ? (
              <img
                src={item.thumbnailUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <FileAudio className="w-8 h-8 text-[#A1A1AA]" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs text-[#A1A1AA]">
              {item.isDemo ? 'Âm thanh mẫu' : 'Âm thanh cá nhân'}
              {item.fileSize ? ` · ${formatFileSize(item.fileSize)}` : ''}
            </p>
            <p className="text-sm sm:text-base font-semibold text-[#F4F4F5] line-clamp-2">{item.title}</p>
            {item.fileName && (
              <p className="text-xs text-[#A1A1AA] truncate">{item.fileName}</p>
            )}
          </div>
          <audio
            ref={mediaRef as React.RefObject<HTMLAudioElement>}
            src={mediaSrc}
            preload="metadata"
            className="sr-only"
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
                onDurationDetectedRef.current(el.duration);
              }
              if (!appliedInitialSeekRef.current && initialSeekSec > 0) {
                appliedInitialSeekRef.current = true;
                el.currentTime = initialSeekSec;
                setCurrentTime(initialSeekSec);
              }
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              setCurrentTime(el.currentTime);
              const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined;
              onTimeUpdateRef.current(el.currentTime, d);
            }}
            onPlay={() => {
              setIsPlaying(true);
              onPlayStateChangeRef.current(true);
            }}
            onPause={() => {
              setIsPlaying(false);
              onPlayStateChangeRef.current(false);
            }}
            onEnded={() => {
              setIsPlaying(false);
              onPlayStateChangeRef.current(false);
              onEndedRef.current?.();
            }}
            onError={() => {
              setMediaError('Không thể giải mã tệp âm thanh này. Hãy thử chọn một tệp khác.');
            }}
          />
        </div>
      )}

      {/* Error banner */}
      {mediaError && !isMinimized && (
        <div className="px-4 py-3 bg-[#1C1C1F] border-t border-[#27272A] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#F4F4F5]">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#A1A1AA]" />
            <span>{mediaError}</span>
          </div>
          <button
            type="button"
            onClick={onReconnectFile}
            className="px-3 py-1.5 min-h-[36px] rounded-lg bg-[#F4F4F5] text-[#0B0B0C] text-xs font-semibold"
          >
            Chọn tệp khác
          </button>
        </div>
      )}

      {/* Resume prompt when reopening unfinished item */}
      {resumeBannerSec !== null && !isMinimized && (
        <div className="px-4 py-2.5 bg-[#1C1C1F] border-t border-[#27272A] flex items-center justify-between gap-3">
          <span className="text-xs text-[#D4D4D8]">
            Đã lưu vị trí phát trước đó: <span className="font-mono-tabular font-semibold">{formatDuration(resumeBannerSec)}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (mediaRef.current) {
                  mediaRef.current.currentTime = resumeBannerSec;
                  setCurrentTime(resumeBannerSec);
                  mediaRef.current.play().catch(() => {});
                }
                setResumeBannerSec(null);
              }}
              className="px-3 py-1.5 min-h-[36px] rounded-lg bg-[#F4F4F5] text-[#0B0B0C] text-xs font-semibold whitespace-nowrap"
            >
              Tiếp tục từ {formatDuration(resumeBannerSec)}
            </button>
            <button
              type="button"
              onClick={() => setResumeBannerSec(null)}
              className="px-2.5 py-1.5 min-h-[36px] text-xs text-[#A1A1AA] hover:text-[#F4F4F5] whitespace-nowrap shrink-0"
            >
              Bỏ qua
            </button>
          </div>
        </div>
      )}

      {/* Full Native Controls (hidden in minimized dock where compact mini controls render) */}
      {!isMinimized && (
        <div className="px-3.5 sm:px-4 py-3 bg-[#141416] border-t border-[#27272A] space-y-2.5">
          {/* Scrubber row */}
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-mono-tabular text-[#D4D4D8] w-11 text-right shrink-0">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.1}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              aria-label="Thanh tua thời gian"
              onChange={(e) => {
                const next = Number(e.target.value);
                if (mediaRef.current) {
                  mediaRef.current.currentTime = next;
                }
                setCurrentTime(next);
              }}
              className="mono-range flex-1 h-6"
            />
            <span className="text-xs font-mono-tabular text-[#A1A1AA] w-11 shrink-0">
              {formatDuration(duration)}
            </span>
          </div>

          {/* Transport + Utility row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center justify-between sm:justify-start gap-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleSeekOffset(-10)}
                  aria-label="Tua lùi 10 giây"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#1C1C1F] text-[#F4F4F5] gap-0.5 text-xs font-mono-tabular"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>10</span>
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
                  className="min-w-[48px] min-h-[44px] px-3 flex items-center justify-center rounded-lg bg-[#F4F4F5] text-[#0B0B0C] hover:bg-white transition-colors"
                >
                  {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleSeekOffset(10)}
                  aria-label="Tua tới 10 giây"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#1C1C1F] text-[#F4F4F5] gap-0.5 text-xs font-mono-tabular"
                >
                  <span>10</span>
                  <RotateCw className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleCycleSpeed}
                aria-label={`Tốc độ phát hiện tại ${playbackRate}x`}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-lg hover:bg-[#1C1C1F] text-xs font-mono-tabular font-semibold text-[#F4F4F5] sm:hidden"
              >
                {playbackRate}×
              </button>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-1">
              {/* Speed selector (desktop) */}
              <button
                type="button"
                onClick={handleCycleSpeed}
                aria-label={`Tốc độ phát hiện tại ${playbackRate}x`}
                className="hidden sm:inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 rounded-lg hover:bg-[#1C1C1F] text-xs font-mono-tabular font-semibold text-[#F4F4F5]"
              >
                {playbackRate}×
              </button>

              {/* Volume */}
              {volumeWritable ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#1C1C1F] text-[#F4F4F5]"
                  >
                    {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    aria-label="Âm lượng"
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="mono-range w-16 hidden sm:block"
                  />
                </div>
              ) : (
                <span className="text-[11px] text-[#A1A1AA] px-2">Dùng nút âm lượng trên thiết bị</span>
              )}

              {/* Captions toggle & local .vtt picker */}
              {item.mediaKind === 'video' && (
                <>
                  {activeSubtitle && (
                    <button
                      type="button"
                      onClick={onToggleSubtitles}
                      aria-label="Bật hoặc tắt phụ đề"
                      aria-pressed={subtitlesEnabled}
                      className={`min-h-[44px] px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors ${
                        subtitlesEnabled
                          ? 'bg-[#F4F4F5] text-[#0B0B0C]'
                          : 'hover:bg-[#1C1C1F] text-[#A1A1AA]'
                      }`}
                    >
                      <Captions className="w-4 h-4" />
                      <span className="hidden sm:inline">{activeSubtitle.label}</span>
                    </button>
                  )}

                  <input
                    ref={subInputRef}
                    type="file"
                    accept=".vtt,text/vtt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onAttachSubtitleFile(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => subInputRef.current?.click()}
                    className="min-h-[44px] px-2.5 rounded-lg hover:bg-[#1C1C1F] text-xs text-[#D4D4D8] whitespace-nowrap"
                  >
                    + Phụ đề .vtt
                  </button>

                  {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                    <button
                      type="button"
                      onClick={handlePiPButton}
                      aria-label="Hình trong hình"
                      title="Hình trong hình"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#1C1C1F] text-[#F4F4F5]"
                    >
                      <PictureInPicture2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleFullscreen}
                    aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#1C1C1F] text-[#F4F4F5]"
                  >
                    {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                  </button>
                </>
              )}
            </div>
          </div>

          {pipFeedback && (
            <p className="text-xs text-[#A1A1AA]">{pipFeedback}</p>
          )}
        </div>
      )}
    </div>
  );
};
