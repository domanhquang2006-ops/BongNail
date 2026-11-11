import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ScrollProgressState } from '../../hooks/useSmoothScroll';

interface Scene01ExperienceProps {
  scrollStateRef: React.MutableRefObject<ScrollProgressState>;
}

// Subtle Floating Champagne Particle Dust (3D Spatial Ambience)
const LuxuryParticleField: React.FC = () => {
  const pointsRef = useRef<THREE.Points>(null);
  const count = 70;

  const positions = useMemo(() => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8;
    }
    return pos;
  }, [count]);

  // Đảm bảo giải phóng tài nguyên GPU khi component unmount
  useEffect(() => {
    const points = pointsRef.current;
    return () => {
      if (points) {
        points.geometry?.dispose();
        if (Array.isArray(points.material)) {
          points.material.forEach((m) => m.dispose());
        } else {
          points.material?.dispose();
        }
      }
    };
  }, []);

  useFrame((state) => {
    if (!pointsRef.current) return;
    const time = state.clock.getElapsedTime();
    pointsRef.current.rotation.y = time * 0.015;
    pointsRef.current.rotation.x = Math.sin(time * 0.01) * 0.03;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        size={0.035}
        color="#C5A880"
        transparent
        opacity={0.32}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
};

export const Scene01Experience: React.FC<Scene01ExperienceProps> = ({ scrollStateRef }) => {
  const { viewport } = useThree();
  const isMobile = viewport.width < 5.5;

  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);
  const pointLightRef = useRef<THREE.PointLight>(null);

  useFrame((state, delta) => {
    const scroll = scrollStateRef.current;
    const time = state.clock.getElapsedTime();

    // 1. ĐIỀU KHIỂN CAMERA CINEMATIC THEO SCROLL VÀ CONTINUOUS SPATIAL HANDOFFS
    let targetCamX = 0;
    let targetCamY = isMobile ? -0.18 : 0.05;
    let targetCamZ = isMobile ? 5.4 : 4.8;

    // Giai đoạn Hero (Chương 01): Camera dolly-in nhẹ
    if (scroll.hero > 0 && scroll.horizontal === 0) {
      targetCamZ = THREE.MathUtils.lerp(isMobile ? 5.4 : 4.8, isMobile ? 5.1 : 4.3, scroll.hero);
      targetCamY = THREE.MathUtils.lerp(isMobile ? -0.18 : 0.05, isMobile ? 0 : 0.15, scroll.hero);
      targetCamX = THREE.MathUtils.lerp(0, isMobile ? 0 : 0.25, scroll.hero);
    }

    // Giai đoạn Pinned Horizontal Panels (Chương 02, 03, 04): Continuous dolly & pan
    if (scroll.horizontal > 0) {
      const h = scroll.horizontal;
      if (h <= 0.35) {
        // Panel 1 (Chương 02): Camera lướt từ góc Hero sang góc ngắm Nail Art
        const p1 = h / 0.35;
        targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : 0.25, isMobile ? 0 : 0.30, p1);
        targetCamY = THREE.MathUtils.lerp(isMobile ? 0 : 0.15, 0.05, p1);
        targetCamZ = THREE.MathUtils.lerp(isMobile ? 5.1 : 4.3, isMobile ? 5.0 : 4.0, p1);
      } else if (h <= 0.7) {
        // Panel 2 (Chương 03): Camera lướt sang góc cận cảnh chất liệu bảng màu
        const p2 = (h - 0.35) / 0.35;
        targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : 0.30, isMobile ? 0 : -0.20, p2);
        targetCamY = THREE.MathUtils.lerp(0.05, 0.08, p2);
        targetCamZ = THREE.MathUtils.lerp(isMobile ? 5.0 : 4.0, isMobile ? 4.8 : 3.6, p2);
      } else {
        // Panel 3 (Chương 04): Camera lùi về góc bao quát không gian Spa tĩnh lặng
        const p3 = (h - 0.7) / 0.3;
        targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : -0.20, isMobile ? 0 : 0.10, p3);
        targetCamY = THREE.MathUtils.lerp(0.08, 0.10, p3);
        targetCamZ = THREE.MathUtils.lerp(isMobile ? 4.8 : 3.6, isMobile ? 5.2 : 4.4, p3);
      }
    }

    // Giai đoạn Chương 05 - 11: Continuous gentle depth adjustments
    if (scroll.chapter05 && scroll.chapter05 > 0) {
      targetCamY = THREE.MathUtils.lerp(targetCamY, 0.12, scroll.chapter05 * 0.5);
    }
    if (scroll.chapter07 && scroll.chapter07 > 0) {
      targetCamZ = THREE.MathUtils.lerp(targetCamZ, isMobile ? 4.8 : 3.8, scroll.chapter07 * 0.4);
    }
    if (scroll.chapter08 && scroll.chapter08 > 0) {
      targetCamZ = THREE.MathUtils.lerp(targetCamZ, isMobile ? 5.4 : 4.7, scroll.chapter08 * 0.4);
    }

    // Giai đoạn Invitation (Chương 12)
    if (scroll.invitation > 0) {
      targetCamX = 0;
      targetCamY = THREE.MathUtils.lerp(targetCamY, 0.45, scroll.invitation);
      targetCamZ = THREE.MathUtils.lerp(targetCamZ, isMobile ? 5.6 : 4.6, scroll.invitation);
    }

    // Parallax chuột nhẹ nhàng (Mouse parallax)
    const mouseX = state.pointer.x * 0.25;
    const mouseY = state.pointer.y * 0.15;

    const camLerp = Math.min(delta * 4.5, 0.25);
    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetCamX + mouseX, camLerp);
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetCamY + mouseY, camLerp);
    state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, camLerp);

    // 2. ĐIỀU KHIỂN ÁNH SÁNG THEO TỪNG GIAI ĐOẠN NỘI DUNG (Loại bỏ shadow mapping rỗng để tối ưu GPU VRAM)
    if (keyLightRef.current) {
      const targetIntensity = scroll.horizontal > 0.35 && scroll.horizontal <= 0.7 ? 2.5 : 1.8;
      keyLightRef.current.intensity = THREE.MathUtils.lerp(keyLightRef.current.intensity, targetIntensity, delta * 4);
      keyLightRef.current.position.x = 4 + Math.sin(time * 0.5) * 0.5;
    }

    if (pointLightRef.current) {
      pointLightRef.current.intensity = 1.2 + Math.sin(time * 2.0) * 0.2;
    }
  });

  return (
    <>
      {/* Studio Lighting Setup (Đã tinh giản không tính toán đổ bóng giả lập vì không có vật thể cản quang) */}
      <directionalLight
        ref={keyLightRef}
        position={[4, 5, 4]}
        intensity={1.8}
        color="#FFF9F0"
      />

      <directionalLight
        position={[-4, 2, -2]}
        intensity={0.9}
        color="#E8DFD8"
      />

      <directionalLight
        ref={rimLightRef}
        position={[0, -3, -4]}
        intensity={2.2}
        color="#C5A880"
      />

      <pointLight
        ref={pointLightRef}
        position={[0, 0, 0]}
        color="#D4AF37"
        intensity={1.2}
        distance={4.5}
      />

      <ambientLight intensity={0.4} color="#1A1816" />

      {/* 3D Champagne Floating Particle Dust Field */}
      <LuxuryParticleField />
    </>
  );
};
