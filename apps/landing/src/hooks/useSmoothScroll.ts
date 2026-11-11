import { useEffect, useRef, useState, useCallback } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CHAPTERS_REGISTRY } from '../data/chaptersRegistry';

gsap.registerPlugin(ScrollTrigger);

if (typeof window !== 'undefined') {
  (window as any).__ScrollTrigger = ScrollTrigger;
  (window as any).__gsap = gsap;
}

export interface ScrollProgressState {
  total: number;
  hero: number;
  horizontal: number;
  chapter05?: number;
  chapter06?: number;
  chapter07?: number;
  chapter08?: number;
  chapter09?: number;
  chapter10?: number;
  chapter11?: number;
  invitation: number;
  activeChapterId: string;
}

export function useSmoothScroll() {
  const lenisRef = useRef<Lenis | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<string>('chapter-01');

  const scrollStateRef = useRef<ScrollProgressState>({
    total: 0,
    hero: 0,
    horizontal: 0,
    chapter05: 0,
    chapter06: 0,
    chapter07: 0,
    chapter08: 0,
    chapter09: 0,
    chapter10: 0,
    chapter11: 0,
    invitation: 0,
    activeChapterId: 'chapter-01'
  });

  // Tạm dừng cuộn mượt khi mở modal/menu
  const stopScroll = useCallback(() => {
    lenisRef.current?.stop();
  }, []);

  // Khôi phục cuộn mượt khi đóng modal/menu
  const resumeScroll = useCallback(() => {
    lenisRef.current?.start();
  }, []);

  // Điều hướng cuộn chính xác tới bất kỳ chương nào trong Registry (kể cả panel ngang trong pinned section)
  const scrollToChapter = useCallback((chapterId: string, updateUrlHash: boolean = true) => {
    const lenis = lenisRef.current;
    if (!lenis) return;

    // Đảm bảo mở khóa cuộn trước khi bắt đầu hành trình
    document.body.style.overflow = '';
    lenis.start();

    const chapter = CHAPTERS_REGISTRY.find((c) => c.id === chapterId);
    if (!chapter) return;

    if (updateUrlHash && window.location.hash !== `#${chapterId}`) {
      window.history.pushState(null, '', `#${chapterId}`);
    }

    if (chapter.type === 'horizontal-panel' && chapter.pinnedTrackId && typeof chapter.panelIndex === 'number') {
      const trackEl = document.getElementById(chapter.pinnedTrackId);
      if (trackEl) {
        const st = ScrollTrigger.getAll().find((trigger) => trigger.trigger === trackEl);
        if (st) {
          const totalPanels = 3;
          const panelProgress = chapter.panelIndex / (totalPanels - 1);
          const targetScroll = st.start + panelProgress * (st.end - st.start);
          lenis.scrollTo(targetScroll, {
            duration: 1.4,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))
          });
          setActiveChapterId(chapterId);
          scrollStateRef.current.activeChapterId = chapterId;
          return;
        } else {
          // Fallback nếu ScrollTrigger chưa gán trigger object
          const trackTop = trackEl.getBoundingClientRect().top + window.scrollY;
          lenis.scrollTo(trackTop, {
            duration: 1.4,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))
          });
          setActiveChapterId(chapterId);
          scrollStateRef.current.activeChapterId = chapterId;
          return;
        }
      }
    }

    const targetEl = document.getElementById(chapter.id);
    if (targetEl) {
      lenis.scrollTo(targetEl, {
        offset: 0,
        duration: 1.4,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t))
      });
      setActiveChapterId(chapterId);
      scrollStateRef.current.activeChapterId = chapterId;
    }
  }, []);

  useEffect(() => {
    // 1. Khởi tạo Lenis với cấu hình mượt mà, tối ưu cảm giác cuộn tự nhiên
    const lenis = new Lenis({
      lerp: 0.08, // Độ mượt tối ưu cho cinematic storytelling
      wheelMultiplier: 1.0,
      touchMultiplier: 1.2,
      smoothWheel: true,
      syncTouch: false,
      autoResize: true
    });
    lenisRef.current = lenis;
    if (typeof window !== 'undefined') {
      (window as any).__lenis = lenis;
    }

    // 2. Trạng thái điều phối vòng lặp vô tận hai chiều (Seamless Loop Coordinator State)
    let isLooping = false;
    let heroTop = 0;
    let mirrorHeroTop = 0;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const measureSeams = () => {
      const heroEl = document.getElementById('chapter-01');
      const mirrorHeroEl = document.getElementById('loop-mirror-hero');
      if (heroEl && mirrorHeroEl) {
        const pinSpacer = heroEl.closest('.pin-spacer') as HTMLElement | null;
        heroTop = pinSpacer ? pinSpacer.offsetTop : heroEl.offsetTop;
        mirrorHeroTop = mirrorHeroEl.offsetTop;
      }
    };

    // Đo lường ban đầu
    measureSeams();

    // Vị trí khởi đầu: Nếu không có hash, định vị tại Chapter 01 thực
    const initialHash = window.location.hash.replace('#', '');
    if (!initialHash) {
      requestAnimationFrame(() => {
        measureSeams();
        if (heroTop > 0 && lenis.scroll === 0) {
          lenis.scrollTo(heroTop, { immediate: true });
          ScrollTrigger.update();
        }
      });
    }

    // Đồng bộ sự kiện cuộn của Lenis với Seamless Loop Coordinator & GSAP ScrollTrigger
    lenis.on('scroll', (e) => {
      if (isLooping) return;

      // Xử lý chuyển tiếp vòng lặp vô tận hai chiều (nếu không bật chế độ giảm chuyển động)
      if (!prefersReducedMotion) {
        // Đảm bảo lấy giá trị offsetTop thực tế của DOM (hỗ trợ trường hợp phần tử bọc trong pin-spacer của GSAP)
        const heroEl = document.getElementById('chapter-01');
        const mirrorHeroEl = document.getElementById('loop-mirror-hero');
        const pinSpacer = heroEl ? (heroEl.closest('.pin-spacer') as HTMLElement | null) : null;
        const currentHeroTop = pinSpacer ? pinSpacer.offsetTop : (heroEl ? heroEl.offsetTop : heroTop);
        const currentMirrorTop = mirrorHeroEl ? mirrorHeroEl.offsetTop : mirrorHeroTop;
        const currentLoopDist = currentMirrorTop - currentHeroTop;

        if (currentLoopDist > 0) {
          // A. CUỘN XUÔI (DOWNWARDS): Viewport tiến vào Mirror Hero ở đáy
          if (e.animatedScroll >= currentMirrorTop) {
            isLooping = true;
            const diff = lenis.targetScroll - lenis.animatedScroll;
            const target = e.animatedScroll - currentLoopDist;
            lenis.targetScroll = target + diff;
            lenis.animatedScroll = target;
            window.scrollTo(0, target);
            ScrollTrigger.update();
            isLooping = false;
            return;
          }

          // B. CUỘN NGƯỢC (UPWARDS): Viewport tiến vào Mirror Invitation ở đỉnh
          if (currentHeroTop > 0 && e.animatedScroll <= Math.max(80, currentHeroTop * 0.3)) {
            isLooping = true;
            const diff = lenis.targetScroll - lenis.animatedScroll;
            const target = e.animatedScroll + currentLoopDist;
            lenis.targetScroll = target + diff;
            lenis.animatedScroll = target;
            window.scrollTo(0, target);
            ScrollTrigger.update();
            isLooping = false;
            return;
          }
        }
      }

      ScrollTrigger.update();
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll > 0) {
        const progress = e.progress || 0;
        scrollStateRef.current.total = progress;

        // Tự động xác định Active Chapter dựa trên vị trí các phần tử trên viewport với Hysteresis chống rung
        const trackEl = document.getElementById('scene01-horizontal-track');
        const st = trackEl ? ScrollTrigger.getAll().find((t) => t.trigger === trackEl) : null;
        let detectedId = scrollStateRef.current.activeChapterId || 'chapter-01';

        if (st && e.animatedScroll >= st.start && e.animatedScroll <= st.end) {
          const trackProgress = (e.animatedScroll - st.start) / (st.end - st.start);
          const current = scrollStateRef.current.activeChapterId;

          // Hysteresis biên 02 <-> 03 <-> 04
          if (current === 'chapter-02') {
            detectedId = trackProgress >= 0.32 ? 'chapter-03' : 'chapter-02';
          } else if (current === 'chapter-03') {
            if (trackProgress < 0.26) detectedId = 'chapter-02';
            else if (trackProgress >= 0.72) detectedId = 'chapter-04';
            else detectedId = 'chapter-03';
          } else if (current === 'chapter-04') {
            detectedId = trackProgress < 0.68 ? 'chapter-03' : 'chapter-04';
          } else {
            if (trackProgress < 0.28) detectedId = 'chapter-02';
            else if (trackProgress < 0.70) detectedId = 'chapter-03';
            else detectedId = 'chapter-04';
          }
        } else if (st && e.animatedScroll > st.end) {
          const ch12 = document.getElementById('chapter-12');
          const ch11 = document.getElementById('chapter-11');
          const ch10 = document.getElementById('chapter-10');
          const ch09 = document.getElementById('chapter-09');
          const ch08 = document.getElementById('chapter-08');
          const ch07 = document.getElementById('chapter-07');
          const ch06 = document.getElementById('chapter-06');
          const ch05 = document.getElementById('chapter-05');
          const scrollPos = e.animatedScroll + window.innerHeight * 0.45;

          if (ch12 && scrollPos >= ch12.offsetTop) {
            detectedId = 'chapter-12';
          } else if (ch11 && scrollPos >= ch11.offsetTop) {
            detectedId = 'chapter-11';
          } else if (ch10 && scrollPos >= ch10.offsetTop) {
            detectedId = 'chapter-10';
          } else if (ch09 && scrollPos >= ch09.offsetTop) {
            detectedId = 'chapter-09';
          } else if (ch08 && scrollPos >= ch08.offsetTop) {
            detectedId = 'chapter-08';
          } else if (ch07 && scrollPos >= ch07.offsetTop) {
            detectedId = 'chapter-07';
          } else if (ch06 && scrollPos >= ch06.offsetTop) {
            detectedId = 'chapter-06';
          } else if (ch05 && scrollPos >= ch05.offsetTop) {
            detectedId = 'chapter-05';
          } else {
            detectedId = 'chapter-04';
          }
        } else {
          detectedId = 'chapter-01';
        }

        if (detectedId !== scrollStateRef.current.activeChapterId) {
          setActiveChapterId(detectedId);
          scrollStateRef.current.activeChapterId = detectedId;
          if (window.location.hash !== `#${detectedId}`) {
            window.history.replaceState(null, '', `#${detectedId}`);
          }
        }
      }
    });

    // 3. Tích hợp GSAP ticker làm Master RAF clock
    const updateTicker = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(updateTicker);
    gsap.ticker.lagSmoothing(0);

    const validHashes = [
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

    // 4. Xử lý deep link khởi đầu từ URL Hash (nếu có)
    if (initialHash && validHashes.includes(initialHash)) {
      const timer = setTimeout(() => {
        scrollToChapter(initialHash, false);
      }, 400);
      return () => clearTimeout(timer);
    }

    // 5. Lắng nghe phím Back / Forward của trình duyệt (popstate)
    const handlePopState = () => {
      const currentHash = window.location.hash.replace('#', '');
      if (currentHash && validHashes.includes(currentHash)) {
        scrollToChapter(currentHash, false);
      }
    };
    window.addEventListener('popstate', handlePopState);

    // 6. Lắng nghe resize để làm mới ScrollTrigger và tính lại loop distance
    const handleResize = () => {
      measureSeams();
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', handleResize);

    // 7. Cleanup
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('resize', handleResize);
      gsap.ticker.remove(updateTicker);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [scrollToChapter]);

  return {
    lenisRef,
    scrollStateRef,
    activeChapterId,
    scrollToChapter,
    stopScroll,
    resumeScroll
  };
}
