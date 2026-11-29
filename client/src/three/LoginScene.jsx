import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, useMemo } from 'react';
import * as THREE from 'three';

// A building rising floor by floor, with a tower crane swinging a load. Pure geometry: no textures/fonts to download.
const FLOORS = 9;

function Building() {
  const group = useRef();
  const floors = useRef([]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const cycle = (t % 18) / 18; // build up over 18 s, then repeat
    floors.current.forEach((m, i) => {
      if (!m) return;
      const start = i / FLOORS * 0.85;
      const k = THREE.MathUtils.clamp((cycle - start) / 0.08, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      m.scale.y = Math.max(e, 0.001);
      m.visible = k > 0;
    });
    group.current.rotation.y = Math.sin(t * 0.15) * 0.25 - 0.4;
  });
  return (
    <group ref={group}>
      {Array.from({ length: FLOORS }).map((_, i) => (
        <group key={i} position={[0, i * 0.62, 0]} ref={(el) => (floors.current[i] = el)}>
          <mesh position={[0, 0.31, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.6, 0.08, 2]} />
            <meshStandardMaterial color="#c9c3ba" roughness={0.9} />
          </mesh>
          {[[-1.2, -0.9], [1.2, -0.9], [-1.2, 0.9], [1.2, 0.9], [0, -0.9], [0, 0.9]].map(([x, z], j) => (
            <mesh key={j} position={[x, 0, z]} castShadow>
              <boxGeometry args={[0.14, 0.62, 0.14]} />
              <meshStandardMaterial color="#8e8a84" roughness={0.8} />
            </mesh>
          ))}
          {i % 2 === 0 && (
            <mesh position={[0, 0, 1.01]}>
              <boxGeometry args={[2.3, 0.4, 0.02]} />
              <meshStandardMaterial color="#5b8bd1" transparent opacity={0.45} metalness={0.4} roughness={0.2} />
            </mesh>
          )}
        </group>
      ))}
      {/* scaffolding */}
      {Array.from({ length: 5 }).map((_, i) => (
        <mesh key={'s' + i} position={[-1.55, i * 1.1 + 0.5, 0]}>
          <boxGeometry args={[0.04, 1.1, 2.2]} />
          <meshStandardMaterial color="#e8590c" wireframe />
        </mesh>
      ))}
    </group>
  );
}

function Crane() {
  const jib = useRef();
  const hook = useRef();
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    jib.current.rotation.y = Math.sin(t * 0.35) * 1.1;
    hook.current.position.y = -1.2 - (Math.sin(t * 0.7) + 1) * 0.9;
  });
  const mast = useMemo(() => Array.from({ length: 14 }), []);
  return (
    <group position={[3.4, 0, -1.6]}>
      {mast.map((_, i) => (
        <mesh key={i} position={[0, i * 0.5 + 0.25, 0]}>
          <boxGeometry args={[0.32, 0.5, 0.32]} />
          <meshStandardMaterial color="#f59f00" wireframe />
        </mesh>
      ))}
      <group ref={jib} position={[0, 7.1, 0]}>
        <mesh position={[-2.2, 0, 0]}>
          <boxGeometry args={[6.2, 0.22, 0.22]} />
          <meshStandardMaterial color="#f59f00" />
        </mesh>
        <mesh position={[1.4, -0.15, 0]}>
          <boxGeometry args={[0.6, 0.5, 0.5]} />
          <meshStandardMaterial color="#495057" />
        </mesh>
        <mesh position={[0, 0.5, 0]}>
          <boxGeometry args={[0.5, 0.6, 0.5]} />
          <meshStandardMaterial color="#ffd43b" />
        </mesh>
        <group ref={hook} position={[-3.8, -1.2, 0]}>
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[0.015, 0.015, 2.4]} />
            <meshStandardMaterial color="#343a40" />
          </mesh>
          <mesh castShadow>
            <boxGeometry args={[0.9, 0.18, 0.5]} />
            <meshStandardMaterial color="#a0522d" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function Ground() {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.32, 0]} receiveShadow>
        <circleGeometry args={[14, 48]} />
        <meshStandardMaterial color="#d8cbb8" roughness={1} />
      </mesh>
      <gridHelper args={[28, 28, '#b8a68e', '#c9b89f']} position={[0, -0.3, 0]} />
      {/* material stacks */}
      {[[-3, 1.8, '#868e96'], [-3.6, 2.6, '#c92a2a'], [2.2, 2.6, '#495057']].map(([x, z, c], i) => (
        <mesh key={i} position={[x, -0.1, z]} castShadow>
          <boxGeometry args={[0.8, 0.4, 0.6]} />
          <meshStandardMaterial color={c} />
        </mesh>
      ))}
    </>
  );
}

function Rig() {
  useFrame(({ camera, clock }) => {
    const t = clock.getElapsedTime() * 0.08;
    camera.position.x = Math.sin(t) * 11;
    camera.position.z = Math.cos(t) * 11;
    camera.position.y = 5.5;
    camera.lookAt(0.6, 2.6, 0);
  });
  return null;
}

export default function LoginScene() {
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 45, position: [9, 5, 9] }} gl={{ antialias: true }}>
      <color attach="background" args={['#1f2433']} />
      <fog attach="fog" args={['#1f2433', 12, 30]} />
      <hemisphereLight args={['#ffe8cc', '#3b2f2f', 0.7]} />
      <directionalLight position={[6, 12, 4]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} color="#ffd8a8" />
      <Building />
      <Crane />
      <Ground />
      <Rig />
    </Canvas>
  );
}
