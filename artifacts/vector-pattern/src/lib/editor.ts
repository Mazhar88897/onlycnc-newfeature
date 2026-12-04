import { clone, defaultEffect, emptyDocument, retainHiddenSubtrees as retainHidden, uid, type Document, type Node, type Primitive, type VectorObject, type XY } from './model.ts';
import { expandObjects, primitiveObject, transformObjects, updatePrimitive } from './geometry.ts';

export type Tool = 'select' | 'node' | 'pen' | 'hand' | Primitive['kind'];
export type TransformOpts = { translateX?: number; translateY?: number; scaleX?: number; scaleY?: number; angle?: number; pivot?: XY };
export type Box = { x: number; y: number; width: number; height: number };

export const PRIMITIVE_KINDS: Primitive['kind'][] = ['rectangle', 'ellipse', 'triangle', 'polygon', 'star'];
export const isPrimitiveTool = (t: Tool): t is Primitive['kind'] => (PRIMITIVE_KINDS as string[]).includes(t);
export const KIND_LABEL: Record<Primitive['kind'], string> = { rectangle: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', polygon: 'Polygon', star: 'Star' };
export const COORD_LIMIT = 1e6;
export const MAX_COPIES = 200;

export function primitiveDefaults(kind: Primitive['kind']): Pick<Primitive, 'sides' | 'inner' | 'radius'> {
  return { sides: kind === 'star' ? 5 : kind === 'triangle' ? 3 : 6, inner: 0.5, radius: 0 };
}

export function findObj(objs: VectorObject[], id: string): VectorObject | undefined {
  for (const o of objs) {
    if (o.id === id) return o;
    if (o.children) { const r = findObj(o.children, id); if (r) return r; }
  }
  return undefined;
}

export function ancestry(objs: VectorObject[], id: string, trail: VectorObject[] = []): VectorObject[] | null {
  for (const o of objs) {
    const t = [...trail, o];
    if (o.id === id) return t;
    if (o.children) { const r = ancestry(o.children, id, t); if (r) return r; }
  }
  return null;
}

export const topAncestor = (objs: VectorObject[], id: string) => ancestry(objs, id)?.[0]?.id ?? id;

export function mapObj(objs: VectorObject[], id: string, fn: (o: VectorObject) => VectorObject[]): VectorObject[] {
  return objs.flatMap((o) => (o.id === id ? fn(o) : o.children ? [{ ...o, children: mapObj(o.children, id, fn) }] : [o]));
}
export const updateObj = (objs: VectorObject[], id: string, fn: (o: VectorObject) => VectorObject) => mapObj(objs, id, (o) => [fn(o)]);

/** Keep a shape parametric until its first node edit, then retain only its path geometry. */
export function makeNodeEditable(object: VectorObject): VectorObject {
  if (!object.primitive) return object;
  const editable = { ...object };
  delete editable.primitive;
  return editable;
}

export function editNode(object: VectorObject, index: number, part: 'p' | 'i' | 'o', point: XY, mirror = false): VectorObject {
  if (!object.nodes[index]) return object;
  const editable = makeNodeEditable(object);
  return {
    ...editable,
    nodes: editable.nodes.map((node, i) => {
      if (i !== index) return node;
      if (part === 'p') return { ...node, point };
      const handle = { x: point.x - node.point.x, y: point.y - node.point.y };
      if (!mirror) return part === 'o' ? { ...node, handleOut: handle } : { ...node, handleIn: handle };
      const opposite = { x: -handle.x, y: -handle.y };
      return part === 'o' ? { ...node, handleOut: handle, handleIn: opposite } : { ...node, handleIn: handle, handleOut: opposite };
    }),
  };
}

export function removeIds(objs: VectorObject[], ids: Set<string>): VectorObject[] {
  return objs.filter((o) => !ids.has(o.id)).map((o) => (o.children ? { ...o, children: removeIds(o.children, ids) } : o));
}

/** Selected ids that exist and have no selected ancestor. */
export function rootSelection(objs: VectorObject[], ids: string[]): string[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    const a = ancestry(objs, id);
    return !!a && !a.slice(0, -1).some((p) => set.has(p.id));
  });
}

export function reidentify(o: VectorObject): VectorObject {
  const c = clone(o);
  const out: VectorObject = { ...c, id: uid() };
  if (c.children) out.children = c.children.map(reidentify);
  return out;
}

export function leaves(objs: VectorObject[], visibleOnly = false): VectorObject[] {
  const out: VectorObject[] = [];
  for (const o of objs) {
    if (visibleOnly && !o.visible) continue;
    if (o.children) out.push(...leaves(o.children, visibleOnly));
    else out.push(o);
  }
  return out;
}

export const countAll = (objs: VectorObject[]): number => objs.reduce((n, o) => n + 1 + (o.children ? countAll(o.children) : 0), 0);

/** Retain hidden subtrees and their original ancestry/identities during crop.
 * Visible ancestors are pruned to hidden content only, so no source cutting
 * geometry is duplicated alongside the new cropped output.
 */
