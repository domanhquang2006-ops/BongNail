import React, { useRef, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ScrollProgressState } from '../../hooks/useSmoothScroll';
import { useReducedMotion } from '../../hooks/useReducedMotion';

interface LuxuryBottleProps {
  scrollStateRef: React.MutableRefObject<ScrollProgressState>;
  isMobile?: boolean;
}

export const LuxuryBottle: React.FC<LuxuryBottleProps> = ({ scrollStateRef, isMobile = false }) => {
  const { viewport } = useThree();
  const isExtraSmall = viewport.width < 3.4;
  const isLaptop = viewport.width >= 4.0 && viewport.width < 5.4;
  const stageGroupRef = useRef<THREE.Group>(null);
  const floatingGroupRef = useRef<THREE.Group>(null);
  const rotationGroupRef = useRef<THREE.Group>(null);
  const bottleMeshRef = useRef<THREE.Mesh>(null);
  const innerLiquidRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const prefersReducedMotion = useReducedMotion();

  // Momentum & angular velocity refs for organic physics (Layer 1)
  const continuousSpinY = useRef(0);
  const ring1Angle = useRef(0);
  const ring2Angle = useRef(0);
  const scrollBiasY = useRef(0);

  // Particles điểm sáng vàng lơ lửng quanh chai
  const particleCount = 40;
  const particles = useMemo(() => {
    const pos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const radius = 1.0 + Math.random() * 1.5;
      pos[i * 3] = Math.cos(theta) * radius;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 2.5;
      pos[i * 3 + 2] = Math.sin(theta) * radius;
    }
    return pos;
  }, []);

  useFrame((state, delta) => {
    if (!stageGroupRef.current || !floatingGroupRef.current || !rotationGroupRef.current) return;
    const scroll = scrollStateRef.current;
    const time = state.clock.getElapsedTime();

    // =========================================================================
    // LAYER 3 & LAYER 2: CHAPTER STAGE POSITIONING & SCROLL TRAJECTORY
    // (Bố cục, quy mô, và vị trí sân khấu theo từng chương mà không can thiệp vào floating)
    // =========================================================================
    // Desktop: Đặt chai tại khoảng thoáng tự nhiên giữa cột chữ và khung ảnh (targetX = 0.28, targetY = -0.58), scale = 0.48
    // Laptop (1024px): Đặt targetX = 0.25, targetY = -0.62, scale = 0.44
    // Mobile chuẩn (375-390px): targetX = 0.82, targetY = -0.22, scale = 0.26 (đặt tại cột phải thoáng đãng, không chạm vào CTA buttons)
    // Extra-Small Mobile (320px): targetX = 0.86, targetY = -0.22, scale = 0.23
    let targetX = isMobile ? (isExtraSmall ? 0.86 : 0.82) : (isLaptop ? 0.25 : 0.28);
    let targetY = isMobile ? -0.22 : (isLaptop ? -0.62 : -0.58);
    let targetZ = 0;
    let targetScale = isMobile ? (isExtraSmall ? 0.23 : 0.26) : (isLaptop ? 0.44 : 0.48);

    // Góc nghiêng bổ trợ từ cuộn trang (Scroll orientation bias)
    let targetRotX = prefersReducedMotion ? 0 : 0.08;
    let targetRotZ = prefersReducedMotion ? 0 : -0.05;
    let targetScrollBiasY = 0;

    // A. Giai đoạn Hero đang cuộn xuống: chai lướt sang phải với scale thanh lịch
    if (scroll.hero > 0 && scroll.horizontal === 0) {
      targetX = THREE.MathUtils.lerp(targetX, isMobile ? 0.82 : 0.95, scroll.hero);
      targetY = THREE.MathUtils.lerp(targetY, isMobile ? -0.28 : -0.42, scroll.hero);
      targetScale = THREE.MathUtils.lerp(targetScale, isMobile ? 0.24 : 0.42, scroll.hero);
      targetScrollBiasY = scroll.hero * 0.6;
      targetRotX += scroll.hero * 0.12;
    }

    // B. Giai đoạn Horizontal Pinned Storytelling (Panel 1 -> Panel 2 -> Panel 3)
    if (scroll.horizontal > 0) {
      const h = scroll.horizontal;

      if (h <= 0.35) {
        // Panel 1 (Chapter 02 - Điêu Khắc Móng): Chai lướt sang phải, nghiêng nhẹ khoe nắp vàng
        const p1 = h / 0.35;
        targetX = THREE.MathUtils.lerp(isMobile ? 0.82 : 0.95, isMobile ? 0.80 : 1.15, p1);
        targetY = THREE.MathUtils.lerp(isMobile ? -0.28 : -0.42, isMobile ? -0.28 : -0.38, p1);
        targetRotZ = -0.12 * (1 - p1) - 0.16 * p1;
        targetScrollBiasY = 0.6 + p1 * 0.8;
        targetScale = isMobile ? 0.22 : 0.42;
      } else if (h <= 0.7) {
        // Panel 2 (Chapter 03 - Hòa Sắc Tinh Giản): Chai lướt sang TRÁI màn hình mượt mà
        const p2 = (h - 0.35) / 0.35;
        targetX = THREE.MathUtils.lerp(isMobile ? 0.62 : 1.15, isMobile ? -0.60 : -1.05, p2);
        targetY = THREE.MathUtils.lerp(isMobile ? -0.42 : -0.38, isMobile ? -0.42 : -0.32, p2);
        targetZ = THREE.MathUtils.lerp(0, 0.2, p2);
        targetRotX = 0.08 - p2 * 0.04;
        targetScrollBiasY = 1.4 + p2 * 1.0;
        targetScale = isMobile ? 0.24 : 0.44;
      } else {
        // Panel 3 (Chapter 04 - Thảo Mộc Dưỡng Sinh): Chai rút lui êm ái vào chiều sâu ngay khi tiến vào Panel 3
        const p3 = Math.min(1, Math.max(0, (h - 0.7) / 0.15));
        targetX = THREE.MathUtils.lerp(isMobile ? -0.60 : -1.05, 0, p3);
        targetY = THREE.MathUtils.lerp(isMobile ? -0.42 : -0.32, -0.65, p3);
        targetZ = THREE.MathUtils.lerp(0.2, -5.5, p3);
        targetScrollBiasY = 2.4 + p3 * 1.2;
        targetScale = THREE.MathUtils.lerp(isMobile ? 0.24 : 0.40, 0.001, p3);
      }
    }

    // C. Giai đoạn các chương Vertical tiếp nối:
    const active = scroll.activeChapterId;
    if (active === 'chapter-01') {
      // Đồng bộ hoàn hảo tại Hero và Mirror Hero
      targetX = isMobile ? (isExtraSmall ? 0.86 : 0.82) : (isLaptop ? 0.25 : 0.28);
      targetY = isMobile ? -0.22 : (isLaptop ? -0.62 : -0.58);
      targetZ = 0;
      targetScale = isMobile ? (isExtraSmall ? 0.23 : 0.26) : (isLaptop ? 0.44 : 0.48);
      targetScrollBiasY = 0;
    } else if (['chapter-04', 'chapter-05', 'chapter-06', 'chapter-07', 'chapter-08', 'chapter-09', 'chapter-10', 'chapter-11'].includes(active)) {
      targetZ = -5.5;
      targetScale = 0.001;
      targetX = 0;
      targetY = -0.65;
      targetScrollBiasY = 0;
    } else if (active === 'chapter-12' || (scroll.invitation > 0.05 && scroll.total >= 0.88)) {
      const invProg = Math.max(scroll.invitation, active === 'chapter-12' ? 0.85 : 0);
      targetX = 0;
      targetY = isMobile ? -0.68 : -0.64;
      targetZ = THREE.MathUtils.lerp(-4.0, -0.5, invProg);
      targetScale = THREE.MathUtils.lerp(0.05, isMobile ? 0.26 : 0.36, invProg);
      targetRotX = 0.05;
      targetRotZ = 0;
      targetScrollBiasY = 0;
    }

    // Áp dụng nội suy mượt cho Stage Group (Layer 2 & 3)
    const stageLerp = Math.min(delta * 4.5, 0.22);
    stageGroupRef.current.position.x = THREE.MathUtils.lerp(stageGroupRef.current.position.x, targetX, stageLerp);
    stageGroupRef.current.position.y = THREE.MathUtils.lerp(stageGroupRef.current.position.y, targetY, stageLerp);
    stageGroupRef.current.position.z = THREE.MathUtils.lerp(stageGroupRef.current.position.z, targetZ, stageLerp);
    stageGroupRef.current.scale.setScalar(THREE.MathUtils.lerp(stageGroupRef.current.scale.x, targetScale, stageLerp));

    // =========================================================================
    // LAYER 1A: BASE ORGANIC FLOATING & BUOYANCY (LƠ LỬNG & DAO ĐỘNG TỰ NHIÊN)
    // (Độc lập 100% với scroll, tạo nhịp thở sống động như nổi trong tinh chất)
    // =========================================================================
    if (!prefersReducedMotion) {
      // Dao động điều hòa phức hợp 2 sóng sin tạo cảm giác bồng bềnh hữu cơ
      const floatY = Math.sin(time * 1.5) * 0.045 + Math.sin(time * 0.75) * 0.02;
      const wobbleX = Math.cos(time * 0.85) * 0.02;
      const wobbleZ = Math.sin(time * 1.1) * 0.025;

      floatingGroupRef.current.position.y = floatY;
      floatingGroupRef.current.rotation.x = wobbleX;
      floatingGroupRef.current.rotation.z = wobbleZ;
    } else {
      floatingGroupRef.current.position.y = 0;
      floatingGroupRef.current.rotation.x = 0;
      floatingGroupRef.current.rotation.z = 0;
    }

    // =========================================================================
    // LAYER 1B & LAYER 2B: CONTINUOUS ROTATION & SCROLL BIAS (XOAY CHẬM & NỘI SUY GÓC)
    // =========================================================================
    if (!prefersReducedMotion) {
      // Vận tốc góc tự nhiên không ngừng nghỉ, bảo toàn quán tính tuyệt đối qua seam
      continuousSpinY.current += delta * 0.22;
    }
    // Góc xoay hướng theo cuộn trang được lọc mượt (Low-pass filter)
    scrollBiasY.current = THREE.MathUtils.lerp(scrollBiasY.current, targetScrollBiasY, Math.min(delta * 3.5, 0.16));

    rotationGroupRef.current.rotation.y = continuousSpinY.current + scrollBiasY.current;
    rotationGroupRef.current.rotation.x = THREE.MathUtils.lerp(rotationGroupRef.current.rotation.x, targetRotX, Math.min(delta * 4.0, 0.2));
    rotationGroupRef.current.rotation.z = THREE.MathUtils.lerp(rotationGroupRef.current.rotation.z, targetRotZ, Math.min(delta * 4.0, 0.2));

    // =========================================================================
    // TINH CHẤT HỔ PHÁCH & VÒNG QUỸ ĐẠO KIM LOẠI (ORBIT MOMENTUM)
    // =========================================================================
    if (innerLiquidRef.current && innerLiquidRef.current.material) {
      const mat = innerLiquidRef.current.material as THREE.MeshPhysicalMaterial;
      const isLuminous = scroll.activeChapterId === 'chapter-03';
      const targetEmissive = isLuminous ? 0.55 : 0.2;
      mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, targetEmissive, delta * 3);
    }

    if (!prefersReducedMotion) {
      ring1Angle.current += delta * 0.36;
      ring2Angle.current -= delta * 0.26;

      if (ring1Ref.current) {
        ring1Ref.current.rotation.z = ring1Angle.current;
        ring1Ref.current.rotation.x = Math.PI * 0.32 + Math.sin(time * 0.8) * 0.12;
      }
      if (ring2Ref.current) {
        ring2Ref.current.rotation.z = ring2Angle.current;
        ring2Ref.current.rotation.y = Math.PI * 0.26 + Math.cos(time * 0.7) * 0.10;
      }
    }
  });

  return (
    <group ref={stageGroupRef} position={[isMobile ? (isExtraSmall ? 0.86 : 0.82) : (isLaptop ? 0.25 : 0.28), isMobile ? -0.22 : (isLaptop ? -0.62 : -0.58), 0]}>
      <group ref={floatingGroupRef}>
        <group ref={rotationGroupRef}>
      {/* 1. THÂN CHAI THỦY TINH TRONG SUỐT (Luxury Glass Physical Material) */}
      <mesh ref={bottleMeshRef} position={[0, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.68, 1.45, 64]} />
        <meshPhysicalMaterial
          color="#FAF7F2"
          transmission={0.93}
          opacity={1}
          transparent={true}
          roughness={0.06}
          ior={1.52}
          thickness={1.6}
          reflectivity={0.95}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
        />
      </mesh>

      {/* Đáy chai thủy tinh dày dặn (Heavy base) */}
      <mesh position={[0, -0.68, 0]}>
        <cylinderGeometry args={[0.67, 0.69, 0.15, 64]} />
        <meshPhysicalMaterial
          color="#FAF7F2"
          transmission={0.9}
          roughness={0.08}
          ior={1.54}
          thickness={2.2}
          transparent={true}
        />
      </mesh>

      {/* 2. TINH CHẤT HỮU CƠ BÊN TRONG (Warm Amber Gold Essence Liquid) */}
      <mesh ref={innerLiquidRef} position={[0, -0.06, 0]}>
        <cylinderGeometry args={[0.54, 0.58, 1.18, 48]} />
        <meshPhysicalMaterial
          color="#C5A880"
          emissive="#7D5C28"
          emissiveIntensity={0.2}
          roughness={0.12}
          metalness={0.1}
          transmission={0.65}
          thickness={0.8}
          transparent={true}
        />
      </mesh>

      {/* 3. VÀNH CỔ CHAI MẠ VÀNG KIM (Gold Neck Collar Band) */}
      <mesh position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.34, 0.38, 0.18, 48]} />
        <meshStandardMaterial
          color="#D4AF37"
          metalness={0.95}
          roughness={0.18}
        />
      </mesh>

      {/* Vòng nẹp trang trí vàng champagne */}
      <mesh position={[0, 0.88, 0]}>
        <torusGeometry args={[0.36, 0.025, 16, 64]} />
        <meshStandardMaterial
          color="#E8D8C3"
          metalness={0.9}
          roughness={0.12}
        />
      </mesh>

      {/* 4. NẮP CỌ CAO CẤP BẰNG VÀNG KIM & OBSIDIAN (Luxury Brush Cap) */}
      <mesh position={[0, 1.48, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.34, 1.05, 48]} />
        <meshStandardMaterial
          color="#D4AF37"
          metalness={0.92}
          roughness={0.22}
        />
      </mesh>

      {/* Đỉnh nắp chạm khắc tinh xảo */}
      <mesh position={[0, 2.02, 0]}>
        <sphereGeometry args={[0.3, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <meshStandardMaterial
          color="#E8DFD8"
          metalness={0.95}
          roughness={0.15}
        />
      </mesh>

      {/* 5. VÒNG QUỸ ĐẠO NGHỆ THUẬT (Orbiting Rings of Precision) */}
      <mesh ref={ring1Ref} position={[0, 0.15, 0]}>
        <torusGeometry args={[0.82, 0.008, 16, 96]} />
        <meshStandardMaterial
          color="#C5A880"
          metalness={0.9}
          roughness={0.2}
          emissive="#C5A880"
          emissiveIntensity={0.25}
        />
      </mesh>

      <mesh ref={ring2Ref} position={[0, 0.1, 0]}>
        <torusGeometry args={[0.98, 0.006, 16, 96]} />
        <meshStandardMaterial
          color="#E8DFD8"
          metalness={0.85}
          roughness={0.25}
          emissive="#8A6D3B"
          emissiveIntensity={0.2}
        />
      </mesh>

      {/* 6. HẠT ÁNH SÁNG LƠ LỬNG (Shimmering Beauty Particles) */}
      <points>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[particles, 3]}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.035}
          color="#D4AF37"
          transparent={true}
          opacity={0.65}
          blending={THREE.AdditiveBlending}
        />
      </points>
        </group>
      </group>
    </group>
  );
};
