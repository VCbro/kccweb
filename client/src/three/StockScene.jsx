import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { useState, useMemo } from 'react';

const PALETTE = ['#d9480f', '#1971c2', '#2f9e44', '#f08c00', '#7048e8', '#0c8599', '#c2255c', '#5c940d', '#868e96'];

/** Each location = a tower; stacked slabs = categories; height ∝ quantity (sqrt-scaled so small sites stay visible). */
function Tower({ loc, x, z, maxQty, colorOf, onOpen }) {
  const [hover, setHover] = useState(false);
  const scale = (q) => (maxQty > 0 ? Math.sqrt(q / maxQty) * 5 : 0);
  const totalH = Math.max(scale(loc.total_qty), 0.08);
  let y = 0;
  const slabs = (loc.by_category || []).map((c) => {
    const h = (c.qty / (loc.total_qty || 1)) * totalH;
    const s = { cat: c.category, qty: c.qty, y: y + h / 2, h };
    y += h;
    return s;
  });
  const w = loc.type === 'godown' ? 1.5 : 1.1;
  return (
    <group position={[x, 0, z]}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
      onClick={(e) => { e.stopPropagation(); onOpen(loc.id); }}>
      <mesh position={[0, 0.02, 0]} receiveShadow>
        <boxGeometry args={[w + 0.3, 0.04, w + 0.3]} />
        <meshStandardMaterial color={loc.type === 'godown' ? '#495057' : '#adb5bd'} />
      </mesh>
      {slabs.length === 0 && (
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[w, 0.08, w]} />
          <meshStandardMaterial color="#dee2e6" />
        </mesh>
      )}
      {slabs.map((s) => (
        <mesh key={s.cat} position={[0, s.y + 0.04, 0]} castShadow>
          <boxGeometry args={[w, Math.max(s.h - 0.02, 0.02), w]} />
          <meshStandardMaterial color={colorOf(s.cat)} emissive={hover ? '#ffffff' : '#000000'} emissiveIntensity={hover ? 0.12 : 0} roughness={0.6} />
        </mesh>
      ))}
      <Html position={[0, totalH + 0.5, 0]} center distanceFactor={9} zIndexRange={[10, 0]}>
        <div className={`tower-label ${hover ? 'hover' : ''}`}>
          <b>{loc.type === 'godown' ? '🏬' : '🏗️'} {loc.name}</b>
          <span>{Math.round(loc.total_qty).toLocaleString('en-IN')} · {loc.item_count} items</span>
        </div>
      </Html>
    </group>
  );
}

export default function StockScene({ locations, onOpen }) {
  const cats = useMemo(() => {
    const s = new Map();
    for (const l of locations) for (const c of l.by_category || []) s.set(c.category, (s.get(c.category) || 0) + c.qty);
    return [...s.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [locations]);
  const colorOf = (c) => PALETTE[Math.min(cats.indexOf(c), PALETTE.length - 1)] || PALETTE.at(-1);
  const maxQty = Math.max(1, ...locations.map((l) => l.total_qty));
  const godowns = locations.filter((l) => l.type === 'godown');
  const sites = locations.filter((l) => l.type === 'site');
  const gap = 2.8;
  const place = (list, z) => list.map((l, i) => ({ loc: l, x: (i - (list.length - 1) / 2) * gap, z }));
  const placed = [...place(godowns, -2), ...place(sites, 2.2)];
  const span = Math.max(godowns.length, sites.length) * gap;

  return (
    <div className="scene-wrap">
      <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, 7, Math.max(10, span * 0.9)], fov: 42 }}>
        <color attach="background" args={['#f1ede7']} />
        <hemisphereLight args={['#ffffff', '#d6cfc4', 0.9]} />
        <directionalLight position={[5, 10, 6]} intensity={1.3} castShadow shadow-mapSize={[1024, 1024]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color="#e9e3da" />
        </mesh>
        <gridHelper args={[80, 80, '#d6cdbf', '#e0d8cc']} position={[0, 0.001, 0]} />
        {placed.map((p) => <Tower key={p.loc.id} {...p} maxQty={maxQty} colorOf={colorOf} onOpen={onOpen} />)}
        <OrbitControls makeDefault enablePan={false} minDistance={4} maxDistance={40} maxPolarAngle={Math.PI / 2.15} target={[0, 1, 0]} />
      </Canvas>
      <div className="scene-legend">
        {cats.slice(0, PALETTE.length).map((c) => (
          <span key={c}><i style={{ background: colorOf(c) }} />{c}</span>
        ))}
      </div>
    </div>
  );
}
