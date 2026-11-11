import { useEffect, useRef } from 'react';

/** Vòng tròn hồng 40px bám theo chuột, trễ 600ms ease-out-expo. Ẩn trên thiết bị cảm ứng. */
export function Cursor() {
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return;

    const move = (event: PointerEvent) => {
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      }
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[10000] overflow-hidden [@media(hover:none)]:hidden">
      <div
        ref={ringRef}
        className="absolute top-0 left-0 size-[40px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-pink opacity-40 transition-transform duration-[600ms] ease-out-expo"
        style={{ transform: 'translate3d(-100px, -100px, 0)' }}
      />
    </div>
  );
}
