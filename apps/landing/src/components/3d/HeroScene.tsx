import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import * as THREE from 'three';

export const HeroScene: React.FC = () => {
  const meshRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.35;
      meshRef.current.rotation.x += delta * 0.15;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z += delta * 0.2;
      ringRef.current.rotation.x -= delta * 0.1;
    }
  });

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[5, 8, 5]} intensity={1.8} color="#FFF5EA" />
      <pointLight position={[-4, -3, -2]} intensity={1.2} color="#C5A880" />

      <Float speed={1.8} rotationIntensity={0.6} floatIntensity={0.8}>
        {/* Central Luxury Gem / Organic Beauty Form */}
        <mesh ref={meshRef} position={[0, 0, 0]} scale={1.3}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial
            color="#D4AF37"
            metalness={0.85}
            roughness={0.25}
          />
        </mesh>

        {/* Orbiting Golden Ring */}
        <mesh ref={ringRef} position={[0, 0, 0]} scale={1.8}>
          <torusGeometry args={[1.2, 0.04, 16, 64]} />
          <meshStandardMaterial
            color="#E8DFD8"
            metalness={0.9}
            roughness={0.15}
          />
        </mesh>
      </Float>
    </>
  );
};
