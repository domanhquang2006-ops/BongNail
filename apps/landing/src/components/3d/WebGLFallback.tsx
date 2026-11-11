import React from 'react';

interface WebGLFallbackProps {
  reason?: string;
}

export const WebGLFallback: React.FC<WebGLFallbackProps> = ({ reason }) => {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1E1B18] via-[#121212] to-[#0A0A0A] p-8 text-center rounded-2xl border border-[#332D27] overflow-hidden shadow-2xl">
      {/* Decorative luxury golden glow ring */}
      <div className="absolute w-72 h-72 rounded-full bg-[#C5A880]/10 blur-3xl -top-12 -right-12 pointer-events-none" />
      <div className="absolute w-64 h-64 rounded-full bg-[#C5A880]/5 blur-2xl -bottom-10 -left-10 pointer-events-none" />

      <div className="relative z-10 max-w-md">
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-[#C5A880]/20 flex items-center justify-center border border-[#C5A880]/40 text-2xl">
          ✨
        </div>
        <h3 className="font-serif text-2xl text-[#E8DFD8] mb-2 tracking-wide">
          BongBeauty Haute Couture
        </h3>
        <p className="text-sm text-gray-400 mb-4 leading-relaxed font-light">
          Nghệ thuật chăm sóc móng và thư giãn chuyên sâu trong không gian kiến trúc tối giản sang trọng.
        </p>
        <div className="inline-block px-3 py-1 rounded-full bg-[#2A241E] text-[11px] text-[#C5A880] border border-[#4A3F33]">
          {reason || "Trải nghiệm 2D tối ưu hiệu năng mượt mà"}
        </div>
      </div>
    </div>
  );
};
