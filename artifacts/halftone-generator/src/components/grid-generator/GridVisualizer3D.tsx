import { useMemo, useRef, useEffect, useState, type ComponentRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, Html, Line } from "@react-three/drei";
import * as THREE from "three";
import {
  sampleToolpathMove,
  type GcodeParams,
  type ToolpathMove,
} from "@/lib/grid-generator/gcodeEngine";
import { formatDistance, formatFeedRate, type DisplayUnit } from "@/lib/grid-generator/units";

// ─── Types ────────────────────────────────────────────────────────────────────

type Vec3 = [number, number, number];

interface Seg3D {
  pts: Vec3[];
  kind: "rapid" | "plunge" | "cut" | "perimeter" | "retract";
}

// Render the exact emitted motion sequence, sampling only its circular arcs.
function build3DToolpath(moves: ToolpathMove[]): Seg3D[] {
  return moves.map((move) => ({
    pts: sampleToolpathMove(move),
    kind: move.segmentKind === "ramp" ? "plunge" : move.segmentKind,
  }));
}

// ─── Colour map ───────────────────────────────────────────────────────────────

const SEG_COLOR: Record<Seg3D["kind"], string> = {
  rapid:     "#f97316", // orange
  plunge:    "#facc15", // yellow
  retract:   "#fb923c", // light orange
  cut:       "#03BFB5", // teal
  perimeter: "#7dd3fc", // light blue
};

const SEG_WIDTH: Record<Seg3D["kind"], number> = {
  rapid: 1.2, plunge: 1.5, retract: 1.0, cut: 1.5, perimeter: 2.0,
};

const SEG_DASHED: Record<Seg3D["kind"], boolean> = {
  rapid: true, plunge: false, retract: true, cut: false, perimeter: false,
};

// ─── Pocket geometry (wireframe outlines only — no fill, no transparency) ─────

const POCKET_COLOR = "#2a5a8a";
const POCKET_WALL_COLOR = "#1e3f64";

type V3 = [number, number, number];

function PocketSquare({ cx, cy, w, depth }: { cx: number; cy: number; w: number; depth: number }) {
  if (depth <= 0) return null;
  const hw = w / 2;
  // top-face corners (z = 0, surface level)
  const tl: V3 = [cx - hw, cy - hw, 0];
  const tr: V3 = [cx + hw, cy - hw, 0];
  const br: V3 = [cx + hw, cy + hw, 0];
  const bl: V3 = [cx - hw, cy + hw, 0];
  // bottom-face corners (z = -depth)
  const btl: V3 = [cx - hw, cy - hw, -depth];
  const btr: V3 = [cx + hw, cy - hw, -depth];
  const bbr: V3 = [cx + hw, cy + hw, -depth];
  const bbl: V3 = [cx - hw, cy + hw, -depth];
  return (
    <>
      <Line points={[tl, tr, br, bl, tl]}   color={POCKET_COLOR}      lineWidth={1.4} />
      <Line points={[btl, btr, bbr, bbl, btl]} color={POCKET_COLOR}   lineWidth={1.2} />
      <Line points={[tl, btl]}  color={POCKET_WALL_COLOR} lineWidth={0.9} />
      <Line points={[tr, btr]}  color={POCKET_WALL_COLOR} lineWidth={0.9} />
      <Line points={[br, bbr]}  color={POCKET_WALL_COLOR} lineWidth={0.9} />
      <Line points={[bl, bbl]}  color={POCKET_WALL_COLOR} lineWidth={0.9} />
    </>
  );
}

function PocketCircle({ cx, cy, r, depth }: { cx: number; cy: number; r: number; depth: number }) {
  if (depth <= 0 || r <= 0) return null;
  const SEGS = 48;
  const topRing = useMemo<V3[]>(() => Array.from({ length: SEGS + 1 }, (_, i) => {
    const a = (i / SEGS) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a), 0];
  }), [cx, cy, r]);
  const botRing = useMemo<V3[]>(() => Array.from({ length: SEGS + 1 }, (_, i) => {
    const a = (i / SEGS) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a), -depth];
  }), [cx, cy, r, depth]);
  // 4 vertical lines at cardinal angles
  const verticals = useMemo<[V3, V3][]>(() => [0, 0.5, 1, 1.5].map(t => {
    const a = t * Math.PI;
    return [[cx + r * Math.cos(a), cy + r * Math.sin(a), 0],
            [cx + r * Math.cos(a), cy + r * Math.sin(a), -depth]];
  }), [cx, cy, r, depth]);
  return (
    <>
      <Line points={topRing} color={POCKET_COLOR}      lineWidth={1.4} />
      <Line points={botRing} color={POCKET_COLOR}      lineWidth={1.2} />
      {verticals.map((pts, i) => (
        <Line key={i} points={pts} color={POCKET_WALL_COLOR} lineWidth={0.9} />
      ))}
    </>
  );
}

