import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { PatternResult, Settings } from '@/lib/halftone';
import {
  buildEdgeCanvas,
  buildHalftoneTopCanvases,
  resolvePreviewStockThicknessMm,
  type HalftoneFinishId,
} from '@/lib/halftone-3d';
import { cn } from '@/lib/utils';

export type CameraPreset = 'iso' | 'top' | 'raking';

interface HalftonePreview3DProps {
  settings: Settings;
  result: PatternResult;
  finish: HalftoneFinishId;
  mdfSurfaceColor: string;
  stale?: boolean;
}

function CameraRig({ preset, nonce, radius }: { preset: CameraPreset; nonce: number; radius: number }) {
  const { camera, size } = useThree();
  const controls = useThree((s) => s.controls) as unknown as {
    target: THREE.Vector3;
    maxDistance: number;
    minDistance: number;
    update: () => void;
  } | null;

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !size.width || !size.height) return;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const fov = Math.min(halfFov, Math.atan((Math.tan(halfFov) * size.width) / size.height));
    const baseDist = (radius / Math.sin(fov)) * 1.15;
    const target = new THREE.Vector3(0, 0, 0);

    let dir: THREE.Vector3;
    let dist = baseDist;
    if (preset === 'top') {
      dir = new THREE.Vector3(0, 1, 0.001).normalize();
    } else if (preset === 'raking') {
      dir = new THREE.Vector3(0.45, 0.34, 0.85).normalize();
      dist = baseDist * 0.92;
    } else {
      dir = new THREE.Vector3(0.28, 0.78, 0.72).normalize();
    }

    camera.position.copy(target).addScaledVector(dir, dist);
    camera.near = Math.max(0.05, dist * 0.01);
    camera.far = dist + radius * 16;
    camera.updateProjectionMatrix();
    camera.lookAt(target);

    if (controls) {
      controls.target.copy(target);
      controls.minDistance = radius * 0.35;
      controls.maxDistance = dist * 4;
      controls.update();
    }
  }, [preset, nonce, radius, camera, controls, size.width, size.height]);

  return null;
}

function WebGLContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      onLost();
    };
    gl.domElement.addEventListener('webglcontextlost', handler);
    return () => gl.domElement.removeEventListener('webglcontextlost', handler);
  }, [gl, onLost]);
  return null;
}

function MachinedBoard({
  settings,
  result,
  finish,
  mdfSurfaceColor,
}: {
  settings: Settings;
  result: PatternResult;
  finish: HalftoneFinishId;
  mdfSurfaceColor: string;
}) {
  const thicknessMm = resolvePreviewStockThicknessMm(settings, result);
  const maxSpan = Math.max(settings.width, settings.height, thicknessMm);
  const scale = 10 / maxSpan;
  const w = settings.width * scale;
  const h = settings.height * scale;
  const d = thicknessMm * scale;

  const { topColorTex, topBumpTex, edgeTex } = useMemo(() => {
    const { colorCanvas, bumpCanvas } = buildHalftoneTopCanvases(
      settings,
      result,
      finish,
      mdfSurfaceColor,
      1536,
    );
    const edgeCanvas = buildEdgeCanvas(finish);

    const colorTex = new THREE.CanvasTexture(colorCanvas);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.anisotropy = 8;

    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    bumpTex.anisotropy = 8;

    const eTex = new THREE.CanvasTexture(edgeCanvas);
    eTex.colorSpace = THREE.SRGBColorSpace;
    eTex.wrapS = THREE.RepeatWrapping;
    eTex.wrapT = THREE.RepeatWrapping;

    return { topColorTex: colorTex, topBumpTex: bumpTex, edgeTex: eTex };
  }, [settings, result, finish, mdfSurfaceColor]);

  useEffect(() => {
    return () => {
      topColorTex.dispose();
      topBumpTex.dispose();
      edgeTex.dispose();
    };
  }, [topColorTex, topBumpTex, edgeTex]);

  // Scale bump depth proportionally to physical plunge depth so grazing light shows real V-carve relief
  const bumpScale = Math.min(0.45, Math.max(0.06, result.maxDepth * scale * 2.2));
  const roughness = finish === 'white-black' ? 0.42 : finish === 'black-white' ? 0.36 : finish === 'wood-black' ? 0.68 : 0.58;
  const edgeRoughness = finish === 'mdf-custom' ? 0.92 : finish === 'wood-black' ? 0.78 : 0.55;

  const materials = useMemo(() => {
    const sideMat = new THREE.MeshStandardMaterial({
      map: edgeTex,
      roughness: edgeRoughness,
      metalness: 0.02,
    });
    const bottomMat = new THREE.MeshStandardMaterial({
      map: edgeTex,
      roughness: edgeRoughness,
      metalness: 0.02,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: topColorTex,
      bumpMap: topBumpTex,
      bumpScale,
      roughness,
      metalness: 0.03,
    });
    // BoxGeometry face order: +x, -x, +y (top), -y (bottom), +z, -z
    return [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat];
  }, [topColorTex, topBumpTex, edgeTex, bumpScale, roughness, edgeRoughness]);

  useEffect(() => {
    return () => {
      const seen = new Set<THREE.Material>();
      for (const m of materials) {
        if (!seen.has(m)) {
          seen.add(m);
          m.dispose();
        }
      }
    };
  }, [materials]);

  return (
    <group>
      <mesh material={materials} castShadow receiveShadow position={[0, 0, 0]}>
        <boxGeometry args={[w, d, h]} />
      </mesh>
      {/* Subtle workshop table plane beneath the board for grounded depth */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -d / 2 - 0.015, 0]} receiveShadow>
        <planeGeometry args={[w * 3.5, h * 3.5]} />
        <shadowMaterial opacity={0.35} />
      </mesh>
    </group>
  );
}

