import { configSchema, type Config, type Layout, type Origin } from './project.ts';

export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
export interface Hole extends Point { id: string; kind: 'insert' | 'dog'; radius: number; headRadius: number; excluded: boolean }
export interface Engraving { a: Point; b: Point }
export interface Issue { stage: number; message: string; holeIds?: string[]; kind: 'parameter' | 'outside' | 'track' | 'overlap' }
export interface Geometry {
  board: Rect; surfacing: Rect | null; strips: Rect[]; tracks: Rect[];
  holes: Hole[]; lines: Engraving[]; borders: Point[][]; issues: Issue[];
  activeExclusions: string[]; staleExclusions: string[];
  origin: Point; structurallyValid: boolean;
}
const EPS = 1e-7;
export const MAX_HOLES = 1200;
export function originPoint(origin: Origin, width: number, height: number): Point {
  return { x: origin.endsWith('right') ? width : 0, y: origin.startsWith('top') ? height : 0 };
}
/** Positive distances from the selected corner point into its rectangle. */
export function fromCorner(x: number, y: number, rect: Rect, origin: Origin): Point {
  return { x: rect.x + (origin.endsWith('right') ? rect.width - x : x), y: rect.y + (origin.startsWith('top') ? rect.height - y : y) };
}
export function circleHitsRect(h: Point, radius: number, r: Rect): boolean {
  const dx = h.x - Math.max(r.x, Math.min(h.x, r.x + r.width));
  const dy = h.y - Math.max(r.y, Math.min(h.y, r.y + r.height));
  return dx * dx + dy * dy < radius * radius - EPS;
}
const fingerprint = (kind: Hole['kind'], p: Point, radius: number, head: number) =>
  `${kind}:${[p.x, p.y, radius, head].map(n => Number(n.toFixed(7))).join(':')}`;
const centers = (size: number, n: number, margin: number, advanced: boolean, offset: number, spacing: number) =>
  Array.from({ length: n }, (_, i) => advanced ? offset + i * spacing : n === 1 ? size / 2 : margin + i * (size - 2 * margin) / (n - 1));

