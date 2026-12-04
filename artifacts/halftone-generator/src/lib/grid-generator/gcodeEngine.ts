export interface GcodeParams {
  gridCols: number;
  gridRows: number;
  shape: "square" | "circle";
  shapeSize: number;
  spacing: number;
  feedRateMin: number;
  feedRateMax: number;
  depthMin: number;
  depthMax: number;
  passes: number;
  bitDiameter: number;
  stepover: number;
  spindleSpeed: number;
  strategy: "raster" | "offset";
  offsetDirection?: "center-out" | "edge-in";
  entry: "ramp" | "plunge";
  zSafety: number;
  /** Legacy reserved field. Only stock-surface Z0 is supported. */
  zStart: number;
}

export const MAX_GCODE_MOTION_BLOCKS = 25_000;
export const MAX_PREVIEW_SEGMENTS = 20_000;
export const RAMP_ENTRY_ANGLE_DEGREES = 10;
export const RAMP_ENTRY_CLEARANCE_RATIO = 0.4;

const RAMP_ENTRY_ANGLE_RADIANS = (RAMP_ENTRY_ANGLE_DEGREES * Math.PI) / 180;
const RAMP_ENTRY_SLOPE = Math.tan(RAMP_ENTRY_ANGLE_RADIANS);

export interface ToolpathComplexity {
  estimatedMotionBlocks: number;
  estimatedPreviewSegments: number;
}

export type ToolpathMotionKind = "G0" | "G1" | "G2" | "G3";
export type ToolpathSegmentKind = "rapid" | "retract" | "plunge" | "ramp" | "cut" | "perimeter";

export interface ToolpathMove {
  kind: ToolpathMotionKind;
  segmentKind: ToolpathSegmentKind;
  from: [number, number, number];
  to: [number, number, number];
  i: number;
  j: number;
  feedRate?: number;
}

export interface GcodeProgram {
  gcode: string;
  moves: ToolpathMove[];
  complexity: ToolpathComplexity;
}

interface ProgramBuilder {
  lines: string[];
  moves: ToolpathMove[];
  position: [number, number, number];
  motionMode: ToolpathMotionKind | null;
  feedRate?: number;
}

export function estimateToolpathComplexity(params: GcodeParams): ToolpathComplexity {
  const stepDistance = params.bitDiameter * params.stepover / 100;
  if (!Number.isFinite(stepDistance) || stepDistance <= 0 || !Number.isFinite(params.shapeSize)) {
    return { estimatedMotionBlocks: Number.POSITIVE_INFINITY, estimatedPreviewSegments: Number.POSITIVE_INFINITY };
  }

  const cellPassCount = params.gridCols * params.gridRows * params.passes;
  const lanesOrRings = Math.max(1, Math.ceil(params.shapeSize / stepDistance));
  const rampDistance = params.entry === "ramp"
    ? (params.depthMax * (1 + RAMP_ENTRY_CLEARANCE_RATIO)) / RAMP_ENTRY_SLOPE
    : 0;
  let motionBlocksPerCellPass: number;
  let previewSegmentsPerCellPass: number;

  if (params.shape === "square" && params.strategy === "raster") {
    const rampWidth = Math.max(params.shapeSize - params.bitDiameter, 0.0001);
    const rampMoves = params.entry === "ramp" ? Math.ceil(rampDistance / rampWidth) : 0;
    motionBlocksPerCellPass = lanesOrRings * 2 + 16 + rampMoves;
    previewSegmentsPerCellPass = lanesOrRings * 2 + 20 + rampMoves;
  } else if (params.shape === "square") {
    const maxHalf = (params.shapeSize - params.bitDiameter) / 2;
    let centerOutHalf = maxHalf % stepDistance;
    if (centerOutHalf < 1e-6) centerOutHalf = stepDistance;
    const firstHalf = params.offsetDirection === "edge-in" ? maxHalf : centerOutHalf;
    const rampMoves = params.entry === "ramp"
      ? Math.ceil(rampDistance / Math.max(2 * firstHalf, 0.0001)) + 4
      : 0;
    motionBlocksPerCellPass = lanesOrRings * 4 + 24 + rampMoves;
    previewSegmentsPerCellPass = lanesOrRings * 4 + 28 + rampMoves;
  } else {
    const circleRings = Math.max(1, Math.ceil((params.shapeSize - params.bitDiameter) / 2 / stepDistance));
    const maxRadius = (params.shapeSize - params.bitDiameter) / 2;
    let centerOutRadius = maxRadius % stepDistance;
    if (centerOutRadius < 1e-6) centerOutRadius = stepDistance;
    const firstRadius = params.offsetDirection === "edge-in" ? maxRadius : centerOutRadius;
    const rampArcs = params.entry === "ramp"
      ? Math.ceil(rampDistance / Math.max(Math.PI * firstRadius, 0.0001)) + 2
      : 0;
    motionBlocksPerCellPass = circleRings * 3 + 12 + rampArcs;
    // Sample the emitted helical ramp and its return-to-start arcs for preview.
    previewSegmentsPerCellPass = circleRings * 33 + 44 + rampArcs * 16;
  }

  return {
    estimatedMotionBlocks: Math.ceil(cellPassCount * motionBlocksPerCellPass + params.gridCols * params.gridRows * 2 + 8),
    estimatedPreviewSegments: Math.ceil(cellPassCount * previewSegmentsPerCellPass + params.gridCols * params.gridRows * 2),
  };
}

