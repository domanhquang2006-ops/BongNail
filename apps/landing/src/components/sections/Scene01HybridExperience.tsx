import React, { useRef, useLayoutEffect } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BookingCTA } from '../ui/BookingCTA';
import { HeroCinematicCanvas } from '../hero/HeroCinematicCanvas';
import { ASSET_MANIFEST } from '../../data/assetManifest';
import type { ScrollProgressState } from '../../hooks/useSmoothScroll';

gsap.registerPlugin(ScrollTrigger);

// ========================================================
// REUSABLE VISUAL VIEW: HERO (CHAPTER 01)
// ========================================================
interface HeroViewProps {
  id?: string;
  isMirror?: boolean;
  onSelectChapter?: (id: string) => void;
  innerRef?: React.Ref<HTMLElement>;
  scrollStateRef?: React.MutableRefObject<ScrollProgressState>;
}

const HeroView: React.FC<HeroViewProps> = ({ id, isMirror = false, onSelectChapter, innerRef, scrollStateRef }) => {
  return (
    <section
      ref={innerRef}
      id={id}
      aria-hidden={isMirror ? 'true' : undefined}
      className={`relative w-full h-screen min-h-[100svh] overflow-hidden flex items-center ${
        isMirror ? 'pointer-events-none select-none' : 'pointer-events-auto'
      }`}
    >
      {/* 1. FULLSCREEN / FULL-BLEED CINEMATIC VIDEO BACKGROUND LAYER (100% WIDTH x 100% HEIGHT) */}
      <div className="absolute inset-0 w-full h-full z-0 overflow-hidden pointer-events-none">
        <HeroCinematicCanvas
          scrollStateRef={scrollStateRef}
          isMirror={isMirror}
          className="w-full h-full object-cover"
        />

        {/* Gradient bảo vệ độ tương phản typography: Trái tối dần sang phải (Desktop), Dưới tối lên trên (Mobile) */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#121212]/95 via-[#121212]/65 to-black/35 lg:bg-gradient-to-r lg:from-[#121212]/95 lg:via-[#121212]/60 lg:to-black/25 pointer-events-none" />

        {/* Subtle Luxury Warm Vignette */}
        <div className="absolute inset-0 bg-radial-gradient from-transparent via-transparent to-[#121212]/80 pointer-events-none" />
      </div>

      {/* 2. FOREGROUND CONTENT & KINETIC TYPOGRAPHY OVERLAY LAYER */}
      <div className="relative z-10 w-full max-w-7xl mx-auto px-5 sm:px-10 lg:px-16 pt-20 sm:pt-24 lg:pt-0 pointer-events-none flex flex-col justify-center h-full">
        <div className="max-w-xl lg:max-w-2xl flex flex-col justify-center items-start pointer-events-auto w-full">
          {/* KINETIC TYPOGRAPHY MORPHING STAGE (LINE REVEAL & PERSPECTIVE DEPTH) */}
          <div className="relative w-full min-h-[270px] xs:min-h-[290px] sm:min-h-[310px] lg:min-h-[330px] mb-4 sm:mb-6">
            {/* BEAT 1: KHỞI NGUYÊN TINH HOA */}
            <div className="hero-beat-layer hero-beat-1 absolute inset-0 flex flex-col justify-start items-start pointer-events-auto">
              <div className="overflow-hidden mb-3 sm:mb-4">
                <div className="beat-badge-1 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#181614]/85 border border-[#3A3228] text-[11px] sm:text-xs text-[#C5A880] tracking-widest uppercase backdrop-blur-md shadow-lg will-change-transform">
                  <span className="w-2 h-2 rounded-full bg-[#C5A880] animate-pulse" />
                  01 &middot; Khởi Nguyên Tinh Hoa
                </div>
              </div>
              <div className="font-serif text-3xl sm:text-5xl lg:text-6xl text-[#FAF7F2] font-normal leading-[1.16] mb-3 sm:mb-4 drop-shadow-md">
                <div className="overflow-hidden">
                  <span className="beat-line-1-1 block will-change-transform">Vẻ Đẹp Đích Thực</span>
                </div>
                <div className="overflow-hidden mt-0.5 sm:mt-1">
                  <span className="beat-line-1-2 block italic font-light text-[#C5A880] will-change-transform">Khởi Sinh Từ Tinh Tế</span>
                </div>
              </div>
              <div className="overflow-hidden">
                <p className="beat-para-1 text-gray-200 text-xs sm:text-base lg:text-lg leading-relaxed font-light max-w-lg drop-shadow will-change-transform">
                  Trải nghiệm chăm sóc móng và thẩm mỹ cao cấp tại BongBeauty. Nơi từng đường nét được chăm chút tỉ mỉ bằng đam mê và kỹ thuật nghệ nhân đỉnh cao.
                </p>
              </div>
            </div>

            {/* BEAT 2: TINH TÚY HỮU CƠ & GIỌT SERUM */}
            <div className="hero-beat-layer hero-beat-2 absolute inset-0 flex flex-col justify-start items-start opacity-0 pointer-events-none">
              <div className="overflow-hidden mb-3 sm:mb-4">
                <div className="beat-badge-2 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#181614]/85 border border-[#3A3228] text-[11px] sm:text-xs text-[#C5A880] tracking-widest uppercase backdrop-blur-md shadow-lg will-change-transform">
                  <span className="w-2 h-2 rounded-full bg-[#C5A880] animate-pulse" />
                  01 &middot; Tinh Túy Hữu Cơ
                </div>
              </div>
              <div className="font-serif text-3xl sm:text-5xl lg:text-6xl text-[#FAF7F2] font-normal leading-[1.16] mb-3 sm:mb-4 drop-shadow-md">
                <div className="overflow-hidden">
                  <span className="beat-line-2-1 block will-change-transform">Giọt Tinh Chất Vàng</span>
                </div>
                <div className="overflow-hidden mt-0.5 sm:mt-1">
                  <span className="beat-line-2-2 block italic font-light text-[#C5A880] will-change-transform">Nuôi Dưỡng Tế Bào</span>
                </div>
              </div>
              <div className="overflow-hidden">
                <p className="beat-para-2 text-gray-200 text-xs sm:text-base lg:text-lg leading-relaxed font-light max-w-lg drop-shadow will-change-transform">
                  Liệu pháp serum và tinh dầu thảo mộc thẩm thấu sâu, phục hồi lớp biểu bì và nuôi dưỡng móng từ gốc rễ tự nhiên thuần khiết.
                </p>
              </div>
            </div>

            {/* BEAT 3: NGHỆ THUẬT ĐỘC BẢN & ÁNH SÁNG */}
            <div className="hero-beat-layer hero-beat-3 absolute inset-0 flex flex-col justify-start items-start opacity-0 pointer-events-none">
              <div className="overflow-hidden mb-3 sm:mb-4">
                <div className="beat-badge-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#181614]/85 border border-[#3A3228] text-[11px] sm:text-xs text-[#C5A880] tracking-widest uppercase backdrop-blur-md shadow-lg will-change-transform">
                  <span className="w-2 h-2 rounded-full bg-[#C5A880] animate-pulse" />
                  01 &middot; Nghệ Thuật Độc Bản
                </div>
              </div>
              <div className="font-serif text-3xl sm:text-5xl lg:text-6xl text-[#FAF7F2] font-normal leading-[1.16] mb-3 sm:mb-4 drop-shadow-md">
                <div className="overflow-hidden">
                  <span className="beat-line-3-1 block will-change-transform">Vũ Điệu Ánh Sáng</span>
                </div>
                <div className="overflow-hidden mt-0.5 sm:mt-1">
                  <span className="beat-line-3-2 block italic font-light text-[#C5A880] will-change-transform">Trên Đầu Ngón Tay</span>
                </div>
              </div>
              <div className="overflow-hidden">
                <p className="beat-para-3 text-gray-200 text-xs sm:text-base lg:text-lg leading-relaxed font-light max-w-lg drop-shadow will-change-transform">
                  Kỹ thuật đắp gel và tạo hiệu ứng quang học đa chiều độc quyền, biến mỗi bộ móng thành một tuyệt tác kiêu sa và lộng lẫy.
                </p>
              </div>
            </div>

            {/* BEAT 4: KHÚC GIAO THƯ THÁI & DẪN LỐI */}
            <div className="hero-beat-layer hero-beat-4 absolute inset-0 flex flex-col justify-start items-start opacity-0 pointer-events-none">
              <div className="overflow-hidden mb-3 sm:mb-4">
                <div className="beat-badge-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#181614]/85 border border-[#3A3228] text-[11px] sm:text-xs text-[#C5A880] tracking-widest uppercase backdrop-blur-md shadow-lg will-change-transform">
                  <span className="w-2 h-2 rounded-full bg-[#C5A880] animate-pulse" />
                  01 &middot; Khúc Giao Thư Thái
                </div>
              </div>
              <div className="font-serif text-3xl sm:text-5xl lg:text-6xl text-[#FAF7F2] font-normal leading-[1.16] mb-3 sm:mb-4 drop-shadow-md">
                <div className="overflow-hidden">
                  <span className="beat-line-4-1 block will-change-transform">Hành Trình Chạm Đến</span>
                </div>
                <div className="overflow-hidden mt-0.5 sm:mt-1">
                  <span className="beat-line-4-2 block italic font-light text-[#C5A880] will-change-transform">Thư Thái Trọn Vẹn</span>
                </div>
              </div>
              <div className="overflow-hidden">
                <p className="beat-para-4 text-gray-200 text-xs sm:text-base lg:text-lg leading-relaxed font-light max-w-lg drop-shadow will-change-transform">
                  Bước vào không gian an yên, nơi thời gian lắng đọng để bạn đón nhận sự chăm sóc tinh tế và tận tâm từ đội ngũ nghệ nhân.
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Actions / Booking CTAs (Neo cố định ở vị trí tương tác tối ưu) */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-6 sm:mb-10 w-full sm:w-auto">
            {isMirror ? (
              <>
                <div
                  tabIndex={-1}
                  aria-hidden="true"
                  className="inline-flex items-center justify-center font-medium rounded-full bg-[#C5A880] text-[#121212] px-6 py-3 text-xs uppercase tracking-wider"
                >
                  <span>Đặt lịch trải nghiệm</span>
                </div>
                <div
                  tabIndex={-1}
                  aria-hidden="true"
                  className="inline-flex items-center justify-center font-medium rounded-full border border-[#3A3228] bg-black/40 backdrop-blur-sm text-[#E8DFD8] px-6 py-3 text-xs uppercase tracking-wider"
                >
                  <span>Khám phá các chương</span>
                  <span className="ml-2 font-serif text-base">&darr;</span>
                </div>
              </>
            ) : (
              <>
                <BookingCTA label="Đặt lịch trải nghiệm" variant="primary" />
                <button
                  type="button"
                  onClick={() => onSelectChapter?.('chapter-02')}
                  className="inline-flex items-center justify-center font-medium transition-all duration-300 rounded-full cursor-pointer touch-manipulation border border-[#3A3228] hover:border-[#C5A880] text-[#E8DFD8] hover:text-[#C5A880] bg-black/40 backdrop-blur-sm hover:bg-[#C5A880]/15 px-5 sm:px-6 py-3 text-xs uppercase tracking-wider shadow-lg"
                >
                  <span>Khám phá các chương</span>
                  <span className="ml-2 font-serif text-base" aria-hidden="true">&darr;</span>
                </button>
              </>
            )}
          </div>

          {/* Luxury Credentials Badges */}
          <div className="pt-4 sm:pt-6 border-t border-white/10 hidden sm:flex flex-wrap items-center gap-6 sm:gap-8 text-xs text-gray-300 font-light max-w-md lg:max-w-none w-full">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
              <span>Nghệ thuật đắp móng thủ công độc bản</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
              <span>Liệu pháp dưỡng sinh thư giãn chuyên sâu</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: INVITATION (CHAPTER 12)
// ========================================================
interface InvitationViewProps {
  id?: string;
  isMirror?: boolean;
  innerRef?: React.Ref<HTMLElement>;
}

const InvitationView: React.FC<InvitationViewProps> = ({ id, isMirror = false, innerRef }) => (
  <section
    ref={innerRef}
    id={id}
    aria-hidden={isMirror ? 'true' : undefined}
    className={`relative min-h-[80vh] py-28 px-6 flex flex-col items-center justify-center text-center bg-gradient-to-b from-transparent via-[#141311] to-[#0D0D0C] ${
      isMirror ? 'pointer-events-none select-none' : 'pointer-events-auto'
    }`}
  >
    <div className="ch12-content max-w-2xl mx-auto z-20 will-change-transform">
      <span className="text-xs uppercase tracking-[0.3em] text-[#C5A880] mb-4 block font-medium">
        12 &middot; Lời Mời Trải Nghiệm
      </span>

      <h2 className="font-serif text-3xl sm:text-5xl text-[#FAF7F2] font-normal mb-6 leading-tight">
        Khoảnh Khắc Rạng Rỡ <br />
        <span className="italic text-[#C5A880]">Dành Riêng Cho Bạn</span>
      </h2>

      <p className="text-gray-400 text-sm sm:text-base font-light leading-relaxed mb-10 max-w-lg mx-auto">
        Đặt trước lịch hẹn để được phục vụ chu đáo nhất bởi đội ngũ nghệ nhân tại BongBeauty.
      </p>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-10">
        {isMirror ? (
          <div
            tabIndex={-1}
            aria-hidden="true"
            className="inline-flex items-center justify-center font-medium rounded-full bg-[#C5A880] text-[#121212] !px-10 !py-3.5 !text-sm shadow-2xl"
          >
            <span>Đặt lịch trải nghiệm ngay</span>
          </div>
        ) : (
          <BookingCTA
            label="Đặt lịch trải nghiệm ngay"
            variant="primary"
            className="!px-10 !py-3.5 !text-sm shadow-2xl"
          />
        )}
      </div>

      <div className="text-xs text-gray-500 font-light mt-8">
        BongBeauty Salon &middot; Dịch vụ làm móng &amp; Dưỡng sinh &middot; Đặt hẹn trước trực tuyến hoặc tại quầy tiếp đón
      </div>
    </div>
  </section>
);

// ========================================================
// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 05 (MANICURE & PEDICURE RITUAL)
// ========================================================
interface ChapterViewProps {
  id: string;
  onSelectChapter?: (id: string) => void;
  innerRef?: React.Ref<HTMLElement>;
}

const Chapter05View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const asset = ASSET_MANIFEST['manicure-pedicure-ritual'];
  const secondaryAsset = ASSET_MANIFEST['ch10-service-nail'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-28 sm:py-36 px-6 sm:px-10 lg:px-16 max-w-7xl mx-auto flex items-center pointer-events-auto"
    >
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center z-20">
        {/* CỘT TRÁI: NỘI DUNG & QUY TRÌNH NGHỆ NHÂN */}
        <div className="lg:col-span-6 flex flex-col justify-center items-start ch05-heading">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-6 backdrop-blur-sm shadow-sm">
            <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
            05 &middot; Nghi Thức Chăm Sóc Móng
          </div>

          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#FAF7F2] font-normal leading-[1.2] mb-6">
            Nâng Niu Từng Đường Nét <br />
            <span className="italic font-light text-[#C5A880]">Bằng Tinh Thần Nghệ Nhân</span>
          </h2>

          <p className="text-gray-300 text-sm sm:text-base leading-relaxed mb-8 font-light max-w-xl">
            Quy trình chăm sóc móng chuyên sâu tỉ mỉ: ngâm thảo mộc thanh khiết, chăm sóc viền móng êm dịu, tẩy da chết nhẹ nhàng, thoa dưỡng tinh dầu thực vật và hoàn thiện phom móng thanh lịch.
          </p>

          <div className="space-y-4 mb-8 w-full max-w-lg">
            <div className="ch05-step-card flex items-start gap-3.5 p-3.5 rounded-2xl bg-[#171512]/70 border border-[#2D261F] hover:border-[#C5A880]/40 transition-colors will-change-transform">
              <span className="ch05-step-badge w-6 h-6 rounded-full bg-[#C5A880]/15 text-[#C5A880] flex items-center justify-center text-xs font-mono font-medium shrink-0 mt-0.5 transition-shadow">
                01
              </span>
              <div>
                <h3 className="text-sm font-medium text-[#FAF7F2] mb-0.5">Quy chuẩn làm sạch &amp; chuẩn bị cẩn trọng</h3>
                <p className="text-xs text-gray-400 font-light">Mọi dụng cụ chăm sóc đều được làm sạch và chuẩn bị chu đáo theo quy trình khép kín trước mỗi lượt đón tiếp.</p>
              </div>
            </div>

            <div className="ch05-step-card flex items-start gap-3.5 p-3.5 rounded-2xl bg-[#171512]/70 border border-[#2D261F] hover:border-[#C5A880]/40 transition-colors will-change-transform">
              <span className="ch05-step-badge w-6 h-6 rounded-full bg-[#C5A880]/15 text-[#C5A880] flex items-center justify-center text-xs font-mono font-medium shrink-0 mt-0.5 transition-shadow">
                02
              </span>
              <div>
                <h3 className="text-sm font-medium text-[#FAF7F2] mb-0.5">Dòng sơn tuyển chọn êm dịu</h3>
                <p className="text-xs text-gray-400 font-light">Ưu tiên các dòng sơn cao cấp với công thức nhẹ nhàng, hạn chế tối đa mùi nồng gắt, mang lại cảm giác thoải mái khi trải nghiệm.</p>
              </div>
            </div>

            <div className="ch05-step-card flex items-start gap-3.5 p-3.5 rounded-2xl bg-[#171512]/70 border border-[#2D261F] hover:border-[#C5A880]/40 transition-colors will-change-transform">
              <span className="ch05-step-badge w-6 h-6 rounded-full bg-[#C5A880]/15 text-[#C5A880] flex items-center justify-center text-xs font-mono font-medium shrink-0 mt-0.5 transition-shadow">
                03
              </span>
              <div>
                <h3 className="text-sm font-medium text-[#FAF7F2] mb-0.5">Bước dưỡng ẩm với tinh dầu thực vật</h3>
                <p className="text-xs text-gray-400 font-light">Chiết xuất dầu thực vật tự nhiên giúp làm mềm mại vùng da quanh móng và duy trì độ bóng hồng thanh tú.</p>
              </div>
            </div>
          </div>
        </div>

        {/* CỘT PHẢI: KHUNG ẢNH EDITORIAL ĐA TẦNG VỚI ẢNH PHỤ PARALLAX */}
        <div className="lg:col-span-6 w-full flex justify-center lg:justify-end relative">
          <div className="relative w-full max-w-md lg:max-w-lg ch05-image-wrapper">
            <div className="absolute -inset-1 rounded-3xl bg-gradient-to-tr from-[#C5A880]/15 via-[#3A3228]/20 to-transparent blur-xl opacity-50 group-hover:opacity-75 transition-opacity duration-700 pointer-events-none" />
            <div className="relative rounded-3xl overflow-hidden border border-[#3A3228] bg-[#171512] shadow-2xl">
              <img
                src={asset.localPath}
                alt={asset.alt}
                width={asset.width}
                height={asset.height}
                loading="lazy"
                decoding="async"
                className="w-full h-[340px] sm:h-[420px] lg:h-[480px] object-cover transition-transform duration-700 ease-out hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#E8DFD8]">Nghi Thức Chăm Sóc Móng Thủ Công</span>
                <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                  Photo: Sarah Chai / Unsplash
                </span>
              </div>
            </div>
          </div>

          {/* ẢNH PHỤ PARALLAX NỔI: DỤNG CỤ VÀ CHI TIẾT NGHỆ NHÂN */}
          <div className="ch05-secondary-img absolute -bottom-8 -left-4 sm:-left-8 w-44 sm:w-56 rounded-2xl overflow-hidden border border-[#C5A880]/40 shadow-[0_20px_50px_rgba(0,0,0,0.8)] hidden sm:block bg-[#161412] z-30">
            <img
              src={secondaryAsset.localPath}
              alt={secondaryAsset.alt}
              width={secondaryAsset.width}
              height={secondaryAsset.height}
              loading="lazy"
              decoding="async"
              className="w-full h-28 sm:h-36 object-cover"
            />
            <div className="p-2.5 bg-[#14120E]/95 border-t border-[#3A3228]/80 text-[10px] text-[#C5A880] font-mono flex items-center justify-between">
              <span>Precision Tools</span>
              <span className="text-gray-400 font-sans text-[9px]">Chuẩn bị khép kín</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 06 (SIGNATURE NAIL GALLERY - LAYERED PHOTO STACKING)
// ========================================================
const Chapter06View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const stack1 = ASSET_MANIFEST['ch06-stack-01'];
  const stack2 = ASSET_MANIFEST['ch06-stack-02'];
  const stack3 = ASSET_MANIFEST['ch06-stack-03'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-8 xs:py-12 sm:py-16 lg:py-20 px-4 sm:px-8 lg:px-16 max-w-7xl mx-auto flex items-center justify-center pointer-events-auto"
    >
      <div className="w-full flex flex-col z-20">
        {/* MOBILE ONLY COMPACT HEADER: HIỂN THỊ ĐẦU TIÊN TRÊN MOBILE ĐẢM BẢO KHÔNG ĐẨY GALLERY */}
        <div className="w-full text-left lg:hidden mb-2.5 sm:mb-4">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-[10px] text-[#C5A880] tracking-widest uppercase mb-1.5 backdrop-blur-sm shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
            06 &middot; Bộ Sưu Tập Signature
          </div>
          <h2 className="font-serif text-lg xs:text-xl sm:text-2xl text-[#FAF7F2] font-normal leading-tight mb-1">
            Tuyệt Tác Điêu Khắc <br />
            <span className="italic font-light text-[#C5A880]">Trên Từng Đầu Ngón Tay</span>
          </h2>
          <p className="text-gray-300 text-[11px] sm:text-xs leading-snug font-light line-clamp-2">
            Các tuyệt tác phối lá vàng champagne và khoáng thạch tự nhiên được tạo tác thủ công theo nhịp cuộn xếp lớp.
          </p>
        </div>

        {/* MAIN 2-COLUMN GRID (DESKTOP) & SYNCHRONIZED FLOW (MOBILE) */}
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-14 items-center">
          {/* CỘT TRÁI (DESKTOP) / KHỐI THỨ 2 (MOBILE): STACK GALLERY TÂM ĐIỂM */}
          <div className="lg:col-span-6 w-full flex justify-center relative min-h-[230px] xs:min-h-[260px] sm:min-h-[350px] lg:min-h-[440px] ch06-stack-container">
            {/* Card 1: Nền tảng Ombre */}
            <div className="ch06-card-1 absolute top-0 left-2 xs:left-4 sm:left-8 w-[92%] sm:w-[82%] rounded-2xl sm:rounded-3xl overflow-hidden border border-[#3A3228] bg-[#171512] shadow-2xl z-10 will-change-transform">
              <img
                src={stack1.localPath}
                alt={stack1.alt}
                width={stack1.width}
                height={stack1.height}
                loading="lazy"
                decoding="async"
                className="w-full h-[180px] xs:h-[205px] sm:h-[270px] lg:h-[350px] object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-2.5 left-3 right-3 sm:bottom-3 sm:left-4 sm:right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#E8DFD8] text-[11px] sm:text-xs">Ombré Thạch Mờ</span>
                <span className="text-[9px] text-[#C5A880] font-mono px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">Layer 01</span>
              </div>
            </div>

            {/* Card 2: Lớp vảy vàng Golden Flake nghiêng góc */}
            <div className="ch06-card-2 absolute top-3 sm:top-8 left-5 xs:left-8 sm:left-14 w-[92%] sm:w-[82%] rounded-2xl sm:rounded-3xl overflow-hidden border border-[#C5A880]/50 bg-[#171512] shadow-2xl z-20 will-change-transform">
              <img
                src={stack2.localPath}
                alt={stack2.alt}
                width={stack2.width}
                height={stack2.height}
                loading="lazy"
                decoding="async"
                className="w-full h-[180px] xs:h-[205px] sm:h-[270px] lg:h-[350px] object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-2.5 left-3 right-3 sm:bottom-3 sm:left-4 sm:right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#FAF7F2] text-[11px] sm:text-xs">Lá Vàng Champagne</span>
                <span className="text-[9px] text-[#C5A880] font-mono px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">Layer 02</span>
              </div>
            </div>

            {/* Card 3: Lớp nhung từ tính Magnetic Velvet đáp trên cùng */}
            <div className="ch06-card-3 absolute top-6 sm:top-16 left-8 xs:left-12 sm:left-20 w-[92%] sm:w-[82%] rounded-2xl sm:rounded-3xl overflow-hidden border border-[#D4AF37]/60 bg-[#171512] shadow-[0_30px_70px_rgba(0,0,0,0.9)] z-30 will-change-transform">
              <img
                src={stack3.localPath}
                alt={stack3.alt}
                width={stack3.width}
                height={stack3.height}
                loading="lazy"
                decoding="async"
                className="w-full h-[180px] xs:h-[205px] sm:h-[270px] lg:h-[350px] object-cover"
              />
              {/* Lớp ánh sáng quang học liên kết sang Chapter 07 (Specular Optical Beam) */}
              <div className="ch06-specular-beam absolute inset-0 bg-gradient-to-tr from-transparent via-[#C5A880]/35 to-transparent opacity-0 pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-2.5 left-3 right-3 sm:bottom-3 sm:left-4 sm:right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#FAF7F2] text-[11px] sm:text-xs">Mắt Mèo Magnetic Velvet</span>
                <span className="text-[9px] text-[#C5A880] font-mono px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">Layer 03</span>
              </div>
            </div>
          </div>

          {/* CỘT PHẢI (DESKTOP) / KHỐI THỨ 3 (MOBILE): DESKTOP HEADER & 3 THẺ PHONG CÁCH */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            {/* Desktop Only Full Header */}
            <div className="hidden lg:block mb-5 sm:mb-6 text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-3 backdrop-blur-sm shadow-sm">
                <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
                06 &middot; Bộ Sưu Tập Signature
              </div>

              <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl text-[#FAF7F2] font-normal leading-[1.2] mb-2.5">
                Tuyệt Tác Điêu Khắc <br />
                <span className="italic font-light text-[#C5A880]">Trên Từng Đầu Ngón Tay</span>
              </h2>

              <p className="text-gray-300 text-xs sm:text-sm leading-relaxed font-light">
                Từ phong cách tối giản thanh lịch đến các tuyệt tác phối lá vàng champagne và khoáng thạch tự nhiên, mỗi mẫu móng là một tác phẩm được tạo tác riêng biệt theo nhịp cuộn xếp lớp.
              </p>
            </div>

            {/* 3 Thẻ phong cách đồng bộ theo tầng layer */}
            <div className="flex flex-col gap-3 sm:gap-3.5 mt-2 lg:mt-0">
              <div className="ch06-style-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#171512]/80 border border-[#2D261F] hover:border-[#C5A880]/50 transition-all duration-300 group">
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="font-serif text-base sm:text-lg text-[#FAF7F2] font-normal group-hover:text-[#C5A880] transition-colors">
                    Ombré Thạch Mờ &amp; Lá Vàng Champagne
                  </h3>
                  <span className="text-[11px] font-mono text-[#C5A880] px-2.5 py-0.5 rounded-full bg-[#1F1C18] border border-[#3A3228]">
                    Signature 01
                  </span>
                </div>
                <p className="text-xs text-gray-400 font-light leading-relaxed">
                  Lớp thạch nude trong suốt chuyển sắc mơ màng, phối viền vàng champagne dát mỏng thủ công tôn lên nét thanh tú của bàn tay.
                </p>
              </div>

              <div className="ch06-style-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#171512]/80 border border-[#2D261F] hover:border-[#C5A880]/50 transition-all duration-300 group">
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="font-serif text-base sm:text-lg text-[#FAF7F2] font-normal group-hover:text-[#C5A880] transition-colors">
                    Đá Thạch Anh &amp; Hổ Phách Khảm Vi Mô
                  </h3>
                  <span className="text-[11px] font-mono text-[#C5A880] px-2.5 py-0.5 rounded-full bg-[#1F1C18] border border-[#3A3228]">
                    Signature 02
                  </span>
                </div>
                <p className="text-xs text-gray-400 font-light leading-relaxed">
                  Kỹ thuật tạo vân đá đa tầng mang lại chiều sâu quang học sống động, mô phỏng vẻ đẹp huyền ảo của hổ phách tự nhiên.
                </p>
              </div>

              <div className="ch06-style-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#171512]/80 border border-[#2D261F] hover:border-[#C5A880]/50 transition-all duration-300 group">
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="font-serif text-base sm:text-lg text-[#FAF7F2] font-normal group-hover:text-[#C5A880] transition-colors">
                    Hiệu Ứng Mắt Mèo Từ Tính (Magnetic Velvet)
                  </h3>
                  <span className="text-[11px] font-mono text-[#C5A880] px-2.5 py-0.5 rounded-full bg-[#1F1C18] border border-[#3A3228]">
                    Signature 03
                  </span>
                </div>
                <p className="text-xs text-gray-400 font-light leading-relaxed">
                  Các hạt từ tính siêu mịn chuyển động theo từng góc chiếu sáng, mang lại dải sáng mượt mà như ánh lụa nhung sang trọng.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 07 (MATERIALS & LIGHT - OPTICS OF BEAUTY)
// ========================================================
const Chapter07View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const centerAsset = ASSET_MANIFEST['beauty-editorial-lighting'];
  const macro1 = ASSET_MANIFEST['ch07-macro-optic'];
  const macro2 = ASSET_MANIFEST['ch07-texture-drop'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-28 sm:py-36 px-6 sm:px-10 lg:px-16 max-w-7xl mx-auto flex items-center pointer-events-auto"
    >
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center z-20">
        {/* CỘT TRÁI: QUANG HỌC & ĐỘ BÓNG THỦY TINH */}
        <div className="lg:col-span-6 flex flex-col justify-center items-start">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-6 backdrop-blur-sm shadow-sm">
            <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
            07 &middot; Chất Liệu &amp; Ánh Sáng
          </div>

          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#FAF7F2] font-normal leading-[1.2] mb-6">
            Bản Giao Hưởng Quang Học <br />
            <span className="italic font-light text-[#C5A880]">&amp; Độ Trong Suốt Tuyệt Mỹ</span>
          </h2>

          <p className="text-gray-300 text-sm sm:text-base leading-relaxed mb-8 font-light max-w-xl">
            Sự phối hòa tinh tế giữa chất liệu gel trong suốt, bề mặt bóng gương tinh xảo và ánh sáng ấm áp phản chiếu vẻ đẹp rạng rỡ của từng đầu ngón tay.
          </p>

          <div className="grid grid-cols-2 gap-4 w-full max-w-lg mb-8">
            <div className="p-4 rounded-2xl bg-[#171512]/90 border border-[#2D261F] backdrop-blur-md">
              <span className="block font-serif text-xl sm:text-2xl text-[#C5A880] font-normal mb-1">
                Bóng Gương
              </span>
              <span className="text-xs text-gray-400 font-light">Độ trong suốt quang học, sắc nét từng góc nhìn</span>
            </div>

            <div className="p-4 rounded-2xl bg-[#171512]/90 border border-[#2D261F] backdrop-blur-md">
              <span className="block font-serif text-xl sm:text-2xl text-[#C5A880] font-normal mb-1">
                Khúc Xạ Đa Tầng
              </span>
              <span className="text-xs text-gray-400 font-light">Chiều sâu thị giác như mặt nước tĩnh lặng</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#E8DFD8] p-3 rounded-2xl bg-[#1F1C18]/80 border border-[#3A3228]/80">
            <span className="w-2 h-2 rounded-full bg-[#C5A880] animate-pulse" />
            <span>Lớp phủ Top Coat cao cấp bảo vệ bề mặt bóng mượt bền lâu</span>
          </div>
        </div>

        {/* CỘT PHẢI: KHUNG ẢNH ÁNH SÁNG EDITORIAL VỚI 2 MACRO VIGNETTES */}
        <div className="lg:col-span-6 w-full flex justify-center relative">
          <div className="relative w-full max-w-md lg:max-w-lg ch07-center-image">
            <div className="absolute -inset-1 rounded-3xl bg-gradient-to-tr from-[#C5A880]/20 via-[#3A3228]/30 to-transparent blur-xl opacity-60 group-hover:opacity-85 transition-opacity duration-700 pointer-events-none" />
            <div className="relative rounded-3xl overflow-hidden border border-[#3A3228] bg-[#171512] shadow-2xl">
              <img
                src={centerAsset.localPath}
                alt={centerAsset.alt}
                width={centerAsset.width}
                height={centerAsset.height}
                loading="lazy"
                decoding="async"
                className="w-full h-[340px] sm:h-[420px] lg:h-[480px] object-cover transition-transform duration-700 ease-out hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#E8DFD8]">Nghệ Thuật Khúc Xạ Ánh Sáng</span>
                <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                  Photo: Mathilde Langevin / Unsplash
                </span>
              </div>
            </div>
          </div>

          {/* Floating Macro 1: Cận cảnh thủy tinh quang học */}
          <div className="ch07-macro-1 absolute -top-6 -left-4 sm:-left-8 w-36 sm:w-44 rounded-2xl overflow-hidden border border-[#C5A880]/50 shadow-2xl hidden sm:block bg-[#161412] z-30">
            <img
              src={macro1.localPath}
              alt={macro1.alt}
              width={macro1.width}
              height={macro1.height}
              loading="lazy"
              decoding="async"
              className="w-full h-24 sm:h-28 object-cover"
            />
            <div className="p-2 bg-[#121212]/95 text-[9px] text-[#C5A880] font-mono border-t border-[#3A3228]">
              Amber Gloss Reflection
            </div>
          </div>

          {/* Floating Macro 2: Giọt tinh chất hữu cơ */}
          <div className="ch07-macro-2 absolute -bottom-8 -right-4 sm:-right-6 w-36 sm:w-44 rounded-2xl overflow-hidden border border-[#C5A880]/50 shadow-2xl hidden sm:block bg-[#161412] z-30">
            <img
              src={macro2.localPath}
              alt={macro2.alt}
              width={macro2.width}
              height={macro2.height}
              loading="lazy"
              decoding="async"
              className="w-full h-24 sm:h-28 object-cover"
            />
            <div className="p-2 bg-[#121212]/95 text-[9px] text-[#C5A880] font-mono border-t border-[#3A3228]">
              Organic Texture Drop
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 08 (WELLNESS & HERBAL HEAD SPA SANCTUARY)
// ========================================================
const Chapter08View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const panorama = ASSET_MANIFEST['wellness-head-spa'];
  const waterAsset = ASSET_MANIFEST['ch08-headspa-water'];
  const herbalAsset = ASSET_MANIFEST['ch08-herbal-lavender'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-28 sm:py-36 px-6 sm:px-10 lg:px-16 max-w-7xl mx-auto flex flex-col justify-center pointer-events-auto"
    >
      <div className="w-full mb-12 sm:mb-14 text-center max-w-2xl mx-auto z-20">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-4 backdrop-blur-sm shadow-sm">
          <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
          08 &middot; Dưỡng Sinh &amp; Trị Liệu Thân Tâm
        </div>

        <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#FAF7F2] font-normal leading-[1.2] mb-4">
          Chốn Ẩn Mình Tĩnh Lặng <br />
          <span className="italic font-light text-[#C5A880]">Khơi Nguồn Năng Lượng Mới</span>
        </h2>

        <p className="text-gray-300 text-sm sm:text-base leading-relaxed font-light">
          Không gian tách biệt êm đềm khỏi nhịp sống vội vã. Hòa mình vào làn hương trầm dịu nhẹ, tiếng nước róc rách và các bước chăm sóc thư thái đánh thức mọi giác quan.
        </p>
      </div>

      {/* PANORAMA & FLOATING VIGNETTES */}
      <div className="relative w-full max-w-5xl mx-auto rounded-3xl overflow-hidden border border-[#3A3228] bg-[#161412] shadow-2xl ch08-panorama mb-12">
        <img
          src={panorama.localPath}
          alt={panorama.alt}
          width={panorama.width}
          height={panorama.height}
          loading="lazy"
          decoding="async"
          className="w-full h-[320px] sm:h-[440px] lg:h-[500px] object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent pointer-events-none" />

        {/* Floating Left: Nước ấm thảo mộc */}
        <div className="ch08-float-water absolute bottom-6 left-6 max-w-xs p-3.5 rounded-2xl bg-[#14120E]/90 border border-[#3A3228]/80 backdrop-blur-md hidden sm:flex items-center gap-3">
          <img
            src={waterAsset.localPath}
            alt={waterAsset.alt}
            width={120}
            height={80}
            loading="lazy"
            decoding="async"
            className="w-16 h-16 rounded-xl object-cover shrink-0"
          />
          <div>
            <p className="text-xs font-serif text-[#FAF7F2]">Làn Nước Ấm Thảo Mộc</p>
            <p className="text-[10px] text-gray-400 font-light mt-0.5">Dòng chảy êm đềm xua tan mệt mỏi</p>
          </div>
        </div>

        {/* Floating Right: Thảo mộc dịu mát */}
        <div className="ch08-float-lavender absolute bottom-6 right-6 max-w-xs p-3.5 rounded-2xl bg-[#14120E]/90 border border-[#3A3228]/80 backdrop-blur-md hidden sm:flex items-center gap-3">
          <img
            src={herbalAsset.localPath}
            alt={herbalAsset.alt}
            width={120}
            height={80}
            loading="lazy"
            decoding="async"
            className="w-16 h-16 rounded-xl object-cover shrink-0"
          />
          <div>
            <p className="text-xs font-serif text-[#FAF7F2]">Hương Sả Chanh &amp; Oải Hương</p>
            <p className="text-[10px] text-gray-400 font-light mt-0.5">Xoa dịu tinh thần và giải tỏa căng thẳng</p>
          </div>
        </div>
      </div>

      <div className="w-full max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 z-20">
        <div className="ch08-pillar-card p-4 rounded-2xl bg-[#171512]/80 border border-[#2D261F] text-center will-change-transform">
          <span className="block font-serif text-base text-[#FAF7F2] mb-1">Bấm Huyệt Đầu &amp; Vai Gáy</span>
          <span className="text-xs text-gray-400 font-light">Giải tỏa căng cứng cơ, lưu thông khí huyết êm dịu</span>
        </div>
        <div className="ch08-pillar-card p-4 rounded-2xl bg-[#171512]/80 border border-[#2D261F] text-center will-change-transform">
          <span className="block font-serif text-base text-[#FAF7F2] mb-1">Ngâm Tóc Thảo Dược</span>
          <span className="text-xs text-gray-400 font-light">Hương bồ kết truyền thống nuôi dưỡng chân tóc</span>
        </div>
        <div className="ch08-pillar-card p-4 rounded-2xl bg-[#171512]/80 border border-[#2D261F] text-center will-change-transform">
          <span className="block font-serif text-base text-[#FAF7F2] mb-1">Không Gian Tĩnh Tại</span>
          <span className="text-xs text-gray-400 font-light">Phòng trị liệu riêng tư, ánh sáng vàng thư giãn</span>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 09 (BEAUTY LOOKBOOK - HAUTE EDITORIAL GALLERY)
// ========================================================
const Chapter09View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const look1 = ASSET_MANIFEST['ch09-lookbook-01'];
  const look2 = ASSET_MANIFEST['ch09-lookbook-02'];
  const look3 = ASSET_MANIFEST['ch09-lookbook-03'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-28 sm:py-36 px-6 sm:px-10 lg:px-16 max-w-7xl mx-auto flex flex-col justify-center pointer-events-auto"
    >
      <div className="w-full mb-12 sm:mb-16 text-center max-w-2xl mx-auto z-20">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-4 backdrop-blur-sm shadow-sm">
          <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
          09 &middot; Thị Giác Thời Thượng
        </div>

        <h2 className="ch09-kinetic-title font-serif text-3xl sm:text-4xl lg:text-5xl text-[#FAF7F2] font-normal leading-[1.2] mb-4">
          Cảm Hứng Thẩm Mỹ <br />
          <span className="italic font-light text-[#C5A880]">Haute Editorial Lookbook</span>
        </h2>

        <p className="text-gray-300 text-sm sm:text-base leading-relaxed font-light">
          Bộ sưu tập visual mang phong cách tạp chí nghệ thuật cao cấp, nơi từng đường nét làm móng được ghi lại dưới lăng kính thẩm mỹ thời thượng.
        </p>
      </div>

      {/* ASYMMETRIC LOOKBOOK GRID */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center z-20">
        {/* LOOK A: TALL HERO LOOKBOOK (7 COLS) */}
        <div className="lg:col-span-7 ch09-hero-look">
          <div className="relative rounded-3xl overflow-hidden border border-[#3A3228] bg-[#161412] shadow-2xl group">
            <img
              src={look1.localPath}
              alt={look1.alt}
              width={look1.width}
              height={look1.height}
              loading="lazy"
              decoding="async"
              className="w-full h-[400px] sm:h-[500px] object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
            <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-xs text-gray-300">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-mono">Lookbook Feature 01</p>
                <p className="text-sm font-serif text-[#FAF7F2]">Haute Couture Nail Artistry</p>
              </div>
              <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                Photo: Kris Atomic / Unsplash
              </span>
            </div>
          </div>
        </div>

        {/* LOOK B & C: 2 STACKED ACCENT CARDS (5 COLS) */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className="ch09-side-look-1 relative rounded-3xl overflow-hidden border border-[#3A3228] bg-[#161412] shadow-xl group">
            <img
              src={look2.localPath}
              alt={look2.alt}
              width={look2.width}
              height={look2.height}
              loading="lazy"
              decoding="async"
              className="w-full h-[210px] sm:h-[230px] object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
              <span className="font-serif italic text-[#E8DFD8]">Bàn Tay Thanh Tú &amp; Sắc Nude</span>
              <span className="text-[9px] text-[#C5A880] font-mono">Look 02</span>
            </div>
          </div>

          <div className="ch09-side-look-2 relative rounded-3xl overflow-hidden border border-[#3A3228] bg-[#161412] shadow-xl group">
            <img
              src={look3.localPath}
              alt={look3.alt}
              width={look3.width}
              height={look3.height}
              loading="lazy"
              decoding="async"
              className="w-full h-[210px] sm:h-[230px] object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
              <span className="font-serif italic text-[#E8DFD8]">Cọ Nghệ Nhân &amp; Bảng Phối Sắc</span>
              <span className="text-[9px] text-[#C5A880] font-mono">Look 03</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 10 (SCROLL-DRIVEN CINEMATIC SERVICE SHOWCASE)
// ========================================================
const Chapter10View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const spaService = ASSET_MANIFEST['ch10-service-spa'];
  const nailService = ASSET_MANIFEST['ch10-service-nail'];
  const skinService = ASSET_MANIFEST['ch10-service-skin'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-24 sm:py-32 px-6 sm:px-10 lg:px-16 max-w-7xl mx-auto flex flex-col justify-center pointer-events-auto"
    >
      {/* HEADER: KINETIC TITLE VÀ PHÂN CẤP NỘI DUNG */}
      <div className="ch10-header w-full mb-10 sm:mb-14 text-center max-w-2xl mx-auto z-20">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-4 backdrop-blur-sm shadow-sm">
          <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
          10 &middot; Thực Đơn Tinh Tuyển
        </div>

        <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#FAF7F2] font-normal leading-[1.2] mb-4">
          Dịch Vụ Nghệ Thuật <br />
          <span className="italic font-light text-[#C5A880]">Tại BongBeauty Salon</span>
        </h2>

        <p className="text-gray-300 text-sm sm:text-base leading-relaxed font-light">
          Danh mục dịch vụ chuẩn mực với mức giá công khai minh bạch. Từng trải nghiệm được thiết kế trọn vẹn dành riêng cho bạn.
        </p>
      </div>

      {/* EDITORIAL SHOWCASE GRID: DESKTOP 12 COLS (5 COLS STICKY/FEATURED MEDIA STAGE + 7 COLS SYNCHRONIZED SERVICE CARDS) */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start z-20">
        {/* CỘT TRÁI: MASTER VISUAL SHOWCASE FRAME (3 LAYERED IMAGES WITH CLIP-PATH / OPACITY TRANSITIONS - DESKTOP ONLY) */}
        <div className="hidden lg:block lg:col-span-5 w-full lg:sticky lg:top-28">
          <div className="ch10-visual-stage relative aspect-[4/3] sm:aspect-[16/11] lg:aspect-[4/5] rounded-3xl overflow-hidden border border-[#3A3228] bg-[#161412] shadow-2xl">
            {/* LAYER 1: SPA SERVICE (DEFAULT VISIBLE) */}
            <div className="ch10-media-layer ch10-media-1 absolute inset-0 z-10 overflow-hidden">
              <img
                src={spaService.localPath}
                alt={spaService.alt}
                width={spaService.width}
                height={spaService.height}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/80 backdrop-blur-md border border-[#C5A880]/50 text-[11px] font-mono text-[#C5A880]">
                Dưỡng Sinh Thảo Dược &middot; 60 Phút
              </div>
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#FAF7F2]">Gội Đầu Thảo Dược Chuyên Sâu</span>
                <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                  Photo: {spaService.author}
                </span>
              </div>
            </div>

            {/* LAYER 2: NAIL ART SERVICE (OVERLAPPING WIPE REVEAL) */}
            <div className="ch10-media-layer ch10-media-2 absolute inset-0 z-20 overflow-hidden opacity-0 pointer-events-none">
              <img
                src={nailService.localPath}
                alt={nailService.alt}
                width={nailService.width}
                height={nailService.height}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/80 backdrop-blur-md border border-[#C5A880]/50 text-[11px] font-mono text-[#C5A880]">
                Nail Artistry &middot; 75 Phút
              </div>
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#FAF7F2]">Làm Móng Gel Hàn Quốc Cao Cấp</span>
                <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                  Photo: {nailService.author}
                </span>
              </div>
            </div>

            {/* LAYER 3: SKINCARE BIO-LIGHT (OVERLAPPING WIPE REVEAL) */}
            <div className="ch10-media-layer ch10-media-3 absolute inset-0 z-30 overflow-hidden opacity-0 pointer-events-none">
              <img
                src={skinService.localPath}
                alt={skinService.alt}
                width={skinService.width}
                height={skinService.height}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/80 backdrop-blur-md border border-[#C5A880]/50 text-[11px] font-mono text-[#C5A880]">
                Radiant Skincare &middot; 90 Phút
              </div>
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
                <span className="font-serif italic text-[#FAF7F2]">Chăm Sóc Da Căng Bóng Bio-Light</span>
                <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                  Photo: {skinService.author}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* CỘT PHẢI: 3 SYNCHRONIZED EDITORIAL SERVICE CARDS */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* SERVICE CARD 1 */}
          <div className="ch10-service-card ch10-card-1 relative rounded-3xl p-4 sm:p-6 lg:p-7 border border-[#3A3228] bg-[#161412] shadow-xl transition-colors duration-500 hover:border-[#C5A880]/60">
            {/* EMBEDDED MEDIA BANNER CHO MOBILE (ĐẢM BẢO ẢNH LUÔN ĐỒNG HÀNH CÙNG CARD KHI Ở TÂM ĐIỂM) */}
            <div className="lg:hidden mb-3 relative aspect-[16/10] sm:aspect-[2/1] rounded-2xl overflow-hidden border border-[#3A3228] bg-[#161412]">
              <img
                src={spaService.localPath}
                alt={spaService.alt}
                width={spaService.width}
                height={spaService.height}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-[#C5A880]/50 text-[10px] font-mono text-[#C5A880]">
                Dưỡng Sinh Thảo Dược &middot; 60 Phút
              </div>
              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-gray-300 font-mono">
                Photo: {spaService.author}
              </span>
            </div>

            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-mono">
                01 &middot; Dưỡng Sinh Thảo Dược
              </span>
              <span className="px-3 py-0.5 rounded-full bg-black/60 border border-[#3A3228] text-[11px] font-mono text-[#C5A880]">
                60 Phút
              </span>
            </div>
            <h3 className="font-serif text-lg sm:text-xl lg:text-2xl text-[#FAF7F2] mb-2 leading-snug">
              Gội Đầu Dưỡng Sinh Thảo Dược Chuyên Sâu
            </h3>
            <p className="text-xs sm:text-sm text-gray-400 font-light leading-relaxed mb-4">
              Massage bấm huyệt đầu, cổ, vai gáy, ngâm tóc thảo dược thiên nhiên và sấy tạo kiểu bồng bềnh.
            </p>
            <div className="pt-3 border-t border-gray-800/60 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-gray-500 font-mono block uppercase">Giá niêm yết</span>
                <span className="font-serif text-xl text-[#C5A880] font-normal">250.000đ</span>
              </div>
              <BookingCTA label="Đặt Lịch Ngay" variant="primary" className="!px-5 !py-2.5 !text-xs" />
            </div>
          </div>

          {/* SERVICE CARD 2 */}
          <div className="ch10-service-card ch10-card-2 relative rounded-3xl p-4 sm:p-6 lg:p-7 border border-[#3A3228] bg-[#161412] shadow-xl transition-colors duration-500 hover:border-[#C5A880]/60">
            {/* EMBEDDED MEDIA BANNER CHO MOBILE (ĐẢM BẢO ẢNH LUÔN ĐỒNG HÀNH CÙNG CARD KHI Ở TÂM ĐIỂM) */}
            <div className="lg:hidden mb-3 relative aspect-[16/10] sm:aspect-[2/1] rounded-2xl overflow-hidden border border-[#3A3228] bg-[#161412]">
              <img
                src={nailService.localPath}
                alt={nailService.alt}
                width={nailService.width}
                height={nailService.height}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-[#C5A880]/50 text-[10px] font-mono text-[#C5A880]">
                Nail Artistry &middot; 75 Phút
              </div>
              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-gray-300 font-mono">
                Photo: {nailService.author}
              </span>
            </div>

            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-mono">
                02 &middot; Nail Artistry &amp; Care
              </span>
              <span className="px-3 py-0.5 rounded-full bg-black/60 border border-[#3A3228] text-[11px] font-mono text-[#C5A880]">
                75 Phút
              </span>
            </div>
            <h3 className="font-serif text-lg sm:text-xl lg:text-2xl text-[#FAF7F2] mb-2 leading-snug">
              Làm Móng Gel Hàn Quốc Cao Cấp
            </h3>
            <p className="text-xs sm:text-sm text-gray-400 font-light leading-relaxed mb-4">
              Cắt da tỉ mỉ, tạo phom móng chuẩn Hàn, sơn gel 3 lớp nuôi dưỡng và bảo vệ móng bền đẹp 4+ tuần.
            </p>
            <div className="pt-3 border-t border-gray-800/60 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-gray-500 font-mono block uppercase">Giá niêm yết</span>
                <span className="font-serif text-xl text-[#C5A880] font-normal">320.000đ</span>
              </div>
              <BookingCTA label="Đặt Lịch Ngay" variant="primary" className="!px-5 !py-2.5 !text-xs" />
            </div>
          </div>

          {/* SERVICE CARD 3 */}
          <div className="ch10-service-card ch10-card-3 relative rounded-3xl p-4 sm:p-6 lg:p-7 border border-[#3A3228] bg-[#161412] shadow-xl transition-colors duration-500 hover:border-[#C5A880]/60">
            {/* EMBEDDED MEDIA BANNER CHO MOBILE (ĐẢM BẢO ẢNH LUÔN ĐỒNG HÀNH CÙNG CARD KHI Ở TÂM ĐIỂM) */}
            <div className="lg:hidden mb-3 relative aspect-[16/10] sm:aspect-[2/1] rounded-2xl overflow-hidden border border-[#3A3228] bg-[#161412]">
              <img
                src={skinService.localPath}
                alt={skinService.alt}
                width={skinService.width}
                height={skinService.height}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />
              <div className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-[#C5A880]/50 text-[10px] font-mono text-[#C5A880]">
                Radiant Skincare &middot; 90 Phút
              </div>
              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-gray-300 font-mono">
                Photo: {skinService.author}
              </span>
            </div>

            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-mono">
                03 &middot; Radiant Skincare
              </span>
              <span className="px-3 py-0.5 rounded-full bg-black/60 border border-[#3A3228] text-[11px] font-mono text-[#C5A880]">
                90 Phút
              </span>
            </div>
            <h3 className="font-serif text-lg sm:text-xl lg:text-2xl text-[#FAF7F2] mb-2 leading-snug">
              Chăm Sóc Da Mặt Căng Bóng Bio-Light
            </h3>
            <p className="text-xs sm:text-sm text-gray-400 font-light leading-relaxed mb-4">
              Làm sạch sâu đa tầng, điện di tinh chất collagen căng bóng và chiếu ánh sáng sinh học phục hồi da.
            </p>
            <div className="pt-3 border-t border-gray-800/60 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-gray-500 font-mono block uppercase">Giá niêm yết</span>
                <span className="font-serif text-xl text-[#C5A880] font-normal">450.000đ</span>
              </div>
              <BookingCTA label="Đặt Lịch Ngay" variant="primary" className="!px-5 !py-2.5 !text-xs" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// REUSABLE VISUAL VIEW: CHAPTER 11 (ARTISTRY PHILOSOPHY & HOSPITALITY RITUAL)
// ========================================================
const Chapter11View: React.FC<ChapterViewProps> = ({ id, innerRef }) => {
  const handsAsset = ASSET_MANIFEST['ch11-artistry-hands'];
  const teaAsset = ASSET_MANIFEST['ch11-hospitality-tea'];

  return (
    <section
      ref={innerRef}
      id={id}
      className="relative min-h-screen py-28 sm:py-36 px-6 sm:px-10 lg:px-16 max-w-7xl mx-auto flex items-center pointer-events-auto"
    >
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center z-20">
        {/* CỘT TRÁI: TRIẾT LÝ NGHỆ NHÂN & CÂU CHUYỆN BÀN TAY */}
        <div className="lg:col-span-6 flex flex-col justify-center items-start">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1F1C18]/90 border border-[#3A3228] text-xs text-[#C5A880] tracking-widest uppercase mb-6 backdrop-blur-sm shadow-sm">
            <span className="w-2 h-2 rounded-full bg-[#C5A880]" />
            11 &middot; Triết Lý &amp; Nghệ Thuật Đón Tiếp
          </div>

          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#FAF7F2] font-normal leading-[1.2] mb-6">
            Sự Tận Tâm <br />
            <span className="italic font-light text-[#C5A880]">Trong Từng Chi Tiết Nhỏ</span>
          </h2>

          <blockquote className="ch11-quote font-serif italic text-lg sm:text-xl text-gray-200 border-l-2 border-[#C5A880] pl-5 mb-8 font-light leading-relaxed">
            &ldquo;Vẻ đẹp đích thực không nằm ở sự phô trương, mà ẩn mình trong từng chi tiết được chăm chút bằng lòng kiên định và tình yêu nghề.&rdquo;
          </blockquote>

          <div className="space-y-4 mb-8 w-full max-w-lg text-xs sm:text-sm text-gray-400 font-light">
            <div className="flex items-start gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880] mt-1.5 shrink-0" />
              <span><strong className="text-[#FAF7F2] font-medium">Trà Thảo Mộc Đón Chào:</strong> Tách trà ấm thơm mùi hoa cúc và mật ong giúp giải tỏa căng thẳng ngay khi bước vào salon.</span>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880] mt-1.5 shrink-0" />
              <span><strong className="text-[#FAF7F2] font-medium">Khăn Ấm Tinh Dầu:</strong> Thao tác làm sạch tay nhẹ nhàng mở đầu cho hành trình thư thái trọn vẹn.</span>
            </div>
            <div className="flex items-start gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880] mt-1.5 shrink-0" />
              <span><strong className="text-[#FAF7F2] font-medium">Lắng Nghe Thể Trạng:</strong> Tư vấn mẫu móng và liệu trình phù hợp nhất với phong cách và thói quen sinh hoạt của bạn.</span>
            </div>
          </div>
        </div>

        {/* CỘT PHẢI: 2 KHUNG ẢNH NGHỆ THUẬT TIẾP ĐÓN */}
        <div className="lg:col-span-6 w-full flex flex-col gap-6 relative">
          <div className="ch11-image-hands relative rounded-3xl overflow-hidden border border-[#3A3228] bg-[#161412] shadow-2xl">
            <img
              src={handsAsset.localPath}
              alt={handsAsset.alt}
              width={handsAsset.width}
              height={handsAsset.height}
              loading="lazy"
              decoding="async"
              className="w-full h-[280px] sm:h-[320px] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
              <span className="font-serif italic text-[#FAF7F2]">Đôi Bàn Tay Người Thợ Lành Nghề</span>
              <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                Photo: Curology / Unsplash
              </span>
            </div>
          </div>

          <div className="ch11-image-tea relative rounded-3xl overflow-hidden border border-[#C5A880]/40 bg-[#161412] shadow-2xl">
            <img
              src={teaAsset.localPath}
              alt={teaAsset.alt}
              width={teaAsset.width}
              height={teaAsset.height}
              loading="lazy"
              decoding="async"
              className="w-full h-[200px] sm:h-[240px] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-gray-300">
              <span className="font-serif italic text-[#FAF7F2]">Nghi Thức Đón Tiếp Ấm Áp</span>
              <span className="text-[10px] text-gray-400 font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#2D261F]">
                Photo: Priscilla Du Preez / Unsplash
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ========================================================
// HYBRID EXPERIENCE CONTAINER
// ========================================================
interface Scene01HybridExperienceProps {
  scrollStateRef: React.MutableRefObject<ScrollProgressState>;
  onSelectChapter?: (chapterId: string) => void;
}

export const Scene01HybridExperience: React.FC<Scene01HybridExperienceProps> = ({
  scrollStateRef,
  onSelectChapter
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const mirrorHeroRef = useRef<HTMLElement>(null);
  const horizontalTrackRef = useRef<HTMLElement>(null);
  const horizontalPanelsRef = useRef<HTMLDivElement>(null);
  const invitationRef = useRef<HTMLElement>(null);
  const mirrorInvitationRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      // 1. GIAI ĐOẠN A: HERO VERTICAL SCROLL TRIGGER (CHAPTER 01 - PINNED CINEMATIC 4-BEATS & KINETIC TYPOGRAPHY)
      if (heroRef.current) {
        const tlHero = gsap.timeline({
          scrollTrigger: {
            trigger: heroRef.current,
            pin: true,
            start: 'top top',
            end: () => `+=${window.innerHeight * 1.6}`,
            scrub: 0.8,
            anticipatePin: 1,
            onUpdate: (self) => {
              scrollStateRef.current.hero = self.progress;
            }
          }
        });

        // BEAT 1 CO-GIÃN VI MÔ & EXIT CHOREOGRAPHY (Progress 0.16 - 0.23)
        tlHero.to('.hero-beat-1', {
          scale: 1.015,
          duration: 0.16,
          ease: 'none'
        }, 0);

        tlHero.to('.beat-line-1-1', {
          yPercent: -105,
          opacity: 0,
          duration: 0.05,
          ease: 'power2.in'
        }, 0.18);

        tlHero.to('.beat-line-1-2', {
          yPercent: -105,
          opacity: 0,
          duration: 0.05,
          ease: 'power2.in'
        }, 0.19);

        tlHero.to(['.beat-badge-1', '.beat-para-1'], {
          y: -15,
          opacity: 0,
          duration: 0.04,
          ease: 'power2.in'
        }, 0.18);

        tlHero.set('.hero-beat-1', { pointerEvents: 'none' }, 0.23);

        // BEAT 2 ENTER: LINE REVEAL & PERSPECTIVE MOVEMENT (Progress 0.21 - 0.27)
        tlHero.set('.hero-beat-2', { pointerEvents: 'auto', opacity: 1 }, 0.21);

        tlHero.fromTo('.beat-badge-2', {
          y: 20,
          opacity: 0
        }, {
          y: 0,
          opacity: 1,
          duration: 0.04,
          ease: 'power2.out'
        }, 0.21);

        tlHero.fromTo('.beat-line-2-1', {
          yPercent: 105,
          rotateX: -8,
          opacity: 0
        }, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.05,
          ease: 'power2.out'
        }, 0.22);

        tlHero.fromTo('.beat-line-2-2', {
          yPercent: 105,
          rotateX: -8,
          opacity: 0
        }, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.05,
          ease: 'power2.out'
        }, 0.235);

        tlHero.fromTo('.beat-para-2', {
          y: 20,
          opacity: 0
        }, {
          y: 0,
          opacity: 1,
          duration: 0.04,
          ease: 'power2.out'
        }, 0.23);

        // BEAT 2 EXIT (Progress 0.42 - 0.48)
        tlHero.to('.beat-line-2-1', {
          yPercent: -105,
          opacity: 0,
          duration: 0.05,
          ease: 'power2.in'
        }, 0.43);

        tlHero.to('.beat-line-2-2', {
          yPercent: -105,
          opacity: 0,
          duration: 0.05,
          ease: 'power2.in'
        }, 0.44);

        tlHero.to(['.beat-badge-2', '.beat-para-2'], {
          y: -15,
          opacity: 0,
          duration: 0.04,
          ease: 'power2.in'
        }, 0.43);

        tlHero.set('.hero-beat-2', { pointerEvents: 'none' }, 0.48);

        // BEAT 3 ENTER: LINE REVEAL & PERSPECTIVE MOVEMENT (Progress 0.46 - 0.52)
        tlHero.set('.hero-beat-3', { pointerEvents: 'auto', opacity: 1 }, 0.46);

        tlHero.fromTo('.beat-badge-3', {
          y: 20,
          opacity: 0
        }, {
          y: 0,
          opacity: 1,
          duration: 0.04,
          ease: 'power2.out'
        }, 0.46);

        tlHero.fromTo('.beat-line-3-1', {
          yPercent: 105,
          rotateX: -8,
          opacity: 0
        }, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.05,
          ease: 'power2.out'
        }, 0.47);

        tlHero.fromTo('.beat-line-3-2', {
          yPercent: 105,
          rotateX: -8,
          opacity: 0
        }, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.05,
          ease: 'power2.out'
        }, 0.485);

        tlHero.fromTo('.beat-para-3', {
          y: 20,
          opacity: 0
        }, {
          y: 0,
          opacity: 1,
          duration: 0.04,
          ease: 'power2.out'
        }, 0.48);

        // BEAT 3 EXIT (Progress 0.67 - 0.73)
        tlHero.to('.beat-line-3-1', {
          yPercent: -105,
          opacity: 0,
          duration: 0.05,
          ease: 'power2.in'
        }, 0.68);

        tlHero.to('.beat-line-3-2', {
          yPercent: -105,
          opacity: 0,
          duration: 0.05,
          ease: 'power2.in'
        }, 0.69);

        tlHero.to(['.beat-badge-3', '.beat-para-3'], {
          y: -15,
          opacity: 0,
          duration: 0.04,
          ease: 'power2.in'
        }, 0.68);

        tlHero.set('.hero-beat-3', { pointerEvents: 'none' }, 0.73);

        // BEAT 4 ENTER: LINE REVEAL & PERSPECTIVE MOVEMENT (Progress 0.71 - 0.77)
        tlHero.set('.hero-beat-4', { pointerEvents: 'auto', opacity: 1 }, 0.71);

        tlHero.fromTo('.beat-badge-4', {
          y: 20,
          opacity: 0
        }, {
          y: 0,
          opacity: 1,
          duration: 0.04,
          ease: 'power2.out'
        }, 0.71);

        tlHero.fromTo('.beat-line-4-1', {
          yPercent: 105,
          rotateX: -8,
          opacity: 0
        }, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.05,
          ease: 'power2.out'
        }, 0.72);

        tlHero.fromTo('.beat-line-4-2', {
          yPercent: 105,
          rotateX: -8,
          opacity: 0
        }, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.05,
          ease: 'power2.out'
        }, 0.735);

        tlHero.fromTo('.beat-para-4', {
          y: 20,
          opacity: 0
        }, {
          y: 0,
          opacity: 1,
          duration: 0.04,
          ease: 'power2.out'
        }, 0.73);

        // Đảm bảo tổng thời lượng timeline chính xác 1.0 để ScrollTrigger ánh xạ 1:1 theo tiến trình cuộn
        tlHero.set({}, {}, 1.0);
      }

      // 2. GIAI ĐOẠN B & C: PINNED HORIZONTAL STORYTELLING TRACK (CHAPTERS 02, 03, 04)
      const mm = gsap.matchMedia();

      // Hỗ trợ chế độ giảm chuyển động (Reduced Motion Mode for Accessibility)
      mm.add('(prefers-reduced-motion: reduce)', () => {
        gsap.set('.p1-card-content, .p2-content, .ch05-heading, .ch06-style-card, .ch08-pillar-card, .ch09-kinetic-title, .ch10-header, .ch10-card-1, .ch10-card-2, .ch10-card-3, .ch11-quote, .ch12-content', {
          opacity: 1,
          x: 0,
          y: 0,
          clearProps: 'transform'
        });
        gsap.set('.p1-main-img, .p2-img-wrapper, .p3-img-wrapper, .ch05-image-wrapper, .ch07-center-image, .ch08-panorama, .ch09-hero-look, .ch11-image-hands', {
          opacity: 1,
          clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)',
          clearProps: 'filter,transform'
        });
      });

      // Cấu hình cho Desktop / Tablet (>= 768px)
      mm.add('(min-width: 768px)', () => {
        if (horizontalTrackRef.current && horizontalPanelsRef.current) {
          const panels = horizontalPanelsRef.current;
          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: horizontalTrackRef.current,
              pin: true,
              scrub: 1,
              start: 'top top',
              end: () => `+=${window.innerWidth * 2.2}`,
              invalidateOnRefresh: true,
              anticipatePin: 1,
              onUpdate: (self) => {
                scrollStateRef.current.horizontal = self.progress;
              }
            }
          });

          // 1. Trượt tổng thể 3 panels ngang (-66.666%)
          tl.to(panels, {
            xPercent: -66.666,
            ease: 'none',
            duration: 1
          }, 0);

          // 2. CHAPTER 02: MULTI-SPEED DEPTH PARALLAX & 3D PERSPECTIVE TILT
          tl.fromTo('.p1-main-img', { x: 0, scale: 1, rotateY: 0, transformPerspective: 1000 }, { x: -45, scale: 1.08, rotateY: -7, ease: 'none', duration: 0.40 }, 0);
          tl.fromTo('.p1-accent-img', { x: 0, scale: 1.1, rotateY: 0, transformPerspective: 1000 }, { x: 50, scale: 1.25, rotateY: 8, ease: 'none', duration: 0.40 }, 0);
          // Giữ trọn độ rõ ràng cho typography và card khi đang ở tầm mắt; chỉ làm mờ dần khi Panel 01 thực sự trôi khỏi màn hình (0.32 -> 0.48)
          tl.fromTo('.p1-card-content', { opacity: 1, x: 0 }, { opacity: 0.2, x: -50, ease: 'power1.in', duration: 0.16 }, 0.32);

          // 3. TRANSITION 02 -> 03: OVERLAPPING VEIL, SPATIAL COLOR SWATCHES & 3D APERTURE REVEAL (0.36 - 0.58)
          tl.fromTo('.p2-veil', { opacity: 0, scaleX: 0.4 }, { opacity: 1, scaleX: 1, ease: 'power2.out', duration: 0.22 }, 0.36);
          tl.fromTo('.p2-img-wrapper', { clipPath: 'inset(0% 100% 0% 0%)', scale: 1.18, rotateY: 8, transformPerspective: 1000 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1.0, rotateY: 0, ease: 'power2.out', duration: 0.22 }, 0.38);
          tl.fromTo('.p2-content', { opacity: 0, y: 30 }, { opacity: 1, y: 0, ease: 'power2.out', duration: 0.18 }, 0.42);
          // SPATIAL COLOR TRANSITION: Dynamic floating swatches with champagne ambient glow & stagger
          tl.fromTo('.p2-swatch-dot', { scale: 0, opacity: 0, y: -12, x: -8 }, { scale: 1, opacity: 1, y: 0, x: 0, stagger: 0.04, boxShadow: '0 0 14px rgba(212,175,55,0.45)', ease: 'back.out(2)', duration: 0.16 }, 0.44);
          // Duy trì opacity 1 trọn vẹn tại tâm điểm (progress 0.50) qua 0.68; chỉ bắt đầu chuyển giao khi Panel 03 tiến vào (0.68 -> 0.78)
          tl.to('.p2-content', { opacity: 0.2, x: -40, ease: 'power1.in', duration: 0.12 }, 0.68);
          tl.to('.p2-img-wrapper', { scale: 0.92, opacity: 0.3, ease: 'power1.in', duration: 0.14 }, 0.68);

          // 4. TRANSITION 03 -> 04: 3D PERSPECTIVE ADVANCE & SPA AMBIENCE (TIẾN VÀO TÂM ĐIỂM 0.70 - 0.90)
          tl.fromTo('.p3-glass-card', { opacity: 0, y: 55, scale: 0.92, rotateX: 6, transformPerspective: 1000 }, { opacity: 1, y: 0, scale: 1.0, rotateX: 0, ease: 'power2.out', duration: 0.20 }, 0.70);
          tl.fromTo('.p3-img-wrapper', { clipPath: 'inset(12% 0% 12% 0%)', scale: 1.15 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1.0, ease: 'power2.out', duration: 0.20 }, 0.72);

          // 5. VISUAL HANDOFF 04 -> 05: VERTICAL TRANSITION GUIDANCE AT TRACK END (0.88 - 1.00)
          tl.to('.p3-glass-card', { y: 24, scale: 0.96, ease: 'power1.inOut', duration: 0.12 }, 0.88);
          tl.to('.p3-img-wrapper', { y: 15, scale: 0.98, ease: 'power1.inOut', duration: 0.12 }, 0.88);
        }
      });

      // Cấu hình cho Mobile (< 768px)
      mm.add('(max-width: 767px)', () => {
        if (horizontalTrackRef.current && horizontalPanelsRef.current) {
          const panels = horizontalPanelsRef.current;
          const tlMobile = gsap.timeline({
            scrollTrigger: {
              trigger: horizontalTrackRef.current,
              pin: true,
              scrub: 0.8,
              start: 'top top',
              end: () => `+=${window.innerHeight * 2.0}`,
              invalidateOnRefresh: true,
              anticipatePin: 1,
              onUpdate: (self) => {
                scrollStateRef.current.horizontal = self.progress;
              }
            }
          });

          tlMobile.to(panels, {
            xPercent: -66.666,
            ease: 'none',
            duration: 1
          }, 0);

          tlMobile.fromTo('.p1-card-content', { opacity: 1 }, { opacity: 0.2, ease: 'power1.in', duration: 0.16 }, 0.30);
          tlMobile.fromTo('.p2-veil', { opacity: 0 }, { opacity: 1, ease: 'power2.out', duration: 0.18 }, 0.36);
          tlMobile.fromTo('.p2-img-wrapper', { clipPath: 'inset(0% 100% 0% 0%)', scale: 1.12 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1.0, ease: 'power2.out', duration: 0.20 }, 0.38);
          tlMobile.fromTo('.p2-content', { opacity: 0, y: 20 }, { opacity: 1, y: 0, ease: 'power2.out', duration: 0.18 }, 0.40);
          tlMobile.fromTo('.p2-swatch-dot', { scale: 0, opacity: 0, y: -8 }, { scale: 1, opacity: 1, y: 0, stagger: 0.03, boxShadow: '0 0 10px rgba(212,175,55,0.4)', ease: 'back.out(2)', duration: 0.15 }, 0.42);
          tlMobile.to('.p2-content', { opacity: 0.2, ease: 'power1.in', duration: 0.12 }, 0.68);
          tlMobile.fromTo('.p3-glass-card', { opacity: 0, y: 35, scale: 0.95 }, { opacity: 1, y: 0, scale: 1.0, ease: 'power2.out', duration: 0.20 }, 0.70);
          tlMobile.fromTo('.p3-img-wrapper', { clipPath: 'inset(10% 0% 10% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power2.out', duration: 0.20 }, 0.72);
          tlMobile.to('.p3-glass-card', { y: 15, scale: 0.97, ease: 'power1.inOut', duration: 0.12 }, 0.88);
        }
      });

      // 3. GIAI ĐOẠN C: TRANSITION 04 -> 05 (UNPINNED EDITORIAL TRANSITION) & CHAPTERS 05-08
      const ch05Img = document.querySelector('.ch05-image-wrapper');
      if (ch05Img) {
        const tl05 = gsap.timeline({
          scrollTrigger: {
            trigger: ch05Img,
            start: 'top 85%',
            end: 'center 45%',
            scrub: 1,
            onUpdate: (self) => {
              scrollStateRef.current.chapter05 = self.progress;
            }
          }
        });

        // Handoff từ Chapter 04: Khung ảnh mở rộng từ góc xiên điện ảnh
        tl05.fromTo('.ch05-image-wrapper', {
          clipPath: 'polygon(0 14%, 100% 0, 100% 86%, 0 100%)',
          y: 65,
          scale: 0.94,
          opacity: 0.3
        }, {
          clipPath: 'polygon(0 0%, 100% 0%, 100% 100%, 0 100%)',
          y: 0,
          scale: 1.0,
          opacity: 1,
          ease: 'power2.out',
          duration: 0.65
        }, 0);

        // Ảnh phụ dụng cụ trôi thị sai sâu xuống dưới tạo đường dẫn mắt vào Chapter 06
        tl05.fromTo('.ch05-secondary-img', {
          y: 50,
          opacity: 0
        }, {
          y: -35,
          opacity: 1,
          ease: 'power2.out',
          duration: 0.70
        }, 0.15);

        tl05.fromTo('.ch05-heading', {
          y: 35,
          opacity: 0.2
        }, {
          y: 0,
          opacity: 1,
          ease: 'power2.out',
          duration: 0.4
        }, 0.1);

        tl05.fromTo('.ch05-step-card', {
          x: -30,
          opacity: 0.15,
          borderColor: '#2D261F'
        }, {
          x: 0,
          opacity: 1,
          borderColor: '#3A3228',
          stagger: 0.14,
          ease: 'power2.out',
          duration: 0.55
        }, 0.2);

        tl05.fromTo('.ch05-step-badge', {
          scale: 0.8,
          boxShadow: 'none'
        }, {
          scale: 1.0,
          boxShadow: '0 0 16px rgba(197,168,128,0.45)',
          stagger: 0.14,
          ease: 'back.out(1.8)',
          duration: 0.35
        }, 0.25);
      }

      // CHAPTER 06: TRUE STACKED IMAGE GALLERY SCRUBBED SHUFFLE
      const ch06 = document.getElementById('chapter-06');
      if (ch06) {
        // Cấu hình Desktop (>= 1024px): Pinned gallery ngắn để người xem chứng kiến trọn vẹn 3 nhịp xếp chồng trong tầm mắt
        mm.add('(min-width: 1024px)', () => {
          const tl06 = gsap.timeline({
            scrollTrigger: {
              trigger: ch06,
              pin: true,
              start: 'top top',
              end: () => `+=${window.innerHeight * 0.85}`,
              scrub: 0.8,
              anticipatePin: 1,
              onUpdate: (self) => {
                scrollStateRef.current.chapter06 = self.progress;
              }
            }
          });

          // Stage 0 -> 1: Card 1 ở vị trí dẫn đầu, Card 2 trượt từ dưới lên xếp đè lên Card 1
          tl06.fromTo('.ch06-card-1', {
            y: 0,
            scale: 1.0,
            rotate: -1,
            filter: 'brightness(1)'
          }, {
            y: -25,
            scale: 0.92,
            rotate: -3,
            filter: 'brightness(0.65)',
            duration: 0.35,
            ease: 'power1.inOut'
          }, 0.15);

          tl06.fromTo('.ch06-card-2', {
            y: 220,
            scale: 0.92,
            rotate: 8,
            opacity: 0.2
          }, {
            y: 0,
            scale: 1.0,
            rotate: 2,
            opacity: 1,
            duration: 0.35,
            ease: 'power2.out'
          }, 0.15);

          // Stage 1 -> 2: Card 2 lùi lại, Card 3 trượt từ dưới lên xếp đè lên Card 2
          tl06.to('.ch06-card-2', {
            y: -25,
            scale: 0.94,
            rotate: 0,
            filter: 'brightness(0.7)',
            duration: 0.35,
            ease: 'power1.inOut'
          }, 0.55);

          tl06.to('.ch06-card-1', {
            y: -45,
            scale: 0.86,
            rotate: -4,
            filter: 'brightness(0.45)',
            duration: 0.35,
            ease: 'power1.inOut'
          }, 0.55);

          tl06.fromTo('.ch06-card-3', {
            y: 260,
            scale: 0.88,
            rotate: -6,
            opacity: 0.2
          }, {
            y: 0,
            scale: 1.0,
            rotate: -1,
            opacity: 1,
            duration: 0.35,
            ease: 'power2.out'
          }, 0.55);

          // VISUAL HANDOFF 06 -> 07: Specular Optical Beam sweep across Card 3 apex
          tl06.fromTo('.ch06-specular-beam', {
            opacity: 0,
            xPercent: -100
          }, {
            opacity: 0.85,
            xPercent: 100,
            duration: 0.35,
            ease: 'power2.inOut'
          }, 0.65);

          // 3 Thẻ phong cách bên phải xuất hiện so le đồng bộ theo từng tầng ảnh
          tl06.fromTo('.ch06-style-card', {
            x: 40,
            opacity: 0.2
          }, {
            x: 0,
            opacity: 1,
            stagger: 0.25,
            duration: 0.35,
            ease: 'power2.out'
          }, 0.10);
        });

        // Cấu hình Mobile & Tablet (< 1024px): Trigger theo container riêng với geometry căn chỉnh
        mm.add('(max-width: 1023px)', () => {
          const tl06Mobile = gsap.timeline({
            scrollTrigger: {
              trigger: '.ch06-stack-container',
              start: 'top 75%',
              end: 'top 20%',
              scrub: 0.8,
              onUpdate: (self) => {
                scrollStateRef.current.chapter06 = self.progress;
              }
            }
          });

          tl06Mobile.fromTo('.ch06-card-1', {
            y: 0,
            scale: 1.0
          }, {
            y: -15,
            scale: 0.95,
            filter: 'brightness(0.75)',
            duration: 0.35
          }, 0.15);

          tl06Mobile.fromTo('.ch06-card-2', {
            y: 90,
            opacity: 0.2
          }, {
            y: 0,
            opacity: 1,
            duration: 0.35
          }, 0.15);

          tl06Mobile.to('.ch06-card-2', {
            y: -15,
            scale: 0.95,
            filter: 'brightness(0.75)',
            duration: 0.35
          }, 0.55);

          tl06Mobile.fromTo('.ch06-card-3', {
            y: 105,
            opacity: 0.2
          }, {
            y: 0,
            opacity: 1,
            duration: 0.35
          }, 0.55);

          // Specular beam handoff on Mobile
          tl06Mobile.fromTo('.ch06-specular-beam', {
            opacity: 0,
            xPercent: -100
          }, {
            opacity: 0.85,
            xPercent: 100,
            duration: 0.35,
            ease: 'power2.inOut'
          }, 0.65);

          tl06Mobile.fromTo('.ch06-style-card', {
            y: 30,
            opacity: 0.2
          }, {
            y: 0,
            opacity: 1,
            stagger: 0.2,
            duration: 0.3
          }, 0.10);
        });
      }

      // CHAPTER 07: OPTICAL BLOOM & DUAL MACRO PARALLAX VIGNETTES
      const ch07Center = document.querySelector('.ch07-center-image');
      if (ch07Center) {
        const tl07 = gsap.timeline({
          scrollTrigger: {
            trigger: ch07Center,
            start: 'top 85%',
            end: 'center 45%',
            scrub: 0.8,
            onUpdate: (self) => {
              scrollStateRef.current.chapter07 = self.progress;
            }
          }
        });

        // Handoff từ Chapter 06: Centerpiece optical reveal với Optical Bloom specular burst
        tl07.fromTo('.ch07-center-image', {
          scale: 0.92,
          filter: 'brightness(1.28) contrast(1.12) drop-shadow(0 0 35px rgba(197,168,128,0.4))',
          clipPath: 'polygon(6% 0, 94% 0, 94% 100%, 6% 100%)'
        }, {
          scale: 1.0,
          filter: 'brightness(1.0) contrast(1.0) drop-shadow(0 0 0px rgba(0,0,0,0))',
          clipPath: 'polygon(0% 0, 100% 0, 100% 100%, 0% 100%)',
          duration: 0.60,
          ease: 'power2.out'
        }, 0);

        // Dual Macro Vignettes trôi thị sai đối nghịch với 3D camera lens tilt
        tl07.fromTo('.ch07-macro-1', {
          y: 90,
          x: -30,
          rotateY: -8,
          rotateZ: -4,
          opacity: 0.2,
          transformPerspective: 1000
        }, {
          y: -35,
          x: 12,
          rotateY: 4,
          rotateZ: 1,
          opacity: 1,
          duration: 0.65,
          ease: 'none'
        }, 0.1);

        tl07.fromTo('.ch07-macro-2', {
          y: -75,
          x: 30,
          rotateY: 8,
          rotateZ: 4,
          opacity: 0.2,
          transformPerspective: 1000
        }, {
          y: 40,
          x: -12,
          rotateY: -4,
          rotateZ: -2,
          opacity: 1,
          duration: 0.65,
          ease: 'none'
        }, 0.15);
      }

      // CHAPTER 08: WELLNESS SANCTUARY PANORAMA & FLOATING VIGNETTES
      const ch08Pano = document.querySelector('.ch08-panorama');
      if (ch08Pano) {
        const tl08 = gsap.timeline({
          scrollTrigger: {
            trigger: ch08Pano,
            start: 'top 85%',
            end: 'center 45%',
            scrub: 0.8,
            onUpdate: (self) => {
              scrollStateRef.current.chapter08 = self.progress;
            }
          }
        });

        // Panorama slow vertical drift & breathing zoom
        tl08.fromTo('.ch08-panorama', {
          clipPath: 'inset(0% 4% 0% 4% round 28px)'
        }, {
          clipPath: 'inset(0% 0% 0% 0% round 28px)',
          duration: 0.60,
          ease: 'power1.out'
        }, 0);

        tl08.fromTo('.ch08-panorama img', {
          scale: 1.14,
          yPercent: -8
        }, {
          scale: 1.02,
          yPercent: 6,
          duration: 0.85,
          ease: 'none'
        }, 0);

        // 2 Floating vignettes lơ lửng như nổi trên mặt nước thảo mộc
        tl08.fromTo('.ch08-float-water', {
          y: 65,
          x: -12,
          opacity: 0.2
        }, {
          y: -25,
          x: 6,
          opacity: 1,
          duration: 0.60,
          ease: 'power1.out'
        }, 0.15);

        tl08.fromTo('.ch08-float-lavender', {
          y: 75,
          x: 12,
          opacity: 0.2
        }, {
          y: -30,
          x: -6,
          opacity: 1,
          duration: 0.60,
          ease: 'power1.out'
        }, 0.25);

        // 3 Thẻ đặc tính trị liệu xuất hiện so le mượt mà
        tl08.fromTo('.ch08-pillar-card', {
          y: 35,
          opacity: 0.2
        }, {
          y: 0,
          opacity: 1,
          stagger: 0.12,
          duration: 0.45,
          ease: 'power2.out'
        }, 0.30);
      }

      // CHAPTER 09: ASYMMETRIC LOOKBOOK REVEAL & KINETIC TITLE
      const ch09Hero = document.querySelector('.ch09-hero-look');
      if (ch09Hero) {
        const tl09 = gsap.timeline({
          scrollTrigger: {
            trigger: ch09Hero,
            start: 'top 85%',
            end: 'center 45%',
            scrub: 0.8,
            onUpdate: (self) => {
              scrollStateRef.current.chapter09 = self.progress;
            }
          }
        });

        // Kinetic typography letter spacing sweep
        tl09.fromTo('.ch09-kinetic-title', {
          letterSpacing: '0.01em',
          y: 40,
          opacity: 0.25
        }, {
          letterSpacing: '0.08em',
          y: 0,
          opacity: 1,
          duration: 0.40,
          ease: 'power2.out'
        }, 0);

        // Hero Lookbook card: angular clip-path reveal + scale
        tl09.fromTo('.ch09-hero-look', {
          clipPath: 'polygon(0 0, 100% 7%, 100% 100%, 0 93%)',
          scale: 1.08,
          y: 70,
          opacity: 0.3
        }, {
          clipPath: 'polygon(0 0, 100% 0%, 100% 100%, 0 100%)',
          scale: 1.0,
          y: 0,
          opacity: 1,
          duration: 0.60,
          ease: 'power2.out'
        }, 0.08);

        // 2 Side Looks so le với hiệu ứng trôi đa tầng
        tl09.fromTo('.ch09-side-look-1', {
          x: 45,
          y: 40,
          opacity: 0.2
        }, {
          x: 0,
          y: -10,
          opacity: 1,
          duration: 0.50,
          ease: 'power2.out'
        }, 0.18);

        tl09.fromTo('.ch09-side-look-2', {
          x: -35,
          y: 80,
          opacity: 0.15
        }, {
          x: 0,
          y: -15,
          opacity: 1,
          duration: 0.55,
          ease: 'power2.out'
        }, 0.32);
      }

      // CHAPTER 10: SCROLL-DRIVEN CINEMATIC SERVICE SHOWCASE
      const ch10 = document.getElementById('chapter-10');
      if (ch10) {
        // Cấu hình Desktop (>= 1024px): Sân khấu ảnh sticky bên trái đồng bộ 3 beats với 3 cards bên phải
        mm.add('(min-width: 1024px)', () => {
          const tl10 = gsap.timeline({
            scrollTrigger: {
              trigger: ch10,
              start: 'top 70%',
              end: 'center 45%', // Hoàn tất trọn vẹn khi Card 3 và Sân khấu ảnh đang ở trung tâm tầm mắt
              scrub: 0.8,
              onUpdate: (self) => {
                scrollStateRef.current.chapter10 = self.progress;
              }
            }
          });

          // 1. Giai đoạn nhập môn: Tiêu đề & Sân khấu ảnh bước vào khung nhìn (Beat 1: Dưỡng Sinh)
          tl10.fromTo('.ch10-header', {
            y: 35,
            opacity: 0.2
          }, {
            y: 0,
            opacity: 1,
            duration: 0.20,
            ease: 'power2.out'
          }, 0);

          tl10.fromTo('.ch10-visual-stage', {
            scale: 0.95,
            y: 40,
            opacity: 0.2
          }, {
            scale: 1.0,
            y: 0,
            opacity: 1,
            duration: 0.25,
            ease: 'power2.out'
          }, 0);

          // Thẻ 1 (Dưỡng Sinh): Nổi bật vùng sáng ban đầu
          tl10.fromTo('.ch10-card-1', {
            y: 50,
            opacity: 0.3,
            borderColor: '#3A3228'
          }, {
            y: 0,
            opacity: 1,
            borderColor: '#C5A880',
            boxShadow: '0 15px 35px -10px rgba(197,168,128,0.25)',
            duration: 0.25,
            ease: 'power2.out'
          }, 0);

          // 2. Chuyển cảnh sang Dịch vụ 2 (Beat 2: Làm Móng Gel Hàn Quốc)
          // Thẻ 1 trả về viền tĩnh, Thẻ 2 trượt lên chiếm lĩnh tâm điểm
          tl10.to('.ch10-card-1', {
            borderColor: '#3A3228',
            boxShadow: 'none',
            opacity: 0.65,
            duration: 0.25,
            ease: 'power1.inOut'
          }, 0.28);

          tl10.fromTo('.ch10-card-2', {
            y: 60,
            opacity: 0.2,
            borderColor: '#3A3228'
          }, {
            y: 0,
            opacity: 1,
            borderColor: '#C5A880',
            boxShadow: '0 15px 35px -10px rgba(197,168,128,0.25)',
            duration: 0.28,
            ease: 'power2.out'
          }, 0.28);

          // Ảnh 2 (Làm Móng Gel) mở màn quét phủ mềm mại lên Ảnh 1
          tl10.fromTo('.ch10-media-2', {
            clipPath: 'inset(100% 0% 0% 0%)',
            scale: 1.10,
            opacity: 0
          }, {
            clipPath: 'inset(0% 0% 0% 0%)',
            scale: 1.0,
            opacity: 1,
            duration: 0.35,
            ease: 'power2.out'
          }, 0.28);

          // 3. Chuyển cảnh sang Dịch vụ 3 (Beat 3: Chăm Sóc Da Bio-Light)
          // Thẻ 2 trả về viền tĩnh, Thẻ 3 trượt lên chiếm lĩnh tâm điểm
          tl10.to('.ch10-card-2', {
            borderColor: '#3A3228',
            boxShadow: 'none',
            opacity: 0.65,
            duration: 0.25,
            ease: 'power1.inOut'
          }, 0.62);

          tl10.fromTo('.ch10-card-3', {
            y: 60,
            opacity: 0.2,
            borderColor: '#3A3228'
          }, {
            y: 0,
            opacity: 1,
            borderColor: '#C5A880',
            boxShadow: '0 15px 35px -10px rgba(197,168,128,0.25)',
            duration: 0.28,
            ease: 'power2.out'
          }, 0.62);

          // Ảnh 3 (Chăm Sóc Da Bio-Light) mở màn quét phủ mềm mại lên Ảnh 2
          tl10.fromTo('.ch10-media-3', {
            clipPath: 'inset(100% 0% 0% 0%)',
            scale: 1.10,
            opacity: 0
          }, {
            clipPath: 'inset(0% 0% 0% 0%)',
            scale: 1.0,
            opacity: 1,
            duration: 0.35,
            ease: 'power2.out'
          }, 0.62);

          // Khóa đồng bộ: Trước khi rời Chapter 10, cả 3 thẻ đều đạt trạng thái sáng rõ 100%
          tl10.to(['.ch10-card-1', '.ch10-card-2', '.ch10-card-3'], {
            opacity: 1,
            duration: 0.10,
            ease: 'power1.out'
          }, 0.90);
        });

        // Cấu hình Mobile & Tablet (< 1024px): Từng card kèm ảnh độc lập được kích hoạt Viewport-Aware khi vào tầm mắt
        mm.add('(max-width: 1023px)', () => {
          gsap.fromTo('.ch10-header', {
            y: 30,
            opacity: 0.2
          }, {
            y: 0,
            opacity: 1,
            duration: 0.5,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: '.ch10-header',
              start: 'top 85%',
              end: 'top 55%',
              scrub: 0.8
            }
          });

          ['.ch10-card-1', '.ch10-card-2', '.ch10-card-3'].forEach((cardSel, idx) => {
            const cardEl = document.querySelector(cardSel);
            if (!cardEl) return;
            gsap.fromTo(cardEl, {
              y: 40,
              opacity: 0.25,
              borderColor: '#3A3228'
            }, {
              y: 0,
              opacity: 1,
              borderColor: '#C5A880',
              boxShadow: '0 12px 30px -8px rgba(197,168,128,0.22)',
              duration: 0.6,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: cardEl,
                start: 'top 85%',
                end: 'top 20%', // Hoàn tất khi đỉnh thẻ tiến tới 20% viewport đưa trọn vẹn cả CTA vào trong tầm nhìn
                scrub: 0.8,
                onUpdate: (self) => {
                  if (idx === 1) {
                    scrollStateRef.current.chapter10 = self.progress;
                  }
                }
              }
            });
          });
        });
      }

      // CHAPTER 11: ARTISTRY CRAFTSMAN HANDS & HOSPITALITY QUOTE
      const ch11 = document.getElementById('chapter-11');
      if (ch11) {
        const tl11 = gsap.timeline({
          scrollTrigger: {
            trigger: ch11,
            start: 'top 75%',
            end: 'top 15%',
            scrub: 0.8,
            onUpdate: (self) => {
              scrollStateRef.current.chapter11 = self.progress;
            }
          }
        });

        // Quote text reveal with kinetic line slide
        tl11.fromTo('.ch11-quote', {
          opacity: 0.15,
          x: -30
        }, {
          opacity: 1,
          x: 0,
          duration: 0.40,
          ease: 'power2.out'
        }, 0.05);

        // Craftsman hands photo reveal
        tl11.fromTo('.ch11-image-hands', {
          clipPath: 'polygon(0 0, 100% 0, 100% 90%, 0 100%)',
          y: 60,
          opacity: 0.25
        }, {
          clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)',
          y: 0,
          opacity: 1,
          duration: 0.55,
          ease: 'power2.out'
        }, 0.12);

        // Hospitality tea card floating gently upward into Chapter 12 transition
        tl11.fromTo('.ch11-image-tea', {
          y: 80,
          scale: 0.96,
          opacity: 0.2
        }, {
          y: -15,
          scale: 1.0,
          opacity: 1,
          duration: 0.60,
          ease: 'power2.out'
        }, 0.25);
      }

      // 4. GIAI ĐOẠN D: INVITATION VERTICAL TRIGGER (CHAPTER 12)
      if (invitationRef.current) {
        const tl12 = gsap.timeline({
          scrollTrigger: {
            trigger: invitationRef.current,
            start: 'top 80%',
            end: 'top 25%',
            scrub: true,
            onUpdate: (self) => {
              scrollStateRef.current.invitation = self.progress;
            }
          }
        });

        tl12.fromTo('.ch12-content', {
          y: 45,
          opacity: 0.25,
          scale: 0.96
        }, {
          y: 0,
          opacity: 1,
          scale: 1.0,
          duration: 0.6,
          ease: 'power2.out'
        }, 0);
      }

      // 5. GIAI ĐOẠN SEAM BUFFER: ĐỒNG BỘ MIRROR TRIGGER ĐỂ TRÁNH GIẬT KHỰNG THỊ GIÁC (SEAM STUTTER)
      if (mirrorInvitationRef.current) {
        ScrollTrigger.create({
          trigger: mirrorInvitationRef.current,
          start: 'top top',
          end: 'bottom top',
          scrub: true,
          onUpdate: (self) => {
            scrollStateRef.current.invitation = self.progress;
          }
        });
      }
    }, containerRef);

    return () => ctx.revert();
  }, [scrollStateRef]);

  return (
    <div ref={containerRef} className="relative z-10 w-full overflow-x-hidden">
      {/* ========================================================
          SEAM TOP BUFFER: MIRROR OF CHAPTER 12 (INVITATION)
          Đệm thị giác đỉnh trang - 100% khớp layout & typography
          ======================================================== */}
      <InvitationView id="loop-mirror-invitation" isMirror={true} innerRef={mirrorInvitationRef} />

      {/* ========================================================
          CHAPTER 01: KHỞI NGUYÊN TINH HOA (VERTICAL HERO THỰC)
          ======================================================== */}
      <HeroView
        id="chapter-01"
        innerRef={heroRef}
        onSelectChapter={onSelectChapter}
        scrollStateRef={scrollStateRef}
      />

      {/* ========================================================
          PINNED HORIZONTAL STORYTELLING TRACK (CHAPTERS 02, 03, 04)
          ======================================================== */}
      <section
        ref={horizontalTrackRef}
        id="scene01-horizontal-track"
        className="relative w-full h-screen overflow-hidden bg-transparent pointer-events-auto"
      >
        {/* Chỉ báo trạng thái cuộn ngang chuyển cảnh */}
        <div className="absolute top-24 left-8 sm:left-16 z-30 flex items-center gap-3 text-xs tracking-widest text-[#C5A880] uppercase">
          <span className="inline-block w-6 h-px bg-[#C5A880]" />
          <span>Hành Trình Tinh Tuyển &middot; Cinematic Scrollytelling</span>
        </div>

        {/* Khung trượt 3 panels ngang (chiều rộng 300vw) */}
        <div
          ref={horizontalPanelsRef}
          className="flex flex-nowrap w-[300vw] h-full will-change-transform"
        >
          {/* CHAPTER 02 / PANEL 01: NGHỆ THUẬT ĐIÊU KHẮC MÓNG (LAYERED EDITORIAL REVEAL) */}
          <div id="panel-01" className="w-screen h-full flex-shrink-0 flex items-center justify-start px-6 sm:px-14 lg:px-20">
            <div className="p1-card max-w-xl lg:max-w-2xl z-20 backdrop-blur-xl bg-[#14120E]/85 p-6 sm:p-8 rounded-3xl border border-[#3A3228] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] flex flex-col md:flex-row gap-6 items-center transform-gpu">
              {/* Bố cục 2 lớp ảnh nghệ thuật lồng nhau (Layered Photo Composition) */}
              <div className="relative w-full md:w-56 h-48 sm:h-60 flex-shrink-0">
                {/* Lớp ảnh phụ phía sau (Offset background texture) */}
                <div className="p1-accent-img absolute -top-2 -left-2 w-full h-full rounded-2xl overflow-hidden border border-[#C5A880]/30 opacity-40 blur-[0.5px] will-change-transform">
                  <img
                    src={ASSET_MANIFEST['hero-editorial-still-life'].localPath}
                    alt="Chi tiết nghệ thuật móng"
                    className="w-full h-full object-cover scale-110"
                    loading="lazy"
                  />
                </div>
                {/* Lớp ảnh chính nổi phía trên (Main foreground art) */}
                <div className="p1-main-img relative w-full h-full rounded-2xl overflow-hidden border border-[#3A3228] shadow-2xl group bg-[#161412] will-change-transform">
                  <img
                    src={ASSET_MANIFEST['nail-art-luxury'].localPath}
                    alt={ASSET_MANIFEST['nail-art-luxury'].alt}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent pointer-events-none" />
                  <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-gray-300 font-mono">
                    Photo: {ASSET_MANIFEST['nail-art-luxury'].author}
                  </span>
                </div>
              </div>

              {/* Cụm thông tin typography */}
              <div className="p1-card-content flex-1 will-change-transform">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[10px] text-[#C5A880] tracking-widest uppercase mb-3 font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
                  02 &middot; Haute Couture
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl text-[#FAF7F2] font-normal mb-3 leading-snug">
                  Khắc Họa Tinh Hoa Thủ Công
                </h2>
                <p className="text-gray-300 text-xs sm:text-sm font-light leading-relaxed mb-5">
                  Từng đường nét đắp bột, vẽ cọ và tạo phom móng được cân chỉnh cá nhân hóa theo tỷ lệ bàn tay, tôn vinh khí chất riêng biệt của từng vị khách.
                </p>
                <div className="flex flex-wrap gap-2 text-xs text-[#E8DFD8]">
                  <span className="px-3 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[11px]">Phom móng chuẩn tỷ lệ</span>
                  <span className="px-3 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[11px]">Độ bền bóng thanh lịch</span>
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 03 / PANEL 02: HÒA SẮC TINH GIẢN (OVERLAPPING VEIL & COLOR SWATCHES) */}
          <div id="panel-02" className="w-screen h-full flex-shrink-0 flex items-center justify-end px-6 sm:px-14 lg:px-20 relative">
            {/* Lớp phủ chuyển sắc mềm mại trên background (Diagonal Warm Amber Veil) */}
            <div className="p2-veil absolute inset-0 bg-gradient-to-r from-transparent via-[#C5A880]/15 to-transparent pointer-events-none origin-left will-change-transform" />

            <div className="p2-card max-w-xl lg:max-w-2xl z-20 backdrop-blur-xl bg-[#14120E]/85 p-6 sm:p-8 rounded-3xl border border-[#3A3228] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] flex flex-col md:flex-row gap-6 items-center transform-gpu">
              {/* Khung ảnh bảng màu botanical */}
              <div className="p2-img-wrapper w-full md:w-56 h-48 sm:h-60 rounded-2xl overflow-hidden flex-shrink-0 border border-[#3A3228] relative group bg-[#161412] will-change-transform">
                <img
                  src={ASSET_MANIFEST['skincare-botanical'].localPath}
                  alt={ASSET_MANIFEST['skincare-botanical'].alt}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent pointer-events-none" />
                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-gray-300 font-mono">
                  Photo: {ASSET_MANIFEST['skincare-botanical'].author}
                </span>
              </div>

              {/* Cụm thông tin & Bảng hòa sắc (Color Swatches) */}
              <div className="p2-content flex-1 will-change-transform">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[10px] text-[#C5A880] tracking-widest uppercase mb-3 font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
                  03 &middot; Color Harmony
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl text-[#FAF7F2] font-normal mb-3 leading-snug">
                  Bảng Màu Thuần Khiết Tinh Tuyển
                </h2>
                <p className="text-gray-300 text-xs sm:text-sm font-light leading-relaxed mb-4">
                  Sơn gel lành tính cao cấp với các sắc thái trang nhã, công thức dịu nhẹ bảo vệ và nuôi dưỡng nền móng chắc khỏe tự nhiên.
                </p>

                {/* Dải Swatch màu tinh tế (Curated Swatch Strip) */}
                <div className="flex items-center gap-2 mb-4 p-2 rounded-xl bg-[#1A1713] border border-[#2D261F]">
                  <div className="p2-swatch-dot w-4 h-4 rounded-full bg-[#D4AF37] border border-[#FAF7F2]/20 will-change-transform" title="Champagne Amber" />
                  <div className="p2-swatch-dot w-4 h-4 rounded-full bg-[#D9A59F] border border-[#FAF7F2]/20 will-change-transform" title="Nude Rose" />
                  <div className="p2-swatch-dot w-4 h-4 rounded-full bg-[#8E8279] border border-[#FAF7F2]/20 will-change-transform" title="Smoked Quartz" />
                  <div className="p2-swatch-dot w-4 h-4 rounded-full bg-[#2C2724] border border-[#FAF7F2]/20 will-change-transform" title="Deep Onyx" />
                  <span className="text-[10px] text-gray-400 font-mono ml-1">Sắc độ chuyển màu tinh tế</span>
                </div>

                <div className="flex flex-wrap gap-2 text-xs text-[#E8DFD8]">
                  <span className="px-3 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[11px]">Sơn dưỡng lành tính cao cấp</span>
                  <span className="px-3 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[11px]">Dịu êm hương thảo mộc</span>
                </div>
              </div>
            </div>
          </div>

          {/* CHAPTER 04 / PANEL 03: THẢO MỘC DƯỠNG SINH (CLEAN CHARCOAL AMBIENCE & SPA CARD) */}
          <div id="panel-03" className="w-screen h-full flex-shrink-0 flex items-center justify-start px-6 sm:px-14 lg:px-20 relative bg-transparent">
            {/* Thẻ kính mờ nổi (Floating Frosted Glass Card) */}
            <div className="p3-glass-card max-w-xl lg:max-w-2xl z-20 backdrop-blur-xl bg-[#14120E]/90 p-6 sm:p-8 rounded-3xl border border-[#C5A880]/30 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] flex flex-col md:flex-row gap-6 items-center transform-gpu">
              <div className="p3-img-wrapper w-full md:w-56 h-48 sm:h-60 rounded-2xl overflow-hidden flex-shrink-0 border border-[#3A3228] relative group bg-[#161412]">
                <img
                  src={ASSET_MANIFEST['spa-wellness'].localPath}
                  alt={ASSET_MANIFEST['spa-wellness'].alt}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent pointer-events-none" />
                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-gray-300 font-mono">
                  Photo: {ASSET_MANIFEST['spa-wellness'].author}
                </span>
              </div>

              <div className="flex-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[10px] text-[#C5A880] tracking-widest uppercase mb-3 font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880]" />
                  04 &middot; Wellness Sanctuary
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl text-[#FAF7F2] font-normal mb-3 leading-snug">
                  Chốn Ẩn Mình Tĩnh Lặng
                </h2>
                <p className="text-gray-300 text-xs sm:text-sm font-light leading-relaxed mb-5">
                  Không gian tách biệt hoàn toàn khỏi sự ồn ã phố thị. Làn hương trầm dịu nhẹ và các động tác massage dưỡng sinh giúp tái tạo năng lượng nguyên bản.
                </p>
                <div className="flex flex-wrap gap-2 text-xs text-[#E8DFD8]">
                  <span className="px-3 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[11px]">Không gian riêng tư thanh tịnh</span>
                  <span className="px-3 py-1 rounded-full bg-[#1F1C18] border border-[#3A3228] text-[11px]">Liệu pháp thư giãn sâu</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          CHAPTER 05: NGHI THỨC CHĂM SÓC MÓNG (MANICURE & PEDICURE RITUAL)
          ======================================================== */}
      <Chapter05View id="chapter-05" />

      {/* ========================================================
          CHAPTER 06: BỘ SƯU TẬP MẪU MÓNG SIGNATURE (HAUTE NAIL ART)
          ======================================================== */}
      <Chapter06View id="chapter-06" />

      {/* ========================================================
          CHAPTER 07: CHẤT LIỆU & ÁNH SÁNG (BEAUTY EDITORIAL & LIGHTING)
          ======================================================== */}
      <Chapter07View id="chapter-07" />

      {/* ========================================================
          CHAPTER 08: DƯỠNG SINH & TRỊ LIỆU THÂN TÂM (WELLNESS SANCTUARY)
          ======================================================== */}
      <Chapter08View id="chapter-08" />

      {/* ========================================================
          CHAPTER 09: THỊ GIÁC THỜI THƯỢNG (HAUTE LOOKBOOK)
          ======================================================== */}
      <Chapter09View id="chapter-09" />

      {/* ========================================================
          CHAPTER 10: THỰC ĐƠN TINH TUYỂN (AUTHENTIC SERVICES)
          ======================================================== */}
      <Chapter10View id="chapter-10" />

      {/* ========================================================
          CHAPTER 11: TRIẾT LÝ & NGHỆ THUẬT ĐÓN TIẾP (HOSPITALITY)
          ======================================================== */}
      <Chapter11View id="chapter-11" />

      {/* ========================================================
          CHAPTER 12: LỜI MỜI TRẢI NGHIỆM (INVITATION THỰC)
          ======================================================== */}
      <InvitationView
        id="chapter-12"
        innerRef={invitationRef}
      />

      {/* ========================================================
          SEAM BOTTOM BUFFER: MIRROR OF CHAPTER 01 (HERO)
          Đệm thị giác đáy trang - 100% khớp layout & typography
          ======================================================== */}
      <HeroView
        id="loop-mirror-hero"
        isMirror={true}
        innerRef={mirrorHeroRef}
        scrollStateRef={scrollStateRef}
      />
    </div>
  );
};
