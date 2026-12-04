import type {
  DxfArcEntity, DxfCircleEntity, DxfEllipseEntity, DxfEntity, DxfLineEntity, DxfPolylineEntity, DxfSplineEntity, DxfVertex,
} from 'dxf-render/parser';
import { type Unit } from './model.ts';
import { finishVectorImport, makePath, unitToMillimetres, type VectorImportResult } from './vector-import-shared.ts';

const TWO_PI = Math.PI * 2;
const MAX_DXF_ENTITIES = 12_000;
const MAX_SPLINE_SEGMENTS = 2_048;

type Point = { x: number; y: number };
type Node = { point: Point; handleIn: Point; handleOut: Point };
type CurvePiece = { p0: Point; c1: Point; c2: Point; p1: Point };

function finitePoint(point: DxfVertex, label: string): Point {
  if (![point.x, point.y, point.z ?? 0].every(Number.isFinite) || Math.abs(point.z ?? 0) > 1e-7) {
    throw new Error(`${label} is not a finite 2D point in the XY plane.`);
  }
  return { x: point.x, y: point.y };
}

function ensurePlanar(entity: DxfEntity) {
  const normal = (entity as { extrusionDirection?: DxfVertex }).extrusionDirection;
  if (normal && (![normal.x, normal.y, normal.z ?? 1].every(Number.isFinite) ||
      Math.abs(normal.x) > 1e-8 || Math.abs(normal.y) > 1e-8 || Math.abs((normal.z ?? 1) - 1) > 1e-8)) {
    throw new Error(`DXF ${entity.type} entities tilted out of the XY plane are not supported.`);
  }
}

function pointAt(center: Point, axisX: Point, axisY: Point, angle: number): Point {
  return {
    x: center.x + axisX.x * Math.cos(angle) + axisY.x * Math.sin(angle),
    y: center.y + axisX.y * Math.cos(angle) + axisY.y * Math.sin(angle),
  };
}

function derivativeAt(axisX: Point, axisY: Point, angle: number): Point {
  return {
    x: -axisX.x * Math.sin(angle) + axisY.x * Math.cos(angle),
    y: -axisX.y * Math.sin(angle) + axisY.y * Math.cos(angle),
  };
}

