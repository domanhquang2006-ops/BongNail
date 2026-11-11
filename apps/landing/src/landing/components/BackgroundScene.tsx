import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WindRibbons } from './three/WindRibbons';
import type { ScrollProgressState } from '../../hooks/useSmoothScroll';

const STAR_COUNT = 900;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** PRNG cố định (mulberry32): vị trí sao giống nhau mỗi lần render, không gọi Math.random trong render. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Trường sao xoay chậm, nghiêng theo tiến độ cuộn toàn trang (như nền three.js của lenis.dev). */
function Stars({ stateRef }: { stateRef: RefObject<ScrollProgressState> }) {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const rand = seeded(1337);
    const arr = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const r = 6 + rand() * 10;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      arr[i * 3 + 2] = r * Math.cos(phi) - 6;
    }
    return arr;
  }, []);

  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.01;
    const targetX = stateRef.current.total * 0.8;
    ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, targetX, Math.min(delta * 2, 0.1));
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.03} color="#efefef" transparent opacity={0.7} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/**
 * Map vị trí cuộn của landing sang ScrollProgressState (WindRibbons dùng để ẩn lụa ở vùng nền sáng):
 *  hero (25% màn hình đầu)          → 'chapter-01': tay vươn lên từ đáy
 *  sau hero tới runway dịch vụ      → hero 0→1: tay lướt sang phải
 *  trong runway cuộn ngang          → horizontal 0→1: phải → trái → lùi vào chiều sâu
 *  SO WE BUILT + highlights         → 'chapter-05': tay ẩn
 *  footer                           → 'chapter-12': tay quay lại giữa màn hình
 */
function useLandingScrollState() {
  const stateRef = useRef<ScrollProgressState>({
    total: 0,
    hero: 0,
    horizontal: 0,
    invitation: 0,
    activeChapterId: 'chapter-01'
  });

  useEffect(() => {
    const update = () => {
      const s = stateRef.current;
      const y = window.scrollY;
      const vh = window.innerHeight;
      const max = document.documentElement.scrollHeight - vh;
      const topOf = (el: Element | null) => (el ? el.getBoundingClientRect().top + y : Infinity);

      const runway = document.querySelector<HTMLElement>('[data-runway]');
      const runwayTop = topOf(runway);
      const runwayEnd = runwayTop + (runway?.offsetHeight ?? 0) - vh;
      const footerTop = topOf(document.getElementById('contact'));

      s.total = max > 0 ? y / max : 0;
      s.hero = 0;
      s.horizontal = 0;
      s.invitation = 0;

      if (y < vh * 0.25) {
        s.activeChapterId = 'chapter-01';
      } else if (y < runwayTop) {
        s.activeChapterId = 'chapter-02';
        s.hero = clamp01((y - vh * 0.25) / (runwayTop - vh * 0.25));
      } else if (y < runwayEnd) {
        s.activeChapterId = 'chapter-03';
        s.horizontal = clamp01((y - runwayTop) / (runwayEnd - runwayTop));
      } else if (footerTop - y < vh) {
        s.activeChapterId = 'chapter-12';
        s.invitation = clamp01((vh - (footerTop - y)) / vh);
      } else {
        s.activeChapterId = 'chapter-05';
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

  return stateRef;
}

/** Canvas WebGL nền (tách file để lazy-load: three.js + R3F chỉ tải sau khi trang đã hiện). */
export default function BackgroundScene({ showRibbons = true }: { showRibbons?: boolean }) {
  const stateRef = useLandingScrollState();

  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 45 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      {/* Sao (pointsMaterial) và lụa (shader) đều tự phát sáng → không cần đèn */}
      <Stars stateRef={stateRef} />
      {showRibbons && <WindRibbons stateRef={stateRef} />}
    </Canvas>
  );
}
