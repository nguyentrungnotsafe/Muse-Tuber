import React, {useEffect, useRef, useState} from 'react';
import {AlertCircle, ExternalLink, Play, WifiOff} from 'lucide-react';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Không tải được trình phát YouTube.'));
      };
      document.head.appendChild(script);
    }
    setTimeout(() => {
      if (window.YT && window.YT.Player) resolve();
    }, 3000);
  });
  return ytApiPromise;
}

export interface YouTubePlayerHandle {
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  pause: () => void;
  play: () => void;
}

interface YouTubePlayerProps {
  videoId: string;
  startSec?: number;
  isOnline: boolean;
  isMinimized: boolean;
  compactTooSmallForMini?: boolean;
  embeddable?: boolean;
  blockedByRegion?: boolean;
  title: string;
  onTimeUpdate: (currentSec: number, durationSec?: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onPlayerHandle: (handle: YouTubePlayerHandle | null) => void;
  onExpandFromPausedMini?: () => void;
}

export const YouTubePlayer: React.FC<YouTubePlayerProps> = ({
  videoId,
  startSec = 0,
  isOnline,
  isMinimized,
  compactTooSmallForMini = false,
  embeddable = true,
  blockedByRegion = false,
  title,
  onTimeUpdate,
  onPlayStateChange,
  onPlayerHandle,
  onExpandFromPausedMini,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const [embedError, setEmbedError] = useState<'embed_disabled' | 'unavailable' | 'load_failed' | null>(null);
  const [isPausedMini, setIsPausedMini] = useState(false);

  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onPlayStateChangeRef = useRef(onPlayStateChange);
  onTimeUpdateRef.current = onTimeUpdate;
  onPlayStateChangeRef.current = onPlayStateChange;

  useEffect(() => {
    setEmbedError(null);
    if (!isOnline || !embeddable || blockedByRegion) {
      onPlayerHandle(null);
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;

    loadYouTubeIframeApi()
      .then(() => {
        if (cancelled || !hostRef.current || !window.YT?.Player) return;
        hostRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        hostRef.current.appendChild(mountNode);

        const player = new window.YT.Player(mountNode, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            start: startSec > 0 ? Math.floor(startSec) : undefined,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              const handle: YouTubePlayerHandle = {
                seekTo: (sec: number) => {
                  try {
                    player.seekTo(Math.max(0, sec), true);
                  } catch {
                    // ignore
                  }
                },
                getCurrentTime: () => {
                  try {
                    return Number(player.getCurrentTime?.() || 0);
                  } catch {
                    return 0;
                  }
                },
                pause: () => {
                  try {
                    player.pauseVideo?.();
                  } catch {
                    // ignore
                  }
                },
                play: () => {
                  try {
                    player.playVideo?.();
                  } catch {
                    // ignore
                  }
                },
              };
              onPlayerHandle(handle);

              pollTimer = window.setInterval(() => {
                try {
                  const t = Number(player.getCurrentTime?.() || 0);
                  const d = Number(player.getDuration?.() || 0);
                  onTimeUpdateRef.current(t, d > 0 ? d : undefined);
                } catch {
                  // ignore
                }
              }, 500);
            },
            onStateChange: (event: any) => {
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;
              const playing = event.data === YTState.PLAYING;
              onPlayStateChangeRef.current(playing);
              try {
                const t = Number(player.getCurrentTime?.() || 0);
                const d = Number(player.getDuration?.() || 0);
                onTimeUpdateRef.current(t, d > 0 ? d : undefined);
              } catch {
                // ignore
              }
            },
            onError: (event: any) => {
              const code = Number(event?.data);
              onPlayStateChangeRef.current(false);
              if (code === 101 || code === 150) {
                setEmbedError('embed_disabled');
              } else if (code === 100 || code === 2) {
                setEmbedError('unavailable');
              } else {
                setEmbedError('load_failed');
              }
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setEmbedError('load_failed');
      });

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      onPlayerHandle(null);
      try {
        playerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, [videoId, isOnline, embeddable, blockedByRegion, onPlayerHandle]);

  // Pause YouTube playback whenever page becomes hidden (Requirement 4)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && playerRef.current?.pauseVideo) {
        try {
          playerRef.current.pauseVideo();
          onPlayStateChangeRef.current(false);
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Pause if minimized viewport cannot accommodate >=200x113 visible player
  useEffect(() => {
    if (isMinimized && compactTooSmallForMini) {
      setIsPausedMini(true);
      try {
        playerRef.current?.pauseVideo?.();
        onPlayStateChangeRef.current(false);
      } catch {
        // ignore
      }
    } else {
      setIsPausedMini(false);
    }
  }, [isMinimized, compactTooSmallForMini]);

  const watchOnYouTubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

  if (!isOnline) {
    return (
      <div className="w-full aspect-video bg-[#141416] text-[#F4F4F5] flex flex-col items-center justify-center p-5 text-center gap-3 rounded-xl border border-[#27272A]">
        <WifiOff className="w-7 h-7 text-[#A1A1AA]" />
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-semibold">Video này cần kết nối mạng</p>
          <p className="text-xs text-[#A1A1AA]">
            Không thể phát video YouTube khi đang ngoại tuyến. Hãy mở mục Ngoại tuyến trong Thư viện để phát tệp đã lưu.
          </p>
        </div>
      </div>
    );
  }

  if (blockedByRegion) {
    return (
      <div className="w-full aspect-video bg-[#141416] text-[#F4F4F5] flex flex-col items-center justify-center p-5 text-center gap-3 rounded-xl border border-[#27272A]">
        <AlertCircle className="w-7 h-7 text-[#A1A1AA]" />
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-semibold">Video bị giới hạn theo khu vực</p>
          <p className="text-xs text-[#A1A1AA]">
            Chủ sở hữu chưa cho phép phát video này tại khu vực nội dung bạn đang chọn.
          </p>
        </div>
        <a
          href={watchOnYouTubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#F4F4F5] text-[#0B0B0C] text-xs font-semibold"
        >
          Mở trên YouTube
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  if (!embeddable || embedError === 'embed_disabled') {
    return (
      <div className="w-full aspect-video bg-[#141416] text-[#F4F4F5] flex flex-col items-center justify-center p-5 text-center gap-3 rounded-xl border border-[#27272A]">
        <AlertCircle className="w-7 h-7 text-[#A1A1AA]" />
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-semibold">Không cho phép phát nhúng ngoài YouTube</p>
          <p className="text-xs text-[#A1A1AA]">
            Chủ kênh đã tắt tính năng nhúng cho video này. Bạn vẫn có thể mở trực tiếp trên YouTube.
          </p>
        </div>
        <a
          href={watchOnYouTubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#F4F4F5] text-[#0B0B0C] text-xs font-semibold"
        >
          Mở trên YouTube
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  if (embedError === 'unavailable' || embedError === 'load_failed') {
    return (
      <div className="w-full aspect-video bg-[#141416] text-[#F4F4F5] flex flex-col items-center justify-center p-5 text-center gap-3 rounded-xl border border-[#27272A]">
        <AlertCircle className="w-7 h-7 text-[#A1A1AA]" />
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-semibold">
            {embedError === 'unavailable'
              ? 'Video không khả dụng hoặc đã bị đặt riêng tư'
              : 'Không thể tải trình phát YouTube'}
          </p>
          <p className="text-xs text-[#A1A1AA]">
            Kiểm tra lại liên kết hoặc mở trực tiếp trên YouTube để xác minh trạng thái video.
          </p>
        </div>
        <a
          href={watchOnYouTubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#F4F4F5] text-[#0B0B0C] text-xs font-semibold"
        >
          Mở trên YouTube
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-black overflow-hidden rounded-lg">
      <div
        ref={hostRef}
        className={`w-full h-full ${isPausedMini ? 'opacity-0 pointer-events-none' : ''}`}
        aria-label={`Trình phát YouTube: ${title}`}
      />
      {isPausedMini && (
        <button
          type="button"
          onClick={onExpandFromPausedMini}
          className="absolute inset-0 flex items-center justify-center gap-2 bg-[#141416] text-[#F4F4F5] text-xs font-medium px-3"
        >
          <Play className="w-4 h-4 shrink-0" />
          <span className="truncate">Đã tạm dừng · Chạm để xem lại</span>
        </button>
      )}
    </div>
  );
};
