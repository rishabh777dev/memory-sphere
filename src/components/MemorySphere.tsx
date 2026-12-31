/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useMemo, useEffect, Suspense, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTexture, Html } from '@react-three/drei';
import { Memory } from '../types';
import { cacheService } from '../services/cache';
import type { Results } from '@mediapipe/hands';

interface MemorySphereProps {
  memories: Memory[];
  resultsRef: React.RefObject<Results | null>;
  sensitivity: number;
  onGestureMode?: (mode: 'idle' | 'rotate' | 'zoom') => void;
  invertControls?: boolean;
}

const RADIUS_EXPANDED = 18;
const RADIUS_CONTRACTED = 4.5;
const SCALE_CONTRACTED = 0.22;
const SCALE_EXPANDED = 1.0;
const CAM_Z_CONTRACTED = 18;
const CAM_Z_EXPANDED = 0.1;
const CAM_Z_SUPER = 15.5;
const FOV_NORMAL = 75;
const FOV_SUPER = 18;
const AUTO_ROTATE_SPEED = 0.0007;
const HAND_VEL_DAMPEN = 0.88;
const HAND_DEAD_ZONE = 0.004;
const HAND_VEL_GAIN = 10;
const ZOOM_VEL_GAIN = 7;
const ZOOM_DEAD_ZONE = 0.007;
const PINCH_RATIO_THRESHOLD = 0.35;
const MAX_PLANE_DIM = 3.2;

const _tempVec = new THREE.Vector3();
const _screenPos = new THREE.Vector3();
const _lerpScale = new THREE.Vector3();
const _targetPos = new THREE.Vector3();

function dampFactor(alphaPer60FpsFrame: number, frameScale: number): number {
  return 1 - Math.pow(1 - alphaPer60FpsFrame, frameScale);
}

/** R3F-safe boundary so one broken/CORS image skips that tile without crashing the Canvas */
class ItemErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn('Skipping failed sphere texture:', error.message);
  }

  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

interface MemoryItemProps {
  memory: Memory;
  index: number;
  meshRefs: React.MutableRefObject<(THREE.Mesh | null)[]>;
  onHover: (id: string | null) => void;
  hoveredId: string | null;
}

function MemoryTextureMesh({ resolvedUrl, memory, index, meshRefs, onHover, hoveredId }: MemoryItemProps & { resolvedUrl: string }) {
  const texture = useTexture(resolvedUrl) as THREE.Texture;
  const isHovered = hoveredId === memory.id;

  const [planeW, planeH] = useMemo(() => {
    const img = texture.image as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number } | undefined;
    const width = img?.naturalWidth || img?.width || 1;
    const height = img?.naturalHeight || img?.height || 1;
    const ratio = Math.min(Math.max(width / height, 0.5), 2);
    return ratio >= 1 ? [MAX_PLANE_DIM, MAX_PLANE_DIM / ratio] : [MAX_PLANE_DIM * ratio, MAX_PLANE_DIM];
  }, [texture]);

  return (
    <mesh
      ref={(el) => {
        meshRefs.current[index] = el;
      }}
      onPointerOver={() => onHover(memory.id)}
      onPointerOut={() => onHover(null)}
    >
      <planeGeometry args={[planeW, planeH]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.DoubleSide}
        toneMapped={false}
      />
      {isHovered && memory.title && (
        <Html distanceFactor={10} position={[0, -(planeH / 2 + 0.5), 0]} center>
          <div className="bg-black/80 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 text-white pointer-events-none whitespace-nowrap">
            <p className="text-xs font-black uppercase tracking-[0.2em]">{memory.title}</p>
          </div>
        </Html>
      )}
    </mesh>
  );
}

