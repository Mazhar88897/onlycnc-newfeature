import type { Config, Layout } from './project.ts';
import { fromCorner, generateGeometry, type Geometry, type Hole, type Point, type Rect } from './geometry.ts';

const CLEARANCE_MM = 0.1;
const EDGE_CLEARANCE_MM = 0.05;
const SPACING_SAMPLES = 64;

type HolePoint = Point & { radius: number; kind: Hole['kind'] };
export type AutoSpacingResult =
  | { ok: true; config: Config; spacing: number }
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

function layoutPositions(
  config: Config,
  layout: Layout,
  regions: Rect[],
  radius: number,
  spacing: number,
  offsetX: number,
  offsetY: number,
  kind: Hole['kind'],
): HolePoint[] {
  const holes: HolePoint[] = [];
  for (const region of regions) {
    for (let yIndex = 0; yIndex < layout.ny; yIndex++) {
      for (let xIndex = 0; xIndex < layout.nx; xIndex++) {
        const local = fromCorner(offsetX + xIndex * spacing, offsetY + yIndex * spacing, region, config.board.origin);
        holes.push({ ...local, radius, kind });
      }
    }
  }
  return holes;
}

function dogLPositions(config: Config, spacing: number, offsetX: number, offsetY: number): HolePoint[] {
  const radius = effectiveRadius(config, 'dog');
  const holes: HolePoint[] = [];
  for (let x = 0; x < config.dogs.nx; x++) holes.push({ x: offsetX + x * spacing, y: offsetY, radius, kind: 'dog' });
  for (let y = 1; y < config.dogs.ny; y++) holes.push({ x: offsetX, y: offsetY + y * spacing, radius, kind: 'dog' });
  return holes;
}

function valuesInRange(min: number, max: number, preferred: number): number[] {
  if (max < min - 1e-7) return [];
  const clamp = (value: number) => Math.max(min, Math.min(max, value));
  return [...new Set([clamp(preferred), min, min + (max - min) * 0.25, (min + max) / 2, min + (max - min) * 0.75, max]
    .map(value => Number(value.toFixed(4))))];
}

function evenlySpacedOffsets(size: number, count: number, radius: number, spacing: number, preferred: number): number[] {
  const min = radius + EDGE_CLEARANCE_MM;
  const max = size - radius - EDGE_CLEARANCE_MM - (count - 1) * spacing;
  const values = valuesInRange(min, max, preferred);
  return count === 1 ? [...new Set([values[0], values[3], values[1], values.at(-1)].filter((value): value is number => value !== undefined))] : values;
}

