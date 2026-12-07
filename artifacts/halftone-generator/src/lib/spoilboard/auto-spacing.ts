import { toDisplay, type Config, type Layout } from './project.ts';
import { fromCorner, generateGeometry, type Geometry, type Hole, type Point, type Rect } from './geometry.ts';

const CLEARANCE_MM = 0.1;
const MAX_PITCH_MM = 10000;

type HolePoint = Point & { radius: number; kind: Hole['kind'] };
export type AutoSpacingResult =
  | { ok: true; config: Config; spacingX: number; spacingY: number }
  | { ok: false; message: string };

function effectiveRadius(config: Config, kind: Hole['kind']) {
  if (kind === 'dog') return config.dogs.diameter / 2;
  return Math.max(config.inserts.diameter, config.inserts.recess ? config.inserts.recessDiameter : 0) / 2;
}

function regionsFor(config: Config, geometry: Geometry, layout: Layout): Rect[] {
  return layout.scope === 'strip' && config.tracks.enabled && config.tracks.construction === 'precut'
    ? geometry.strips
    : [geometry.board];
}

function centeredOffset(size: number, count: number, spacing: number) {
  return count === 1 ? size / 2 : (size - (count - 1) * spacing) / 2;
}

function layoutPositions(
  config: Config,
  layout: Layout,
  regions: Rect[],
  radius: number,
  spacingX: number,
  spacingY: number,
  offsetX: number,
  offsetY: number,
  kind: Hole['kind'],
): HolePoint[] {
  const holes: HolePoint[] = [];
  for (const region of regions) {
    for (let yIndex = 0; yIndex < layout.ny; yIndex++) {
      for (let xIndex = 0; xIndex < layout.nx; xIndex++) {
        const local = fromCorner(offsetX + xIndex * spacingX, offsetY + yIndex * spacingY, region, config.board.origin);
        holes.push({ ...local, radius, kind });
      }
    }
  }
  return holes;
}

function dogLPositions(config: Config, spacingX: number, spacingY: number, offsetX: number, offsetY: number): HolePoint[] {
  const radius = effectiveRadius(config, 'dog');
  const holes: HolePoint[] = [];
  for (let x = 0; x < config.dogs.nx; x++) holes.push({ x: offsetX + x * spacingX, y: offsetY, radius, kind: 'dog' });
  for (let y = 1; y < config.dogs.ny; y++) holes.push({ x: offsetX, y: offsetY + y * spacingY, radius, kind: 'dog' });
  return holes;
}

function maximumCenteredPitch(regions: Rect[], count: number, axis: 'x' | 'y', edgeCenterDistance: number) {
  const sizes = regions.map(region => axis === 'x' ? region.width : region.height);
  if (count <= 1) return sizes.every(size => size >= 2 * edgeCenterDistance) ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  return Math.min(...sizes.map(size => (size - 2 * edgeCenterDistance) / (count - 1)));
}

function maximumLSpacing(boardSize: number, count: number, offset: number, edgeCenterDistance: number) {
  if (count <= 1) return offset + edgeCenterDistance <= boardSize ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  return (boardSize - offset - edgeCenterDistance) / (count - 1);
}

function hasAnyOverlap(holes: HolePoint[]): boolean {
  const largestRadius = Math.max(0, ...holes.map(hole => hole.radius));
  const cellSize = Math.max(1, largestRadius * 2 + CLEARANCE_MM);
  const cells = new Map<string, HolePoint[]>();
  for (const hole of holes) {
    const cellX = Math.floor(hole.x / cellSize), cellY = Math.floor(hole.y / cellSize);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const other of cells.get(`${cellX + dx},${cellY + dy}`) ?? []) {
        if (Math.hypot(hole.x - other.x, hole.y - other.y) < hole.radius + other.radius + CLEARANCE_MM - 1e-7) return true;
      }
    }
    const key = `${cellX},${cellY}`;
    const bucket = cells.get(key) ?? [];
    bucket.push(hole);
    cells.set(key, bucket);
  }
  return false;
}

export function hasInsertDogOverlap(holes: Hole[]): boolean {
  const active = holes.filter(hole => !hole.excluded);
  const largestRadius = Math.max(0, ...active.map(hole => Math.max(hole.radius, hole.headRadius)));
  const cellSize = Math.max(1, largestRadius * 2);
  const dogCells = new Map<string, Hole[]>();
  for (const hole of active) {
    if (hole.kind !== 'dog') continue;
    const key = `${Math.floor(hole.x / cellSize)},${Math.floor(hole.y / cellSize)}`;
    const bucket = dogCells.get(key) ?? [];
    bucket.push(hole);
    dogCells.set(key, bucket);
  }
  for (const insert of active) {
    if (insert.kind !== 'insert') continue;
    const cellX = Math.floor(insert.x / cellSize), cellY = Math.floor(insert.y / cellSize);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const dog of dogCells.get(`${cellX + dx},${cellY + dy}`) ?? []) {
        if (Math.hypot(insert.x - dog.x, insert.y - dog.y) < Math.max(insert.radius, insert.headRadius) + Math.max(dog.radius, dog.headRadius) - 1e-7) return true;
      }
    }
  }
  return false;
}

