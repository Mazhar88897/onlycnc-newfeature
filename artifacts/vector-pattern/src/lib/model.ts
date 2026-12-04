export type Unit = 'mm' | 'in' | 'px';
export type XY = { x: number; y: number };
export type Node = { point: XY; handleIn: XY; handleOut: XY };
export type Primitive = { kind: 'rectangle' | 'ellipse' | 'triangle' | 'polygon' | 'star'; x: number; y: number; width: number; height: number; sides: number; inner: number; radius: number };
export type Effect = { visible: boolean; scaleX: number; scaleY: number; moveX: number; moveY: number; angle: number; copies: number; origin: number; customPivot: XY | null; reflectX: boolean; reflectY: boolean };
export type VectorObject = { id: string; name: string; visible: boolean; nodes: Node[]; closed: boolean; children?: VectorObject[]; primitive?: Primitive; effect?: Effect };
export type Crop = { x: number; y: number; shape?: 'circle' | 'rectangle'; diameter: number; width?: number; height?: number; square?: boolean; mode: 'open' | 'closed'; includeBoundary: boolean; visible: boolean };
export type Document = { width: number; height: number; unit: Unit; objects: VectorObject[]; crop: Crop };
export const uid = () => crypto.randomUUID();
export const defaultEffect = (): Effect => ({ visible: true, scaleX: 100, scaleY: 100, moveX: 0, moveY: 0, angle: 15, copies: 12, origin: 4, customPivot: null, reflectX: false, reflectY: false });
export const emptyDocument = (): Document => ({ width: 40, height: 40, unit: 'mm', objects: [], crop: { x: 20, y: 20, shape: 'circle', diameter: 30, width: 30, height: 30, square: true, mode: 'open', includeBoundary: false, visible: true } });
export const toUnit = (mm: number, unit: Unit) => mm * (unit === 'in' ? 1 / 25.4 : unit === 'px' ? 96 / 25.4 : 1);
export const fromUnit = (v: number, unit: Unit) => v / (unit === 'in' ? 1 / 25.4 : unit === 'px' ? 96 / 25.4 : 1);
export const clone = <T,>(v: T): T => structuredClone(v);
/** Preserve excluded content with its ancestor shells, never visible leaves. */
export function retainHiddenSubtrees(objects: VectorObject[]): VectorObject[] {
  return objects.flatMap(o => {
    if (!o.visible) return [clone(o)];
    if (!o.children) return [];
    const children = retainHiddenSubtrees(o.children);
    return children.length ? [{ ...clone(o), children }] : [];
  });
}
export type History = { past: Document[]; present: Document; future: Document[] };
export function commit(h: History, next: Document): History {
  if (JSON.stringify(h.present) === JSON.stringify(next)) return h;
  return { past: [...h.past.slice(-79), clone(h.present)], present: clone(next), future: [] };
}
export function undo(h: History): History {
  const previous = h.past.at(-1);
  return previous ? { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] } : h;
}
export function redo(h: History): History {
  const next = h.future[0];
  return next ? { past: [...h.past, h.present], present: next, future: h.future.slice(1) } : h;
}