function MemoryItem(props: MemoryItemProps) {
  const { memory } = props;
  const isDirectLocal = memory.url.startsWith('blob:') || memory.url.startsWith('data:');
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => (isDirectLocal ? memory.url : null));

  useEffect(() => {
    if (isDirectLocal) {
      setResolvedUrl(memory.url);
      return;
    }

    let cancelled = false;
    let acquired = false;
    setResolvedUrl(null);

    cacheService.cacheImage(memory.url).then((url) => {
      if (cancelled) {
        cacheService.releaseImage(memory.url);
        return;
      }
      acquired = true;
      setResolvedUrl(url);
    });

    return () => {
      cancelled = true;
      if (acquired) {
        cacheService.releaseImage(memory.url);
      }
    };
  }, [memory.url, isDirectLocal]);

  if (!resolvedUrl) return null;

  return (
    <ItemErrorBoundary>
      <MemoryTextureMesh {...props} resolvedUrl={resolvedUrl} />
    </ItemErrorBoundary>
  );
}

function buildSpherePoints(count: number, radius: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const phi = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = phi * i;
    points.push(
      new THREE.Vector3(Math.cos(theta) * r * radius, y * radius, Math.sin(theta) * r * radius)
    );
  }
  return points;
}

export function MemorySphere({ memories, resultsRef, sensitivity, onGestureMode, invertControls = false }: MemorySphereProps) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const { camera, size } = useThree();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const smoothRotation = useRef({ x: 0, y: 0 });
  const zoomT = useRef(1);
  const mousePos = useRef({ x: 0, y: 0 });
  const rotVel = useRef({ x: 0, y: 0 });
  const prevHandPos = useRef<{ x: number; y: number } | null>(null);
  const handActive = useRef(false);
  const autoRotBlend = useRef(1);
  const lastMouseMoveTime = useRef(0);
  const prevTwoHandDist = useRef<number | null>(null);
  const prevGestureMode = useRef<'idle' | 'rotate' | 'zoom'>('idle');

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      mousePos.current.x = (e.clientX / size.width - 0.5) * Math.PI * 2;
      mousePos.current.y = (e.clientY / size.height - 0.5) * Math.PI * 2;
      lastMouseMoveTime.current = Date.now();
    };

    const handleWheel = (e: WheelEvent) => {
      const delta = -e.deltaY * 0.0008;
      zoomT.current = THREE.MathUtils.clamp(zoomT.current + delta, 0, 2);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const dir = invertControls ? -1 : 1;
      const rotStep = 0.08 * sensitivity * 0.35;
      if (e.key === 'ArrowLeft') rotVel.current.y += rotStep * dir;
      else if (e.key === 'ArrowRight') rotVel.current.y -= rotStep * dir;
      else if (e.key === 'ArrowUp') rotVel.current.x += rotStep * dir;
      else if (e.key === 'ArrowDown') rotVel.current.x -= rotStep * dir;
      else if (e.key === '+' || e.key === '=') zoomT.current = THREE.MathUtils.clamp(zoomT.current + 0.12, 0, 2);
      else if (e.key === '-' || e.key === '_') zoomT.current = THREE.MathUtils.clamp(zoomT.current - 0.12, 0, 2);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [size.width, size.height, invertControls, sensitivity]);

  useEffect(() => {
    meshRefs.current = meshRefs.current.slice(0, memories.length);
  }, [memories.length]);

  const count = useMemo(() => Math.max(memories.length, 30), [memories.length]);
  const expandedPositions = useMemo(() => buildSpherePoints(count, RADIUS_EXPANDED), [count]);
  const contractedPositions = useMemo(() => buildSpherePoints(count, RADIUS_CONTRACTED), [count]);
  const smoothZoomT = useRef(1);
  const _inverseGroupQuat = useMemo(() => new THREE.Quaternion(), []);

  const dotPositions = useMemo(() => {
    const arr = new Float32Array(20 * 3);
    for (let i = 0; i < 20; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 45;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 45;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 45;
    }
    return arr;
  }, []);

  useFrame((_state, delta) => {
    if (!groupRef.current) return;

    const dt = Math.min(delta, 0.05);
    const frameScale = dt * 60;

    _inverseGroupQuat.copy(groupRef.current.quaternion).invert();

    const landmarks = resultsRef.current?.multiHandLandmarks;
    const handCount = landmarks?.length ?? 0;
    const hasHands = handCount >= 1;
    const activeHands = [];

    if (landmarks && landmarks.length > 0) {
      for (let i = 0; i < landmarks.length; i++) {
        const hand = landmarks[i];
        const wrist = hand[0];
        const midMcp = hand[9];
        const thumb = hand[4];
        const index = hand[8];
        // Normalize pinch distance by hand size so distance from camera stays consistent
        const handScale = Math.hypot(midMcp.x - wrist.x, midMcp.y - wrist.y) || 1;
        const pinchDist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
        if (pinchDist / handScale < PINCH_RATIO_THRESHOLD) {
          activeHands.push(hand);
        }
      }
    }

    let nextGestureMode: 'idle' | 'rotate' | 'zoom' = 'idle';

    if (activeHands.length >= 2) {
      const h0 = activeHands[0][9];
      const h1 = activeHands[1][9];
      const dist = Math.hypot(h0.x - h1.x, h0.y - h1.y);
      if (prevTwoHandDist.current !== null) {
        const distDelta = dist - prevTwoHandDist.current;
        if (Math.abs(distDelta) > ZOOM_DEAD_ZONE) {
          zoomT.current = THREE.MathUtils.clamp(zoomT.current + distDelta * ZOOM_VEL_GAIN, 0, 2);
        }
      }
      prevTwoHandDist.current = dist;
      prevHandPos.current = null;
      handActive.current = true;
      nextGestureMode = 'zoom';
    } else if (activeHands.length === 1) {
      const hx = activeHands[0][9].x;
      const hy = activeHands[0][9].y;
      if (prevHandPos.current !== null) {
        const dx = hx - prevHandPos.current.x;
        const dy = hy - prevHandPos.current.y;
        const dir = invertControls ? -1 : 1;
        if (Math.abs(dx) > HAND_DEAD_ZONE) rotVel.current.y += dx * sensitivity * HAND_VEL_GAIN * dir;
        if (Math.abs(dy) > HAND_DEAD_ZONE) rotVel.current.x += dy * sensitivity * HAND_VEL_GAIN * dir;
      }
      prevHandPos.current = { x: hx, y: hy };
      prevTwoHandDist.current = null;
      handActive.current = true;
      nextGestureMode = 'rotate';
    } else {
      prevHandPos.current = null;
      prevTwoHandDist.current = null;
      handActive.current = false;
    }

    if (nextGestureMode !== prevGestureMode.current) {
      prevGestureMode.current = nextGestureMode;
      onGestureMode?.(nextGestureMode);
    }

    const velDamp = Math.pow(HAND_VEL_DAMPEN, frameScale);
    rotVel.current.x *= velDamp;
    rotVel.current.y *= velDamp;

    const mouseIdle = (Date.now() - lastMouseMoveTime.current) > 1500;
    const isIdle = !hasHands && mouseIdle;

    autoRotBlend.current = THREE.MathUtils.lerp(autoRotBlend.current, isIdle ? 1 : 0, dampFactor(0.03, frameScale));
    smoothZoomT.current = THREE.MathUtils.lerp(smoothZoomT.current, zoomT.current, dampFactor(0.06, frameScale));
    const t = smoothZoomT.current;
    const tBase = THREE.MathUtils.clamp(t, 0, 1);
    const tSuper = THREE.MathUtils.clamp(t - 1, 0, 1);

    if (hasHands) {
      groupRef.current.rotation.y += rotVel.current.y * 0.11 * frameScale;
      groupRef.current.rotation.x = THREE.MathUtils.clamp(
        groupRef.current.rotation.x + rotVel.current.x * 0.11 * frameScale,
        -Math.PI * 0.45,
        Math.PI * 0.45
      );
    } else if (!mouseIdle) {
      const mouseSmooth = dampFactor(0.06, frameScale);
      const rotSmooth = dampFactor(0.05, frameScale);
      smoothRotation.current.x = THREE.MathUtils.lerp(smoothRotation.current.x, mousePos.current.x, mouseSmooth);
      smoothRotation.current.y = THREE.MathUtils.lerp(smoothRotation.current.y, mousePos.current.y, mouseSmooth);
      const dir = invertControls ? -1 : 1;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, smoothRotation.current.x * sensitivity * dir, rotSmooth);
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, -smoothRotation.current.y * sensitivity * dir, rotSmooth);
    }
    groupRef.current.rotation.y += AUTO_ROTATE_SPEED * autoRotBlend.current * frameScale;

    const targetCamZ = tSuper > 0
      ? THREE.MathUtils.lerp(CAM_Z_EXPANDED, CAM_Z_SUPER, tSuper)
      : THREE.MathUtils.lerp(CAM_Z_CONTRACTED, CAM_Z_EXPANDED, tBase);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, dampFactor(0.06, frameScale));

    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pCam = camera as THREE.PerspectiveCamera;
      const targetFov = THREE.MathUtils.lerp(FOV_NORMAL, FOV_SUPER, tSuper);
      const nextFov = THREE.MathUtils.lerp(pCam.fov, targetFov, dampFactor(0.08, frameScale));
      if (Math.abs(pCam.fov - nextFov) > 0.005) {
        pCam.fov = nextFov;
        pCam.updateProjectionMatrix();
      }
    }

    const posAlpha = dampFactor(0.08, frameScale);
    const scaleAlpha = dampFactor(0.12, frameScale);
    const opacityAlpha = dampFactor(0.1, frameScale);

    meshRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const cPos = contractedPositions[i];
      const ePos = expandedPositions[i];
      if (!cPos || !ePos) return;
      _targetPos.set(
        THREE.MathUtils.lerp(cPos.x, ePos.x, tBase),
        THREE.MathUtils.lerp(cPos.y, ePos.y, tBase),
        THREE.MathUtils.lerp(cPos.z, ePos.z, tBase)
      );
      mesh.position.lerp(_targetPos, posAlpha);

      mesh.getWorldPosition(_tempVec);
      _screenPos.copy(_tempVec).project(camera);
      const distToCenter = Math.hypot(_screenPos.x, _screenPos.y);

      const expandedScale = THREE.MathUtils.lerp(1.8, 0.7, THREE.MathUtils.clamp(distToCenter * 2.5, 0, 1));
      const phase1Scale = THREE.MathUtils.lerp(SCALE_CONTRACTED, SCALE_EXPANDED * expandedScale, tBase);
      const superScale = THREE.MathUtils.lerp(phase1Scale, phase1Scale * THREE.MathUtils.lerp(2.8, 0.1, THREE.MathUtils.clamp(distToCenter * 1.2, 0, 1)), tSuper);

      _lerpScale.set(superScale, superScale, 1);
      mesh.scale.lerp(_lerpScale, scaleAlpha);

      const expandedOpacity = THREE.MathUtils.lerp(1, 0.2, THREE.MathUtils.clamp(distToCenter * 1.5, 0, 1));
      const superOpacity = THREE.MathUtils.lerp(expandedOpacity, THREE.MathUtils.lerp(1, 0.02, THREE.MathUtils.clamp(distToCenter * 1.1, 0, 1)), tSuper);
      const targetOpacity = THREE.MathUtils.lerp(0.95, superOpacity, tBase);

      const material = mesh.material as THREE.MeshBasicMaterial;
      if (material) material.opacity = THREE.MathUtils.lerp(material.opacity, targetOpacity, opacityAlpha);
      mesh.quaternion.copy(_inverseGroupQuat).multiply(camera.quaternion);
    });
  });

  return (
    <group ref={groupRef}>
      {memories.map((memory, i) => (
        <Suspense key={memory.id} fallback={null}>
          <MemoryItem
            memory={memory}
            index={i}
            meshRefs={meshRefs}
            onHover={setHoveredId}
            hoveredId={hoveredId}
          />
        </Suspense>
      ))}
      <points>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[dotPositions, 3]}
          />
        </bufferGeometry>
        <pointsMaterial color="#E79A6B" size={0.18} transparent opacity={0.25} sizeAttenuation />
      </points>
    </group>
  );
}
