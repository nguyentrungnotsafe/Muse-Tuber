import React, {useState} from 'react';
import {FileAudio, Film, Play} from 'lucide-react';
import type {MediaItem} from '../types/media';
import {formatDuration, formatFileSize} from '../utils/youtube';

interface MediaCardProps {
  item: MediaItem;
  progressSec?: number;
  isOfflineSaved?: boolean;
  isOnline?: boolean;
  onSelect: (item: MediaItem) => void;
  actionSlot?: React.ReactNode;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  progressSec,
  isOfflineSaved = false,
  isOnline = true,
  onSelect,
  actionSlot,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const progressRatio =
    progressSec && item.durationSec && item.durationSec > 0
      ? Math.min(100, Math.max(4, Math.round((progressSec / item.durationSec) * 100)))
      : 0;

  const isUnavailableOffline = !isOnline && item.source === 'youtube' && !isOfflineSaved;

  return (
    <article className="group flex flex-col gap-2.5">
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#E8E6E1] dark:bg-[#1C1C1F] border border-[#E4E2DC] dark:border-[#27272A] text-left focus-visible:outline-2"
        aria-label={`Phát ${item.title}`}
      >
        {item.thumbnailUrl && !imgFailed ? (
          <img
            src={item.thumbnailUrl}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-[#E8E6E1] dark:bg-[#1C1C1F] text-[#52525B] dark:text-[#A1A1AA]">
            {item.mediaKind === 'audio' ? (
              <FileAudio className="w-7 h-7" />
            ) : (
              <Film className="w-7 h-7" />
            )}
            <span className="text-xs font-medium text-center line-clamp-1">{item.creator}</span>
          </div>
        )}

        {/* Duration / Kind overlay */}
        <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
          {item.durationSec !== undefined && item.durationSec > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono-tabular">
              {formatDuration(item.durationSec)}
            </span>
          )}
        </div>

        {/* Play affordance on hover/focus */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors flex items-center justify-center pointer-events-none">
          <span className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </span>
        </div>

        {/* Resume progress bar */}
        {progressRatio > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/40">
            <div className="h-full bg-white" style={{width: `${progressRatio}%`}} />
          </div>
        )}
      </button>

      <div className="flex items-start justify-between gap-2 px-0.5">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="flex-1 min-w-0 text-left space-y-1"
        >
          <h3 className="text-sm font-semibold leading-snug text-[#111113] dark:text-[#F4F4F5] line-clamp-2">
            {item.title}
          </h3>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
            <span>{item.creator}</span>
            {item.isDemo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Nội dung mẫu</span>
              </>
            )}
            {item.source === 'local' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Chỉ trên thiết bị này</span>
              </>
            )}
            {item.fileSize && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular whitespace-nowrap">{formatFileSize(item.fileSize)}</span>
              </>
            )}
            {isOfflineSaved && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Đã lưu ngoại tuyến</span>
              </>
            )}
            {isUnavailableOffline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Cần kết nối mạng</span>
              </>
            )}
          </div>
        </button>
        {actionSlot && <div className="shrink-0">{actionSlot}</div>}
      </div>
    </article>
  );
};
