import React from 'react';

interface HeaderProps {
  onSelectChapter?: (chapterId: string) => void;
  onOpenMenu: () => void;
  menuTriggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export const Header: React.FC<HeaderProps> = ({ onSelectChapter, onOpenMenu, menuTriggerRef }) => {
  return (
    <header className="fixed top-0 left-0 w-full z-40 pointer-events-none transition-all duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-3 sm:pt-5 flex items-center justify-between">
        {/* Brand Logo Tối Giản Với Contrast Treatment Cục Bộ (Luxury Glass Pill Bảo Vệ Độ Tương Phản Trên Mọi Nền Sáng/Tối) */}
        <button
          type="button"
          onClick={() => onSelectChapter?.('chapter-01')}
          className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[#141210]/70 border border-[#3A3228]/80 hover:border-[#C5A880]/70 backdrop-blur-md shadow-[0_4px_20px_rgba(0,0,0,0.75)] cursor-pointer text-left group pointer-events-auto touch-manipulation select-none transition-all duration-300"
          aria-label="Về trang chủ Khởi Nguyên"
        >
          <span className="w-7 h-7 rounded-full bg-black/60 border border-[#C5A880]/60 flex items-center justify-center text-xs font-serif text-[#C5A880] font-bold group-hover:scale-105 group-hover:border-[#C5A880] transition-all shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
            B
          </span>
          <span className="font-serif text-sm sm:text-base tracking-[0.22em] text-[#FAF7F2] uppercase font-semibold drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] pr-1">
            BongBeauty
          </span>
        </button>

        {/* Nút Menu Tối Giản Nổi Bật Với Local Contrast Pill (Không chiếm dải thanh ngang) */}
        <button
          ref={menuTriggerRef}
          type="button"
          onClick={onOpenMenu}
          className="group flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full border border-[#3A3228]/90 hover:border-[#C5A880] bg-[#141210]/70 hover:bg-[#C5A880]/15 backdrop-blur-md shadow-[0_4px_20px_rgba(0,0,0,0.75)] transition-all duration-300 cursor-pointer pointer-events-auto touch-manipulation select-none"
          aria-label="Mở danh mục chương trải nghiệm"
        >
          <span className="font-serif text-[11px] sm:text-xs uppercase tracking-[0.2em] text-[#E8DFD8] group-hover:text-[#C5A880] transition-colors drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
            Menu
          </span>
          <span className="text-[#C5A880] text-xs sm:text-sm font-light font-mono group-hover:rotate-90 transition-transform duration-300">
            [+]
          </span>
        </button>
      </div>
    </header>
  );
};

