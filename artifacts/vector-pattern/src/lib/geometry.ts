import paper from 'paper';
import { clone, uid, toUnit, retainHiddenSubtrees, type Document, type Primitive, type VectorObject, type XY } from './model.ts';

// Geometry scope has no canvas and never inserts items into the editor scene.
const scope = new paper.PaperScope();
scope.setup(new scope.Size(1, 1));
scope.settings.insertItems = false;
const pt = (p: XY) => new scope.Point(p.x, p.y);
export function paperPath(o: VectorObject): paper.Path {
  return new scope.Path({ insert: false, closed: o.closed, segments: o.nodes.map(n => new scope.Segment(pt(n.point), pt(n.handleIn), pt(n.handleOut))) });
}
function fromPath(p: paper.Path, name = 'Path', id: string = uid()): VectorObject {
  return { id, name, visible: true, closed: p.closed, nodes: p.segments.map(s => ({ point: { x: s.point.x, y: s.point.y }, handleIn: { x: s.handleIn.x, y: s.handleIn.y }, handleOut: { x: s.handleOut.x, y: s.handleOut.y } })) };
}
export function pathData(o: VectorObject): string {
  const f = (v: number) => Number(v.toFixed(9)).toString();
  const pair = (p: XY) => `${f(p.x)},${f(p.y)}`;
  const first = o.nodes[0];
  if (!first) return '';
  let d = `M${pair(first.point)}`;
  const end = o.closed ? o.nodes.length : o.nodes.length - 1;
  for (let i = 0; i < end; i++) {
    const a = o.nodes[i]!, b = o.nodes[(i + 1) % o.nodes.length]!;
    if (!a.handleOut.x && !a.handleOut.y && !b.handleIn.x && !b.handleIn.y) d += `L${pair(b.point)}`;
    else d += `C${pair({x:a.point.x+a.handleOut.x,y:a.point.y+a.handleOut.y})} ${pair({x:b.point.x+b.handleIn.x,y:b.point.y+b.handleIn.y})} ${pair(b.point)}`;
  }
  return d + (o.closed ? 'Z' : '');
}
function rounded(vertices: paper.Point[], radius: number): paper.Path {
  const p = new scope.Path({ insert: false, closed: true });
  if (radius <= 0) { vertices.forEach(v => p.add(v)); return p; }
  // Circular fillets via cubic arcs, with tangent distance limited to 45% of
  // either adjacent edge so adjacent rounded corners can never overlap.
  vertices.forEach((v, i) => {
    const prev = vertices[(i + vertices.length - 1) % vertices.length]!;
    const next = vertices[(i + 1) % vertices.length]!;
    const a = prev.subtract(v).normalize(), b = next.subtract(v).normalize();
    const theta = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
    const tangent = Math.min(radius / Math.tan(theta / 2), v.getDistance(prev) * .45, v.getDistance(next) * .45);
    const r = tangent * Math.tan(theta / 2);
    const h = 4 / 3 * Math.tan((Math.PI - theta) / 4) * r;
    p.add(new scope.Segment(v.add(a.multiply(tangent)), undefined, a.multiply(-h)));
    p.add(new scope.Segment(v.add(b.multiply(tangent)), b.multiply(-h), undefined));
  });
  return p;
}
export function primitiveObject(p: Primitive): VectorObject {
  if (![p.x,p.y,p.width,p.height,p.radius,p.inner,p.sides].every(Number.isFinite) || p.width <= 0 || p.height <= 0) throw new Error('Shape dimensions must be finite and greater than zero.');
  let path: paper.Path;
  const rect = new scope.Rectangle(p.x, p.y, p.width, p.height);
  if (p.kind === 'rectangle') path = new scope.Path.Rectangle({ rectangle: rect, radius: Math.max(0, Math.min(p.radius, p.width / 2, p.height / 2)), insert: false });
  else if (p.kind === 'ellipse') path = new scope.Path.Ellipse({ rectangle: rect, insert: false });
  else {
    const count = p.kind === 'triangle' ? 3 : Math.max(3, Math.min(64, Math.round(p.sides)));
    const n = p.kind === 'star' ? count * 2 : count;
    const vertices = Array.from({ length: n }, (_, i) => {
      const angle = i / n * Math.PI * 2 - Math.PI / 2;
      const ratio = p.kind === 'star' && i % 2 ? Math.max(.05, Math.min(.95, p.inner)) : 1;
      return new scope.Point(p.x + p.width / 2 + Math.cos(angle) * p.width / 2 * ratio, p.y + p.height / 2 + Math.sin(angle) * p.height / 2 * ratio);
    });
    path = rounded(vertices, Math.max(0, p.radius));
  }
  return { ...fromPath(path, p.kind[0]!.toUpperCase() + p.kind.slice(1)), primitive: clone(p) };
}
export function updatePrimitive(o: VectorObject, p: Primitive): VectorObject { return { ...primitiveObject(p), id: o.id, name: o.name, visible: o.visible, effect: o.effect }; }
export function bounds(objects: VectorObject[]): { x: number; y: number; width: number; height: number } {
  const paths = objects.flatMap(o => o.children ? evaluate(o.children) : [o]);
  let b: paper.Rectangle | undefined;
  for (const o of paths) { const r = paperPath(o).bounds; b = b ? b.unite(r) : r; }
  return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : { x: 0, y: 0, width: 0, height: 0 };
}
/** Area centroid for one closed Bézier path; open paths and groups use their bounds centre. */
export function centerOfObject(o: VectorObject): XY {
  const b = bounds([o]);
  if (o.children || !o.closed || o.nodes.length < 3) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };

  // Five-point Gauss-Legendre integrates the cubic Green's-theorem centroid
  // expressions exactly (their polynomial degree is at most eight).
  const points = [0, -0.5384693101056831, 0.5384693101056831, -0.906179845938664, 0.906179845938664];
  const weights = [0.5688888888888889, 0.4786286704993665, 0.4786286704993665, 0.2369268850561891, 0.2369268850561891];
  let twiceArea = 0, x2dy = 0, y2dx = 0;
  for (let i = 0; i < o.nodes.length; i++) {
    const a = o.nodes[i]!, bNode = o.nodes[(i + 1) % o.nodes.length]!;
    const p0 = a.point, p1 = { x: p0.x + a.handleOut.x, y: p0.y + a.handleOut.y };
    const p3 = bNode.point, p2 = { x: p3.x + bNode.handleIn.x, y: p3.y + bNode.handleIn.y };
    for (let j = 0; j < points.length; j++) {
      const t = (points[j]! + 1) / 2, u = 1 - t, w = weights[j]! / 2;
      const x = u ** 3 * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t ** 3 * p3.x;
      const y = u ** 3 * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t ** 3 * p3.y;
      const dx = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
      const dy = 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
      twiceArea += (x * dy - y * dx) * w;
      x2dy += x * x * dy * w;
      y2dx += y * y * dx * w;
    }
  }
  if (!Number.isFinite(twiceArea) || Math.abs(twiceArea) < 1e-12) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const center = { x: x2dy / twiceArea, y: -y2dx / twiceArea };
  return Number.isFinite(center.x) && Number.isFinite(center.y)
    ? center
    : { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
function centerOfObjects(objects: VectorObject[]): XY {
  if (objects.length === 1) return centerOfObject(objects[0]!);
  const b = bounds(objects);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
export type Transform = { translateX?: number; translateY?: number; scaleX?: number; scaleY?: number; angle?: number; pivot?: XY };
function transformMatrix(t: Transform, defaultPivot: XY): paper.Matrix {
  const pivot = pt(t.pivot ?? defaultPivot);
  // Prepending operations makes execution order scale/reflect, rotate, move.
  const s = new scope.Matrix(); s.scale(t.scaleX ?? 1, t.scaleY ?? 1, pivot);
  const r = new scope.Matrix(); r.rotate(t.angle ?? 0, pivot);
  const m = new scope.Matrix(); m.translate(t.translateX ?? 0, t.translateY ?? 0);
  return m.append(r).append(s);
}
function mapMatrix(objects: VectorObject[], m: paper.Matrix): VectorObject[] {
  return objects.map(o => {
    if (o.children) return { ...clone(o), children: mapMatrix(o.children, m) };
    const p = paperPath(o); p.transform(m);
    return { ...fromPath(p, o.name, o.id), visible: o.visible, effect: o.effect ? clone(o.effect) : undefined };
  });
}
export function transformObjects(objects: VectorObject[], t: Transform): VectorObject[] {
  return mapMatrix(objects, transformMatrix(t, centerOfObjects(objects)));
}
const MAX_PATHS = 12000;
const MAX_NODES = 150000;
export function evaluate(objects: VectorObject[]): VectorObject[] {
  let count = 0, nodes = 0;
  const walk = (list: VectorObject[], depth = 0): VectorObject[] => {
    if (depth > 16) throw new Error('Group nesting exceeds 16 levels.');
    const result: VectorObject[] = [];
    for (const o of list) {
      if (!o.visible) continue;
      const base = o.children ? walk(o.children, depth + 1) : [{ ...clone(o), effect: undefined, primitive: undefined }];
      const e = o.effect;
      const copies = e?.visible ? e.copies : 0;
      if (!Number.isInteger(copies) || copies < 0 || copies > 200) throw new Error('Copies must be a whole number from 0 to 200.');
      if (e && ![e.scaleX,e.scaleY,e.moveX,e.moveY,e.angle,e.origin,e.customPivot?.x ?? 0,e.customPivot?.y ?? 0].every(Number.isFinite)) throw new Error('Transform values must be finite.');
      if (e?.visible && (Math.abs(e.scaleX) < .01 || Math.abs(e.scaleY) < .01 || Math.abs(e.scaleX) > 1000 || Math.abs(e.scaleY) > 1000)) throw new Error('Scale must be between 0.01% and 1000%. Use reflection to mirror.');
      const b = bounds(base);
      const origin = Math.max(0, Math.min(8, Math.round(e?.origin ?? 4)));
      const pivot = e?.customPivot ?? (origin === 4
        ? centerOfObjects(base)
        : { x: b.x + b.width * (origin % 3) / 2, y: b.y + b.height * Math.floor(origin / 3) / 2 });
      const step = e ? transformMatrix({ scaleX: e.scaleX / 100 * (e.reflectX ? -1 : 1), scaleY: e.scaleY / 100 * (e.reflectY ? -1 : 1), angle: e.angle, translateX: e.moveX, translateY: e.moveY, pivot }, pivot) : new scope.Matrix();
      const cumulative = new scope.Matrix();
      for (let i = 0; i <= copies; i++) {
        for (const source of base) {
          if (++count > MAX_PATHS || (nodes += source.nodes.length) > MAX_NODES) throw new Error('Pattern is too complex. Reduce copies or objects (12,000 paths / 150,000 nodes maximum).');
          const p = paperPath(source); p.transform(cumulative);
          if (p.segments.some(s => !Number.isFinite(s.point.x) || !Number.isFinite(s.point.y) || Math.max(Math.abs(s.point.x), Math.abs(s.point.y), s.handleIn.length, s.handleOut.length) > 1e6)) throw new Error('Pattern exceeds the 1,000,000 mm geometry limit. Reduce scale or copies.');
          result.push({ ...fromPath(p, source.name, `${o.id}:${i}:${source.id}`) });
        }
        cumulative.prepend(step);
      }
    }
    return result;
  };
  return walk(objects);
}
export function expandObjects(objects: VectorObject[]): VectorObject[] {
  // Keep group structure, but each instance becomes its own independent group.
  return objects.flatMap(o => {
    if (!o.visible) return [clone(o)];
    if (!o.effect?.visible) return [{ ...clone(o), effect: undefined, children: o.children ? expandObjects(o.children) : undefined }];
    const flat = evaluate([o]);
    const size = evaluate([{ ...o, effect: undefined }]).length;
    if (!o.children) return flat.map(p => ({ ...p, id: uid() }));
    const hidden = retainHiddenSubtrees([o]);
    if (!size) return hidden;
    const groups: VectorObject[] = [];
    for (let i = 0; i < flat.length; i += size) groups.push({ id: uid(), name: `${o.name} ${i / size + 1}`, visible: true, nodes: [], closed: false, children: flat.slice(i, i + size).map(p => ({ ...p, id: uid() })) });
    return [...groups, ...hidden];
  });
}
function flattenPathItem(item: paper.PathItem): paper.Path[] {
  return item instanceof scope.Path ? [item] : (item.children ?? []).flatMap(c => flattenPathItem(c as paper.PathItem));
}
function inside(p: paper.Point, crop: Document['crop']) {
  if (crop.shape === 'rectangle') {
    const width = crop.width ?? crop.diameter, height = (crop.square ?? true) ? width : crop.height ?? crop.diameter;
    return Math.abs(p.x - crop.x) <= width / 2 + 1e-7 && Math.abs(p.y - crop.y) <= height / 2 + 1e-7;
  }
  return p.getDistance(new scope.Point(crop.x,crop.y)) <= crop.diameter / 2 + 1e-7;
}
function openTrim(source: paper.Path, boundary: paper.Path, crop: Document['crop']): paper.Path[] {
  const crossings = source.getIntersections(boundary);
  if (!crossings.length) return inside(source.getPointAt(source.length / 2), crop) ? [source] : [];
  // Split each original cubic at exact intersection times. Curve.getPart uses
  // de Casteljau subdivision; no polyline approximation or added crop arcs.
  const pieces: { curve: paper.Curve; keep: boolean }[] = [];
  for (const curve of source.curves) {
    const times = [0, ...crossings.filter(l => l.curve.index === curve.index).map(l => l.time), 1].sort((a,b) => a-b).filter((v,i,a) => !i || v-a[i-1]! > 1e-9);
    for (let i = 1; i < times.length; i++) {
      const part = curve.getPart(times[i-1]!, times[i]!);
      if (curve.isStraight()) {
        part.segment1.handleOut = new scope.Point(0,0);
        part.segment2.handleIn = new scope.Point(0,0);
      }
      if (part.length > 1e-9) pieces.push({ curve: part, keep: inside(part.getPointAtTime(.5), crop) });
    }
  }
  if (pieces.every(p => p.keep)) return [source]; // Includes inside tangencies.
  // Rotate closed contours to start after an outside piece, preserving a run
  // through the original path seam instead of returning artificial fragments.
  if (source.closed) {
    const firstOutside = pieces.findIndex(p => !p.keep);
    pieces.push(...pieces.splice(0, firstOutside + 1));
  }
  const paths: paper.Path[] = [];
  let current: paper.Path | undefined;
  for (const { curve, keep } of pieces) {
    if (!keep) { current = undefined; continue; }
    if (!current) { current = new scope.Path({ insert: false }); current.add(curve.segment1.clone()); paths.push(current); }
    else current.lastSegment.handleOut = curve.segment1.handleOut.clone();
    current.add(curve.segment2.clone());
  }
  for (const path of paths) { path.firstSegment.handleIn = new scope.Point(0,0); path.lastSegment.handleOut = new scope.Point(0,0); }
  return paths;
}
export function cropObjects(objects: VectorObject[], crop: Document['crop']): VectorObject[] {
  const shape = crop.shape ?? 'circle';
  const cropWidth = crop.width ?? crop.diameter;
  const cropHeight = (crop.square ?? true) ? cropWidth : crop.height ?? crop.diameter;
  if (![crop.x,crop.y].every(Number.isFinite)) throw new Error('Crop centre must be finite.');
  if (shape === 'circle' && (!Number.isFinite(crop.diameter) || crop.diameter <= 0)) throw new Error('Crop diameter must be greater than zero.');
  if (shape === 'rectangle' && ![cropWidth,cropHeight].every(v => Number.isFinite(v) && v > 0)) {
    throw new Error('Crop width and height must be greater than zero.');
  }
  if (shape !== 'circle' && shape !== 'rectangle') throw new Error('Crop shape must be a circle or rectangle.');
  const boundary = shape === 'circle'
    ? new scope.Path.Circle({ center: [crop.x,crop.y], radius: crop.diameter / 2, insert: false })
    : new scope.Path.Rectangle({ rectangle: new scope.Rectangle(crop.x - cropWidth / 2, crop.y - cropHeight / 2, cropWidth, cropHeight), insert: false });
  const output: paper.Path[] = [];
  for (const o of evaluate(objects)) {
    const source = paperPath(o);
    if (source.length < 1e-9) continue;
    if (crop.mode === 'open') output.push(...openTrim(source, boundary, crop));
    else {
      const openPieces = openTrim(source, boundary, crop);
      if (!openPieces.length && !source.closed) continue;
      if (!source.closed) throw new Error('Closed Paths cannot crop open source paths. Use Open Paths, or close the source explicitly first. No changes were made.');
      if (source.getIntersections().length) throw new Error('Closed Paths does not support self-intersecting contours. Use Open Paths. No changes were made.');
      const intersection = source.intersect(boundary, { insert: false, trace: true });
      const paths = flattenPathItem(intersection).filter(p => p.length > 1e-8);
      if (paths.some(p => !p.closed || p.getIntersections().length)) throw new Error('Closed crop produced ambiguous topology. Use Open Paths. No changes were made.');
      output.push(...paths);
    }
  }
  // Include the exact boundary once, even if a closed enclosing contour
  // already produced that same circle during intersection.
  if (crop.includeBoundary) {
    const existing = output.filter(p => p.closed && p.compare(boundary));
    if (!existing.length) output.push(boundary);
    else for (const duplicate of existing.slice(1)) output.splice(output.indexOf(duplicate), 1);
  }
  return output.map((p,i) => fromPath(p, `Cropped path ${i + 1}`));
}
export function svgDocument(doc: Document): string {
  if (![doc.width,doc.height].every(v => Number.isFinite(v) && v > 0 && v <= 100000)) throw new Error('Work area dimensions must be greater than zero and no larger than 100,000 mm.');
  const paths = evaluate(doc.objects);
  if (!paths.length) throw new Error('There are no visible paths to export.');
  const k = toUnit(1, doc.unit);
  const f = (v: number) => Number(v.toFixed(9)).toString();
  const w = f(doc.width * k), h = f(doc.height * k);
  const data = paths.map(o => {
    const p = paperPath(o);
    p.scale(k, new scope.Point(0,0));
    return `    <path d="${pathData(fromPath(p))}"/>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}${doc.unit}" height="${h}${doc.unit}" viewBox="0 0 ${w} ${h}">
  <title>Only CNCs Vector Pattern</title>
  <desc>Stroke centerlines, ${doc.unit}; 96 px per inch. Assign and verify machining operations in CAM software.</desc>
  <g fill="none" stroke="#000000" stroke-width="${f(.05*k)}" stroke-linecap="round" stroke-linejoin="round">
${data}
  </g>
</svg>
`;
}
