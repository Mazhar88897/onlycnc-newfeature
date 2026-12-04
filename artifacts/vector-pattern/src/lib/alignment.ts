import { bounds, evaluate } from './geometry.ts';
import { ancestry, findObj, rootSelection, transformObject, updateObj } from './editor.ts';
import type { VectorObject } from './model.ts';

export type Alignment = 'left' | 'h-center' | 'right' | 'top' | 'v-center' | 'bottom' | 'center';
export type AlignmentTarget = 'selection' | 'work-area';
type Box = { x: number; y: number; width: number; height: number };

const union = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return {
    x, y,
    width: Math.max(...boxes.map(b => b.x + b.width)) - x,
    height: Math.max(...boxes.map(b => b.y + b.height)) - y,
  };
};

/** Move the complete live object, including fixed pivots, as a rigid unit. */
function translateWholeObject(object: VectorObject, x: number, y: number): VectorObject {
  const moved = object.children
    ? { ...object, children: object.children.map(child => translateWholeObject(child, x, y)) }
    : transformObject(object, { translateX: x, translateY: y });
  if (object.effect?.customPivot) {
    moved.effect = {
      ...object.effect,
      customPivot: { x: object.effect.customPivot.x + x, y: object.effect.customPivot.y + y },
    };
  }
  if (moved.nodes.some(n => !Number.isFinite(n.point.x) || !Number.isFinite(n.point.y) ||
      Math.abs(n.point.x) > 1e6 || Math.abs(n.point.y) > 1e6) ||
      (moved.effect?.customPivot && [moved.effect.customPivot.x, moved.effect.customPivot.y].some(v => !Number.isFinite(v) || Math.abs(v) > 1e6))) {
    throw new Error('Alignment exceeds the 1,000,000 mm coordinate limit. Document unchanged.');
  }
  return moved;
}

/**
 * Align true path bounds, never stroke outlines. Work-area alignment translates
 * the combined selection once; selection alignment moves each selected root.
 * No grouping, scaling, reordering, flattening or clipping is performed.
 */
export function alignObjects(
  objects: VectorObject[],
  selectedIds: string[],
  alignment: Alignment,
  target: AlignmentTarget,
  workArea: { width: number; height: number },
): VectorObject[] {
  const ids = rootSelection(objects, [...new Set(selectedIds)]);
  if (!ids.length) return objects;
  if (!['left', 'h-center', 'right', 'top', 'v-center', 'bottom', 'center'].includes(alignment) ||
      !['selection', 'work-area'].includes(target)) throw new Error('Choose a valid alignment.');
  if (target === 'selection' && ids.length < 2) throw new Error('Select at least two objects to align to each other.');
  if (![workArea.width, workArea.height].every(v => Number.isFinite(v) && v > 0)) throw new Error('Set a valid work area before aligning.');

  const boxes = ids.map(id => {
    const chain = ancestry(objects, id)!;
    if (chain.some(o => !o.visible)) throw new Error('Show the selected layers before aligning them.');
    if (chain.slice(0, -1).some(o => o.effect?.visible && o.effect.copies > 0)) {
      throw new Error('Select the parent repeat group to align its complete pattern, rather than a source inside it.');
    }
    const paths = evaluate([findObj(objects, id)!]);
    if (!paths.some(p => p.nodes.length > 0)) throw new Error('The selection contains an empty object with no geometry to align.');
    return bounds(paths);
  });
  const selectionBounds = union(boxes);
  const reference = target === 'work-area'
    ? { x: 0, y: 0, width: workArea.width, height: workArea.height }
    : selectionBounds;
  let next = objects;
  ids.forEach((id, index) => {
    const source = target === 'work-area' ? selectionBounds : boxes[index]!;
    let x = 0, y = 0;
    if (alignment === 'left') x = reference.x - source.x;
    if (alignment === 'right') x = reference.x + reference.width - source.x - source.width;
    if (alignment === 'h-center' || alignment === 'center') x = reference.x + reference.width / 2 - source.x - source.width / 2;
    if (alignment === 'top') y = reference.y - source.y;
    if (alignment === 'bottom') y = reference.y + reference.height - source.y - source.height;
    if (alignment === 'v-center' || alignment === 'center') y = reference.y + reference.height / 2 - source.y - source.height / 2;
    if (Math.abs(x) < 1e-10 && Math.abs(y) < 1e-10) return;
    next = updateObj(next, id, object => translateWholeObject(object, x, y));
  });
  evaluate(next); // Reject invalid/over-complex results atomically before commit.
  return next;
}
