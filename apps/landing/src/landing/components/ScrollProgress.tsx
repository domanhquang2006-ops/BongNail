import { useEffect, useRef } from 'react';

/** Thanh tiến độ cuộn 4px màu hồng ở mép trên (Lenis cập nhật native scroll nên nghe 'scroll' là đủ). */
export function ScrollProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
      }
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed top-0 left-0 z-[100] w-full [@media(hover:none)]:hidden">
      <div ref={barRef} className="h-[calc(4*var(--px))] w-full origin-left bg-pink" style={{ transform: 'scaleX(0)' }} />
    </div>
  );
}
