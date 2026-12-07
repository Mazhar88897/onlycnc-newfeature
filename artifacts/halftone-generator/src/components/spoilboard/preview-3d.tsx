import { useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Geometry, Hole, Rect } from '@/lib/spoilboard/geometry';

/** Illustrative only — not machining depths. */
export const THICK = 18, RECESS = 3, TRACK_DEPTH = 12.7, TRACK_DROP = 1;
const SEG = 28;

function useDispose<T extends { dispose: () => void }>(items: T[]) {
  useEffect(() => () => items.forEach(i => i.dispose()), [items]);
}

function rectShape(r: Rect, holes: Hole[], head: boolean) {
  const s = new THREE.Shape();
  s.moveTo(r.x, r.y); s.lineTo(r.x + r.width, r.y); s.lineTo(r.x + r.width, r.y + r.height); s.lineTo(r.x, r.y + r.height); s.closePath();
  for (const h of holes) {
    const p = new THREE.Path();
    p.absarc(h.x, h.y, head ? Math.max(h.radius, h.headRadius) : h.radius, 0, Math.PI * 2, true);
    s.holes.push(p);
  }
  return s;
}

function Strip({ r, holes, mat }: { r: Rect; holes: Hole[]; mat: THREE.Material }) {
  const geos = useMemo(() => [
    new THREE.ExtrudeGeometry(rectShape(r, holes, false), { depth: THICK - RECESS, bevelEnabled: false, curveSegments: SEG }),
    new THREE.ExtrudeGeometry(rectShape(r, holes, true), { depth: RECESS, bevelEnabled: false, curveSegments: SEG }),
  ], [r, holes]);
  useDispose(geos);
  return (
    <group>
      <mesh geometry={geos[0]} material={mat} castShadow receiveShadow />
      <mesh geometry={geos[1]} material={mat} position={[0, 0, THICK - RECESS]} castShadow receiveShadow />
    </group>
  );
}

function Box({ x, y, z, w, h, d, mat }: { x: number; y: number; z: number; w: number; h: number; d: number; mat: THREE.Material }) {
  if (w <= 0 || h <= 0 || d <= 0) return null;
  return <mesh position={[x + w / 2, y + h / 2, z + d / 2]} material={mat} castShadow receiveShadow><boxGeometry args={[w, h, d]} /></mesh>;
}

function Track({ t, vertical, machined, metal, slot, mdf }: { t: Rect; vertical: boolean; machined: boolean; metal: THREE.Material; slot: THREE.Material; mdf: THREE.Material }) {
  const floor = machined ? THICK - TRACK_DEPTH : 0;
  const top = THICK - TRACK_DROP;
  const narrow = vertical ? t.width : t.height, rail = narrow * 0.3;
  const parts = vertical
    ? [{ x: t.x, w: rail }, { x: t.x + narrow - rail, w: rail }].map(p => ({ ...p, y: t.y, h: t.height }))
    : [{ y: t.y, h: rail }, { y: t.y + narrow - rail, h: rail }].map(p => ({ ...p, x: t.x, w: t.width }));
  return (
    <group>
      {machined && <Box x={t.x} y={t.y} z={0} w={t.width} h={t.height} d={floor} mat={mdf} />}
      <Box x={t.x} y={t.y} z={floor} w={t.width} h={t.height} d={2.5} mat={slot} />
      {parts.map((p, i) => <Box key={i} x={p.x} y={p.y} z={floor} w={p.w} h={p.h} d={top - floor} mat={metal} />)}
    </group>
  );
}

function ring(h: Hole, z: number): [number, number, number][] {
  const r = Math.max(h.radius, h.headRadius);
  return Array.from({ length: 33 }, (_, i) => [h.x + r * Math.cos(i / 16 * Math.PI), h.y + r * Math.sin(i / 16 * Math.PI), z]);
}

function Rig({ view, nonce, radius, centerY }: { view: 'persp' | 'top'; nonce: number; radius: number; centerY: number }) {
  const { camera, size } = useThree();
  const controls = useThree(s => s.controls) as unknown as { target: THREE.Vector3; maxDistance: number; update: () => void } | null;
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !size.width || !size.height) return;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const fov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * size.width / size.height));
    const distance = radius / Math.sin(fov) * 1.12;
    const target = new THREE.Vector3(0, centerY, 0);
    const direction = view === 'top' ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(0.55, 0.75, 0.95).normalize();
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.far = distance + radius * 20;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    if (controls) { controls.target.copy(target); controls.maxDistance = distance * 5; controls.update(); }
  }, [view, nonce, radius, centerY, camera, controls, size.width, size.height]);
  return null;
}

function ContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree(s => s.gl);
  useEffect(() => {
    const lost = (event: Event) => { event.preventDefault(); onLost(); };
    gl.domElement.addEventListener('webglcontextlost', lost);
    return () => gl.domElement.removeEventListener('webglcontextlost', lost);
  }, [gl, onLost]);
  return null;
}