function withRemappedExclusions(previous: Geometry, next: Geometry, exclusions: string[]): string[] {
  const previousIds = new Set(previous.holes.map(hole => hole.id));
  const mapped = new Set(exclusions.filter(id => !previousIds.has(id)));
  for (const kind of ['insert', 'dog'] as const) {
    const before = previous.holes.filter(hole => hole.kind === kind);
    const after = next.holes.filter(hole => hole.kind === kind);
    for (let index = 0; index < before.length; index++) {
      if (exclusions.includes(before[index]!.id) && after[index]) mapped.add(after[index]!.id);
    }
  }
  return [...mapped];
}

function average(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function candidatePitches(minimum: number, maximum: number, preferred: number): number[] {
  if (maximum < minimum - 1e-7) return [];
  const target = Math.max(minimum, Math.min(maximum, preferred));
  const values = new Set<number>([target]);
  if (Number.isFinite(maximum)) values.add(maximum);
  values.add(minimum);
  const deltas = [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100];
  for (const delta of deltas) {
    for (const candidate of [target - delta, target + delta]) {
      if (candidate >= minimum - 1e-7 && candidate <= maximum + 1e-7) values.add(Number(candidate.toFixed(3)));
    }
  }
  return [...values]
    .filter(value => value >= minimum - 1e-7 && value <= maximum + 1e-7)
    .sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || b - a);
}

function customSpacingAverage(spaces: number[], fallback: number) {
  return spaces.length ? average(spaces) : fallback;
}

/**
 * Rebalance insert and dog layouts around each board/strip centre. Per-axis
 * pitches remain independent; the configured edge web is retained around the
 * widest hole or recess. The dog L stays referenced from physical bottom-left.
 */
