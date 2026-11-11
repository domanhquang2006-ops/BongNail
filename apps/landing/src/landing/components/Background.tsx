import { lazy, Suspense } from 'react';
import { useWebGLSupport } from '../../hooks/useWebGLSupport';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const BackgroundScene = lazy(() => import('./BackgroundScene'));

/**
 * Nền cố định kiểu lenis.dev:
 * - Quầng hồng: elip 200vw × 100vw, đỉnh đặt ở 50vh, radial-gradient hồng → trong suốt 70%, opacity 0.5.
 * - Canvas three.js (sao + dải lụa gió WindRibbons) lazy-load; không có WebGL thì chỉ còn quầng hồng.
 * - showRibbons=false: chỉ còn sao (trang Lookbook, giống nền trang /showcase của Lenis).
 */
export function Background({ showRibbons = true }: { showRibbons?: boolean }) {
  const { isSupported, isLowPower } = useWebGLSupport();
  const reducedMotion = useReducedMotion();
  const showScene = isSupported && !(isLowPower && reducedMotion);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="absolute top-0 left-1/2 h-[100vw] w-[200vw] -translate-x-1/2 translate-y-[50vh] bg-[radial-gradient(var(--color-pink),transparent_70%)] opacity-50" />
      {showScene && (
        <Suspense fallback={null}>
          <BackgroundScene showRibbons={showRibbons} />
        </Suspense>
      )}
    </div>
  );
}
