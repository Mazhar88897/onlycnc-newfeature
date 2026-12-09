import type { Config } from './project.ts';
import { generateGeometry, type Rect } from './geometry.ts';

export const OPERATIONS = ['surfacing', 'track-slots', 'insert-bores', 'insert-head-recesses', 'dog-holes', 'engraving-grid'] as const;
export type Operation = typeof OPERATIONS[number];
const OPERATION_LABELS: Record<Operation, string> = {
  surfacing: 'Surfacing Boundary',
  'track-slots': 'Machined T-track Slots',
  'insert-bores': 'Threaded Insert Bores',
  'insert-head-recesses': 'Threaded Insert Head Recesses',
  'dog-holes': 'Dog Holes',
  'engraving-grid': 'Grid Engraving',
};
export const CAM_NOTICE = 'SVG/DXF geometry only. Verify physical scale, registration, travel, workholding and toolpaths in CAM and on your machine. No G-code, cutter compensation or machining depths. Surfacing overhang is not a promise of safe reach or coverage.';
export function createSpoilboardSvg(c: Config, operation?: Operation): string {
  const g = generateGeometry(c);
  if (g.issues.length) throw new Error('Resolve all geometry errors before exporting. ' + g.issues[0]!.message);
  const extent = g.surfacing ?? g.board;
  const factor = c.unit === 'in' ? 1 / 25.4 : 1;
  const f = (v: number) => String(Number((v * factor).toFixed(9)));
  // SVG Y is inverted relative to the physical board. All files use the SAME
  // global selected-origin transform and stock/surfacing extent, never auto-crop.
  const ox = g.origin.x, oy = g.origin.y;
  const rect = (r: Rect) => `<rect x="${f(r.x - ox)}" y="${f(oy - r.y - r.height)}" width="${f(r.width)}" height="${f(r.height)}"/>`;
  const groups: Record<Operation, string[]> = {
    surfacing: g.surfacing ? [rect(g.surfacing)] : [],
    'track-slots': c.tracks.enabled && c.tracks.construction === 'machined' ? g.tracks.map(rect) : [],
    'insert-bores': [], 'insert-head-recesses': [], 'dog-holes': [],
    'engraving-grid': [
      ...g.lines.map(l => `<line x1="${f(l.a.x - ox)}" y1="${f(oy - l.a.y)}" x2="${f(l.b.x - ox)}" y2="${f(oy - l.b.y)}"/>`),
      ...g.borders.map(points => `<polyline points="${points.map(p => `${f(p.x - ox)},${f(oy - p.y)}`).join(' ')}"/>`),
    ],
  };
  for (const h of g.holes.filter(h => !h.excluded)) {
    const circle = (radius: number) => `<circle cx="${f(h.x - ox)}" cy="${f(oy - h.y)}" r="${f(radius)}"/>`;
    groups[h.kind === 'insert' ? 'insert-bores' : 'dog-holes'].push(circle(h.radius));
    if (h.kind === 'insert' && h.headRadius) groups['insert-head-recesses'].push(circle(h.headRadius));
  }
  const chosen = operation ? [operation] : OPERATIONS;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${f(extent.width)}${c.unit}" height="${f(extent.height)}${c.unit}" viewBox="${f(extent.x - ox)} ${f(oy - extent.y - extent.height)} ${f(extent.width)} ${f(extent.height)}">
<title>Only CNCs Spoilboard${operation ? ` — ${operation}` : ''}</title>
<desc>${CAM_NOTICE} Each operation is a named SVG group/layer; some CAD/CAM importers may flatten these layers. Origin: ${c.board.origin}; physical +X right, +Y up. Geometry units: ${c.unit}. Head recess diameters do not specify angle or depth. Board outline is not a cutting operation and is omitted.</desc>
<metadata>only-cncs-spoilboard v1; origin=${c.board.origin}; excluded=${g.activeExclusions.length}</metadata>
${chosen.map(id => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${OPERATION_LABELS[id]}" fill="none" stroke="#000000" stroke-width="${f(0.01)}">\n${groups[id].join('\n')}\n</g>`).join('\n')}
</svg>`;
}