function addCurve(nodes: Node[], curve: CurvePiece, joinsAtStart = false, joinsAtEnd = false) {
  if (!nodes.length) nodes.push({ point: curve.p0, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
  const start = nodes[nodes.length - 1]!;
  if (!joinsAtStart) {
    start.point = curve.p0;
  }
  start.handleOut = { x: curve.c1.x - curve.p0.x, y: curve.c1.y - curve.p0.y };
  const handleIn = { x: curve.c2.x - curve.p1.x, y: curve.c2.y - curve.p1.y };
  if (joinsAtEnd) {
    nodes[0]!.handleIn = handleIn;
  } else {
    nodes.push({ point: curve.p1, handleIn, handleOut: { x: 0, y: 0 } });
  }
}

function ellipseArc(center: Point, axisX: Point, axisY: Point, start: number, end: number, closed = false): Node[] {
  const sweep = end - start;
  if (sweep > TWO_PI + 1e-8 || Math.abs(sweep) < 1e-10) throw new Error('DXF arc has an invalid sweep angle.');
  if (sweep < -TWO_PI - 1e-8) throw new Error('DXF arc has an invalid sweep angle.');
  const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
  const step = sweep / pieces;
  const nodes: Node[] = [];
  for (let i = 0; i < pieces; i++) {
    const a = start + step * i, b = start + step * (i + 1);
    const p0 = pointAt(center, axisX, axisY, a), p1 = pointAt(center, axisX, axisY, b);
    const da = derivativeAt(axisX, axisY, a), db = derivativeAt(axisX, axisY, b);
    const factor = 4 / 3 * Math.tan((b - a) / 4);
    addCurve(nodes, {
      p0, p1,
      c1: { x: p0.x + da.x * factor, y: p0.y + da.y * factor },
      c2: { x: p1.x - db.x * factor, y: p1.y - db.y * factor },
    }, i > 0, closed && i === pieces - 1);
  }
  return nodes;
}

function arcPath(entity: DxfArcEntity): Node[] {
  if (!Number.isFinite(entity.radius) || entity.radius <= 0) throw new Error('DXF ARC radius must be greater than zero.');
  const center = finitePoint(entity.center, 'DXF ARC centre');
  let end = entity.endAngle;
  while (end < entity.startAngle) end += TWO_PI;
  return ellipseArc(center, { x: entity.radius, y: 0 }, { x: 0, y: entity.radius }, entity.startAngle, end).map((n) => n);
}

function circlePath(entity: DxfCircleEntity): Node[] {
  if (!Number.isFinite(entity.radius) || entity.radius <= 0) throw new Error('DXF CIRCLE radius must be greater than zero.');
  const center = finitePoint(entity.center, 'DXF CIRCLE centre');
  return ellipseArc(center, { x: entity.radius, y: 0 }, { x: 0, y: entity.radius }, 0, TWO_PI, true);
}

function ellipsePath(entity: DxfEllipseEntity): Node[] {
  const center = finitePoint(entity.center, 'DXF ELLIPSE centre');
  const major = finitePoint(entity.majorAxisEndPoint, 'DXF ELLIPSE major axis');
  const length = Math.hypot(major.x, major.y);
  if (length <= 0 || !Number.isFinite(entity.axisRatio) || entity.axisRatio <= 0) throw new Error('DXF ELLIPSE has invalid axis dimensions.');
  const axisY = { x: -major.y * entity.axisRatio, y: major.x * entity.axisRatio };
  let end = entity.endAngle;
  while (end < entity.startAngle) end += TWO_PI;
  const full = Math.abs(end - entity.startAngle - TWO_PI) < 1e-7;
  return ellipseArc(center, major, axisY, entity.startAngle, end, full);
}

function polylinePath(entity: DxfPolylineEntity): { nodes: Node[]; closed: boolean } {
  if (entity.isPolyfaceMesh || entity.is3dPolygonMesh) throw new Error('DXF 3D meshes cannot be imported as 2D cutting paths.');
  if (entity.width && Math.abs(entity.width) > 1e-8 ||
      entity.vertices.some((v) => Math.abs(v.startWidth ?? 0) > 1e-8 || Math.abs(v.endWidth ?? 0) > 1e-8)) {
    throw new Error('DXF variable-width polylines cannot be represented as centerline paths. Convert them to outlines before importing.');
  }
  if (entity.vertices.length < 2) throw new Error('DXF polyline contains fewer than two vertices.');
  const vertices = entity.vertices.map((vertex) => ({ ...finitePoint(vertex, 'DXF polyline vertex'), bulge: vertex.bulge ?? 0 }));
  const closed = !!entity.shape;
  if (closed && vertices.length > 2 &&
      Math.hypot(vertices[0]!.x - vertices.at(-1)!.x, vertices[0]!.y - vertices.at(-1)!.y) < 1e-10) vertices.pop();
  const segmentCount = closed ? vertices.length : vertices.length - 1;
  const nodes: Node[] = [{ point: { x: vertices[0]!.x, y: vertices[0]!.y }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } }];
  for (let i = 0; i < segmentCount; i++) {
    const from = vertices[i]!, to = vertices[(i + 1) % vertices.length]!;
    const bulge = from.bulge;
    if (Math.abs(bulge) < 1e-12) {
      if (closed && i === segmentCount - 1) continue;
      nodes.push({ point: { x: to.x, y: to.y }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
      continue;
    }
    const dx = to.x - from.x, dy = to.y - from.y, chord = Math.hypot(dx, dy);
    if (chord <= 1e-12) throw new Error('DXF polyline contains a zero-length bulge arc.');
    const sweep = 4 * Math.atan(bulge);
    const offset = chord * (1 - bulge * bulge) / (4 * bulge);
    const center = { x: (from.x + to.x) / 2 - dy / chord * offset, y: (from.y + to.y) / 2 + dx / chord * offset };
    const start = Math.atan2(from.y - center.y, from.x - center.x);
    const end = start + sweep;
    const arc = ellipseArc(center, { x: Math.hypot(from.x - center.x, from.y - center.y), y: 0 },
      { x: 0, y: Math.hypot(from.x - center.x, from.y - center.y) }, start, end);
    const first = arc[0]!;
    const last = arc.at(-1)!;
    const radius = Math.hypot(from.x - center.x, from.y - center.y);
    const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
    const step = sweep / pieces;
    nodes[nodes.length - 1]!.handleOut = first.handleOut;
    for (let j = 1; j < arc.length; j++) {
      const point = arc[j]!;
      if (closed && i === segmentCount - 1 && j === arc.length - 1) {
        nodes[0]!.handleIn = point.handleIn;
      } else {
        nodes.push(point);
      }
    }
    if (!Number.isFinite(radius) || !Number.isFinite(step) || last.point === first.point) throw new Error('DXF polyline has invalid arc geometry.');
  }
  return { nodes, closed };
}

function splinePoint(points: Point[], weights: number[], knots: number[], degree: number, t: number): Point {
  const n = points.length - 1;
  let span = n;
  if (t < knots[n + 1]!) {
    let low = degree, high = n + 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (t < knots[mid]!) high = mid;
      else if (t >= knots[mid + 1]!) low = mid + 1;
      else { low = mid; break; }
    }
    span = low;
  }
  const d = Array.from({ length: degree + 1 }, (_, j) => {
    const index = span - degree + j, weight = weights[index] ?? 1, point = points[index]!;
    return { x: point.x * weight, y: point.y * weight, w: weight };
  });
  for (let r = 1; r <= degree; r++) {
    for (let j = degree; j >= r; j--) {
      const index = span - degree + j;
      const denominator = knots[index + degree + 1 - r]! - knots[index]!;
      const alpha = denominator === 0 ? 0 : (t - knots[index]!) / denominator;
      d[j] = {
        x: (1 - alpha) * d[j - 1]!.x + alpha * d[j]!.x,
        y: (1 - alpha) * d[j - 1]!.y + alpha * d[j]!.y,
        w: (1 - alpha) * d[j - 1]!.w + alpha * d[j]!.w,
      };
    }
  }
  const result = d[degree]!;
  if (!Number.isFinite(result.w) || Math.abs(result.w) < 1e-12) throw new Error('DXF spline has invalid rational weights.');
  return { x: result.x / result.w, y: result.y / result.w };
}

function splinePath(entity: DxfSplineEntity, toleranceMm: number): { nodes: Node[]; closed: boolean } {
  const raw = entity.controlPoints?.length ? entity.controlPoints : entity.fitPoints;
  if (!raw || raw.length < 2) throw new Error('DXF SPLINE has no usable control or fit points.');
  const points = raw.map((p) => finitePoint(p, 'DXF spline point'));
  const closed = !!entity.closed;
  if (!entity.controlPoints?.length) {
    const segmentCount = closed ? points.length : points.length - 1;
    const nodes: Node[] = [];
    for (let i = 0; i < segmentCount; i++) {
      const p0 = points[i]!, p1 = points[(i + 1) % points.length]!;
      const pPrev = points[(i - 1 + points.length) % points.length]!;
      const pNext = points[(i + 2) % points.length]!;
      const c1 = closed || i > 0 ? { x: p0.x + (p1.x - pPrev.x) / 6, y: p0.y + (p1.y - pPrev.y) / 6 } : p0;
      const c2 = closed || i < segmentCount - 1 ? { x: p1.x - (pNext.x - p0.x) / 6, y: p1.y - (pNext.y - p0.y) / 6 } : p1;
      addCurve(nodes, { p0, c1, c2, p1 }, i > 0, closed && i === segmentCount - 1);
    }
    return { nodes, closed };
  }

  const degree = entity.degree ?? entity.degreeOfSplineCurve ?? 3;
  const knots = entity.knotValues ?? [];
  if (!Number.isInteger(degree) || degree < 1 || degree > 5 || knots.length !== points.length + degree + 1 ||
      knots.some((value, i) => !Number.isFinite(value) || (i > 0 && value < knots[i - 1]!))) {
    throw new Error('DXF SPLINE has an unsupported degree or invalid knot sequence.');
  }
  const weights = entity.weights?.length === points.length ? entity.weights : points.map(() => 1);
  if (weights.some((weight) => !Number.isFinite(weight) || weight <= 0)) throw new Error('DXF SPLINE has invalid weights.');
  const start = knots[degree]!, end = knots[points.length]!;
  if (!(end > start)) throw new Error('DXF SPLINE has an empty parameter range.');
  const spans = [...new Set(knots.filter((k) => k > start && k < end))];
  const boundaries = [start, ...spans, end];
  const evaluate = (t: number) => splinePoint(points, weights, knots, degree, t);
  const pieces: CurvePiece[] = [];
  const tolerance = toleranceMm;
  const appendAdaptive = (t0: number, t1: number, depth: number) => {
    const p0 = evaluate(t0), p1 = evaluate(t1);
    const h = Math.max((t1 - t0) * 1e-5, 1e-10);
    const before = evaluate(Math.min(t1, t0 + h)), after = evaluate(Math.max(t0, t1 - h));
    const dt0 = Math.max(Math.min(t1, t0 + h) - t0, 1e-12), dt1 = Math.max(t1 - Math.max(t0, t1 - h), 1e-12);
    const tangent0 = { x: (before.x - p0.x) / dt0, y: (before.y - p0.y) / dt0 };
    const tangent1 = { x: (p1.x - after.x) / dt1, y: (p1.y - after.y) / dt1 };
    const span = t1 - t0;
    const curve: CurvePiece = {
      p0, p1,
      c1: { x: p0.x + tangent0.x * span / 3, y: p0.y + tangent0.y * span / 3 },
      c2: { x: p1.x - tangent1.x * span / 3, y: p1.y - tangent1.y * span / 3 },
    };
    const cubicAt = (u: number): Point => {
      const v = 1 - u;
      return { x: v ** 3 * p0.x + 3 * v ** 2 * u * curve.c1.x + 3 * v * u ** 2 * curve.c2.x + u ** 3 * p1.x,
        y: v ** 3 * p0.y + 3 * v ** 2 * u * curve.c1.y + 3 * v * u ** 2 * curve.c2.y + u ** 3 * p1.y };
    };
    const maxError = Math.max(...[0.25, 0.5, 0.75].map((u) => {
      const actual = evaluate(t0 + span * u), cubic = cubicAt(u);
      return Math.hypot(actual.x - cubic.x, actual.y - cubic.y);
    }));
    if (maxError <= tolerance) {
      pieces.push(curve);
      if (pieces.length > MAX_SPLINE_SEGMENTS) throw new Error('DXF spline is too detailed to approximate safely.');
      return;
    }
    if (depth >= 12) throw new Error('DXF spline cannot be converted within the 0.01 mm curve tolerance.');
    const mid = (t0 + t1) / 2;
    appendAdaptive(t0, mid, depth + 1);
    appendAdaptive(mid, t1, depth + 1);
  };
  for (let i = 0; i < boundaries.length - 1; i++) appendAdaptive(boundaries[i]!, boundaries[i + 1]!, 0);
  if (!pieces.length) throw new Error('DXF spline did not produce any editable segments.');
  const nodes: Node[] = [];
  pieces.forEach((piece, i) => addCurve(nodes, piece, i > 0, closed && i === pieces.length - 1));
  if (closed && Math.hypot(nodes[0]!.point.x - pieces.at(-1)!.p1.x, nodes[0]!.point.y - pieces.at(-1)!.p1.y) > 0.01) {
    throw new Error('DXF marks this spline as closed, but its endpoints do not meet.');
  }
  return { nodes, closed };
}

function unitsForDxf(code: number | undefined, fallbackUnit: Unit): { mm: number; label: string; assumed?: string } {
  const units: Record<number, { mm: number; label: string }> = {
    1: { mm: 25.4, label: 'inches' }, 2: { mm: 304.8, label: 'feet' }, 3: { mm: 1609344, label: 'miles' },
    4: { mm: 1, label: 'millimetres' }, 5: { mm: 10, label: 'centimetres' }, 6: { mm: 1000, label: 'metres' },
    7: { mm: 1e6, label: 'kilometres' }, 8: { mm: 25.4e-6, label: 'microinches' }, 9: { mm: 25.4e-3, label: 'mils' },
    10: { mm: 914.4, label: 'yards' }, 11: { mm: 1e-7, label: 'angstroms' }, 12: { mm: 1e-6, label: 'nanometres' },
    13: { mm: 1e-3, label: 'microns' }, 14: { mm: 100, label: 'decimetres' }, 15: { mm: 1e4, label: 'decametres' },
    16: { mm: 1e5, label: 'hectometres' }, 17: { mm: 1e9, label: 'gigametres' },
    18: { mm: 149597870700000, label: 'astronomical units' }, 19: { mm: 9.460730472e18, label: 'light years' },
    20: { mm: 3.085677581e19, label: 'parsecs' },
  };
  if (code === undefined || code === 0) {
    const label = fallbackUnit === 'in' ? 'inches' : fallbackUnit === 'px' ? 'pixels' : 'millimetres';
    return { mm: unitToMillimetres(fallbackUnit), label: `unitless DXF assumed ${label}`, assumed: label };
  }
  const result = units[code];
  if (!result) throw new Error(`DXF declares unknown $INSUNITS code ${code}.`);
  return result;
}

function toMillimetresAndCanvas(nodes: Node[], scale: number): Node[] {
  return nodes.map((node) => ({
    point: { x: node.point.x * scale, y: -node.point.y * scale },
    handleIn: { x: node.handleIn.x * scale, y: -node.handleIn.y * scale },
    handleOut: { x: node.handleOut.x * scale, y: -node.handleOut.y * scale },
  }));
}

export async function importDxfText(
  fileName: string,
  text: string,
  currentUnit: Unit,
  workArea: { width: number; height: number },
): Promise<VectorImportResult> {
  if (new TextEncoder().encode(text).byteLength > 10 * 1024 * 1024) throw new Error('DXF files must be 10 MB or smaller.');
  let parsed;
  try {
    const { parseDxf } = await import('dxf-render/parser');
    parsed = parseDxf(text);
  } catch (error) {
    throw new Error(`The DXF could not be parsed: ${error instanceof Error ? error.message : 'invalid DXF data'}`);
  }
  if (parsed.entities.length > MAX_DXF_ENTITIES) throw new Error(`This DXF contains too many entities. The limit is ${MAX_DXF_ENTITIES}.`);
  const units = unitsForDxf(parsed.header?.$INSUNITS, currentUnit);
  const paths = [] as ReturnType<typeof makePath>[];
  let totalNodes = 0;
  const add = (entity: DxfEntity, nodes: Node[], closed: boolean) => {
    if (nodes.length < (closed ? 3 : 2)) throw new Error(`DXF ${entity.type} does not contain enough points to form a path.`);
    if (paths.length >= 5_000 || totalNodes + nodes.length > 50_000) {
      throw new Error('This DXF is too complex to import safely (5,000 paths / 50,000 editable nodes maximum).');
    }
    totalNodes += nodes.length;
    const handle = entity.handle === undefined ? `path ${paths.length + 1}` : `entity ${entity.handle}`;
    paths.push(makePath(toMillimetresAndCanvas(nodes, units.mm), closed, `${fileName.replace(/\.[^.]+$/, '')} · ${handle}`));
  };
  for (const entity of parsed.entities) {
    if (entity.inPaperSpace) throw new Error('DXF paper-space layouts are not imported. Save or export the artwork from model space and try again.');
    if (entity.visible === false) continue;
    ensurePlanar(entity);
    switch (entity.type) {
      case 'LINE': {
        const line = entity as DxfLineEntity;
        const [start, end] = line.vertices;
        add(entity, [
          { point: finitePoint(start!, 'DXF LINE start'), handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
          { point: finitePoint(end!, 'DXF LINE end'), handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
        ], false);
        break;
      }
      case 'ARC': add(entity, arcPath(entity as DxfArcEntity), false); break;
      case 'CIRCLE': add(entity, circlePath(entity as DxfCircleEntity), true); break;
      case 'ELLIPSE': {
        const ellipse = entity as DxfEllipseEntity;
        const nodes = ellipsePath(ellipse);
        const full = Math.abs(((ellipse.endAngle - ellipse.startAngle + TWO_PI) % TWO_PI)) < 1e-7;
        add(entity, nodes, full);
        break;
      }
      case 'POLYLINE':
      case 'LWPOLYLINE': {
        const result = polylinePath(entity as DxfPolylineEntity);
        add(entity, result.nodes, result.closed);
        break;
      }
      case 'SPLINE': {
        const result = splinePath(entity as DxfSplineEntity, 0.01 / units.mm);
        add(entity, result.nodes, result.closed);
        break;
      }
      default:
        throw new Error(`DXF entity ${entity.type} is not supported for editable 2D paths. Remove text, dimensions, blocks, hatches, and 3D objects, or convert them to plain 2D curves before importing.`);
    }
  }
  const result = finishVectorImport(paths, units.label, units.assumed, workArea);
  return result;
}
