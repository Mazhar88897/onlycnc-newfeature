import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from '@xmldom/xmldom';
import { bounds, cropObjects, evaluate, svgDocument } from '../src/lib/geometry.ts';
import { defaultEffect, emptyDocument, undo, commit, type VectorObject } from '../src/lib/model.ts';
import { importDxfText } from '../src/lib/import-dxf.ts';
import { importSvgText, type SVGXMLFactory } from '../src/lib/import-svg.ts';
import { importVectorText } from '../src/lib/import-vector.ts';

const svgParser: SVGXMLFactory = () => new DOMParser({
  onError(level, message) {
    if (level !== 'warning') throw new Error(message);
  },
}) as unknown as ReturnType<SVGXMLFactory>;
const workArea = { width: 100, height: 80 };

function dxf(entities: string, insUnits = 4) {
  return `0
SECTION
2
HEADER
9
$INSUNITS
70
${insUnits}
0
ENDSEC
0
SECTION
2
ENTITIES
${entities}
0
ENDSEC
0
EOF`;
}

const circleEntity = `0
CIRCLE
8
0
10
10
20
20
30
0
40
1`;

test('SVG physical dimensions scale viewBox coordinates into editable cubic paths', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="50.8mm" height="25.4mm" viewBox="0 0 100 50">
    <path id="arc" d="M0 0 C0 50 100 50 100 0" />
  </svg>`;
  const result = importSvgText('curve.svg', svg, workArea, svgParser);
  assert.equal(result.objects.length, 1);
  assert.equal(result.objects[0]!.closed, false);
  assert.equal(result.objects[0]!.nodes.length, 2);
  assert.ok(Math.abs(result.objects[0]!.nodes[0]!.handleOut.y) > 1);
  assert.ok(Math.abs(result.objects[0]!.nodes[1]!.handleIn.y) > 1);
  assert.deepEqual(result.sourceSizeMm, { width: 50.8, height: 25.4 });
  const b = bounds(result.objects);
  assert.ok(Math.abs(b.x + b.width / 2 - workArea.width / 2) < 1e-7);
  assert.ok(Math.abs(b.y + b.height / 2 - workArea.height / 2) < 1e-7);
});

test('SVG supports relative commands, arcs, compound subpaths, shapes, and transforms', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96px" height="96px" viewBox="0 0 96 96">
    <g transform="translate(10 5) scale(2)">
      <path d="m0 0 a5 5 0 0 1 10 0 z M20 20 h10 v10 z" />
      <rect x="40" y="10" width="10" height="6" rx="2" />
      <circle cx="65" cy="20" r="5" />
    </g>
  </svg>`;
  const result = importSvgText('shapes.svg', svg, workArea, svgParser);
  assert.equal(result.objects.length, 4);
  assert.ok(result.objects.some((o) => o.closed && o.nodes.some((n) => Math.abs(n.handleIn.x) + Math.abs(n.handleIn.y) > 0)));
  assert.ok(result.objects.filter((o) => o.closed).length >= 3);
  assert.ok(result.objects.every((o) => o.nodes.every((n) => Number.isFinite(n.point.x) && Number.isFinite(n.point.y))));
});

test('SVG preserves unitless user coordinates as CSS pixels at 96 dpi', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48" viewBox="0 0 96 48"><path d="M0 0L96 48"/></svg>`;
  const result = importSvgText('pixels.svg', svg, workArea, svgParser);
  assert.ok(Math.abs(result.sourceSizeMm.width - 25.4) < 1e-8);
  assert.ok(Math.abs(result.sourceSizeMm.height - 12.7) < 1e-8);
  assert.equal(result.objects.length, 1);
});

test('SVG rejects clipped, text-based, malformed, and unsupported geometry', async () => {
  assert.throws(() => importSvgText('clip.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm"><path clip-path="url(#clip)" d="M0 0L1 1"/></svg>`,
    workArea, svgParser), /clip-path/);
  assert.throws(() => importSvgText('text.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm"><text x="0" y="8">CNC</text></svg>`,
    workArea, svgParser), /<text>/);
  assert.throws(() => importSvgText('bad.svg', '<svg><path d="M0 0L"></svg>', workArea, svgParser));
  assert.throws(() => importSvgText('percent.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="10mm"><path d="M0 0L1 1"/></svg>`,
    workArea, svgParser), /percentages/);
  await assert.rejects(importVectorText('design.ai', 'not parsed', 'mm', workArea), /not supported yet/);
  await assert.rejects(importVectorText('design.eps', 'not parsed', 'mm', workArea), /not supported yet/);
});

