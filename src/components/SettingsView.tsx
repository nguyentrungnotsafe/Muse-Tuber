import React, {useState} from 'react';
import {Download, HardDrive, Info, Share, Smartphone, UserCheck} from 'lucide-react';
import type {AppLanguage, AppSettings, ThemePreference} from '../types/media';
import {formatFileSize} from '../utils/youtube';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {ModalDialog} from './ModalDialog';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  storageUsage: {totalSavedBytes: number; count: number};
  accountSyncConfigured: boolean;
  youtubeDiscoveryConfigured: boolean;
  onOpenOfflineLibrary: () => void;
  onClearHistory: () => void;
  onOpenAccountSheet: () => void;
  strings: Record<string, string>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  storageUsage,
  accountSyncConfigured,
  youtubeDiscoveryConfigured,
  onOpenOfflineLibrary,
  onClearHistory,
  onOpenAccountSheet,
  strings,
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);

  const handleNotificationToggle = async () => {
    if (settings.notificationsEnabled) {
      onUpdateSettings({notificationsEnabled: false});
      setNotifStatusMsg('Đã tắt thông báo.');
      return;
    }
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) {
      setNotifStatusMsg('Trình duyệt hiện tại hoặc máy chủ đẩy chưa hỗ trợ thông báo.');
      return;
    }
    // Check push backend availability — honest reporting
    if (!accountSyncConfigured) {
      setNotifStatusMsg('Thông báo đẩy cần cấu hình máy chủ đồng bộ; hiện tại thiết bị chưa đăng ký kênh đẩy.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        onUpdateSettings({notificationsEnabled: true});
        setNotifStatusMsg('Đã bật thông báo.');
      } else {
        setNotifStatusMsg('Quyền thông báo chưa được cấp.');
      }
    } catch {
      setNotifStatusMsg('Không thể yêu cầu quyền thông báo.');
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Appearance */}
      <section className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-3">
        <h2 className="text-sm font-semibold">{strings.settingsAppearance}</h2>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={strings.settingsAppearance}>
          {([
            ['dark', strings.themeDark],
            ['light', strings.themeLight],
            ['system', strings.themeSystem],
          ] as [ThemePreference, string][]).map(([val, label]) => {
            const active = settings.theme === val;
            return (
              <button
                key={val}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onUpdateSettings({theme: val})}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] border-transparent'
                    : 'border-[#E4E2DC] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Language & Content Region */}
      <section className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="setting-lang" className="text-sm font-semibold">
            {strings.settingsLanguage}
          </label>
          <select
            id="setting-lang"
            value={settings.language}
            onChange={(e) => onUpdateSettings({language: e.target.value as AppLanguage})}
            className="min-h-[44px] px-3 rounded-lg bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium"
          >
            <option value="vi">Tiếng Việt</option>
            <option value="en">English</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E4E2DC] dark:border-[#27272A]">
          <label htmlFor="setting-region" className="text-sm font-semibold">
            {strings.settingsRegion}
          </label>
          <select
            id="setting-region"
            value={settings.regionCode}
            onChange={(e) => onUpdateSettings({regionCode: e.target.value})}
            className="min-h-[44px] px-3 rounded-lg bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium"
          >
            <option value="VN">Việt Nam (VN)</option>
            <option value="US">Hoa Kỳ (US)</option>
            <option value="JP">Nhật Bản (JP)</option>
            <option value="KR">Hàn Quốc (KR)</option>
            <option value="SG">Singapore (SG)</option>
          </select>
        </div>

        <div className="pt-3 border-t border-[#E4E2DC] dark:border-[#27272A] space-y-2">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold">{strings.settingsSafeSearch}</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.strictSafeSearch}
              onClick={() => onUpdateSettings({strictSafeSearch: !settings.strictSafeSearch})}
              className={`min-h-[36px] min-w-[64px] px-3 rounded-lg text-xs font-semibold ${
                settings.strictSafeSearch
                  ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C]'
                  : 'border border-[#E4E2DC] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              {settings.strictSafeSearch ? 'Nghiêm ngặt' : 'Vừa phải'}
            </button>
          </div>
          <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
            Áp dụng bộ lọc tìm kiếm nghiêm ngặt mặc định cho yêu cầu tìm kiếm YouTube được hỗ trợ; bộ lọc không thể đảm bảo tuyệt đối mức độ phù hợp của mọi video.
          </p>
        </div>
      </section>

      {/* Subtitles & Local Player */}
      <section className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">{strings.settingsSubtitles}</p>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Tự động bật phụ đề WebVTT khi phát video cá nhân có tệp phụ đề
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.subtitlesEnabled}
            onClick={() => onUpdateSettings({subtitlesEnabled: !settings.subtitlesEnabled})}
            className={`min-h-[36px] min-w-[56px] px-3 rounded-lg text-xs font-semibold ${
              settings.subtitlesEnabled
                ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C]'
                : 'border border-[#E4E2DC] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
            }`}
          >
            {settings.subtitlesEnabled ? 'Bật' : 'Tắt'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E4E2DC] dark:border-[#27272A]">
          <label htmlFor="setting-sub-lang" className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
            Ngôn ngữ phụ đề ưu tiên
          </label>
          <select
            id="setting-sub-lang"
            value={settings.subtitleLanguage}
            onChange={(e) => onUpdateSettings({subtitleLanguage: e.target.value})}
            className="min-h-[40px] px-3 rounded-lg bg-[#FAF9F6] dark:bg-[#0B0B0C] border border-[#E4E2DC] dark:border-[#27272A] text-xs"
          >
            <option value="vi">Tiếng Việt (vi)</option>
            <option value="en">English (en)</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E4E2DC] dark:border-[#27272A]">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">{strings.settingsVolumeGesture}</p>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Vuốt dọc cạnh phải màn hình video cá nhân để tăng/giảm âm lượng
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.volumeGestureEnabled}
            onClick={() => onUpdateSettings({volumeGestureEnabled: !settings.volumeGestureEnabled})}
            className={`min-h-[36px] min-w-[56px] px-3 rounded-lg text-xs font-semibold ${
              settings.volumeGestureEnabled
                ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C]'
                : 'border border-[#E4E2DC] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
            }`}
          >
            {settings.volumeGestureEnabled ? 'Bật' : 'Tắt'}
          </button>
        </div>
      </section>

      {/* History & Notifications */}
      <section className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">{strings.settingsHistory}</p>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Lưu vị trí phát gần nhất để dùng mục “Xem tiếp”
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={settings.recordHistory}
              onClick={() => onUpdateSettings({recordHistory: !settings.recordHistory})}
              className={`min-h-[36px] min-w-[56px] px-3 rounded-lg text-xs font-semibold ${
                settings.recordHistory
                  ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C]'
                  : 'border border-[#E4E2DC] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              {settings.recordHistory ? 'Bật' : 'Tắt'}
            </button>
            <button
              type="button"
              onClick={onClearHistory}
              className="min-h-[36px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium"
            >
              Xóa
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E4E2DC] dark:border-[#27272A] space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">{strings.settingsNotifications}</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                {accountSyncConfigured ? 'Sẵn sàng khi bạn bật thủ công' : 'Chưa kết nối máy chủ thông báo đẩy'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.notificationsEnabled}
              onClick={handleNotificationToggle}
              className={`min-h-[36px] min-w-[56px] px-3 rounded-lg text-xs font-semibold ${
                settings.notificationsEnabled
                  ? 'bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C]'
                  : 'border border-[#E4E2DC] dark:border-[#27272A] text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              {settings.notificationsEnabled ? 'Bật' : 'Tắt'}
            </button>
          </div>
          {notifStatusMsg && <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{notifStatusMsg}</p>}
        </div>
      </section>

      {/* Offline Storage, Account & Install App */}
      <section className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#141416] border border-[#E4E2DC] dark:border-[#27272A] space-y-3">
        <button
          type="button"
          onClick={onOpenOfflineLibrary}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-3">
            <HardDrive className="w-4 h-4 shrink-0" />
            <div>
              <p className="text-sm font-semibold">{strings.settingsOfflineStorage}</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] font-mono-tabular">
                {storageUsage.count} tệp đã lưu · {formatFileSize(storageUsage.totalSavedBytes)}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold underline underline-offset-2">Quản lý</span>
        </button>

        <button
          type="button"
          onClick={onOpenAccountSheet}
          className="w-full min-h-[44px] pt-3 border-t border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-3">
            <UserCheck className="w-4 h-4 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Tài khoản và đồng bộ</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{strings.guestModeLabel}</p>
            </div>
          </div>
          <span className="text-xs font-semibold underline underline-offset-2">Chi tiết</span>
        </button>

        {!isInstalled && (
          <div className="pt-3 border-t border-[#E4E2DC] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Smartphone className="w-4 h-4 shrink-0" />
              <div>
                <p className="text-sm font-semibold">{strings.settingsInstallApp}</p>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  Thêm Muse Tuber vào màn hình chính để mở toàn màn hình
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => install()}
                  className="min-h-[40px] px-3.5 rounded-lg bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Cài đặt</span>
                </button>
              )}
              {(isIOS || !isInstallable) && (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="min-h-[40px] px-3 rounded-lg border border-[#E4E2DC] dark:border-[#27272A] text-xs font-medium"
                >
                  Hướng dẫn iPhone / Safari
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowAboutModal(true)}
          className="w-full min-h-[44px] pt-3 border-t border-[#E4E2DC] dark:border-[#27272A] flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-3">
            <Info className="w-4 h-4 shrink-0" />
            <div>
              <p className="text-sm font-semibold">{strings.settingsAbout}</p>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Phát YouTube chính thức, tệp riêng tư và giới hạn đồng bộ
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold underline underline-offset-2">Xem</span>
        </button>
      </section>

      {/* Dismissible iOS Safari Install Instructions */}
      <ModalDialog
        isOpen={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        title="Cài đặt Muse Tuber lên iPhone"
        variant="sheet"
      >
        <div className="space-y-3 text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
          <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F5]">
            Thực hiện trong trình duyệt Safari trên iOS:
          </p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>
              Chạm vào biểu tượng <span className="inline-flex items-center gap-1 font-semibold text-[#111113] dark:text-[#F4F4F5]"><Share className="w-3.5 h-3.5" /> Chia sẻ</span> ở thanh dưới cùng của Safari.
            </li>
            <li>
              Cuộn xuống và chọn <strong className="text-[#111113] dark:text-[#F4F4F5]">Thêm vào Màn hình chính</strong> (Add to Home Screen).
            </li>
            <li>
              Nhấn <strong className="text-[#111113] dark:text-[#F4F4F5]">Thêm</strong> để mở Muse Tuber như một ứng dụng độc lập.
            </li>
          </ol>
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="min-h-[44px] px-4 rounded-xl bg-[#111113] dark:bg-[#F4F4F5] text-[#FAF9F6] dark:text-[#0B0B0C] text-xs font-semibold"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* About / Source Information Modal */}
      <ModalDialog
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        title="Thông tin ứng dụng Muse Tuber"
      >
        <div className="space-y-3 text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
          <p>
            <strong className="text-[#111113] dark:text-[#F4F4F5]">Phát YouTube:</strong> Video YouTube được phát qua trình phát nhúng chính thức của YouTube. Quảng cáo (nếu có), phụ đề và tùy chọn chất lượng bên trong khung phát do YouTube quản lý; giao diện của Muse Tuber không chèn quảng cáo riêng.
          </p>
          <p>
            <strong className="text-[#111113] dark:text-[#F4F4F5]">Trạng thái tìm kiếm:</strong>{' '}
            {youtubeDiscoveryConfigured
              ? 'Đã cấu hình YOUTUBE_API_KEY trên máy chủ.'
              : 'Chưa cấu hình YOUTUBE_API_KEY trên máy chủ; bạn vẫn mở được liên kết YouTube trực tiếp và phát tệp cá nhân.'}
          </p>
          <p>
            <strong className="text-[#111113] dark:text-[#F4F4F5]">Tệp cá nhân &amp; Ngoại tuyến:</strong> Mọi tệp video/âm thanh bạn chọn chỉ lưu cục bộ trên trình duyệt của thiết bị này, không tải lên máy chủ ngoài.
          </p>
          <p>
            <strong className="text-[#111113] dark:text-[#F4F4F5]">Tài khoản &amp; Đồng bộ:</strong> Hiện hoạt động ở chế độ khách ({strings.guestModeLabel}). Khi có máy chủ đồng bộ, chỉ danh sách phát, liên kết đã lưu, ghi chú theo thời gian và tùy chọn giao diện được đồng bộ; tệp riêng tư và bản lưu ngoại tuyến luôn ở lại thiết bị gốc.
          </p>
        </div>
      </ModalDialog>
    </div>
  );
};