function maxPitch(size: number, count: number, radius: number) {
  return count <= 1 ? Number.POSITIVE_INFINITY : (size - 2 * (radius + EDGE_CLEARANCE_MM)) / (count - 1);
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

function crossProduct<T>(values: T[][], visit: (picked: T[]) => boolean): boolean {
  const picked: T[] = [];
  const walk = (index: number): boolean => {
    if (index === values.length) return visit(picked);
    for (const value of values[index]!) {
      picked.push(value);
      if (walk(index + 1)) return true;
      picked.pop();
    }
    return false;
  };
  return walk(0);
}

/**
 * Find one shared, even pitch for insert and dog holes. The action is explicit:
 * it may switch grid layouts to regular spacing and shift their offsets, but it
 * never changes counts, diameters, track geometry, or the physical bottom-left
 * reference of the dog-hole L.
 */
export function autoSpaceInsertDogHoles(config: Config): AutoSpacingResult {
  const initial = generateGeometry(config);
  if (!initial.structurallyValid) return { ok: false, message: 'Fix invalid layout values before using Automatic Spacing. No settings were changed.' };
  if (!hasInsertDogOverlap(initial.holes)) return { ok: false, message: 'There is no active insert-and-dog overlap to resolve. No settings were changed.' };

  const insertRadius = effectiveRadius(config, 'insert');
  const dogRadius = effectiveRadius(config, 'dog');
  const minimumPitch = 2 * Math.max(insertRadius, dogRadius) + CLEARANCE_MM;
  const insertRegions = regionsFor(config, initial, config.inserts.layout);
  const pitchLimits = [
    ...insertRegions.flatMap(region => [maxPitch(region.width, config.inserts.layout.nx, insertRadius), maxPitch(region.height, config.inserts.layout.ny, insertRadius)]),
  ];
  if (config.dogs.pattern === 'grid') {
    const dogRegions = regionsFor(config, initial, config.dogs.layout);
    pitchLimits.push(...dogRegions.flatMap(region => [maxPitch(region.width, config.dogs.layout.nx, dogRadius), maxPitch(region.height, config.dogs.layout.ny, dogRadius)]));
  } else {
    pitchLimits.push(maxPitch(initial.board.width, config.dogs.nx, dogRadius), maxPitch(initial.board.height, config.dogs.ny, dogRadius));
  }

  const finiteLimits = pitchLimits.filter(Number.isFinite);
  const previousPitch = Math.max(
    config.inserts.layout.spacingX, config.inserts.layout.spacingY,
    config.dogs.pattern === 'grid' ? config.dogs.layout.spacingX : config.dogs.spacingX,
    config.dogs.pattern === 'grid' ? config.dogs.layout.spacingY : config.dogs.spacingY,
  );
  const maximumPitch = Math.min(10000, finiteLimits.length ? Math.min(...finiteLimits) : Math.max(minimumPitch, previousPitch));
  if (maximumPitch < minimumPitch - 1e-7) {
    return { ok: false, message: 'The current hole counts and diameters cannot fit with safe spacing on this board. Reduce counts or hole sizes, then try again. No settings were changed.' };
  }

  const insertSize = (axis: 'x' | 'y') => Math.min(...insertRegions.map(region => axis === 'x' ? region.width : region.height));
  const insertPreferred = (axis: 'x' | 'y') => config.inserts.layout.advanced
    ? axis === 'x' ? config.inserts.layout.offsetX : config.inserts.layout.offsetY
    : axis === 'x' ? config.inserts.layout.marginX : config.inserts.layout.marginY;
  const dogRegions = config.dogs.pattern === 'grid' ? regionsFor(config, initial, config.dogs.layout) : [];
  const dogGridSize = (axis: 'x' | 'y') => Math.min(...dogRegions.map(region => axis === 'x' ? region.width : region.height));
  const dogGridPreferred = (axis: 'x' | 'y') => config.dogs.layout.advanced
    ? axis === 'x' ? config.dogs.layout.offsetX : config.dogs.layout.offsetY
    : axis === 'x' ? config.dogs.layout.marginX : config.dogs.layout.marginY;
  const dogCornerOffset = config.dogs.linked ? config.dogs.offsetX : config.dogs.offsetY;
  const pitchSteps = 80;

  for (let step = 0; step <= pitchSteps; step++) {
    const rawPitch = maximumPitch - (maximumPitch - minimumPitch) * step / pitchSteps;
    const spacing = Number(rawPitch.toFixed(3));
    if (spacing < minimumPitch - 1e-7) continue;

    const offsetChoices = [
      evenlySpacedOffsets(insertSize('x'), config.inserts.layout.nx, insertRadius, spacing, insertPreferred('x')),
      evenlySpacedOffsets(insertSize('y'), config.inserts.layout.ny, insertRadius, spacing, insertPreferred('y')),
    ];
    if (offsetChoices.some(values => !values.length)) continue;
    if (config.dogs.pattern === 'grid') {
      offsetChoices.push(
        evenlySpacedOffsets(dogGridSize('x'), config.dogs.layout.nx, dogRadius, spacing, dogGridPreferred('x')),
        evenlySpacedOffsets(dogGridSize('y'), config.dogs.layout.ny, dogRadius, spacing, dogGridPreferred('y')),
      );
      if (offsetChoices.some(values => !values.length)) continue;
    } else if (config.dogs.linked) {
      const min = dogRadius + EDGE_CLEARANCE_MM;
      const max = Math.min(
        initial.board.width - dogRadius - EDGE_CLEARANCE_MM - (config.dogs.nx - 1) * spacing,
        initial.board.height - dogRadius - EDGE_CLEARANCE_MM - (config.dogs.ny - 1) * spacing,
      );
      offsetChoices.push(valuesInRange(min, max, dogCornerOffset));
      if (!offsetChoices[2]!.length) continue;
    } else {
      offsetChoices.push(
        evenlySpacedOffsets(initial.board.width, config.dogs.nx, dogRadius, spacing, config.dogs.offsetX),
        evenlySpacedOffsets(initial.board.height, config.dogs.ny, dogRadius, spacing, config.dogs.offsetY),
      );
      if (offsetChoices.some(values => !values.length)) continue;
    }

    let result: AutoSpacingResult | null = null;
    const found = crossProduct(offsetChoices, offsets => {
      const insertLayout = { ...config.inserts.layout, advanced: true, offsetX: offsets[0]!, offsetY: offsets[1]!, spacingX: spacing, spacingY: spacing };
      const insertHoles = layoutPositions(config, insertLayout, insertRegions, insertRadius, spacing, offsets[0]!, offsets[1]!, 'insert');
      let dogHoles: HolePoint[];
      let dogLayout = config.dogs.layout;
      let dogOffsetX = config.dogs.offsetX;
      let dogOffsetY = config.dogs.offsetY;
      if (config.dogs.pattern === 'grid') {
        dogLayout = { ...config.dogs.layout, advanced: true, offsetX: offsets[2]!, offsetY: offsets[3]!, spacingX: spacing, spacingY: spacing };
        dogHoles = layoutPositions(config, dogLayout, dogRegions, dogRadius, spacing, offsets[2]!, offsets[3]!, 'dog');
      } else {
        dogOffsetX = offsets[2]!;
        dogOffsetY = config.dogs.linked ? dogOffsetX : offsets[3]!;
        dogHoles = dogLPositions(config, spacing, dogOffsetX, dogOffsetY);
      }
      if (hasAnyOverlap([...insertHoles, ...dogHoles])) return false;

      const candidate = structuredClone(config);
      candidate.inserts.layout = insertLayout;
      candidate.dogs.layout = dogLayout;
      if (candidate.dogs.pattern === 'grid') {
        candidate.dogs.layout.spacingX = spacing;
        candidate.dogs.layout.spacingY = spacing;
      } else {
        candidate.dogs.offsetX = dogOffsetX;
        if (!candidate.dogs.linked) candidate.dogs.offsetY = dogOffsetY;
        candidate.dogs.spacingX = spacing;
        candidate.dogs.spacingY = spacing;
        candidate.dogs.custom = false;
        candidate.dogs.spacesX = [];
        candidate.dogs.spacesY = [];
      }
      const preview = generateGeometry(candidate);
      if (!preview.structurallyValid || preview.issues.some(issue => issue.kind === 'overlap')) return false;
      const priorNonOverlapIssues = initial.issues.filter(issue => issue.kind !== 'overlap').length;
      if (preview.issues.filter(issue => issue.kind !== 'overlap').length > priorNonOverlapIssues) return false;
      candidate.exclusions = withRemappedExclusions(initial, preview, config.exclusions);
      const finalGeometry = generateGeometry(candidate);
      if (!finalGeometry.structurallyValid || finalGeometry.issues.some(issue => issue.kind === 'overlap')) return false;
      if (finalGeometry.issues.filter(issue => issue.kind !== 'overlap').length > priorNonOverlapIssues) return false;
      result = { ok: true, config: candidate, spacing };
      return true;
    });
    if (found) return result!;
  }

  return { ok: false, message: 'Could not find an even, overlap-free spacing that also preserves the current board and track clearances. No settings were changed; adjust offsets or the track layout manually.' };
}