test('SVG import retains paths as one atomic undoable document edit', () => {
  const original = emptyDocument();
  const existing: VectorObject = { id: 'existing', name: 'Existing', visible: true, closed: false, nodes: [
    { point: { x: 2, y: 3 }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
    { point: { x: 4, y: 3 }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
  ] };
  original.objects = [existing];
  const before = JSON.stringify(original);
  const imported = importSvgText('two.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" width="25.4mm" height="25.4mm"><path d="M0 0L10 0"/><path d="M0 0L0 10"/></svg>`,
    workArea, svgParser);
  const history = commit({ past: [], present: original, future: [] }, { ...original, objects: [...original.objects, ...imported.objects] });
  assert.equal(history.present.objects.length, 3);
  assert.equal(JSON.stringify(original), before);
  assert.equal(undo(history).present.objects.length, 1);
});

test('imported paths remain compatible with live repeats, crop, selection nodes, and SVG export', async () => {
  const svg = importSvgText('curve.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" width="25.4mm" height="25.4mm"><path d="M0 0 C0 10 10 10 10 0"/></svg>`,
    workArea, svgParser);
  const source = svg.objects[0]!;
  assert.equal(source.primitive, undefined);
  assert.ok(source.nodes.some((n) => Math.abs(n.handleIn.x) + Math.abs(n.handleIn.y) + Math.abs(n.handleOut.x) + Math.abs(n.handleOut.y) > 0));
  const repeated = { ...source, effect: { ...defaultEffect(), copies: 2, angle: 45 } };
  assert.equal(evaluate([repeated]).length, 3);
  const crop = { x: workArea.width / 2, y: workArea.height / 2, diameter: 30, mode: 'open' as const, includeBoundary: false, visible: true };
  const cropped = cropObjects([source], crop);
  assert.ok(cropped.length > 0);
  const exported = svgDocument({ ...emptyDocument(), width: 100, height: 80, objects: [source] });
  assert.match(exported, /<path /);

  const dxfPath = await importDxfText('circle.dxf', dxf(circleEntity), 'mm', workArea);
  assert.match(svgDocument({ ...emptyDocument(), width: 100, height: 80, objects: dxfPath.objects }), /<path /);
});

test('DXF reads declared inches and keeps circles, arcs, lines, and bulged polylines editable', async () => {
  const entities = `${circleEntity}
0
ARC
8
0
10
0
20
0
30
0
40
2
50
0
51
90
0
LINE
8
0
10
0
20
0
30
0
11
2
21
0
31
0
0
LWPOLYLINE
8
0
90
2
70
0
10
0
20
0
42
1
10
2
20
0`;
  const result = await importDxfText('curves.dxf', dxf(entities, 1), 'mm', workArea);
  assert.equal(result.objects.length, 4);
  assert.equal(result.sourceUnits, 'inches');
  const circle = result.objects.find((o) => o.closed)!;
  assert.equal(circle.closed, true);
  assert.ok(Math.abs(bounds([circle]).width - 50.8) < 1e-7);
  assert.ok(result.objects.some((o) => o.nodes.some((n) => Math.abs(n.handleOut.x) + Math.abs(n.handleOut.y) > 0)));
  assert.ok(result.objects.every((o) => o.nodes.every((n) => Number.isFinite(n.point.x) && Number.isFinite(n.point.y))));
});

test('DXF converts cubic splines and applies the current app unit when INSUNITS is missing', async () => {
  const spline = `0
SPLINE
8
0
70
0
71
3
72
8
73
4
40
0
40
0
40
0
40
0
40
1
40
1
40
1
40
1
10
0
20
0
30
0
10
1
20
2
30
0
10
2
20
2
30
0
10
3
20
0
30
0`;
  const curve = await importDxfText('spline.dxf', dxf(spline, 4), 'mm', workArea);
  assert.equal(curve.objects.length, 1);
  assert.equal(curve.objects[0]!.nodes.length, 2);
  assert.ok(Math.abs(curve.objects[0]!.nodes[0]!.handleOut.y) > 0.1);

  const unitless = await importDxfText('unitless.dxf', dxf(circleEntity, 0), 'in', workArea);
  assert.equal(unitless.assumedUnits, 'inches');
  assert.equal(unitless.sourceUnits, 'unitless DXF assumed inches');
  assert.ok(Math.abs(bounds(unitless.objects).width - 50.8) < 1e-7);
});

test('invalid and unsupported DXF files fail before changing the source document', async () => {
  const source = emptyDocument();
  source.objects = [{
    id: 'keep', name: 'Keep', visible: true, closed: false,
    nodes: [
      { point: { x: 1, y: 1 }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
      { point: { x: 2, y: 2 }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
    ],
  }];
  const original = JSON.stringify(source);
  await assert.rejects(importDxfText('broken.dxf', 'not a dxf', 'mm', workArea));
  const text = `0
TEXT
8
0
10
0
20
0
40
2
1
Label`;
  await assert.rejects(importDxfText('text.dxf', dxf(text), 'mm', workArea), /TEXT/);
  assert.equal(JSON.stringify(source), original);
});
