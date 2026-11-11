import React, { Suspense, useState, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { useWebGLSupport } from '../../hooks/useWebGLSupport';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { WebGLFallback } from './WebGLFallback';

interface CanvasContainerProps {
  children: React.ReactNode;
  fallbackReason?: string;
  className?: string;
}

// Component phụ trách vòng đời sự kiện WebGL mà KHÔNG can thiệp/ghi đè lên gl.dispose của React Three Fiber
const WebGLContextManager: React.FC<{
  onContextLostChange: (isLost: boolean) => void;
  onPermanentFallback: () => void;
}> = ({ onContextLostChange, onPermanentFallback }) => {
  const { gl } = useThree();

  useEffect(() => {
    const canvasEl = gl.domElement;
    if (!canvasEl) return;

    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const handleContextLost = (event: Event) => {
      event.preventDefault(); // Cho phép trình duyệt phục hồi ngữ cảnh WebGL
      console.warn('[WebGL] Context lost detected. Setting 3.5s recovery timeout...');
      onContextLostChange(true);

      // Nếu sau 3.5 giây không phục hồi, kích hoạt fallback 2D vĩnh viễn
      timeoutId = setTimeout(() => {
        console.warn('[WebGL] Recovery timed out. Switching permanently to 2D Fallback.');
        onPermanentFallback();
      }, 3500);
    };

    const handleContextRestored = () => {
      console.info('[WebGL] Context successfully restored.');
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      onContextLostChange(false);
    };

    canvasEl.addEventListener('webglcontextlost', handleContextLost, false);
    canvasEl.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Gỡ bỏ listener tự nhiên khi R3F unmount mà không làm biến dạng lifecycle của gl
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      canvasEl.removeEventListener('webglcontextlost', handleContextLost);
      canvasEl.removeEventListener('webglcontextrestored', handleContextRestored);
    };
  }, [gl, onContextLostChange, onPermanentFallback]);

  return null;
};

export const CanvasContainer: React.FC<CanvasContainerProps> = ({
  children,
  fallbackReason,
  className = "w-full h-full min-h-[420px]"
}) => {
  const { isSupported, isLowPower } = useWebGLSupport();
  const prefersReducedMotion = useReducedMotion();
  const [, setIsContextLost] = useState<boolean>(false);
  const [permanentFallback, setPermanentFallback] = useState<boolean>(false);

  if (!isSupported || permanentFallback) {
    return <WebGLFallback reason={fallbackReason || "Ngữ cảnh đồ họa GPU gián đoạn — Đang hiển thị bản trình chiếu 2D"} />;
  }

  if (isLowPower && prefersReducedMotion) {
    return <WebGLFallback reason={fallbackReason || "Đã tối ưu giảm chuyển động theo tùy chọn hệ thống"} />;
  }

  return (
    <div className={`relative ${className}`}>
      <Suspense fallback={<WebGLFallback reason="Đang tải hoạt cảnh 3D cao cấp..." />}>
        <Canvas
          camera={{ position: [0, 0, 5], fov: 45 }}
          dpr={[1, 1.75]} // Giới hạn DPR ở mức 1.75 nhằm tiết kiệm băng thông và bộ nhớ VRAM của GPU
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            alpha: true
          }}
          className="w-full h-full"
        >
          <WebGLContextManager
            onContextLostChange={setIsContextLost}
            onPermanentFallback={() => setPermanentFallback(true)}
          />
          {children}
        </Canvas>
      </Suspense>
    </div>
  );
};