export function validateGcodeParams(params: GcodeParams): string | null {
  const numericFields: Array<[string, number]> = [
    ["Grid columns", params.gridCols],
    ["Grid rows", params.gridRows],
    ["Shape size", params.shapeSize],
    ["Spacing", params.spacing],
    ["Minimum feed rate", params.feedRateMin],
    ["Maximum feed rate", params.feedRateMax],
    ["Minimum depth", params.depthMin],
    ["Maximum depth", params.depthMax],
    ["Number of passes", params.passes],
    ["Bit diameter", params.bitDiameter],
    ["Stepover", params.stepover],
    ["Spindle speed", params.spindleSpeed],
    ["Z safety height", params.zSafety],
  ];
  const invalidField = numericFields.find(([, value]) => !Number.isFinite(value));
  if (invalidField) return `${invalidField[0]} must be a valid number`;
  if (params.zStart !== 0) return "Stock surface must be Z0; a nonzero Z start is not supported";

  if (!Number.isInteger(params.gridCols) || params.gridCols < 1 || params.gridCols > 20) {
    return "Grid columns must be a whole number from 1 to 20";
  }
  if (!Number.isInteger(params.gridRows) || params.gridRows < 1 || params.gridRows > 20) {
    return "Grid rows must be a whole number from 1 to 20";
  }
  if (!Number.isInteger(params.passes) || params.passes < 1 || params.passes > 20) {
    return "Number of passes must be a whole number from 1 to 20";
  }
  if (params.shapeSize < 1) return "Shape size must be at least 1 mm";
  if (params.spacing < 0) return "Spacing cannot be negative";
  if (params.bitDiameter < 0.001 || params.bitDiameter >= params.shapeSize) {
    return "Bit diameter must be at least 0.001 mm and smaller than the shape size";
  }
  if (params.shapeSize - params.bitDiameter < 0.0001) {
    return "Toolpath width is smaller than the G-code coordinate precision (0.0001 mm)";
  }
  if (params.stepover < 1 || params.stepover > 100) return "Stepover must be between 1% and 100%";
  if (params.feedRateMin < 1 || params.feedRateMax < 1) return "Feed rates must be at least 1 mm/min";
  if (params.feedRateMin > params.feedRateMax) return "Minimum feed rate must not exceed maximum feed rate";
  if (params.depthMin < 0.001 || params.depthMax < 0.001) return "Depths must be at least 0.001 mm";
  if (params.depthMin > params.depthMax) return "Minimum depth must not exceed maximum depth";
  if (params.spindleSpeed < 1) return "Spindle speed must be at least 1 RPM";
  if (params.zSafety < 1) return "Z safety height must be at least 1 mm";
  if (params.bitDiameter * params.stepover / 100 < 0.0001) {
    return "Stepover distance is smaller than the G-code coordinate precision (0.0001 mm)";
  }
  const derivedValues = [
    20 + params.gridCols * (params.shapeSize + params.spacing),
    20 + params.gridRows * (params.shapeSize + params.spacing),
    params.depthMax * params.passes,
    params.feedRateMax,
    params.spindleSpeed,
    params.zSafety,
  ];
  if (derivedValues.some((value) => !Number.isFinite(value) || Math.abs(value) >= 1e21)) {
    return "Dimensions, depth, feed rate, or spindle speed exceed the supported numeric range";
  }

  const complexity = estimateToolpathComplexity(params);
  if (!Number.isFinite(complexity.estimatedMotionBlocks) ||
      complexity.estimatedMotionBlocks > MAX_GCODE_MOTION_BLOCKS) {
    return `Estimated toolpath exceeds the ${MAX_GCODE_MOTION_BLOCKS.toLocaleString()}-motion limit. Increase stepover or bit diameter, or reduce the grid or passes.`;
  }
  return null;
}

function appendProgramBlock(
  program: ProgramBuilder,
  block: string,
  segmentKind: ToolpathSegmentKind
): void {
  if (!block) return;
  program.lines.push(block);

  const words = new Map<string, number>();
  for (const match of block.matchAll(/([A-Z])([-+]?(?:\d+\.?\d*|\.\d+))/g)) {
    words.set(match[1], Number(match[2]));
  }

  const g = words.get("G");
  if (g === 0 || g === 1 || g === 2 || g === 3) {
    program.motionMode = `G${g}` as ToolpathMotionKind;
  }
  const mode = program.motionMode;
  if (words.has("F")) program.feedRate = words.get("F");
  const hasAxisWords = ["X", "Y", "Z"].some((axis) => words.has(axis));
  const hasArcOffsets = (mode === "G2" || mode === "G3") && (words.has("I") || words.has("J"));
  if (!mode || (!hasAxisWords && !hasArcOffsets)) return;

  const from: [number, number, number] = [...program.position];
  const to: [number, number, number] = [
    words.get("X") ?? from[0],
    words.get("Y") ?? from[1],
    words.get("Z") ?? from[2],
  ];
  const hasMotion = to.some((value, axis) => Math.abs(value - from[axis]) > 1e-10) ||
    ((mode === "G2" || mode === "G3") && (words.has("I") || words.has("J")));
  if (hasMotion) {
    if (program.moves.length >= MAX_GCODE_MOTION_BLOCKS) {
      throw new RangeError(`Toolpath exceeds the ${MAX_GCODE_MOTION_BLOCKS.toLocaleString()}-motion limit`);
    }
    program.moves.push({
      kind: mode,
      segmentKind,
      from,
      to,
      i: words.get("I") ?? 0,
      j: words.get("J") ?? 0,
      feedRate: program.feedRate,
    });
  }
  program.position = to;
}