export function autoSpaceInsertDogHoles(config: Config): AutoSpacingResult {
  const initial = generateGeometry(config);
  if (!initial.structurallyValid) return { ok: false, message: 'Fix invalid layout values before using Automatic Spacing. No settings were changed.' };
  if (!hasInsertDogOverlap(initial.holes)) return { ok: false, message: 'There is no active insert-and-dog overlap to resolve. No settings were changed.' };

  const edgeWeb = config.safety.minimumEdgeWeb;
  const insertRadius = effectiveRadius(config, 'insert');
  const dogRadius = effectiveRadius(config, 'dog');
  const insertReserve = insertRadius + edgeWeb;
  const dogReserve = dogRadius + edgeWeb;
  const insertRegions = regionsFor(config, initial, config.inserts.layout);
  const dogRegions = config.dogs.pattern === 'grid' ? regionsFor(config, initial, config.dogs.layout) : [];
  const axis = (name: 'x' | 'y') => name === 'x' ? 'width' : 'height';
  const minSize = (regions: Rect[], name: 'x' | 'y') => Math.min(...regions.map(region => region[axis(name)]));
  const previousDogsX = config.dogs.pattern === 'grid'
    ? config.dogs.layout.spacingX
    : customSpacingAverage(config.dogs.spacesX, config.dogs.spacingX);
  const previousDogsY = config.dogs.pattern === 'grid'
    ? config.dogs.layout.spacingY
    : customSpacingAverage(config.dogs.spacesY, config.dogs.spacingY);
  const preferredX = average([config.inserts.layout.spacingX, previousDogsX]);
  const preferredY = average([config.inserts.layout.spacingY, previousDogsY]);

  const minPitch = (name: 'x' | 'y') => {
    const radii: number[] = [];
    if ((name === 'x' ? config.inserts.layout.nx : config.inserts.layout.ny) > 1) radii.push(insertRadius);
    const dogCount = config.dogs.pattern === 'grid'
      ? name === 'x' ? config.dogs.layout.nx : config.dogs.layout.ny
      : name === 'x' ? config.dogs.nx : config.dogs.ny;
    if (dogCount > 1) radii.push(dogRadius);
    return radii.length ? Math.max(...radii) * 2 + CLEARANCE_MM : 0.1;
  };

  const maxPitchX = Math.min(
    maximumCenteredPitch(insertRegions, config.inserts.layout.nx, 'x', insertReserve),
    config.dogs.pattern === 'grid'
      ? maximumCenteredPitch(dogRegions, config.dogs.layout.nx, 'x', dogReserve)
      : Number.POSITIVE_INFINITY,
  );
  const maxPitchY = Math.min(
    maximumCenteredPitch(insertRegions, config.inserts.layout.ny, 'y', insertReserve),
    config.dogs.pattern === 'grid'
      ? maximumCenteredPitch(dogRegions, config.dogs.layout.ny, 'y', dogReserve)
      : Number.POSITIVE_INFINITY,
  );

  let dogOffsetX = config.dogs.offsetX;
  let dogOffsetY = config.dogs.linked ? dogOffsetX : config.dogs.offsetY;
  if (config.dogs.pattern === 'l') {
    dogOffsetX = Math.max(dogOffsetX, dogReserve);
    dogOffsetY = config.dogs.linked ? dogOffsetX : Math.max(dogOffsetY, dogReserve);
  }
  const lMaxPitchX = config.dogs.pattern === 'l'
    ? maximumLSpacing(initial.board.width, config.dogs.nx, dogOffsetX, dogReserve)
    : Number.POSITIVE_INFINITY;
  const lMaxPitchY = config.dogs.pattern === 'l'
    ? maximumLSpacing(initial.board.height, config.dogs.ny, dogOffsetY, dogReserve)
    : Number.POSITIVE_INFINITY;
  const allowedMaxX = Math.min(MAX_PITCH_MM, maxPitchX, lMaxPitchX);
  const allowedMaxY = Math.min(MAX_PITCH_MM, maxPitchY, lMaxPitchY);
  const pitchesX = candidatePitches(minPitch('x'), allowedMaxX, preferredX);
  const pitchesY = candidatePitches(minPitch('y'), allowedMaxY, preferredY);
  if (!pitchesX.length || !pitchesY.length) {
    return { ok: false, message: `The selected counts, hole sizes and ${Number(toDisplay(edgeWeb, config.unit).toFixed(2))} ${config.unit} edge web cannot fit in the available board or strip area. No settings were changed.` };
  }

  const combinations = pitchesX.flatMap(spacingX => pitchesY.map(spacingY => ({
    spacingX,
    spacingY,
    cost: Math.abs(spacingX - preferredX) / Math.max(preferredX, 1) + Math.abs(spacingY - preferredY) / Math.max(preferredY, 1),
  }))).sort((a, b) => a.cost - b.cost || b.spacingX - a.spacingX || b.spacingY - a.spacingY);

  const priorNonOverlapIssues = initial.issues.filter(issue => issue.kind !== 'overlap').length;
  for (const { spacingX, spacingY } of combinations) {
    const insertOffsetX = centeredOffset(minSize(insertRegions, 'x'), config.inserts.layout.nx, spacingX);
    const insertOffsetY = centeredOffset(minSize(insertRegions, 'y'), config.inserts.layout.ny, spacingY);
    const insertLayout = {
      ...config.inserts.layout,
      advanced: true,
      offsetX: insertOffsetX,
      offsetY: insertOffsetY,
      spacingX,
      spacingY,
    };
    const insertHoles = layoutPositions(config, insertLayout, insertRegions, insertRadius, spacingX, spacingY, insertOffsetX, insertOffsetY, 'insert');
    let dogHoles: HolePoint[];
    let dogLayout = config.dogs.layout;
    if (config.dogs.pattern === 'grid') {
      const dogOffsetGridX = centeredOffset(minSize(dogRegions, 'x'), config.dogs.layout.nx, spacingX);
      const dogOffsetGridY = centeredOffset(minSize(dogRegions, 'y'), config.dogs.layout.ny, spacingY);
      dogLayout = {
        ...config.dogs.layout,
        advanced: true,
        offsetX: dogOffsetGridX,
        offsetY: dogOffsetGridY,
        spacingX,
        spacingY,
      };
      dogHoles = layoutPositions(config, dogLayout, dogRegions, dogRadius, spacingX, spacingY, dogOffsetGridX, dogOffsetGridY, 'dog');
    } else {
      dogHoles = dogLPositions(config, spacingX, spacingY, dogOffsetX, dogOffsetY);
    }
    if (hasAnyOverlap([...insertHoles, ...dogHoles])) continue;

    const candidate = structuredClone(config);
    candidate.inserts.layout = insertLayout;
    candidate.dogs.layout = dogLayout;
    if (candidate.dogs.pattern === 'grid') {
      candidate.dogs.layout.spacingX = spacingX;
      candidate.dogs.layout.spacingY = spacingY;
    } else {
      candidate.dogs.offsetX = dogOffsetX;
      if (!candidate.dogs.linked) candidate.dogs.offsetY = dogOffsetY;
      candidate.dogs.spacingX = spacingX;
      candidate.dogs.spacingY = spacingY;
      candidate.dogs.custom = false;
      candidate.dogs.spacesX = [];
      candidate.dogs.spacesY = [];
    }
    const preview = generateGeometry(candidate);
    if (!preview.structurallyValid || preview.issues.some(issue => issue.kind === 'overlap')) continue;
    if (preview.issues.filter(issue => issue.kind !== 'overlap').length > priorNonOverlapIssues) continue;
    candidate.exclusions = withRemappedExclusions(initial, preview, config.exclusions);
    const finalGeometry = generateGeometry(candidate);
    if (!finalGeometry.structurallyValid || finalGeometry.issues.some(issue => issue.kind === 'overlap')) continue;
    if (finalGeometry.issues.filter(issue => issue.kind !== 'overlap').length > priorNonOverlapIssues) continue;
    return { ok: true, config: candidate, spacingX, spacingY };
  }

  return {
    ok: false,
    message: `Could not find a centred layout with no overlaps and at least ${Number(toDisplay(edgeWeb, config.unit).toFixed(2))} ${config.unit} of material beyond each hole/recess. No settings were changed; reduce hole counts or sizes, or choose a smaller edge web.`,
  };
}