/** Scene-native labels avoid nested React DOM roots during Canvas teardown. */
function AxisLabel({ label, color, position, width }: { label: string; color: string; position: [number, number, number]; width: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = 'bold 70px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = color; ctx.fillText(label, 128, 64);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, [label, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <sprite position={position} scale={[width, width / 2, 1]} renderOrder={10}>
    <spriteMaterial map={texture} transparent depthTest={false} />
  </sprite>;
}

export default function Preview3D({ g, conflicts, machined, vertical, view, nonce, onLost }: {
  g: Geometry; conflicts: Set<string>; machined: boolean; vertical: boolean; view: 'persp' | 'top'; nonce: number; onLost: () => void;
}) {
  const extent = g.surfacing ?? g.board;
  const span = Math.max(extent.width, extent.height, THICK);
  const s = 10 / span;
  const mats = useMemo(() => ({
    mdf: new THREE.MeshStandardMaterial({ color: '#8f8578', roughness: 0.86, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: '#b3bcc6', roughness: 0.35, metalness: 0.8 }),
    slot: new THREE.MeshStandardMaterial({ color: '#2a2f35', roughness: 0.6, metalness: 0.5 }),
  }), []);
  useEffect(() => () => Object.values(mats).forEach(m => m.dispose()), [mats]);

  const perStrip = useMemo(() => g.strips.map(r => g.holes.filter(h => {
    if (h.excluded || conflicts.has(h.id)) return false;
    const rad = Math.max(h.radius, h.headRadius);
    return h.x - rad >= r.x - 1e-7 && h.x + rad <= r.x + r.width + 1e-7 && h.y - rad >= r.y - 1e-7 && h.y + rad <= r.y + r.height + 1e-7;
  })), [g, conflicts]);
  const flagged = useMemo(() => g.holes.filter(h => h.excluded || conflicts.has(h.id)), [g, conflicts]);
  const linePts = useMemo(() => g.lines.flatMap(l => [[l.a.x, l.a.y, THICK + 0.15], [l.b.x, l.b.y, THICK + 0.15]] as [number, number, number][]), [g]);
  const borderPts = useMemo(() => g.borders.flatMap(points => points.slice(0, -1).flatMap((p, i) => [
      [p.x, p.y, THICK + 0.17],
      [points[i + 1]!.x, points[i + 1]!.y, THICK + 0.17],
    ] as [number, number, number][])), [g]);
  const surf = g.surfacing;
  const axis = Math.max(g.board.width, g.board.height) * 0.12, o = g.origin;

  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, near: 0.001, far: 200 }} data-testid="preview-3d">
      <ContextGuard onLost={onLost} />
      <color attach="background" args={['#0d1116']} />
      <hemisphereLight args={['#d8e4ee', '#1a1f26', 0.55]} />
      <directionalLight position={[-6, 12, 7]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} />
      <directionalLight position={[8, 4, -6]} intensity={0.35} color="#9fd8d6" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#14191f" roughness={1} />
      </mesh>
      <group rotation={[-Math.PI / 2, 0, 0]} scale={s}>
        <group position={[-g.board.width / 2, -g.board.height / 2, 0]}>
          {g.strips.map((r, i) => <Strip key={`${r.x}-${r.y}-${r.width}-${r.height}-${i}`} r={r} holes={perStrip[i]!} mat={mats.mdf} />)}
          {g.tracks.map((t, i) => <Track key={i} t={t} vertical={vertical} machined={machined} metal={mats.metal} slot={mats.slot} mdf={mats.mdf} />)}
          {linePts.length > 0 && <Line points={linePts} segments color="#3d342c" lineWidth={1} transparent opacity={0.8} />}
          {borderPts.length > 0 && <Line points={borderPts} segments color="#d1a56b" lineWidth={1.6} transparent opacity={0.95} />}
          {flagged.map(h => <Line key={h.id} points={ring(h, THICK + 0.4)} color={h.excluded ? '#8a96a3' : '#ff5a4f'} lineWidth={h.excluded ? 1 : 2.2} dashed={h.excluded} dashSize={2} gapSize={2} />)}
          {surf && <Line points={[[surf.x, surf.y, THICK + 1], [surf.x + surf.width, surf.y, THICK + 1], [surf.x + surf.width, surf.y + surf.height, THICK + 1], [surf.x, surf.y + surf.height, THICK + 1], [surf.x, surf.y, THICK + 1]]} color="#00b9b3" lineWidth={1.4} dashed dashSize={span / 80} gapSize={span / 120} />}
          <group position={[o.x, o.y, THICK + 0.6]}>
            <mesh><sphereGeometry args={[span / 140, 20, 12]} /><meshBasicMaterial color="#00e0d8" /></mesh>
            <Line points={[[0, 0, 0], [axis, 0, 0]]} color="#ff5a4f" lineWidth={2.5} />
            <Line points={[[0, 0, 0], [0, axis, 0]]} color="#4cc38a" lineWidth={2.5} />
            <Line points={[[0, 0, 0], [0, 0, axis * 0.6]]} color="#5aa0ff" lineWidth={2.5} />
            <AxisLabel position={[axis * 1.2, 0, 0]} label="+X" color="#ff8a80" width={axis * 0.55} />
            <AxisLabel position={[0, axis * 1.2, 0]} label="+Y" color="#7fdcae" width={axis * 0.55} />
            <AxisLabel position={[0, 0, axis * 0.85]} label="+Z" color="#9cc4ff" width={axis * 0.55} />
          </group>
        </group>
      </group>
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} minDistance={2} maxDistance={40} maxPolarAngle={Math.PI / 2 - 0.02} />
      <Rig view={view} nonce={nonce} radius={Math.hypot(extent.width * s, extent.height * s, THICK * s) / 2 * 1.12} centerY={THICK * s / 2} />
    </Canvas>
  );
}