function appendProgramBlocks(
  program: ProgramBuilder,
  blocks: string[],
  segmentKind: ToolpathSegmentKind
): void {
  blocks.forEach((block) => appendProgramBlock(program, block, segmentKind));
}

export function sampleToolpathMove(move: ToolpathMove, segmentsPerCircle = 32): [number, number, number][] {
  if (move.kind !== "G2" && move.kind !== "G3") return [move.from, move.to];

  const centerX = move.from[0] + move.i;
  const centerY = move.from[1] + move.j;
  const radius = Math.hypot(move.from[0] - centerX, move.from[1] - centerY);
  if (!Number.isFinite(radius) || radius <= 1e-10) return [move.from, move.to];

  const startAngle = Math.atan2(move.from[1] - centerY, move.from[0] - centerX);
  const endAngle = Math.atan2(move.to[1] - centerY, move.to[0] - centerX);
  let sweep = endAngle - startAngle;
  if (move.kind === "G3") {
    while (sweep <= 0) sweep += Math.PI * 2;
  } else {
    while (sweep >= 0) sweep -= Math.PI * 2;
  }

  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI * 2) * segmentsPerCircle));
  return Array.from({ length: count + 1 }, (_, index) => {
    if (index === 0) return move.from;
    if (index === count) return move.to;
    const progress = index / count;
    const angle = startAngle + sweep * progress;
    return [
      centerX + radius * Math.cos(angle),
      centerY + radius * Math.sin(angle),
      move.from[2] + (move.to[2] - move.from[2]) * progress,
    ];
  });
}

export interface CircleRampArc {
  endX: number;
  endY: number;
  z: number;
  i: number;
  j: number;
}

export function buildCircleRampArcs(
  cx: number,
  cy: number,
  radius: number,
  startZ: number,
  endZ: number
): CircleRampArc[] {
  const travelDistance = (startZ - endZ) / RAMP_ENTRY_SLOPE;
  return buildHelicalCircleArcs(cx, cy, radius, 0, travelDistance, startZ, endZ);
}

function buildHelicalCircleArcs(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  travelDistance: number,
  startZ: number,
  endZ: number
): CircleRampArc[] {
  if (!Number.isFinite(radius) || radius <= 0 || travelDistance <= 0) return [];

  const arcs: CircleRampArc[] = [];
  const maxArcLength = Math.PI * radius;
  let traveled = 0;
  let angle = startAngle;

  while (traveled < travelDistance - 1e-9) {
    const arcLength = Math.min(maxArcLength, travelDistance - traveled);
    const startX = cx + radius * Math.cos(angle);
    const startY = cy + radius * Math.sin(angle);
    angle += arcLength / radius;
    const endX = cx + radius * Math.cos(angle);
    const endY = cy + radius * Math.sin(angle);
    traveled += arcLength;
    const z = traveled >= travelDistance - 1e-9
      ? endZ
      : startZ + ((endZ - startZ) * traveled) / travelDistance;

    arcs.push({
      endX,
      endY,
      z: parseFloat(z.toFixed(4)),
      i: cx - startX,
      j: cy - startY,
    });
  }
  return arcs;
}

function buildCircleReturnArcs(
  cx: number,
  cy: number,
  radius: number,
  traveledDistance: number,
  z: number
): CircleRampArc[] {
  const circumference = 2 * Math.PI * radius;
  if (circumference <= 0) return [];
  const distanceOnCircle = traveledDistance % circumference;
  const remainingDistance = distanceOnCircle < 1e-8 || circumference - distanceOnCircle < 1e-8
    ? 0
    : circumference - distanceOnCircle;
  const startAngle = distanceOnCircle / radius;
  return buildHelicalCircleArcs(cx, cy, radius, startAngle, remainingDistance, z, z);
}

export function sampleCircleRampPoints(
  cx: number,
  cy: number,
  radius: number,
  startZ: number,
  endZ: number,
  segmentsPerHalfArc = 16
): [number, number, number][] {
  const arcs = buildCircleRampArcs(cx, cy, radius, startZ, endZ);
  const segmentsPerCircle = Math.max(2, Math.floor(segmentsPerHalfArc) * 2);
  const points: [number, number, number][] = [[cx + radius, cy, startZ]];
  arcs.forEach((arc) => {
    const from = points.at(-1)!;
    const to: [number, number, number] = [arc.endX, arc.endY, arc.z];
    points.push(...sampleToolpathMove({
      kind: "G3",
      segmentKind: "ramp",
      from,
      to,
      i: arc.i,
      j: arc.j,
    }, segmentsPerCircle).slice(1));
  });

  return points;
}

