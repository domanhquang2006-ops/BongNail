import React, { useRef, useEffect, useState, useCallback } from 'react';
import type { ScrollProgressState } from '../../hooks/useSmoothScroll';
import { MediaCreditsModal } from '../ui/MediaCreditsModal';

interface HeroCinematicCanvasProps {
  progress?: number; // Normalized scroll progress 0.0 - 1.0
  scrollStateRef?: React.MutableRefObject<ScrollProgressState>;
  isMirror?: boolean;
  className?: string;
}

const TOTAL_FRAMES = 60;
const FRAME_BASE_PATH = '/media/hero-sequence/frame_';

export const HeroCinematicCanvas: React.FC<HeroCinematicCanvasProps> = ({
  progress: directProgress,
  scrollStateRef,
  isMirror = false,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>(new Array(TOTAL_FRAMES).fill(null));
  const [loadedCount, setLoadedCount] = useState<number>(0);
  const [isPosterReady, setIsPosterReady] = useState<boolean>(false);
  const [activeProgress, setActiveProgress] = useState<number>(0);
  const [isCreditsModalOpen, setIsCreditsModalOpen] = useState<boolean>(false);
  const currentDrawnIndexRef = useRef<number>(-1);

  // Kích thước canvas được cache để triệt tiêu hoàn toàn Layout Thrashing (ép reflow liên tục trong RAF loop)
  const cachedDimensionsRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  // 1. CẬP NHẬT KÍCH THƯỚC CANVAS ĐỘC LẬP VỚI DRAW LOOP
  const updateCanvasDimensions = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const displayWidth = Math.round(rect.width * dpr);
    const displayHeight = Math.round(rect.height * dpr);

    if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
      canvas.width = displayWidth;
      canvas.height = displayHeight;
    }
    cachedDimensionsRef.current = { width: displayWidth, height: displayHeight };
  }, []);

  // 2. PRELOAD POSTER VÀ TẢI NỐI TIẾP CÁC FRAME VỚI ASYNC DECODE
  useEffect(() => {
    let isCancelled = false;

    // Tải poster frame 000 ngay lập tức để bảo đảm điểm số LCP (Largest Contentful Paint)
    const posterImg = new Image();
    posterImg.src = `${FRAME_BASE_PATH}000.webp`;
    posterImg.onload = () => {
      if (isCancelled) return;
      if ('decode' in posterImg) {
        posterImg.decode().catch(() => {}).finally(() => {
          if (!isCancelled) {
            imagesRef.current[0] = posterImg;
            setIsPosterReady(true);
            setLoadedCount((prev) => Math.max(prev, 1));
          }
        });
      } else {
        imagesRef.current[0] = posterImg;
        setIsPosterReady(true);
        setLoadedCount((prev) => Math.max(prev, 1));
      }
    };

    // Tải nối tiếp các frames với giải mã hình ảnh bất đồng bộ (Async Decode)
    const loadRemainingFrames = async () => {
      // Nhóm 1: Key beat frames (15, 30, 45, 59)
      const keyIndices = [15, 30, 45, 59];
      for (const idx of keyIndices) {
        if (isCancelled) return;
        const img = new Image();
        img.src = `${FRAME_BASE_PATH}${String(idx).padStart(3, '0')}.webp`;
        img.onload = () => {
          if (isCancelled) return;
          if ('decode' in img) {
            img.decode().catch(() => {}).finally(() => {
              if (!isCancelled) {
                imagesRef.current[idx] = img;
                setLoadedCount((c) => c + 1);
              }
            });
          } else {
            imagesRef.current[idx] = img;
            setLoadedCount((c) => c + 1);
          }
        };
      }

      // Nhóm 2: Tải các frame còn lại
      for (let i = 1; i < TOTAL_FRAMES; i++) {
        if (isCancelled) return;
        if (imagesRef.current[i]) continue;

        const img = new Image();
        img.src = `${FRAME_BASE_PATH}${String(i).padStart(3, '0')}.webp`;
        img.onload = () => {
          if (isCancelled) return;
          if ('decode' in img) {
            img.decode().catch(() => {}).finally(() => {
              if (!isCancelled) {
                imagesRef.current[i] = img;
                setLoadedCount((c) => c + 1);
              }
            });
          } else {
            imagesRef.current[i] = img;
            setLoadedCount((c) => c + 1);
          }
        };
        if (i % 8 === 0) {
          await new Promise((r) => setTimeout(r, 16));
        }
      }
    };

    loadRemainingFrames();
    updateCanvasDimensions();

    return () => {
      isCancelled = true;
    };
  }, [updateCanvasDimensions]);

  // 3. RESPONSIVE CANVAS DRAWING (KHÔNG GỌI getBoundingClientRect TRONG VÒNG LẶP RAF)
  const drawFrame = useCallback((targetProgress: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clampedProgress = Math.min(1, Math.max(0, targetProgress));
    const targetIndex = Math.min(
      TOTAL_FRAMES - 1,
      Math.max(0, Math.round(clampedProgress * (TOTAL_FRAMES - 1)))
    );

    // Tìm frame yêu cầu hoặc fallback về frame gần nhất đã tải để chống nháy đen
    let imgToDraw = imagesRef.current[targetIndex];
    if (!imgToDraw || !imgToDraw.complete || imgToDraw.naturalWidth === 0) {
      for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
        const left = targetIndex - offset;
        const right = targetIndex + offset;
        if (left >= 0 && imagesRef.current[left]?.complete && imagesRef.current[left]?.naturalWidth !== 0) {
          imgToDraw = imagesRef.current[left];
          break;
        }
        if (right < TOTAL_FRAMES && imagesRef.current[right]?.complete && imagesRef.current[right]?.naturalWidth !== 0) {
          imgToDraw = imagesRef.current[right];
          break;
        }
      }
    }

    if (!imgToDraw || !imgToDraw.complete || imgToDraw.naturalWidth === 0) return;

    // Sử dụng kích thước đã cache thay vì ép trình duyệt reflow
    const { width: cWidth, height: cHeight } = cachedDimensionsRef.current;
    if (cWidth === 0 || cHeight === 0) return;

    ctx.save();
    ctx.clearRect(0, 0, cWidth, cHeight);

    // Tính toán cover fit bảo tồn tiêu điểm hình ảnh
    const imgRatio = imgToDraw.naturalWidth / imgToDraw.naturalHeight;
    const canvasRatio = cWidth / cHeight;

    let sWidth = imgToDraw.naturalWidth;
    let sHeight = imgToDraw.naturalHeight;
    let sx = 0;
    let sy = 0;

    if (canvasRatio > imgRatio) {
      sHeight = imgToDraw.naturalWidth / canvasRatio;
      sy = (imgToDraw.naturalHeight - sHeight) * 0.5;
    } else {
      sWidth = imgToDraw.naturalHeight * canvasRatio;
      sx = (imgToDraw.naturalWidth - sWidth) * 0.45;
    }

    ctx.drawImage(imgToDraw, sx, sy, sWidth, sHeight, 0, 0, cWidth, cHeight);
    ctx.restore();

    currentDrawnIndexRef.current = targetIndex;
  }, []);

  // 4. ĐỒNG BỘ VÒNG LẶP RAF THEO SCROLL STATE REF
  useEffect(() => {
    if (isMirror) {
      setActiveProgress(0);
      drawFrame(0);
      return;
    }

    if (scrollStateRef) {
      let animId: number;
      let lastProgress = -1;

      const loop = () => {
        const currentP = scrollStateRef.current.hero;
        if (Math.abs(currentP - lastProgress) > 0.002) {
          lastProgress = currentP;
          setActiveProgress(currentP);
          drawFrame(currentP);
        }
        animId = requestAnimationFrame(loop);
      };

      animId = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(animId);
    } else if (directProgress !== undefined) {
      setActiveProgress(directProgress);
      drawFrame(directProgress);
    }
  }, [scrollStateRef, directProgress, loadedCount, drawFrame, isMirror]);

  // 5. LẮNG NGHE SỰ KIỆN THAY ĐỔI KÍCH THƯỚC MÀN HÌNH (RESIZE)
  useEffect(() => {
    const handleResize = () => {
      updateCanvasDimensions();
      drawFrame(activeProgress);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [activeProgress, drawFrame, updateCanvasDimensions]);

  // Xác định nhãn phân đoạn Beat
  const currentBeat =
    activeProgress < 0.25
      ? 'Beat 1 · Khởi Nguyên Tinh Hoa'
      : activeProgress < 0.50
      ? 'Beat 2 · Tinh Túy Hữu Cơ'
      : activeProgress < 0.75
      ? 'Beat 3 · Nghệ Thuật Độc Bản'
      : 'Beat 4 · Khúc Giao Thảo Mộc';

  return (
    <div className={`relative w-full h-full overflow-hidden ${className}`}>
      {/* Cinematic Frame Canvas */}
      <canvas
        ref={canvasRef}
        className="w-full h-full object-cover transition-opacity duration-300"
        style={{ opacity: isPosterReady ? 1 : 0.4 }}
      />

      {/* Fallback Poster (khi chưa sẵn sàng frame) */}
      {!isPosterReady && (
        <img
          src="/media/hero-sequence/frame_000.webp"
          alt="BongBeauty Hero Poster"
          className="absolute inset-0 w-full h-full object-cover"
          loading={isMirror ? 'lazy' : 'eager'}
        />
      )}

      {/* Ambient Vignette Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />

      {/* Interactive Beat Indicator & Legal Footage Attribution */}
      <div className="absolute bottom-5 left-5 right-5 sm:left-10 sm:right-10 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-300 pointer-events-none z-10">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#C5A880] animate-pulse" />
          <span className="font-serif italic text-[#FAF7F2] text-[11px] sm:text-xs">
            {currentBeat}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsCreditsModalOpen(true)}
            className="text-[9px] sm:text-[10px] text-gray-400 hover:text-[#C5A880] font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 hover:bg-black/90 border border-[#2D261F] hover:border-[#C5A880]/60 hidden xs:inline-flex items-center gap-1 cursor-pointer pointer-events-auto transition-colors"
            aria-label="Xem giấy phép và nguồn media Hero"
          >
            <span>Footage: Coverr (Free) &middot; Wikimedia (CC BY-SA 4.0 / CC BY 3.0)</span>
            <span className="text-[#C5A880]">[ⓘ]</span>
          </button>
          <span className="text-[10px] text-[#C5A880] font-mono tracking-wider px-2 py-0.5 rounded bg-black/60 border border-[#3A3228]">
            Frame {String(Math.min(59, Math.max(0, Math.round(activeProgress * 59)))).padStart(2, '0')}/59
          </span>
        </div>
      </div>

      {/* Modal minh bạch giấy phép & bản quyền footage */}
      <MediaCreditsModal
        isOpen={isCreditsModalOpen}
        onClose={() => setIsCreditsModalOpen(false)}
      />
    </div>
  );
};