export function generateGeometry(c: Config): Geometry {
  const board: Rect = { x: 0, y: 0, width: c.board.width, height: c.board.height };
  const g: Geometry = { board, surfacing: null, strips: [], tracks: [], holes: [], lines: [], borders: [], issues: [], activeExclusions: [], staleExclusions: [], origin: originPoint(c.board.origin, board.width, board.height), structurallyValid: true };
  const fail = (stage: number, message: string) => { g.issues.push({ stage, message, kind: 'parameter' }); g.structurallyValid = false; };
  const schema = configSchema.safeParse(c);
  if (!schema.success) {
    for (const issue of schema.error.issues.slice(0, 8)) {
      const stage = ['board', 'tracks', 'inserts', 'dogs', 'grid'].indexOf(String(issue.path[0]));
      fail(Math.max(0, stage), `${issue.path.join(' / ')}: ${issue.message}. Enter a finite value within the stated limits.`);
    }
    return g;
  }
  if (c.board.surfacing) {
    const over = c.board.bitDiameter * 0.25;
    g.surfacing = { x: -over, y: -over, width: board.width + 2 * over, height: board.height + 2 * over };
  }
  if (c.tracks.enabled) {
    const t = c.tracks;
    const span = t.direction === 'vertical' ? board.width : board.height;
    const equal = (span - t.count * t.width) / (t.count + 1);
    const widths = t.custom ? t.widths : Array(t.count + 1).fill(equal) as number[];
    if (widths.length !== t.count + 1 || widths.some(w => w <= 0) || Math.abs(widths.reduce((sum, w) => sum + w, 0) + t.count * t.width - span) > EPS) {
      fail(1, `Strips plus ${t.count} × ${t.width} mm tracks must equal ${span} mm exactly. Enter ${t.count + 1} positive strip widths, or use even spacing.`);
      return g;
    }
    let at = 0;
    const stripRect = (distance: number, width: number): Rect => t.direction === 'vertical'
      ? { x: c.board.origin.endsWith('right') ? board.width - distance - width : distance, y: 0, width, height: board.height }
      : { x: 0, y: c.board.origin.startsWith('top') ? board.height - distance - width : distance, width: board.width, height: width };
    widths.forEach((width, i) => {
      g.strips.push(stripRect(at, width));
      at += width;
      if (i < t.count) {
        g.tracks.push(stripRect(at, t.width));
        at += t.width;
      }
    });
  } else g.strips.push(board);
  const addHole = (kind: Hole['kind'], point: Point, radius: number, headRadius = 0) => {
    const id = fingerprint(kind, point, radius, headRadius);
    g.holes.push({ ...point, id, kind, radius, headRadius, excluded: c.exclusions.includes(id) });
  };
  const makeLayout = (l: Layout, kind: Hole['kind'], diameter: number, head: number, stage: number) => {
    const regions = l.scope === 'strip' && c.tracks.enabled && c.tracks.construction === 'precut' ? g.strips : [board];
    if (regions.length * l.nx * l.ny + g.holes.length > MAX_HOLES) { fail(stage, `Limit is ${MAX_HOLES} holes total. Reduce X/Y counts or switch from per-strip to whole-board layout.`); return; }
    for (const region of regions) {
      if (!l.advanced && ((l.nx > 1 && 2 * l.marginX > region.width) || (l.ny > 1 && 2 * l.marginY > region.height))) {
        fail(stage, 'Margins exceed half the layout region. Reduce margins or use advanced offsets.'); return;
      }
      const xs = centers(region.width, l.nx, l.marginX, l.advanced, l.offsetX, l.spacingX);
      const ys = centers(region.height, l.ny, l.marginY, l.advanced, l.offsetY, l.spacingY);
      for (const y of ys) for (const x of xs) {
        // Per-strip patterns must remain in their intended strip, not leak into a neighbour.
        const p = fromCorner(x, y, region, c.board.origin);
        addHole(kind, p, diameter / 2, head / 2);
        const radius = Math.max(diameter, head) / 2;
        if (l.scope === 'strip' && c.tracks.enabled && c.tracks.construction === 'precut' && (x - radius < -EPS || y - radius < -EPS || x + radius > region.width + EPS || y + radius > region.height + EPS)) {
          const h = g.holes[g.holes.length - 1]!;
          if (!h.excluded) g.issues.push({ stage, kind: 'outside', message: `${kind} at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) mm exceeds its strip. Reduce diameter, counts or spacing; increase clearance.`, holeIds: [h.id] });
        }
      }
    }
  };
  if (c.inserts.enabled) {
    if (c.inserts.recess && c.inserts.recessDiameter <= c.inserts.diameter) fail(2, 'Head recess diameter must be larger than the insert bore diameter.');
    makeLayout(c.inserts.layout, 'insert', c.inserts.diameter, c.inserts.recess ? c.inserts.recessDiameter : 0, 2);
  }
  if (c.dogs.enabled) {
    const d = c.dogs;
    if (d.pattern === 'grid') makeLayout(d.layout, 'dog', d.diameter, 0, 3);
    else {
      const axis = (n: number, spacing: number, spaces: number[], offset: number) => {
        const out = [offset];
        for (let i = 1; i < n; i++) out.push(out[i - 1]! + (d.custom ? spaces[i - 1]! : spacing));
        return out;
      };
      if (g.holes.length + d.nx + d.ny - 1 > MAX_HOLES) fail(3, `Limit is ${MAX_HOLES} holes total. Reduce insert or dog-hole counts.`);
      else if (d.custom && (d.spacesX.length !== d.nx - 1 || d.spacesY.length !== d.ny - 1)) fail(3, `Enter ${d.nx - 1} X spacings and ${d.ny - 1} Y spacings between centres.`);
      else {
        // The L always uses physical bottom-left; never the selected general origin.
        const oy = d.linked ? d.offsetX : d.offsetY;
        for (const x of axis(d.nx, d.spacingX, d.spacesX, d.offsetX)) addHole('dog', { x, y: oy }, d.diameter / 2);
        for (const y of axis(d.ny, d.spacingY, d.spacesY, oy).slice(1)) addHole('dog', { x: d.offsetX, y }, d.diameter / 2);
      }
    }
  }
  if (c.grid.enabled) {
    const perStrip = c.grid.scope === 'strip' && c.tracks.enabled && c.tracks.construction === 'precut';
    const regions = perStrip ? g.strips : [board];
    const inset = c.grid.borderEnabled ? c.grid.borderInset : 0;
    const invalidRegion = c.grid.borderEnabled && regions.some(r => inset <= 0 || inset * 2 >= r.width || inset * 2 >= r.height);
    if (invalidRegion) {
      fail(4, `The ${inset.toFixed(2)} mm border inset must be greater than 0 and less than half of every ${perStrip ? 'strip' : 'board'} dimension. Reduce the inset or change the track layout.`);
    } else for (const r of regions) {
      const inner = { x: r.x + inset, y: r.y + inset, width: r.width - inset * 2, height: r.height - inset * 2 };
      if (c.grid.borderEnabled) {
        g.borders.push([
          { x: inner.x, y: inner.y },
          { x: inner.x + inner.width, y: inner.y },
          { x: inner.x + inner.width, y: inner.y + inner.height },
          { x: inner.x, y: inner.y + inner.height },
          { x: inner.x, y: inner.y },
        ]);
      }
      for (let i = 1; i <= c.grid.nx; i++) {
        const x = inner.x + inner.width * i / (c.grid.nx + 1);
        g.lines.push({ a: { x, y: inner.y }, b: { x, y: inner.y + inner.height } });
      }
      for (let i = 1; i <= c.grid.ny; i++) {
        const y = inner.y + inner.height * i / (c.grid.ny + 1);
        g.lines.push({ a: { x: inner.x, y }, b: { x: inner.x + inner.width, y } });
      }
    }
    // Even whole-board engraving must stop across physical gaps or machined slots.
    for (const t of g.tracks) {
      g.lines = g.lines.flatMap(line => {
        const vertical = Math.abs(line.a.x - line.b.x) < EPS;
        const pos = vertical ? line.a.x : line.a.y;
        const lo = vertical ? t.x : t.y, hi = lo + (vertical ? t.width : t.height);
        if (pos < lo - EPS || pos > hi + EPS) return [line];
        const a = vertical ? line.a.y : line.a.x, b = vertical ? line.b.y : line.b.x;
        const cutLo = vertical ? t.y : t.x, cutHi = cutLo + (vertical ? t.height : t.width);
        if (b <= cutLo || a >= cutHi) return [line];
        const pieces: Engraving[] = [];
        if (a < cutLo) pieces.push({ a: line.a, b: vertical ? { x: pos, y: cutLo } : { x: cutLo, y: pos } });
        if (b > cutHi) pieces.push({ a: vertical ? { x: pos, y: cutHi } : { x: cutHi, y: pos }, b: line.b });
        return pieces;
      });
    }
  }
  const active = g.holes.filter(h => !h.excluded);
  for (const h of active) {
    const radius = Math.max(h.radius, h.headRadius), stage = h.kind === 'insert' ? 2 : 3;
    if (h.x - radius < -EPS || h.y - radius < -EPS || h.x + radius > board.width + EPS || h.y + radius > board.height + EPS) {
      g.issues.push({ stage, kind: 'outside', holeIds: [h.id], message: `${h.kind} at (${h.x.toFixed(2)}, ${h.y.toFixed(2)}) mm extends outside stock. Increase offsets/margins or reduce count, spacing or diameter.` });
    }
    if (g.tracks.some(t => circleHitsRect(h, radius, t))) {
      g.issues.push({ stage, kind: 'track', holeIds: [h.id], message: `${h.kind} at (${h.x.toFixed(2)}, ${h.y.toFixed(2)}) mm intersects a T-track${h.headRadius ? ' (including head recess)' : ''}. Adjust spacing/offsets, or explicitly exclude this hole.` });
    }
  }
  let overlaps = 0;
  const overlapIds = new Set<string>();
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const a = active[i]!, b = active[j]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) < Math.max(a.radius, a.headRadius) + Math.max(b.radius, b.headRadius) - EPS) {
      overlaps++;
      overlapIds.add(a.id); overlapIds.add(b.id);
      if (overlaps <= 100) g.issues.push({ stage: b.kind === 'insert' ? 2 : 3, kind: 'overlap', holeIds: [a.id, b.id], message: `Intersecting holes at (${a.x.toFixed(2)}, ${a.y.toFixed(2)}) and (${b.x.toFixed(2)}, ${b.y.toFixed(2)}) mm. Increase spacing or change offsets/layout.` });
    }
  }
  if (overlaps > 100) g.issues.push({ stage: 3, kind: 'overlap', holeIds: [...overlapIds], message: `${overlaps} intersecting hole pairs in total; first 100 listed. Reduce diameters/counts or increase spacing.` });
  const ids = new Set(g.holes.map(h => h.id));
  g.activeExclusions = [...new Set(c.exclusions)].filter(id => ids.has(id));
  g.staleExclusions = [...new Set(c.exclusions)].filter(id => !ids.has(id));
  return g;
}