export interface SquarePerimeterPath {
  points: [number, number][];
  hasEntryMove: boolean;
}

export function buildSquarePerimeterPath(
  cx: number,
  cy: number,
  shapeSize: number,
  bitDiameter: number,
  currentX: number,
  currentY: number
): SquarePerimeterPath {
  const halfBit = bitDiameter / 2;
  const xMin = cx - shapeSize / 2 + halfBit;
  const xMax = cx + shapeSize / 2 - halfBit;
  const yMin = cy - shapeSize / 2 + halfBit;
  const yMax = cy + shapeSize / 2 - halfBit;
  const corners: [number, number][] = [
    [xMin, yMin],
    [xMin, yMax],
    [xMax, yMax],
    [xMax, yMin],
  ];
  const startIndex = corners.findIndex(
    ([x, y]) => Math.abs(currentX - x) <= 1e-4 && Math.abs(currentY - y) <= 1e-4
  );

  if (startIndex < 0) {
    return {
      points: [[currentX, currentY], ...corners, corners[0]],
      hasEntryMove: true,
    };
  }

  return {
    points: Array.from({ length: corners.length + 1 }, (_, index) =>
      corners[(startIndex + index) % corners.length]
    ),
    hasEntryMove: false,
  };
}

function fmt(n: number, decimals = 4): string {
  return n.toFixed(decimals);
}

function feedFmt(n: number): string {
  return n.toFixed(1);
}

interface MachineState {
  currentFeedRate: number | null;
  currentX: number | null;
  currentY: number | null;
  currentZ: number | null;
}

function feedWord(feedRate: number, state: MachineState): string {
  if (state.currentFeedRate === feedRate) return "";
  state.currentFeedRate = feedRate;
  return `F${feedFmt(feedRate)}`;
}

function axisWord(axis: "X" | "Y", value: number, state: MachineState): string {
  const current = axis === "X" ? state.currentX : state.currentY;
  if (current !== null && fmt(current) === fmt(value)) return "";
  if (axis === "X") state.currentX = value;
  else state.currentY = value;
  return `${axis}${fmt(value)}`;
}

function coordinateWords(x: number, y: number, state: MachineState): string {
  return `${axisWord("X", x, state)}${axisWord("Y", y, state)}`;
}

function offsetWord(axis: "I" | "J", offset: number): string {
  return Number(fmt(offset)) === 0 ? "" : `${axis}${fmt(offset)}`;
}

function rapidToZ(z: number, state: MachineState): string | null {
  if (state.currentZ !== null && fmt(state.currentZ) === fmt(z)) return null;
  state.currentZ = z;
  return `G0Z${fmt(z)}`;
}

function rapidToXYAtZ(x: number, y: number, z: number, state: MachineState): string | null {
  const words = coordinateWords(x, y, state);
  const zWord = state.currentZ !== null && fmt(state.currentZ) === fmt(z) ? "" : `Z${fmt(z)}`;
  state.currentZ = z;
  return words || zWord ? `G0${words}${zWord}` : null;
}

function pushRapidToXYAtZ(
  program: ProgramBuilder,
  x: number,
  y: number,
  z: number,
  state: MachineState
): void {
  const move = rapidToXYAtZ(x, y, z, state);
  if (move) appendProgramBlock(program, move, "rapid");
}

function linearToZ(z: number, feedRate: number, state: MachineState): string {
  state.currentZ = z;
  return `G1Z${fmt(z)}${feedWord(feedRate, state)}`;
}

function arcMove(
  direction: "G2" | "G3",
  x: number,
  y: number,
  i: number,
  j: number,
  feedRate: number,
  state: MachineState
): string {
  return `${direction}${coordinateWords(x, y, state)}${offsetWord("I", i)}${offsetWord("J", j)}${feedWord(feedRate, state)}`;
}

function helicalArcMove(
  x: number,
  y: number,
  z: number,
  i: number,
  j: number,
  feedRate: number,
  state: MachineState
): string {
  const zWord = state.currentZ !== null && fmt(state.currentZ) === fmt(z) ? "" : `Z${fmt(z)}`;
  state.currentZ = z;
  return `G3${coordinateWords(x, y, state)}${zWord}${offsetWord("I", i)}${offsetWord("J", j)}${feedWord(feedRate, state)}`;
}

export interface GridCell {
  col: number;
  row: number;
  feedRate: number;
  depthPerPass: number;
  totalDepth: number;
  centerX: number;
  centerY: number;
}

export interface GridLayout {
  cells: GridCell[];
  totalWidth: number;
  totalHeight: number;
}

