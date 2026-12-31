import { useRef, useMemo, useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import * as THREE from 'three';
import { useTheme } from '../hooks/useTheme';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

interface MemoryNodeProps {
  position: [number, number, number];
  color: string;
  speed: number;
  index: number;
  reducedMotion: boolean;
}

function MemoryNode({ position, color, speed, index, reducedMotion }: MemoryNodeProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const baseY = position[1];

  useFrame((state) => {
    if (!meshRef.current || reducedMotion) return;
    const t = state.clock.getElapsedTime() * speed;
    // Oscillate around the base Y position instead of accumulating drift per frame
    meshRef.current.position.y = baseY + Math.sin(t + index) * 0.35;
    meshRef.current.rotation.x = t * 0.1;
    meshRef.current.rotation.z = t * 0.15;
  });

  return (
    <Float speed={reducedMotion ? 0 : 2} rotationIntensity={reducedMotion ? 0 : 1} floatIntensity={reducedMotion ? 0 : 1}>
      <mesh position={position} ref={meshRef}>
        <sphereGeometry args={[0.5, 24, 24]} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={0.72}
          roughness={0.2}
          metalness={0.35}
        />
      </mesh>
    </Float>
  );
}

function Scene({ theme, reducedMotion }: { theme: 'light' | 'dark'; reducedMotion: boolean }) {
  const accentColor = '#E79A6B';
  const nodeColor = theme === 'light' ? '#E3DBC7' : '#2A2A2A';

  // Keep positions stable across light/dark theme toggles
  const nodes = useMemo(() => {
    return Array.from({ length: 15 }).map((_, i) => ({
      position: [
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 8 - 5,
      ] as [number, number, number],
      isAccent: i % 2 === 0,
      speed: 0.3 + Math.random() * 0.4,
    }));
  }, []);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const alpha = 1 - Math.pow(1 - 0.03, Math.min(delta, 0.05) * 60);
    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, state.pointer.x * 1.5, alpha);
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, state.pointer.y * 1.5, alpha);
    state.camera.lookAt(0, 0, -10);
  });

  return (
    <>
      <hemisphereLight args={[theme === 'light' ? '#FFFFFF' : '#E3DBC7', theme === 'light' ? '#E3DBC7' : '#141412', theme === 'light' ? 1.1 : 0.45]} />
      <ambientLight intensity={theme === 'light' ? 0.5 : 0.25} />
      <pointLight position={[10, 10, 10]} intensity={2.2} color={accentColor} />
      <pointLight position={[-10, -10, -10]} intensity={1.4} color={nodeColor} />
      {nodes.map((node, i) => (
        <MemoryNode
          key={i}
          index={i}
          position={node.position}
          speed={node.speed}
          color={node.isAccent ? accentColor : nodeColor}
          reducedMotion={reducedMotion}
        />
      ))}
      <gridHelper args={[100, 40, accentColor, theme === 'light' ? '#E3DBC7' : '#2A2A2A']} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -15]} />
    </>
  );
}

export function SpatialBackground() {
  const { theme } = useTheme();
  const reducedMotion = usePrefersReducedMotion();

  return (
    <div className="fixed inset-0 z-0 opacity-100 pointer-events-none transition-opacity duration-1000">
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 10], fov: 45 }}>
        <Scene theme={theme} reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
}
