import React, { useEffect, useRef } from 'react';
import { HERO_SEQUENCE_MANIFEST } from '../../data/heroSequenceManifest';

interface MediaCreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MediaCreditsModal: React.FC<MediaCreditsModalProps> = ({ isOpen, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    // Focus nút đóng khi mở modal
    closeBtnRef.current?.focus();

    // Bắt phím Escape
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nguồn gốc và Giấy phép Media Hero"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="w-full max-w-2xl max-h-[85vh] bg-[#141210] border border-[#3A3228] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-left"
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#2A241E] bg-[#181614]">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#C5A880] animate-pulse" />
            <h2 className="font-serif text-sm sm:text-base uppercase tracking-widest text-[#FAF7F2]">
              Hero Media &amp; Licensing Compliance
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white font-mono text-xs px-2.5 py-1 rounded border border-[#3A3228] hover:border-[#C5A880] transition-colors"
            aria-label="Đóng bảng thông tin giấy phép"
          >
            [X]
          </button>
        </div>

        {/* Nội dung danh sách 4 Beat */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-gray-300">
          <p className="text-gray-400 leading-relaxed">
            Nhằm đảm bảo tính minh bạch và tuân thủ nghiêm ngặt quyền sở hữu trí tuệ, dưới đây là thông tin chi tiết về từng phân đoạn footage (thước phim) được sử dụng trong Hero Canvas 4 Beat của BongBeauty:
          </p>

          <div className="space-y-4">
            {HERO_SEQUENCE_MANIFEST.map((shot) => (
              <div
                key={shot.beatIndex}
                className="p-4 rounded-xl bg-[#0D0C0B] border border-[#2A241E] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A241E]/60 pb-2">
                  <span className="font-serif font-semibold text-[#C5A880] text-sm">
                    {shot.beatTitle}
                  </span>
                  <span className="font-mono text-[10px] text-gray-400 px-2 py-0.5 rounded bg-black/50 border border-gray-800">
                    Frames {shot.frameRange[0]}–{shot.frameRange[1]} ({shot.mediaNature})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-gray-500">Tác phẩm gốc: </span>
                    <a
                      href={shot.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#E8DFD8] hover:text-[#C5A880] underline underline-offset-2 break-all"
                    >
                      {shot.title}
                    </a>
                  </div>
                  <div>
                    <span className="text-gray-500">Tác giả: </span>
                    {shot.authorUrl ? (
                      <a
                        href={shot.authorUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#C5A880] hover:underline"
                      >
                        {shot.author}
                      </a>
                    ) : (
                      <span className="text-[#C5A880]">{shot.author}</span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500">Giấy phép: </span>
                    <a
                      href={shot.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#E8DFD8] hover:text-[#C5A880] font-mono underline underline-offset-2"
                    >
                      {shot.license}
                    </a>
                  </div>
                  <div>
                    <span className="text-gray-500">Nền tảng: </span>
                    <span>{shot.platform}</span>
                  </div>
                </div>

                {/* Thông báo chỉnh sửa */}
                <div className="text-[11px] text-gray-400 bg-black/40 p-2.5 rounded border border-[#1F1B16] leading-relaxed">
                  <span className="text-[#C5A880] font-semibold">Chỉnh sửa kỹ thuật: </span>
                  {shot.modificationNotice}
                </div>

                {/* Thông báo điều kiện ShareAlike riêng biệt (nếu có) */}
                {shot.shareAlikeNotice && (
                  <div className="text-[11px] text-[#E8DFD8] bg-[#1A1612] p-2.5 rounded border border-[#C5A880]/40 leading-relaxed">
                    <span className="text-[#D4AF37] font-semibold">Điều khoản ShareAlike (Phái sinh): </span>
                    {shot.shareAlikeNotice}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Ghi chú phạm vi bản quyền website */}
          <div className="p-3.5 rounded-lg bg-black/60 border border-gray-800 text-[11px] text-gray-400 leading-relaxed">
            <span className="text-white font-medium">Lưu ý về phạm vi cấp phép: </span>
            Chỉ riêng các tệp media phái sinh cụ thể được chỉ định tuân thủ giấy phép nguồn tương ứng (như CC BY-SA 4.0 cho Beat 3 hoặc CC BY 3.0 cho Beat 4). Toàn bộ mã nguồn trang web, kiến trúc TypeScript/React, các đoạn mã GSAP/Three.js, tên thương mại và các tài sản thiết kế khác của BongBeauty được bảo hộ độc quyền và không thuộc phạm vi cấp phép Creative Commons.
          </div>
        </div>

        {/* Footer Modal */}
        <div className="px-6 py-3 border-t border-[#2A241E] bg-[#181614] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full bg-[#C5A880] text-black font-semibold text-xs hover:bg-[#D4AF37] transition-colors"
          >
            Đã hiểu &amp; Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