export default function HalftonePreview3D({
  settings,
  result,
  finish,
  mdfSurfaceColor,
  stale = false,
}: HalftonePreview3DProps) {
  const [preset, setPreset] = useState<CameraPreset>('iso');
  const [nonce, setNonce] = useState(0);
  const [contextLost, setContextLost] = useState(false);

  const thicknessMm = resolvePreviewStockThicknessMm(settings, result);
  const maxSpan = Math.max(settings.width, settings.height, thicknessMm);
  const scale = 10 / maxSpan;
  const radius = Math.hypot((settings.width * scale) / 2, (settings.height * scale) / 2, (thicknessMm * scale) / 2);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0b1014] p-6 text-center">
        <div className="max-w-sm space-y-2 rounded-[3px] border border-[#262c35] bg-[#101317] p-4">
          <AlertTriangle className="mx-auto h-5 w-5 text-[#f0b04a]" />
          <p className="text-[13px] font-medium text-[#e3e9ee]">3D preview context was lost</p>
          <p className="text-[11.5px] text-[#8b98a5]">Your browser released the WebGL canvas. Reload the 3D view or switch back to 2D.</p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-3 text-[12px] font-semibold text-[#04201f]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reload 3D view
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="halftone-preview-3d"
      className={cn('relative h-full w-full bg-[#0b1015] select-none transition-opacity duration-200', stale && 'opacity-70')}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 36, near: 0.1, far: 200 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#0b1015']} />
        <ambientLight intensity={0.78} />
        <directionalLight
          position={[8, 13, 9]}
          intensity={1.35}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-9, 6, -7]} intensity={0.48} color="#d6ecff" />
        <directionalLight position={[0, 4, -10]} intensity={0.32} color="#fff1dc" />

        <MachinedBoard
          settings={settings}
          result={result}
          finish={finish}
          mdfSurfaceColor={mdfSurfaceColor}
        />

        <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI * 0.49} />
        <CameraRig preset={preset} nonce={nonce} radius={radius} />
        <WebGLContextGuard onLost={() => setContextLost(true)} />
      </Canvas>

      {/* Camera presets overlay (outside Canvas — no nested React DOM roots) */}
      <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1">
        <div className="pointer-events-auto flex items-center rounded-[2px] border border-[#262c35] bg-[#101317]/90 p-[2px] backdrop-blur-sm">
          {([
            ['iso', '3/4'],
            ['raking', 'Angle'],
            ['top', 'Top'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`button-3d-camera-${id}`}
              onClick={() => {
                setPreset(id);
                setNonce((n) => n + 1);
              }}
              className={cn(
                'h-6 px-2 rounded-[1px] text-[11px] font-medium transition-colors',
                preset === id ? 'bg-[#00b9b3] text-[#04201f]' : 'text-[#9aa6b2] hover:text-[#e3e9ee]',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Subtle 3D navigation hint */}
      <div className="pointer-events-none absolute bottom-3 right-3 rounded-[2px] border border-[#262c35] bg-[#101317]/85 px-2.5 py-1 text-[10.5px] text-[#8b98a5] backdrop-blur-sm">
        Drag to orbit · Scroll to zoom · Right-drag to pan
      </div>
    </div>
  );
}