export function computeGridLayout(params: GcodeParams): GridLayout {
  const {
    gridCols, gridRows, shapeSize, spacing,
    feedRateMin, feedRateMax, depthMin, depthMax, passes
  } = params;

  const startX = 10;
  const startY = 10;
  const cellSize = shapeSize + spacing;

  const feedStep = gridCols > 1
    ? (feedRateMax - feedRateMin) / (gridCols - 1)
    : 0;
  const depthStep = gridRows > 1
    ? (depthMax - depthMin) / (gridRows - 1)
    : 0;

  const cells: GridCell[] = [];

  for (let row = 0; row < gridRows; row++) {
    for (let col = 0; col < gridCols; col++) {
      const feedRate = feedRateMin + col * feedStep;
      const depthPerPass = depthMin + row * depthStep;
      const totalDepth = depthPerPass * passes;

      const cx = startX + shapeSize / 2 + col * cellSize;
      const cy = startY + shapeSize / 2 + row * cellSize;

      cells.push({
        col, row,
        feedRate: Math.round(feedRate),
        depthPerPass: parseFloat(depthPerPass.toFixed(4)),
        totalDepth: parseFloat(totalDepth.toFixed(4)),
        centerX: cx,
        centerY: cy,
      });
    }
  }

  const totalWidth = startX * 2 + gridCols * cellSize - spacing;
  const totalHeight = startY * 2 + gridRows * cellSize - spacing;

  return { cells, totalWidth, totalHeight };
}

/**
 * Build the list of concentric square half-sizes for offset strategy.
 * Starts from (maxHalf mod stepDistance) so the outermost ring is exactly at maxHalf.
 * This matches the reference file pattern.
 */
function buildOffsetSquareRings(
  shapeSize: number,
  bitDiameter: number,
  stepover: number,
  direction: "center-out" | "edge-in"
): number[] {
  const halfBit = bitDiameter / 2;
  const maxHalf = shapeSize / 2 - halfBit;
  const stepDistance = bitDiameter * (stepover / 100);

  const rings: number[] = [];
  let h = maxHalf % stepDistance;
  if (h < 1e-6) h = stepDistance;
  while (h < maxHalf - 1e-6) {
    rings.push(h);
    h += stepDistance;
  }
  rings.push(maxHalf);

  return direction === "center-out" ? rings : [...rings].reverse();
}

/**
 * Build the list of radii for offset circle strategy.
 */
function buildOffsetCircleRadii(
  shapeSize: number,
  bitDiameter: number,
  stepover: number,
  direction: "center-out" | "edge-in"
): number[] {
  const halfBit = bitDiameter / 2;
  const maxRadius = shapeSize / 2 - halfBit;
  const stepDistance = bitDiameter * (stepover / 100);

  const radii: number[] = [];
  let r = maxRadius % stepDistance;
  if (r < 1e-6) r = stepDistance;
  while (r < maxRadius - 1e-6) {
    radii.push(r);
    r += stepDistance;
  }
  radii.push(maxRadius);

  return direction === "center-out" ? radii : [...radii].reverse();
}

function rasterSquare(
  cx: number, cy: number,
  shapeSize: number,
  bitDiameter: number,
  stepover: number,
  feedRate: number,
  tracker: MachineState
): string[] {
  const lines: string[] = [];
  const halfBit = bitDiameter / 2;
  const xMin = cx - shapeSize / 2 + halfBit;
  const xMax = cx + shapeSize / 2 - halfBit;
  const yMin = cy - shapeSize / 2 + halfBit;
  const yMax = cy + shapeSize / 2 - halfBit;

  const stepDistance = bitDiameter * (stepover / 100);

  lines.push(`G1${coordinateWords(xMax, yMin, tracker)}${feedWord(feedRate, tracker)}`);

  let goingLeft = true;
  let curY = yMin;

  while (curY < yMax - 1e-6) {
    const nextY = Math.min(curY + stepDistance, yMax);
    lines.push(axisWord("Y", nextY, tracker));
    curY = nextY;
    if (goingLeft) {
      lines.push(axisWord("X", xMin, tracker));
    } else {
      lines.push(axisWord("X", xMax, tracker));
    }
    goingLeft = !goingLeft;
  }

  return lines;
}

function perimeterSquare(
  cx: number, cy: number,
  shapeSize: number,
  bitDiameter: number,
  feedRate: number,
  tracker: MachineState
): string[] {
  const path = buildSquarePerimeterPath(
    cx,
    cy,
    shapeSize,
    bitDiameter,
    tracker.currentX ?? cx - shapeSize / 2 + bitDiameter / 2,
    tracker.currentY ?? cy - shapeSize / 2 + bitDiameter / 2
  );
  const lines: string[] = [];

  for (let index = 1; index < path.points.length; index++) {
    const [x, y] = path.points[index];
    const words = `${coordinateWords(x, y, tracker)}${index === 1 ? feedWord(feedRate, tracker) : ""}`;
    if (words) lines.push(words);
  }

  return lines;
}

