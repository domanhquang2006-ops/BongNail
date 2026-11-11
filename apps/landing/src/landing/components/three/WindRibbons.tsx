import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ScrollProgressState } from '../../../hooks/useSmoothScroll';

/* ------------------------------------------------------------------------------------------------
 * Dải lụa gió: mặt phẳng dài chia 200 đoạn, vertex shader uốn sóng theo thời gian;
 * "gió" = tốc độ cuộn đã làm mượt → cuộn nhanh thì lụa gợn mạnh, dừng cuộn thì dịu lại.
 * Màu hồng #ff98a2, mờ dần ở 2 mép và 2 đầu, hòa màu kiểu cộng sáng → nằm nhẹ phía sau chữ.
 * ---------------------------------------------------------------------------------------------- */

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWind;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 p = position;
    float wave = sin(p.x * 0.9 + uTime * 0.6 + uSeed) * 0.35
               + sin(p.x * 2.3 - uTime * 0.4 + uSeed * 2.0) * 0.12;
    p.y += wave * (1.0 + uWind * 2.5);
    p.z += cos(p.x * 1.4 + uTime * 0.5 + uSeed) * 0.25;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float edge = smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
    float ends = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
    gl_FragColor = vec4(1.0, 0.596, 0.635, edge * ends * uOpacity);
  }
`;

interface RibbonSpec {
  position: [number, number, number];
  rotationZ: number;
  height: number;
  opacity: number;
  seed: number;
}

/** 3 dải nghiêng nhẹ ở nửa dưới màn hình, đậm → nhạt dần theo chiều sâu. */
const RIBBONS: RibbonSpec[] = [
  { position: [0, -1.25, -0.5], rotationZ: -0.12, height: 0.55, opacity: 0.18, seed: 0 },
  { position: [0.6, -1.65, -1.5], rotationZ: -0.06, height: 0.75, opacity: 0.12, seed: 2.1 },
  { position: [-0.4, -0.85, -2.5], rotationZ: -0.18, height: 0.9, opacity: 0.08, seed: 4.3 }
];

interface WindRibbonsProps {
  stateRef: RefObject<ScrollProgressState>;
}

export function WindRibbons({ stateRef }: WindRibbonsProps) {
  const wind = useRef(0);
  const fade = useRef(1);
  const lastY = useRef<number | null>(null);

  const materials = useMemo(
    () =>
      RIBBONS.map(
        (ribbon) =>
          new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: {
              uTime: { value: 0 },
              uWind: { value: 0 },
              uSeed: { value: ribbon.seed },
              uOpacity: { value: ribbon.opacity }
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide
          })
      ),
    []
  );

  // Material tạo tay bằng useMemo → tự giải phóng khi gỡ component
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);

  useFrame((state, delta) => {
    // Tốc độ cuộn (px/giây) giữa 2 frame → chuẩn hóa 0..1 → làm mượt để gió "thổi" rồi lặng dần
    const y = window.scrollY;
    const velocity = lastY.current === null ? 0 : Math.abs(y - lastY.current) / Math.max(delta, 1e-3);
    lastY.current = y;
    wind.current = THREE.MathUtils.lerp(wind.current, Math.min(velocity / 3000, 1), 0.08);

    // Ẩn dần khi ở vùng nền sáng (highlights), hiện lại ở các vùng tối
    const target = stateRef.current.activeChapterId === 'chapter-05' ? 0 : 1;
    fade.current = THREE.MathUtils.lerp(fade.current, target, Math.min(delta * 3, 0.15));

    const time = state.clock.getElapsedTime();
    materials.forEach((material, i) => {
      material.uniforms.uTime.value = time;
      material.uniforms.uWind.value = wind.current;
      material.uniforms.uOpacity.value = RIBBONS[i].opacity * fade.current;
    });
  });

  return (
    <group>
      {RIBBONS.map((ribbon, i) => (
        <mesh key={ribbon.seed} position={ribbon.position} rotation={[0, 0, ribbon.rotationZ]} material={materials[i]}>
          <planeGeometry args={[16, ribbon.height, 200, 8]} />
        </mesh>
      ))}
    </group>
  );
}
