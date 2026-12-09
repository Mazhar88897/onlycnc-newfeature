import { generateGeometry, type Rect } from './geometry.ts';
import type { Config } from './project.ts';
import { OPERATIONS, type Operation } from './svg.ts';

export const DXF_LAYER_NAMES: Record<Operation, string> = {
  surfacing: 'SURFACING_BOUNDARY',
  'track-slots': 'TTRACK_SLOTS',
  'insert-bores': 'INSERT_BORES',
  'insert-head-recesses': 'INSERT_HEAD_RECESSES',
  'dog-holes': 'DOG_HOLES',
  'engraving-grid': 'GRID_ENGRAVING',
};

const LAYER_COLORS: Record<Operation, number> = {
  surfacing: 7,
  'track-slots': 4,
  'insert-bores': 1,
  'insert-head-recesses': 6,
  'dog-holes': 3,
  'engraving-grid': 5,
};

const pair = (code: number, value: string | number) => `${code}\n${value}`;

export function createSpoilboardDxf(c: Config): string {
  const g = generateGeometry(c);
  if (g.issues.length) throw new Error('Resolve all geometry errors before exporting. ' + g.issues[0]!.message);

  const factor = c.unit === 'in' ? 1 / 25.4 : 1;
  const f = (value: number) => String(Number((value * factor).toFixed(9)));
  const ox = g.origin.x;
  const oy = g.origin.y;
  const point = (x: number, y: number) => ({ x: f(x - ox), y: f(y - oy) });
  const layers: Record<Operation, string[]> = {
    surfacing: [],
    'track-slots': [],
    'insert-bores': [],
    'insert-head-recesses': [],
    'dog-holes': [],
    'engraving-grid': [],
  };

  const line = (layer: Operation, x1: number, y1: number, x2: number, y2: number) => {
    const a = point(x1, y1);
    const b = point(x2, y2);
    layers[layer].push([
      pair(0, 'LINE'), pair(8, DXF_LAYER_NAMES[layer]),
      pair(10, a.x), pair(20, a.y), pair(30, 0),
      pair(11, b.x), pair(21, b.y), pair(31, 0),
    ].join('\n'));
  };

  const circle = (layer: Operation, x: number, y: number, radius: number) => {
    const center = point(x, y);
    layers[layer].push([
      pair(0, 'CIRCLE'), pair(8, DXF_LAYER_NAMES[layer]),
      pair(10, center.x), pair(20, center.y), pair(30, 0),
      pair(40, f(radius)),
    ].join('\n'));
  };

  const closedPolyline = (layer: Operation, vertices: { x: number; y: number }[]) => {
    const records = [
      pair(0, 'POLYLINE'), pair(8, DXF_LAYER_NAMES[layer]), pair(66, 1), pair(70, 1),
      pair(10, 0), pair(20, 0), pair(30, 0),
    ];
    for (const vertex of vertices) {
      const p = point(vertex.x, vertex.y);
      records.push(
        pair(0, 'VERTEX'), pair(8, DXF_LAYER_NAMES[layer]),
        pair(10, p.x), pair(20, p.y), pair(30, 0),
      );
    }
    records.push(pair(0, 'SEQEND'), pair(8, DXF_LAYER_NAMES[layer]));
    layers[layer].push(records.join('\n'));
  };

  const rectangle = (layer: Operation, rect: Rect) => closedPolyline(layer, [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ]);

  if (g.surfacing) rectangle('surfacing', g.surfacing);
  if (c.tracks.enabled && c.tracks.construction === 'machined') {
    for (const track of g.tracks) rectangle('track-slots', track);
  }
  for (const hole of g.holes.filter(h => !h.excluded)) {
    circle(hole.kind === 'insert' ? 'insert-bores' : 'dog-holes', hole.x, hole.y, hole.radius);
    if (hole.kind === 'insert' && hole.headRadius) {
      circle('insert-head-recesses', hole.x, hole.y, hole.headRadius);
    }
  }
  for (const segment of g.lines) {
    line('engraving-grid', segment.a.x, segment.a.y, segment.b.x, segment.b.y);
  }
  for (const border of g.borders) {
    closedPolyline('engraving-grid', border);
  }

  const extent = g.surfacing ?? g.board;
  const minX = f(extent.x - ox);
  const minY = f(extent.y - oy);
  const maxX = f(extent.x + extent.width - ox);
  const maxY = f(extent.y + extent.height - oy);
  const insunits = c.unit === 'in' ? 1 : 4;

  const header = [
    pair(0, 'SECTION'), pair(2, 'HEADER'),
    pair(9, '$ACADVER'), pair(1, 'AC1015'),
    pair(9, '$INSUNITS'), pair(70, insunits),
    pair(9, '$MEASUREMENT'), pair(70, c.unit === 'in' ? 0 : 1),
    pair(9, '$EXTMIN'), pair(10, minX), pair(20, minY), pair(30, 0),
    pair(9, '$EXTMAX'), pair(10, maxX), pair(20, maxY), pair(30, 0),
    pair(0, 'ENDSEC'),
  ].join('\n');

  const layerTable = [
    pair(0, 'TABLE'), pair(2, 'LTYPE'), pair(70, 1),
    pair(0, 'LTYPE'), pair(2, 'CONTINUOUS'), pair(70, 0), pair(3, 'Solid line'),
    pair(72, 65), pair(73, 0), pair(40, 0),
    pair(0, 'ENDTAB'),
    pair(0, 'TABLE'), pair(2, 'LAYER'), pair(70, OPERATIONS.length + 1),
    pair(0, 'LAYER'), pair(2, '0'), pair(70, 0), pair(62, 7), pair(6, 'CONTINUOUS'),
    ...OPERATIONS.flatMap(operation => [
      pair(0, 'LAYER'), pair(2, DXF_LAYER_NAMES[operation]), pair(70, 0),
      pair(62, LAYER_COLORS[operation]), pair(6, 'CONTINUOUS'),
    ]),
    pair(0, 'ENDTAB'),
  ].join('\n');

  const entities = OPERATIONS.flatMap(operation => layers[operation]).join('\n');
  const notice = 'SVG/DXF geometry only. Verify physical scale, registration, travel, workholding and toolpaths in CAM and on your machine. No G-code, cutter compensation or machining depths.';
  return [
    '999\nOnly CNCs Spoilboard DXF. ' + notice,
    header,
    pair(0, 'SECTION') + '\n' + pair(2, 'TABLES') + '\n' + layerTable + '\n' + pair(0, 'ENDSEC'),
    pair(0, 'SECTION') + '\n' + pair(2, 'ENTITIES') + '\n' + entities + '\n' + pair(0, 'ENDSEC'),
    pair(0, 'EOF'),
  ].join('\n');
}