function offsetSquareClear(
  cx: number, cy: number,
  shapeSize: number,
  bitDiameter: number,
  stepover: number,
  feedRate: number,
  direction: "center-out" | "edge-in",
  tracker: MachineState
): string[] {
  const lines: string[] = [];
  const rings = buildOffsetSquareRings(shapeSize, bitDiameter, stepover, direction);

  let first = true;
  for (const half of rings) {
    const x1 = cx - half;
    const x2 = cx + half;
    const y1 = cy - half;
    const y2 = cy + half;

    if (first) {
      lines.push(`G1${coordinateWords(x2, y1, tracker)}${feedWord(feedRate, tracker)}`);
      first = false;
    } else {
      lines.push(coordinateWords(x2, y1, tracker));
    }
    lines.push(axisWord("Y", y2, tracker));
    lines.push(coordinateWords(x1, y2, tracker));
    lines.push(axisWord("Y", y1, tracker));
    lines.push(coordinateWords(x2, y1, tracker));
  }

  return lines;
}

function offsetCircleClear(
  cx: number, cy: number,
  shapeSize: number,
  bitDiameter: number,
  stepover: number,
  feedRate: number,
  direction: "center-out" | "edge-in",
  tracker: MachineState
): string[] {
  const lines: string[] = [];
  const radii = buildOffsetCircleRadii(shapeSize, bitDiameter, stepover, direction);

  let first = true;
  for (const radius of radii) {
    const startX = cx + radius;
    const oppositeX = cx - radius;

    // Reposition radially to each concentric ring, then cut it with two
    // counter-clockwise arcs. Splitting the circle avoids controller-specific
    // handling of a full-circle arc whose endpoint equals its start point.
    if (first) {
      first = false;
    } else {
      const reposition = coordinateWords(startX, cy, tracker);
      if (reposition) lines.push(`G1${reposition}`);
    }

    lines.push(arcMove("G3", oppositeX, cy, -radius, 0, feedRate, tracker));
    lines.push(arcMove("G3", startX, cy, radius, 0, feedRate, tracker));
  }

  return lines;
}

function offsetCircleRampEntry(
  cx: number,
  cy: number,
  radius: number,
  plungeRate: number,
  rampStartZ: number,
  currentDepth: number,
  state: MachineState
): string[] {
  return buildCircleRampArcs(cx, cy, radius, rampStartZ, currentDepth).map(
    ({ endX, endY, z, i, j }) =>
      helicalArcMove(endX, endY, z, i, j, plungeRate, state)
  );
}

function offsetCircleRampReturn(
  cx: number,
  cy: number,
  radius: number,
  rampStartZ: number,
  currentDepth: number,
  feedRate: number,
  state: MachineState
): string[] {
  const travelDistance = (rampStartZ - currentDepth) / RAMP_ENTRY_SLOPE;
  return buildCircleReturnArcs(cx, cy, radius, travelDistance, currentDepth).map(
    ({ endX, endY, z, i, j }) =>
      helicalArcMove(endX, endY, z, i, j, feedRate, state)
  );
}

function perimeterCircle(
  cx: number, cy: number,
  shapeSize: number,
  bitDiameter: number,
  feedRate: number,
  tracker: MachineState
): string[] {
  const radius = shapeSize / 2 - bitDiameter / 2;
  const startX = cx + radius;
  const oppositeX = cx - radius;

  const lines: string[] = [];
  const reposition = coordinateWords(startX, cy, tracker);
  if (reposition) lines.push(`G1${reposition}${feedWord(feedRate, tracker)}`);
  lines.push(arcMove("G3", oppositeX, cy, -radius, 0, feedRate, tracker));
  lines.push(arcMove("G3", startX, cy, radius, 0, feedRate, tracker));
  return lines;
}

function squareRingDistance(
  cx: number,
  cy: number,
  halfSize: number,
  startDistance: number,
  travelDistance: number,
  startZ: number,
  endZ: number,
  feedRate: number,
  tracker: MachineState
): string[] {
  if (travelDistance <= 1e-9) return [];
  const points: [number, number][] = [
    [cx - halfSize, cy - halfSize],
    [cx + halfSize, cy - halfSize],
    [cx + halfSize, cy + halfSize],
    [cx - halfSize, cy + halfSize],
  ];
  const sideLength = 2 * halfSize;
  const perimeter = 4 * sideLength;
  if (sideLength <= 0 || perimeter <= 0) return [];

  const lines: string[] = [];
  let traveled = 0;
  let position = ((startDistance % perimeter) + perimeter) % perimeter;
  if (position >= perimeter - 1e-9) position = 0;
  let sideIndex = Math.min(points.length - 1, Math.floor(position / sideLength));
  let distanceOnSide = position - sideIndex * sideLength;
  if (sideLength - distanceOnSide <= 1e-9) {
    sideIndex = (sideIndex + 1) % points.length;
    distanceOnSide = 0;
  }
  while (traveled < travelDistance - 1e-9) {
    const segmentDistance = Math.min(sideLength - distanceOnSide, travelDistance - traveled);
    const from = points[sideIndex];
    const to = points[(sideIndex + 1) % points.length];
    const toFraction = (distanceOnSide + segmentDistance) / sideLength;
    const x = from[0] + (to[0] - from[0]) * toFraction;
    const y = from[1] + (to[1] - from[1]) * toFraction;
    const nextTraveled = traveled + segmentDistance;
    const z = startZ + ((endZ - startZ) * nextTraveled) / travelDistance;
    const zWord = tracker.currentZ !== null && fmt(tracker.currentZ) === fmt(z) ? "" : `Z${fmt(z)}`;
    tracker.currentZ = z;
    const xy = coordinateWords(x, y, tracker);
    lines.push(`G1${xy}${zWord}${feedWord(feedRate, tracker)}`);
    traveled = nextTraveled;
    distanceOnSide += segmentDistance;
    if (sideLength - distanceOnSide <= 1e-9) {
      sideIndex = (sideIndex + 1) % points.length;
      distanceOnSide = 0;
    }
  }
  return lines;
}

