import React, {useEffect, useRef} from 'react';
import {X} from 'lucide-react';

interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  variant?: 'center' | 'sheet';
  children: React.ReactNode;
}

export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  onClose,
  title,
  variant = 'center',
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      (focusable || panel).focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex ${
        variant === 'sheet' ? 'items-end sm:items-center justify-center' : 'items-center justify-center p-4'
      } bg-black/60 backdrop-blur-xs`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`w-full bg-[#FFFFFF] dark:bg-[#141416] text-[#111113] dark:text-[#F4F4F5] border border-[#E4E2DC] dark:border-[#27272A] shadow-xl outline-none max-h-[88dvh] flex flex-col ${
          variant === 'sheet'
            ? 'sm:max-w-md rounded-t-2xl sm:rounded-2xl pb-safe'
            : 'max-w-md rounded-2xl'
        }`}
      >
        {variant === 'sheet' && (
          <div className="w-10 h-1 rounded-full bg-[#D4D4D8] dark:bg-[#3F3F46] mx-auto mt-2.5 sm:hidden" />
        )}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#E4E2DC] dark:border-[#27272A] shrink-0">
          <h2 className="text-base font-semibold truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg hover:bg-[#F1F0EC] dark:hover:bg-[#1C1C1F] text-[#52525B] dark:text-[#A1A1AA]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};
