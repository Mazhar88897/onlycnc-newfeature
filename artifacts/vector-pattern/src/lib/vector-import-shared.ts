import { bounds, transformObjects } from './geometry.ts';
import { uid, type Unit, type VectorObject } from './model.ts';

export const MAX_VECTOR_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORTED_PATHS = 5_000;
export const MAX_IMPORTED_NODES = 50_000;
const MAX_SOURCE_COORDINATE = 1e12;
const MAX_DOCUMENT_COORDINATE = 1e6;

export type VectorImportResult = {
  objects: VectorObject[];
  sourceSizeMm: { width: number; height: number };
  sourceUnits: string;
  assumedUnits?: string;
};

export function makePath(nodes: VectorObject['nodes'], closed: boolean, name: string): VectorObject {
  return { id: uid(), name, visible: true, nodes, closed };
}

export function finishVectorImport(
  paths: VectorObject[],
  sourceUnits: string,
  assumedUnits: string | undefined,
  workArea: { width: number; height: number },
): VectorImportResult {
  if (!paths.length) throw new Error('No editable vector paths were found in this file.');
  if (paths.length > MAX_IMPORTED_PATHS) throw new Error(`This file contains too many separate paths. The limit is ${MAX_IMPORTED_PATHS}.`);

  let nodes = 0;
  for (const path of paths) {
    if (path.children || path.primitive) throw new Error('The importer returned unsupported grouped or parametric geometry.');
    if (path.nodes.length < (path.closed ? 3 : 2)) throw new Error('The file contains a path with too few points to import.');
    nodes += path.nodes.length;
    if (nodes > MAX_IMPORTED_NODES) throw new Error(`This file is too complex to import safely. The limit is ${MAX_IMPORTED_NODES} editable nodes.`);
    for (const node of path.nodes) {
      for (const point of [node.point, node.handleIn, node.handleOut]) {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y) ||
            Math.abs(point.x) > MAX_SOURCE_COORDINATE || Math.abs(point.y) > MAX_SOURCE_COORDINATE) {
          throw new Error('The file contains coordinates that are invalid or too large to import.');
        }
      }
    }
  }

  const sourceBounds = bounds(paths);
  if (![sourceBounds.x, sourceBounds.y, sourceBounds.width, sourceBounds.height].every(Number.isFinite) ||
      sourceBounds.width < 0 || sourceBounds.height < 0 || (sourceBounds.width === 0 && sourceBounds.height === 0)) {
    throw new Error('The file does not contain a usable two-dimensional drawing.');
  }
  const dx = workArea.width / 2 - (sourceBounds.x + sourceBounds.width / 2);
  const dy = workArea.height / 2 - (sourceBounds.y + sourceBounds.height / 2);
  const centered = transformObjects(paths, { translateX: dx, translateY: dy });
  const centeredBounds = bounds(centered);
  if (![centeredBounds.x, centeredBounds.y, centeredBounds.width, centeredBounds.height].every(Number.isFinite) ||
      Math.max(Math.abs(centeredBounds.x), Math.abs(centeredBounds.y),
        Math.abs(centeredBounds.x + centeredBounds.width), Math.abs(centeredBounds.y + centeredBounds.height),
        centeredBounds.width, centeredBounds.height) > MAX_DOCUMENT_COORDINATE) {
    throw new Error('The imported drawing exceeds the editor’s 1,000,000 mm geometry limit.');
  }
  return {
    objects: centered,
    sourceSizeMm: { width: sourceBounds.width, height: sourceBounds.height },
    sourceUnits,
    ...(assumedUnits ? { assumedUnits } : {}),
  };
}

export function unitToMillimetres(unit: Unit): number {
  switch (unit) {
    case 'mm': return 1;
    case 'in': return 25.4;
    case 'px': return 25.4 / 96;
  }
}

export function displayNameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').trim();
  return base.slice(0, 48) || 'Imported artwork';
}