function offsetSquareRampEntry(
  cx: number, cy: number,
  innerHalf: number,
  plungeRate: number,
  rampStartZ: number,
  currentDepth: number,
  tracker: MachineState
): string[] {
  const travelDistance = (rampStartZ - currentDepth) / RAMP_ENTRY_SLOPE;
  return squareRingDistance(
    cx, cy, innerHalf, 0, travelDistance,
    rampStartZ, currentDepth, plungeRate, tracker
  );
}

function offsetSquareRampReturn(
  cx: number,
  cy: number,
  innerHalf: number,
  rampStartZ: number,
  currentDepth: number,
  feedRate: number,
  tracker: MachineState
): string[] {
  const travelDistance = (rampStartZ - currentDepth) / RAMP_ENTRY_SLOPE;
  const perimeter = 8 * innerHalf;
  const remainder = travelDistance % perimeter;
  const distanceToStart = remainder < 1e-8 || perimeter - remainder < 1e-8
    ? 0
    : perimeter - remainder;
  return squareRingDistance(
    cx, cy, innerHalf, travelDistance, distanceToStart,
    currentDepth, currentDepth, feedRate, tracker
  );
}

function rasterRampEntry(
  xMin: number,
  xMax: number,
  y: number,
  startZ: number,
  endZ: number,
  feedRate: number,
  tracker: MachineState
): string[] {
  const travelDistance = (startZ - endZ) / RAMP_ENTRY_SLOPE;
  const lineLength = xMax - xMin;
  if (travelDistance <= 0 || lineLength <= 0) return [];

  const lines: string[] = [];
  let traveled = 0;
  let x = xMin;
  let direction = 1;
  while (traveled < travelDistance - 1e-9) {
    const segmentDistance = Math.min(lineLength, travelDistance - traveled);
    x += direction * segmentDistance;
    traveled += segmentDistance;
    const z = traveled >= travelDistance - 1e-9
      ? endZ
      : startZ + ((endZ - startZ) * traveled) / travelDistance;
    tracker.currentZ = z;
    lines.push(`G1${coordinateWords(x, y, tracker)}Z${fmt(z)}${feedWord(feedRate, tracker)}`);
    direction *= -1;
  }
  return lines;
}