export function retainHiddenSubtrees(objects: VectorObject[]): VectorObject[] {
  return retainHidden(objects);
}

/** Removing a group must not remove inherited visibility or cutting geometry. */
export function promoteGroupChildren(group: VectorObject): VectorObject[] {
  if (!group.children) return [];
  if (!group.visible) return group.children.map(c => ({ ...clone(c), visible: false }));
  if (!group.effect?.visible) return clone(group.children);
  const materialized = expandObjects([group]).flatMap(o => o.children ?? [o]);
  return materialized;
}

export function mapXY(p: XY, t: TransformOpts): XY {
  const pv = t.pivot ?? { x: 0, y: 0 };
  const x = (p.x - pv.x) * (t.scaleX ?? 1);
  const y = (p.y - pv.y) * (t.scaleY ?? 1);
  const a = ((t.angle ?? 0) * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return { x: pv.x + x * c - y * s + (t.translateX ?? 0), y: pv.y + x * s + y * c + (t.translateY ?? 0) };
}

/** Transform one object. Untransformed primitives under translate / positive scale stay editable primitives. */
export function transformObject(o: VectorObject, t: TransformOpts): VectorObject {
  // A typed custom pivot is fixed in document coordinates, not attached to the source.
  const effect = o.effect;
  if (o.children) {
    const g: VectorObject = { ...o, children: o.children.map((c) => transformObject(c, t)) };
    if (effect) g.effect = effect;
    return g;
  }
  const sx = t.scaleX ?? 1, sy = t.scaleY ?? 1;
  const roundedStretch = o.primitive && o.primitive.radius > 0 && Math.abs(sx - sy) > 1e-10;
  if (o.primitive && !t.angle && sx > 0 && sy > 0 && !roundedStretch) {
    const p = o.primitive;
    const a = mapXY({ x: p.x, y: p.y }, t);
    const r = updatePrimitive(o, { ...p, x: a.x, y: a.y, width: p.width * sx, height: p.height * sy, radius: p.radius * Math.min(sx, sy) });
    return effect ? { ...r, effect } : r;
  }
  const [r] = transformObjects([o], t);
  return effect ? { ...r, effect } : r;
}

export function transformSelection(objs: VectorObject[], ids: string[], t: TransformOpts): VectorObject[] {
  return ids.reduce((acc, id) => updateObj(acc, id, (o) => transformObject(o, t)), objs);
}

export function moveInSiblings(objs: VectorObject[], id: string, dir: -1 | 1): VectorObject[] {
  const i = objs.findIndex((o) => o.id === id);
  if (i >= 0) {
    const j = i + dir;
    if (j < 0 || j >= objs.length) return objs;
    const next = [...objs];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  }
  return objs.map((o) => (o.children ? { ...o, children: moveInSiblings(o.children, id, dir) } : o));
}

export function siblingsOf(objs: VectorObject[], id: string): VectorObject[] {
  const a = ancestry(objs, id);
  if (!a) return [];
  return a.length > 1 ? a[a.length - 2].children ?? [] : objs;
}

export function nodesPath(nodes: Node[], closed: boolean): string {
  if (!nodes.length) return '';
  const f = (n: number) => +n.toFixed(4);
  const seg = (a: Node, b: Node) =>
    ` C${f(a.point.x + a.handleOut.x)} ${f(a.point.y + a.handleOut.y)} ${f(b.point.x + b.handleIn.x)} ${f(b.point.y + b.handleIn.y)} ${f(b.point.x)} ${f(b.point.y)}`;
  let d = `M${f(nodes[0].point.x)} ${f(nodes[0].point.y)}`;
  for (let i = 1; i < nodes.length; i++) d += seg(nodes[i - 1], nodes[i]);
  if (closed && nodes.length > 1) d += seg(nodes[nodes.length - 1], nodes[0]) + ' Z';
  return d;
}

export function exampleDocument(): Document {
  const d = emptyDocument();
  const petal = primitiveObject({ kind: 'ellipse', x: 18.2, y: 6.5, width: 3.6, height: 10, sides: 6, inner: 0.5, radius: 0 });
  const star = primitiveObject({ kind: 'star', x: 16, y: 16, width: 8, height: 8, sides: 6, inner: 0.48, radius: 0 });
  const ring = primitiveObject({ kind: 'polygon', x: 7, y: 7, width: 26, height: 26, sides: 12, inner: 0.5, radius: 0.6 });
  return {
    ...d,
    crop: { ...d.crop, diameter: 32 },
    objects: [
      { ...ring, name: 'Dodecagon rim', effect: { ...defaultEffect(), scaleX: 92, scaleY: 92, angle: 15, copies: 3 } },
      { ...petal, name: 'Petal', effect: { ...defaultEffect(), angle: 30, copies: 11, customPivot: { x: 20, y: 20 } } },
      { ...star, name: 'Centre star', effect: { ...defaultEffect(), scaleX: 78, scaleY: 78, angle: 12, copies: 4 } },
    ],
  };
}

export const finite = (v: number) => Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT;
