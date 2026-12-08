import type { VectorObject } from './model';
import { evaluate } from './geometry.ts';

const COINCIDENT_TOLERANCE_MM = 1e-5;

export type RepeatOverlap = {
  firstCopy: number;
  duplicateCopy: number;
  safeCopies: number;
};

function nodeToken(node: VectorObject['nodes'][number], reverse = false) {
  const incoming = reverse ? node.handleOut : node.handleIn;
  const outgoing = reverse ? node.handleIn : node.handleOut;
  return [node.point.x, node.point.y, incoming.x, incoming.y, outgoing.x, outgoing.y]
    .map((value) => Math.round(value / COINCIDENT_TOLERANCE_MM))
    .join(',');
}

function leastRotationIndex(values: string[]) {
  const n = values.length;
  if (n < 2) return 0;
  let i = 0, j = 1, k = 0;
  while (i < n && j < n && k < n) {
    const a = values[(i + k) % n]!;
    const b = values[(j + k) % n]!;
    if (a === b) {
      k++;
      continue;
    }
    if (a > b) {
      i += k + 1;
      if (i <= j) i = j + 1;
    } else {
      j += k + 1;
      if (j <= i) j = i + 1;
    }
    k = 0;
  }
  return Math.min(i, j) % n;
}

function rotateToLeast(values: string[]) {
  const index = leastRotationIndex(values);
  return [...values.slice(index), ...values.slice(0, index)].join(';');
}

function pathSignature(path: VectorObject) {
  const forward = path.nodes.map((node) => nodeToken(node));
  const reverse = path.nodes.slice().reverse().map((node) => nodeToken(node, true));
  const forwardKey = path.closed ? rotateToLeast(forward) : forward.join(';');
  const reverseKey = path.closed ? rotateToLeast(reverse) : reverse.join(';');
  return `${path.closed ? 'closed' : 'open'}:${path.nodes.length}:${forwardKey < reverseKey ? forwardKey : reverseKey}`;
}

function copyIndexFromId(id: string, ownerId: string): number | null {
  const prefix = `${ownerId}:`;
  if (!id.startsWith(prefix)) return null;
  const rest = id.slice(prefix.length);
  const separator = rest.indexOf(':');
  if (separator <= 0) return null;
  const index = Number(rest.slice(0, separator));
  return Number.isInteger(index) && index >= 0 ? index : null;
}

/**
 * Finds a whole path that is coincident in two different instances of a live repeat.
 * Comparison is direction-independent and closed paths may begin at any anchor.
 */
export function findRepeatOverlap(object: VectorObject): RepeatOverlap | null {
  if (!object.effect?.visible || object.effect.copies < 1) return null;

  try {
    const paths = evaluate([object]);
    const firstInstanceByPath = new Map<string, number>();
    for (const path of paths) {
      const copy = copyIndexFromId(path.id, object.id);
      if (copy === null) continue;
      const signature = pathSignature(path);
      const first = firstInstanceByPath.get(signature);
      if (first !== undefined && first !== copy) return { firstCopy: first, duplicateCopy: copy, safeCopies: Math.max(0, copy - 1) };
      if (first === undefined) firstInstanceByPath.set(signature, copy);
    }
  } catch {
    // The editor already reports invalid or over-complex repeat geometry separately.
  }
  return null;
}

function sortedSignatures(paths: VectorObject[]) {
  return paths.map((path) => pathSignature(path)).sort();
}

function sameSignatureSet(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function candidateSymmetryOrders(basePaths: VectorObject[]): number[] {
  const orders = new Set<number>([2, 3, 4, 5, 6, 8, 9, 10, 12]);
  if (basePaths.length === 1) {
    const n = basePaths[0]!.nodes.length;
    for (let k = 2; k <= Math.min(64, n); k++) {
      if (n % k === 0) orders.add(k);
    }
  } else {
    const m = basePaths.length;
    for (let k = 2; k <= Math.min(36, m); k++) {
      if (m % k === 0) orders.add(k);
    }
  }
  return [...orders].sort((a, b) => b - a);
}

/**
 * Returns the smallest rotational sweep angle (in degrees, dividing 360) at which
 * rotating the object around its active repeat pivot maps the entire object onto itself.
 * For example: 180 for a centred ellipse/rectangle, 90 for a centred square, 360 for
 * an off-centre or asymmetrical shape.
 */
export function findRotationalSymmetrySweep(object: VectorObject): number {
  const baseObject: VectorObject = { ...object, effect: undefined };
  let basePaths: VectorObject[];
  try {
    basePaths = evaluate([baseObject]);
  } catch {
    return 360;
  }
  if (basePaths.length === 0) return 360;
  const baseSigs = sortedSignatures(basePaths);
  const origin = object.effect?.origin ?? 4;
  const customPivot = object.effect?.customPivot ?? null;

  for (const order of candidateSymmetryOrders(basePaths)) {
    const angle = 360 / order;
    const probe: VectorObject = {
      ...object,
      effect: {
        copies: 1,
        angle,
        moveX: 0,
        moveY: 0,
        scaleX: 100,
        scaleY: 100,
        reflectX: false,
        reflectY: false,
        origin,
        customPivot,
        visible: true,
      },
    };
    try {
      const evaluated = evaluate([probe]);
      const rotated = evaluated.filter((path) => copyIndexFromId(path.id, object.id) === 1);
      if (rotated.length === basePaths.length && sameSignatureSet(baseSigs, sortedSignatures(rotated))) {
        return angle;
      }
    } catch {
      // Ignore probe evaluation errors and fall back to a full 360° sweep.
    }
  }
  return 360;
}

/**
 * Computes the even rotation angle per copy to fill a full unique circle around
 * the object's active repeat pivot without landing duplicate copies on top of earlier ones.
 */
export function fitFullCircleAngle(object: VectorObject): number {
  const copies = Math.max(1, object.effect?.copies ?? 1);
  const sweep = findRotationalSymmetrySweep(object);
  return +(sweep / (copies + 1)).toFixed(4);
}