export function generateGcodeProgram(params: GcodeParams): GcodeProgram {
  const validationError = validateGcodeParams(params);
  if (validationError) throw new RangeError(validationError);

  const machineState: MachineState = {
    currentFeedRate: null,
    currentX: null,
    currentY: null,
    currentZ: null,
  };
  const program: ProgramBuilder = {
    lines: [],
    moves: [],
    position: [0, 0, params.zSafety],
    motionMode: null,
  };
  const { lines } = program;

  const {
    gridCols, gridRows, shapeSize, spacing,
    feedRateMin, feedRateMax, depthMin, depthMax, passes,
    bitDiameter, stepover, spindleSpeed,
    strategy, offsetDirection, entry,
    zSafety
  } = params;

  const startX = 10;
  const startY = 10;
  const cellSize = shapeSize + spacing;

  const feedStep = gridCols > 1 ? (feedRateMax - feedRateMin) / (gridCols - 1) : 0;
  const depthStep = gridRows > 1 ? (depthMax - depthMin) / (gridRows - 1) : 0;

  lines.push("T1");
  lines.push("G17");
  lines.push("G21");
  lines.push("G90");
  const initialSafeMove = rapidToZ(zSafety, machineState);
  if (initialSafeMove) appendProgramBlock(program, initialSafeMove, "rapid");
  pushRapidToXYAtZ(program, 0, 0, zSafety, machineState);
  lines.push(`S${spindleSpeed}M3`);

  for (let row = 0; row < gridRows; row++) {
    const depthPerPass = parseFloat((depthMin + row * depthStep).toFixed(4));

    for (let col = 0; col < gridCols; col++) {
      const feedRate = Math.round(feedRateMin + col * feedStep);
      const plungeRate = Math.round(feedRate * 0.5);
      const cuttingFeed = feedRate;

      const cx = startX + shapeSize / 2 + col * cellSize;
      const cy = startY + shapeSize / 2 + row * cellSize;

      const halfBit = bitDiameter / 2;

      for (let pass = 1; pass <= passes; pass++) {
        const currentDepth = parseFloat((-(depthPerPass * pass)).toFixed(4));
        const prevDepth = parseFloat((-(depthPerPass * (pass - 1))).toFixed(4));
        const rampStartZ = parseFloat((prevDepth + depthPerPass * RAMP_ENTRY_CLEARANCE_RATIO).toFixed(4));

        if (strategy === "offset" && params.shape === "square") {
          const rings = buildOffsetSquareRings(shapeSize, bitDiameter, stepover, offsetDirection ?? "center-out");
          const innerHalf = rings[0];
          const innerX1 = cx - innerHalf;
          const innerY1 = cy - innerHalf;

          if (entry === "ramp") {
            pushRapidToXYAtZ(program, innerX1, innerY1, zSafety, machineState);
            appendProgramBlock(program, linearToZ(rampStartZ, plungeRate, machineState), "plunge");
            appendProgramBlocks(program, offsetSquareRampEntry(cx, cy, innerHalf, plungeRate, rampStartZ, currentDepth, machineState), "ramp");
            appendProgramBlocks(program, offsetSquareRampReturn(
              cx, cy, innerHalf, rampStartZ, currentDepth, cuttingFeed, machineState
            ), "cut");
          } else {
            pushRapidToXYAtZ(program, innerX1, innerY1, zSafety, machineState);
            appendProgramBlock(program, linearToZ(currentDepth, plungeRate, machineState), "plunge");
          }

          appendProgramBlocks(program, offsetSquareClear(cx, cy, shapeSize, bitDiameter, stepover, cuttingFeed, offsetDirection ?? "center-out", machineState), "cut");
          appendProgramBlocks(program, perimeterSquare(cx, cy, shapeSize, bitDiameter, cuttingFeed, machineState), "perimeter");

        } else if (strategy === "offset" && params.shape === "circle") {
          const radii = buildOffsetCircleRadii(shapeSize, bitDiameter, stepover, offsetDirection ?? "center-out");
          const innerRadius = radii[0];
          const startX2 = cx + innerRadius;
          const startY2 = cy;

          if (entry === "ramp") {
            pushRapidToXYAtZ(program, startX2, startY2, zSafety, machineState);
            appendProgramBlock(program, linearToZ(rampStartZ, plungeRate, machineState), "plunge");
            // radii[0] is the selected first ring for either center-out or edge-in.
            appendProgramBlocks(program, offsetCircleRampEntry(
              cx,
              cy,
              innerRadius,
              plungeRate,
              rampStartZ,
              currentDepth,
              machineState
            ), "ramp");
            appendProgramBlocks(program, offsetCircleRampReturn(
              cx,
              cy,
              innerRadius,
              rampStartZ,
              currentDepth,
              cuttingFeed,
              machineState
            ), "cut");
          } else {
            pushRapidToXYAtZ(program, startX2, startY2, zSafety, machineState);
            appendProgramBlock(program, linearToZ(currentDepth, plungeRate, machineState), "plunge");
          }

          appendProgramBlocks(program, offsetCircleClear(cx, cy, shapeSize, bitDiameter, stepover, cuttingFeed, offsetDirection ?? "center-out", machineState), "cut");
          appendProgramBlocks(program, perimeterCircle(cx, cy, shapeSize, bitDiameter, cuttingFeed, machineState), "perimeter");

        } else {
          // Raster (or raster on circle treated as offset)
          const xCorner = cx - shapeSize / 2 + halfBit;
          const yCorner = cy - shapeSize / 2 + halfBit;
          if (entry === "ramp") {
            pushRapidToXYAtZ(program, xCorner, yCorner, zSafety, machineState);
            appendProgramBlock(program, linearToZ(rampStartZ, plungeRate, machineState), "plunge");
            appendProgramBlocks(program, rasterRampEntry(
              xCorner,
              cx + shapeSize / 2 - halfBit,
              yCorner,
              rampStartZ,
              currentDepth,
              plungeRate,
              machineState
            ), "ramp");
          } else {
            pushRapidToXYAtZ(program, xCorner, yCorner, zSafety, machineState);
            appendProgramBlock(program, linearToZ(currentDepth, plungeRate, machineState), "plunge");
          }

          if (params.shape === "square") {
            appendProgramBlocks(program, rasterSquare(cx, cy, shapeSize, bitDiameter, stepover, cuttingFeed, machineState), "cut");
            appendProgramBlocks(program, perimeterSquare(cx, cy, shapeSize, bitDiameter, cuttingFeed, machineState), "perimeter");
          } else {
            appendProgramBlocks(program, offsetCircleClear(cx, cy, shapeSize, bitDiameter, stepover, cuttingFeed, "center-out", machineState), "cut");
            appendProgramBlocks(program, perimeterCircle(cx, cy, shapeSize, bitDiameter, cuttingFeed, machineState), "perimeter");
          }
        }

        const retract = rapidToZ(zSafety, machineState);
        if (retract) appendProgramBlock(program, retract, "retract");
      }
    }
  }

  pushRapidToXYAtZ(program, 0, 0, zSafety, machineState);
  lines.push("M5");
  lines.push("M2");

  return {
    gcode: lines.join("\n"),
    moves: program.moves,
    complexity: estimateToolpathComplexity(params),
  };
}

export function generateGcode(params: GcodeParams): string {
  return generateGcodeProgram(params).gcode;
}
