'use client';

import { Sparkles } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import * as React from 'react';
import * as THREE from 'three';

interface PointerTarget {
  x: number;
  y: number;
}

interface VillageAtmosphereProps {
  pointerRef: React.MutableRefObject<PointerTarget>;
  scrollProgressRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

class WebGLErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

function SunlitCanopyParticles({
  pointerRef,
  scrollProgressRef,
  reducedMotion,
}: VillageAtmosphereProps) {
  const rigRef = React.useRef<THREE.Group>(null);
  const sunbeamGroupRef = React.useRef<THREE.Group>(null);
  const foliageGroupRef = React.useRef<THREE.Group>(null);
  const pondGlowRef = React.useRef<THREE.Mesh>(null);

  const leafShape = React.useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.28, 0.35, 0, 1.05);
    shape.quadraticCurveTo(-0.28, 0.35, 0, 0);
    return new THREE.ShapeGeometry(shape, 8);
  }, []);

  const sunRayMat = React.useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#D7A85B'),
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const leafMat = React.useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#6F8F48'),
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  React.useEffect(() => {
    return () => {
      leafShape.dispose();
      sunRayMat.dispose();
      leafMat.dispose();
    };
  }, [leafShape, sunRayMat, leafMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const scrollP = scrollProgressRef.current;
    const px = reducedMotion ? 0 : pointerRef.current.x;
    const py = reducedMotion ? 0 : pointerRef.current.y;

    if (rigRef.current) {
      const targetX = THREE.MathUtils.clamp(-px * 0.35, -0.45, 0.45);
      const targetY = THREE.MathUtils.clamp(-py * 0.2 + scrollP * 0.55, -0.45, 0.75);
      rigRef.current.position.x = THREE.MathUtils.lerp(rigRef.current.position.x, targetX, dt * 2.4);
      rigRef.current.position.y = THREE.MathUtils.lerp(rigRef.current.position.y, targetY, dt * 2.4);
      rigRef.current.rotation.y = THREE.MathUtils.lerp(rigRef.current.rotation.y, px * 0.035, dt * 2);
    }

    if (reducedMotion) return;

    if (sunbeamGroupRef.current) {
      sunbeamGroupRef.current.rotation.z = -0.34 + Math.sin(t * 0.35) * 0.025;
      sunbeamGroupRef.current.position.x = -0.4 + Math.cos(t * 0.25) * 0.14;
    }

    if (foliageGroupRef.current) {
      foliageGroupRef.current.rotation.z = Math.sin(t * 0.9) * 0.035 + px * 0.03;
    }

    if (pondGlowRef.current) {
      const mat = pondGlowRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.075 + Math.sin(t * 1.4) * 0.02;
    }
  });

  return (
    <group ref={rigRef}>
      <ambientLight intensity={0.8} color="#F5F1E7" />

      <group ref={sunbeamGroupRef} position={[-0.4, 2.2, -1.6]} rotation={[0, 0, -0.34]}>
        <mesh position={[-1.4, -0.8, 0]} material={sunRayMat}>
          <planeGeometry args={[1.6, 6.2]} />
        </mesh>
        <mesh position={[0.4, -0.4, -0.2]} material={sunRayMat}>
          <planeGeometry args={[2.1, 6.8]} />
        </mesh>
        <mesh position={[2.2, -0.9, -0.4]} material={sunRayMat}>
          <planeGeometry args={[1.35, 5.8]} />
        </mesh>
      </group>

      <group ref={foliageGroupRef}>
        <mesh
          geometry={leafShape}
          material={leafMat}
          position={[-4.8, 2.05, 1.3]}
          rotation={[0.2, 0.2, -0.85]}
          scale={[1.4, 1.4, 1]}
        />
        <mesh
          geometry={leafShape}
          material={leafMat}
          position={[4.95, 1.45, 1.2]}
          rotation={[-0.1, -0.25, 0.95]}
          scale={[1.5, 1.5, 1]}
        />
        <mesh
          geometry={leafShape}
          material={leafMat}
          position={[4.6, -1.35, 1.4]}
          rotation={[0.1, 0.1, 0.55]}
          scale={[1.7, 1.65, 1]}
        />
      </group>

      <mesh ref={pondGlowRef} position={[0, -1.75, -0.6]} rotation={[-Math.PI / 2.2, 0, 0]}>
        <circleGeometry args={[2.2, 32]} />
        <meshBasicMaterial
          color="#D7A85B"
          transparent
          opacity={0.075}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <Sparkles
        count={reducedMotion ? 16 : 42}
        scale={[11, 5.5, 3]}
        size={reducedMotion ? 1.5 : 2.3}
        speed={reducedMotion ? 0 : 0.28}
        opacity={0.62}
        color="#D7A85B"
      />
      <Sparkles
        count={reducedMotion ? 10 : 24}
        scale={[10, 4.5, 2.5]}
        size={1.4}
        speed={reducedMotion ? 0 : 0.18}
        opacity={0.45}
        color="#F5F1E7"
      />
    </group>
  );
}

export default function VillageSceneCanvas({
  pointerRef,
  scrollProgressRef,
}: {
  pointerRef: React.MutableRefObject<PointerTarget>;
  scrollProgressRef: React.MutableRefObject<number>;
}) {
  const reducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  return (
    <WebGLErrorBoundary>
      <div
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
        aria-hidden="true"
      >
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 6.2], fov: 42, near: 0.1, far: 40 }}
          gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
          frameloop={reducedMotion ? 'demand' : 'always'}
          style={{ width: '100%', height: '100%', background: 'transparent' }}
        >
          <SunlitCanopyParticles
            pointerRef={pointerRef}
            scrollProgressRef={scrollProgressRef}
            reducedMotion={reducedMotion}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