// ─── Scene ────────────────────────────────────────────────────────────────────

function Scene({ params, showToolpath, moves, displayUnit }: { params: GcodeParams; showToolpath: boolean; moves: ToolpathMove[]; displayUnit: DisplayUnit }) {
  const { gridCols, gridRows, shapeSize, spacing, depthMin, depthMax, passes,
    bitDiameter, zSafety } = params;
  const startX = 10, startY = 10;
  const cellSize = shapeSize + spacing;
  const depthStep = gridRows > 1 ? (depthMax - depthMin) / (gridRows - 1) : 0;
  const feedStep  = gridCols > 1 ? (params.feedRateMax - params.feedRateMin) / (gridCols - 1) : 0;
  const maxTotalDepth = depthMax * passes;

  const totalWidth  = startX * 2 + gridCols * cellSize - spacing;
  const totalHeight = startY * 2 + gridRows * cellSize - spacing;
  const boardCX = totalWidth / 2, boardCY = totalHeight / 2;

  const pocketW = shapeSize - bitDiameter;
  const pocketR = shapeSize / 2 - bitDiameter / 2;

  const shapes = useMemo(() => {
    const out = [];
    for (let row = 0; row < gridRows; row++) {
      for (let col = 0; col < gridCols; col++) {
        const cx = startX + shapeSize / 2 + col * cellSize;
        const cy = startY + shapeSize / 2 + row * cellSize;
        const depthPerPass = depthMin + row * depthStep;
        const totalDepth = depthPerPass * passes;
        const ratio = maxTotalDepth > 0 ? totalDepth / maxTotalDepth : 0;
        const feedRate = Math.round(params.feedRateMin + col * feedStep);
        out.push({ cx, cy, totalDepth, ratio, row, col, feedRate, depthPerPass: parseFloat(depthPerPass.toFixed(3)) });
      }
    }
    return out;
  }, [params]);

  const toolpathSegs = useMemo(() => showToolpath ? build3DToolpath(moves) : [], [moves, showToolpath]);

  // Lights
  const lightX = totalWidth * 1.5, lightY = -totalHeight * 0.5, lightZ = Math.max(totalWidth, totalHeight) * 0.8;

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[lightX, lightY, lightZ]} intensity={0.85} />
      <directionalLight position={[-lightX * 0.4, lightY * 0.3, lightZ * 0.6]} intensity={0.2} />

      {/* Board surface — 50% transparent so cut lines below Z=0 are visible from top */}
      <mesh position={[boardCX, boardCY, -0.4]} receiveShadow>
        <boxGeometry args={[totalWidth + 20, totalHeight + 20, 0.8]} />
        <meshStandardMaterial color="#111e2d" roughness={0.9} transparent opacity={0.5} depthWrite={false} />
      </mesh>

      {/* Subtle grid */}
      <gridHelper
        args={[Math.max(totalWidth, totalHeight) + 20, 20, "#1e3050", "#172540"]}
        position={[boardCX, boardCY, 0.005]}
        rotation={[Math.PI / 2, 0, 0]}
      />

      {/* Pockets */}
      {shapes.map(({ cx, cy, totalDepth, row, col }) =>
        params.shape === "square" ? (
          <PocketSquare key={`${row}-${col}`} cx={cx} cy={cy} w={pocketW} depth={totalDepth} />
        ) : (
          <PocketCircle key={`${row}-${col}`} cx={cx} cy={cy} r={pocketR} depth={totalDepth} />
        )
      )}

      {/* Toolpath segments */}
      {showToolpath && toolpathSegs.map((seg, i) => (
        <Line
          key={i}
          points={seg.pts}
          color={SEG_COLOR[seg.kind]}
          lineWidth={SEG_WIDTH[seg.kind]}
          dashed={SEG_DASHED[seg.kind]}
          dashSize={SEG_DASHED[seg.kind] ? 1.5 : undefined}
          gapSize={SEG_DASHED[seg.kind] ? 1.0 : undefined}
        />
      ))}

      {/* Feed rate labels (X axis) */}
      {Array.from({ length: gridCols }, (_, col) => {
        const cx = startX + shapeSize / 2 + col * cellSize;
        const feedRate = Math.round(params.feedRateMin + col * feedStep);
        return (
          <Html key={`fr-${col}`} position={[cx, startY - 6, 0]} center>
            <div style={{ color: "#03BFB5", fontSize: "10px", fontFamily: "monospace", fontWeight: 700, whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none" }}>
              {formatFeedRate(feedRate, displayUnit)}
            </div>
          </Html>
        );
      })}

      {/* Depth labels (Y axis) */}
      {Array.from({ length: gridRows }, (_, row) => {
        const cy = startY + shapeSize / 2 + row * cellSize;
        const depth = parseFloat((depthMin + row * depthStep).toFixed(3));
        return (
          <Html key={`dp-${row}`} position={[startX - 6, cy, 0]} center>
            <div style={{ color: "#03BFB5", fontSize: "10px", fontFamily: "monospace", fontWeight: 700, whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none" }}>
              {formatDistance(depth, displayUnit)} {displayUnit}
            </div>
          </Html>
        );
      })}

      {/* Axis captions */}
      <Html position={[boardCX, startY - 13, 0]} center>
        <div style={{ color: "#64748b", fontSize: "9px", fontFamily: "sans-serif", whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none" }}>
          Feed Rate ({displayUnit === "in" ? "in/min" : "mm/min"}) →
        </div>
      </Html>
      <Html position={[startX - 13, boardCY, 0]} center>
        <div style={{ color: "#64748b", fontSize: "9px", fontFamily: "sans-serif", whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none", transform: "rotate(-90deg)" }}>
          Depth/pass ({displayUnit}) →
        </div>
      </Html>

      {/* ── Dimension annotations ── */}

      {/* Width dimension: along bottom edge (Y=0), with tick lines and label */}
      <Line points={[[0, 0, 0], [totalWidth, 0, 0]]} color="#475569" lineWidth={1} dashed dashSize={2} gapSize={1.5} />
      {/* Tick marks at each end */}
      <Line points={[[0, 0, -1.5], [0, 0, 1.5]]} color="#475569" lineWidth={1.2} />
      <Line points={[[totalWidth, 0, -1.5], [totalWidth, 0, 1.5]]} color="#475569" lineWidth={1.2} />
      <Html position={[boardCX, 0, 0]} center>
        <div style={{ color: "#94a3b8", fontSize: "11px", fontFamily: "monospace", fontWeight: 700, background: "rgba(10,18,30,0.8)", padding: "2px 6px", borderRadius: 4, border: "1px solid #1e3a5f", whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none", transform: "translateY(-22px)" }}>
          {formatDistance(totalWidth, displayUnit, 1)} {displayUnit}
        </div>
      </Html>

      {/* Height dimension: along left edge (X=0), rotated label */}
      <Line points={[[0, 0, 0], [0, totalHeight, 0]]} color="#475569" lineWidth={1} dashed dashSize={2} gapSize={1.5} />
      <Line points={[[-1.5, 0, 0], [1.5, 0, 0]]} color="#475569" lineWidth={1.2} />
      <Line points={[[-1.5, totalHeight, 0], [1.5, totalHeight, 0]]} color="#475569" lineWidth={1.2} />
      <Html position={[0, boardCY, 0]} center>
        <div style={{ color: "#94a3b8", fontSize: "11px", fontFamily: "monospace", fontWeight: 700, background: "rgba(10,18,30,0.8)", padding: "2px 6px", borderRadius: 4, border: "1px solid #1e3a5f", whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none", transform: "rotate(-90deg) translateY(-22px)" }}>
          {formatDistance(totalHeight, displayUnit, 1)} {displayUnit}
        </div>
      </Html>

      {/* Origin marker */}
      <Html position={[0, 0, 0]} center>
        <div style={{ color: "#475569", fontSize: "9px", fontFamily: "monospace", whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none", transform: "translate(6px, 6px)" }}>
          0,0
        </div>
      </Html>

      {/* Safety height indicator */}
      {showToolpath && (
        <Html position={[totalWidth + 4, startY, zSafety]} center>
          <div style={{ color: "#f9731680", fontSize: "8px", fontFamily: "monospace", whiteSpace: "nowrap", pointerEvents: "none", userSelect: "none" }}>
            Z{formatDistance(zSafety, displayUnit)} {displayUnit}
          </div>
        </Html>
      )}

    </>
  );
}

// ─── Camera initialiser ───────────────────────────────────────────────────────

function CameraControls({ params, fitVersion }: { params: GcodeParams; fitVersion: number }) {
  const { camera, size } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const lastFit = useRef<number | null>(null);
  const lastFraming = useRef("");
  const width = 20 + params.gridCols * (params.shapeSize + params.spacing) - params.spacing;
  const height = 20 + params.gridRows * (params.shapeSize + params.spacing) - params.spacing;
  const depth = params.depthMax * params.passes;
  const safeZ = params.zSafety;

  useEffect(() => {
    if (!controls.current || !(camera instanceof THREE.PerspectiveCamera) || size.width <= 0 || size.height <= 0) return;
    const framing = [width, height, depth, safeZ, size.width, size.height, fitVersion].join(":");
    if (lastFraming.current === framing) return;
    const orbit = controls.current;
    // A bounding sphere fits the whole stock/toolpath at any orbit angle.
    const center = new THREE.Vector3(width / 2, height / 2, (safeZ - depth) / 2);
    const radius = Math.hypot(width, height, safeZ + depth) / 2;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const limitingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * size.width / Math.max(size.height, 1)));
    const distance = radius / Math.sin(limitingFov) * 1.12;
    const direction = lastFit.current === null || lastFit.current !== fitVersion
      ? new THREE.Vector3(0, -1, 0.75).normalize()
      : camera.position.clone().sub(orbit.target).normalize();
    orbit.target.copy(center);
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.near = Math.max(0.01, distance / 10000);
    camera.far = distance + radius * 20;
    orbit.maxDistance = distance * 10;
    camera.updateProjectionMatrix();
    orbit.update();
    lastFit.current = fitVersion;
    lastFraming.current = framing;
  }, [camera, size.width, size.height, width, height, depth, safeZ, fitVersion]);

  return <OrbitControls ref={controls} makeDefault zoomToCursor screenSpacePanning
    enableDamping={false} enableZoom enablePan enableRotate minDistance={1} />;
}

// ─── Legend ───────────────────────────────────────────────────────────────────

function Legend({ showToolpath, displayUnit }: { showToolpath: boolean; displayUnit: DisplayUnit }) {
  return (
    <div style={{ position: "absolute", bottom: 12, right: 12, background: "rgba(10,18,30,0.85)", border: "1px solid #1e3a5f", borderRadius: 6, padding: "8px 12px", fontSize: 10, fontFamily: "monospace", color: "#94a3b8", lineHeight: "20px", pointerEvents: "none", userSelect: "none" }}>
      <div style={{ color: "#fff", fontWeight: 700, marginBottom: 4 }}>Legend</div>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ display: "inline-block", width: 18, height: 2, border: "1.5px solid #2a5a8a", borderRadius: 2, background: "transparent" }} /> Pocket outline</div>
      {showToolpath && <>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ display: "inline-block", width: 18, height: 2, background: "#03BFB5", borderRadius: 2 }} /> Cut</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ display: "inline-block", width: 18, height: 2, background: "#7dd3fc", borderRadius: 2 }} /> Perimeter</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ display: "inline-block", width: 18, height: 2, background: "#facc15", borderRadius: 2 }} /> Plunge / Ramp</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ display: "inline-block", width: 18, height: 2, background: "#f97316", borderRadius: 2, opacity: 0.8 }} /> Rapid/Retract</div>
      </>}
      <div style={{ marginTop: 6, color: "#94a3b8", fontSize: 9 }}>Drag to rotate · Scroll to cursor · Right-drag to pan</div>
      <div style={{ color: "#475569", fontSize: 9 }}>Z axis = true scale ({displayUnit})</div>
    </div>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

export function GridVisualizer3D({ params, showToolpath, moves, displayUnit = "mm" }: { params: GcodeParams; showToolpath: boolean; moves: ToolpathMove[]; displayUnit?: DisplayUnit }) {
  const [fitVersion, setFitVersion] = useState(0);
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "#0d1117" }}>
      <Canvas
        camera={{ fov: 45, near: 0.01, far: 5000, up: [0, 0, 1] }}
        gl={{ antialias: true }}
        style={{ width: "100%", height: "100%" }}
      >
        <CameraControls params={params} fitVersion={fitVersion} />
        <Scene params={params} showToolpath={showToolpath} moves={moves} displayUnit={displayUnit} />
      </Canvas>
      <button type="button" onClick={() => setFitVersion(value => value + 1)}
        className="absolute top-3 right-3 rounded-md border border-border bg-background/90 px-3 py-2 text-xs font-medium hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
        data-testid="button-fit-view">Fit View</button>
      <Legend showToolpath={showToolpath} displayUnit={displayUnit} />
    </div>
  );
}
