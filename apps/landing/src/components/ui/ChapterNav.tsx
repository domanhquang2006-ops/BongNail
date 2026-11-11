import React, { useEffect, useRef } from 'react';
import { CHAPTERS_REGISTRY } from '../../data/chaptersRegistry';
import { BookingCTA } from './BookingCTA';

interface ChapterNavProps {
  isOpen: boolean;
  onClose: () => void;
  activeChapterId: string;
  onSelectChapter: (chapterId: string) => void;
  menuTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  onStopScroll?: () => void;
  onResumeScroll?: () => void;
}

export const ChapterNav: React.FC<ChapterNavProps> = ({
  isOpen,
  onClose,
  activeChapterId,
  onSelectChapter,
  menuTriggerRef,
  onStopScroll,
  onResumeScroll
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // 1. Quản lý cuộn trang (Scroll Lock & Lenis freeze/resume)
  useEffect(() => {
    if (isOpen) {
      onStopScroll?.();
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      // Đặt focus vào nút đóng khi mở menu
      requestAnimationFrame(() => {
        closeBtnRef.current?.focus();
      });

      return () => {
        document.body.style.overflow = originalOverflow;
        onResumeScroll?.();
        // Trả focus về nút kích hoạt ban đầu (Focus return)
        menuTriggerRef?.current?.focus();
      };
    }
  }, [isOpen, onStopScroll, onResumeScroll, menuTriggerRef]);

  // 2. Bắt phím Escape và Focus Trap (Tab & Shift+Tab)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const focusableElements = dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement?.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement?.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Hiển thị đầy đủ 12 chương trong Navigation Menu
  const activeChapterIds = [
    'chapter-01',
    'chapter-02',
    'chapter-03',
    'chapter-04',
    'chapter-05',
    'chapter-06',
    'chapter-07',
    'chapter-08',
    'chapter-09',
    'chapter-10',
    'chapter-11',
    'chapter-12'
  ];
  const implementedChapters = CHAPTERS_REGISTRY.filter((chap) => activeChapterIds.includes(chap.id));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Danh mục chương trải nghiệm"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex justify-end transition-opacity duration-300 animate-fadeIn"
      onClick={(e) => {
        // Bấm ra vùng backdrop mờ bên trái sẽ tự động đóng menu
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      {/* Side Drawer Panel — Rộng khoảng 420–480px trên Desktop, sát mép phải */}
      <div
        ref={dialogRef}
        className="w-full sm:w-[420px] md:w-[460px] lg:w-[480px] max-w-lg h-full max-h-screen bg-[#0E0D0C] border-l border-[#2A241E] shadow-[-20px_0_50px_rgba(0,0,0,0.8)] flex flex-col p-5 sm:p-7 relative z-10"
      >
        {/* 1. Header bên trong Side Drawer (Tối giản, trang nhã) */}
        <div className="flex items-center justify-between w-full pb-4 border-b border-[#2A241E]/80 flex-shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-serif text-xs uppercase tracking-[0.2em] text-[#C5A880] font-semibold">
              BongBeauty
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880] animate-pulse" />
          </div>

          {/* Nút Đóng Menu [X] tinh tế */}
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="group flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-800 hover:border-[#C5A880] bg-white/5 hover:bg-[#C5A880]/10 text-gray-300 hover:text-white transition-all cursor-pointer"
            aria-label="Đóng danh mục trải nghiệm"
          >
            <span className="font-mono text-[10px] uppercase tracking-widest text-gray-300 group-hover:text-white">
              CLOSE
            </span>
            <span className="text-[#C5A880] text-xs font-mono group-hover:rotate-90 transition-transform duration-300">
              [X]
            </span>
          </button>
        </div>

        {/* 2. Danh Sách Các Chương Nghệ Thuật (Xuống dòng tự nhiên, cuộn nội bộ an toàn) */}
        <nav aria-label="Các chương trải nghiệm" className="flex-1 min-h-0 overflow-y-auto my-3 py-2 flex flex-col divide-y divide-gray-900/50 pr-1">
          {implementedChapters.map((chap) => {
            const isCurrent = chap.id === activeChapterId;

            return (
              <button
                key={chap.id}
                type="button"
                onClick={() => {
                  onSelectChapter(chap.id);
                  onClose();
                }}
                className={`w-full text-left py-3 px-2 sm:px-3 transition-all duration-200 group cursor-pointer hover:bg-white/[0.02] flex items-start justify-between rounded-lg gap-2 ${
                  isCurrent ? 'bg-[#C5A880]/5' : 'bg-transparent'
                }`}
                aria-current={isCurrent ? 'page' : undefined}
                aria-label={`Chương ${chap.number}: ${chap.title}`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className={`font-mono text-xs font-light flex-shrink-0 mt-0.5 ${
                    isCurrent ? 'text-[#C5A880] font-semibold' : 'text-gray-500'
                  }`}>
                    {chap.number}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className={`font-serif text-base sm:text-lg lg:text-[20px] leading-snug transition-colors block break-words ${
                      isCurrent ? 'text-[#C5A880] italic' : 'text-[#FAF7F2] group-hover:text-[#C5A880]'
                    }`}>
                      {chap.title}
                    </span>
                    <span className="text-[11px] text-gray-400 font-light block break-words mt-0.5">
                      {chap.subtitle}
                    </span>
                  </div>
                </div>

                <span className="text-[10px] uppercase tracking-wider font-light flex-shrink-0 font-mono text-gray-400 group-hover:text-[#C5A880] transition-colors ml-2 mt-1">
                  {isCurrent ? '● Đang xem' : 'Khám phá →'}
                </span>
              </button>
            );
          })}
        </nav>

        {/* 3. Footer bên trong Drawer với Booking CTA và thông tin thương hiệu */}
        <div className="w-full pt-5 border-t border-[#2A241E]/80 flex flex-col gap-4 flex-shrink-0">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <div>
              <span className="text-[#C5A880] font-serif block font-medium">BongBeauty Luxury Salon</span>
              <span className="text-[11px] text-gray-500">Móng nghệ thuật &middot; Dưỡng sinh thư thái</span>
            </div>
            <span className="text-[10px] font-mono text-gray-500 tracking-widest">EST. 2026</span>
          </div>

          <BookingCTA
            label="Đặt lịch trải nghiệm ngay"
            variant="primary"
            onClick={onClose}
            className="!px-6 !py-2.5 !text-xs w-full shadow-lg"
          />
        </div>
      </div>
    </div>
  );
};

