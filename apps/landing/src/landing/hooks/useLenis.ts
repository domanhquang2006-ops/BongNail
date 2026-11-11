import { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Engine cuộn dùng chung cho landing: Lenis chạy trên GSAP ticker (một vòng RAF duy nhất)
 * và đẩy mỗi frame cuộn sang ScrollTrigger để các section pin/scrub đọc đúng vị trí.
 * Khởi tạo ở trạng thái stop() — Intro gọi start() khi màn che đã nhấc lên.
 */
export function useLenis() {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: !reducedMotion,
      anchors: true
    });
    lenis.stop();
    lenisRef.current = lenis;

    const offScroll = lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    // Font tải xong làm đổi chiều cao chữ → đo lại vị trí start/end của các ScrollTrigger
    let disposed = false;
    document.fonts.ready.then(() => {
      if (!disposed) ScrollTrigger.refresh();
    });

    return () => {
      disposed = true;
      offScroll();
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  return lenisRef;
}
