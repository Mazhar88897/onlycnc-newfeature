import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_CONFIG, fromDisplay, toDisplay, parseProject, serializeProject, type Config } from '../src/lib/spoilboard/project.ts';
import { generateGeometry, fromCorner, originPoint, circleHitsRect } from '../src/lib/spoilboard/geometry.ts';
import { autoSpaceInsertDogHoles, hasInsertDogOverlap } from '../src/lib/spoilboard/auto-spacing.ts';
import { createSpoilboardDxf, DXF_LAYER_NAMES } from '../src/lib/spoilboard/dxf.ts';
import { createSpoilboardSvg, OPERATIONS } from '../src/lib/spoilboard/svg.ts';

const config = (): Config => structuredClone(DEFAULT_CONFIG);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const origins = ['bottom-left', 'bottom-right', 'top-left', 'top-right'] as const;
const noErrors = (c: Config) => assert.deepEqual(generateGeometry(c).issues, []);

test('surfacing is exactly 25% of cutter per edge: 400/20 -> 410', () => {
  const c = config();
  c.board = { ...c.board, width: 400, height: 400, surfacing: true, bitDiameter: 20 };
  assert.deepEqual(generateGeometry(c).surfacing, { x: -5, y: -5, width: 410, height: 410 });
  assert.match(createSpoilboardSvg(c), /width="410mm" height="410mm" viewBox="-5 -405 410 410"/);
  noErrors(c);
});

test('four origins use inward parameter distances and physical coordinates remain right/up', () => {
  for (const origin of origins) {
    const c = config(); c.board.origin = origin; c.inserts.enabled = true;
    c.inserts.layout = { ...c.inserts.layout, nx: 2, ny: 2, advanced: true, offsetX: 30, offsetY: 40, spacingX: 100, spacingY: 120 };
    const g = generateGeometry(c), h = g.holes[0]!;
    assert.deepEqual(g.origin, originPoint(origin, 600, 900));
    assert.deepEqual({ x: h.x, y: h.y }, fromCorner(30, 40, g.board, origin));
    near(h.x, origin.endsWith('right') ? 570 : 30);
    near(h.y, origin.startsWith('top') ? 860 : 40);
    const svg = createSpoilboardSvg(c);
    assert.match(svg, new RegExp(`Origin: ${origin}`));
    const cx = Number(svg.match(/<circle cx="([^"]+)"/)![1]);
    const cy = Number(svg.match(/<circle cx="[^"]+" cy="([^"]+)"/)![1]);
    near(cx, h.x - g.origin.x); near(cy, g.origin.y - h.y);
    noErrors(c);
  }
});

test('unit switching is display only and inch export keeps physical geometry', () => {
  const c = config(); c.inserts.enabled = true; c.dogs.enabled = true;
  c.board.width = fromDisplay(toDisplay(600, 'in'), 'in');
  const mm = createSpoilboardSvg(c); const g = generateGeometry(c);
  c.unit = 'in';
  assert.deepEqual(generateGeometry(c), g);
  near(fromDisplay(0.75, 'in'), 19.05);
  const inch = createSpoilboardSvg(c);
  const extent = (svg: string) => svg.match(/width="([^"]+)(mm|in)" height="([^"]+)(mm|in)"/)!;
  near(Number(extent(mm)[1]), Number(extent(inch)[1]) * 25.4);
  const radius = (svg: string) => Number(svg.match(/ r="([^"]+)"/)![1]);
  near(radius(mm), radius(inch) * 25.4);
});

test('equal and custom tracks fit exactly, N tracks produce N+1 strips in both directions', () => {
  for (const direction of ['vertical', 'horizontal'] as const) {
    const c = config(); c.board.width = 400; c.board.height = 500;
    c.tracks = { ...c.tracks, enabled: true, count: 2, width: 20, direction };
    let g = generateGeometry(c); const key = direction === 'vertical' ? 'width' : 'height';
    assert.equal(g.strips.length, 3); assert.equal(g.tracks.length, 2);
    near(g.strips.reduce((sum, r) => sum + r[key], 0) + 40, c.board[key]); noErrors(c);
    c.tracks.custom = true; c.tracks.widths = direction === 'vertical' ? [100, 120, 140] : [100, 160, 200];
    g = generateGeometry(c);
    assert.deepEqual(g.strips.map(r => r[key]), c.tracks.widths); noErrors(c);
    c.tracks.widths[0]! += 1;
    assert.equal(generateGeometry(c).structurallyValid, false);
    assert.throws(() => createSpoilboardSvg(c), /Resolve all geometry/);
    c.tracks.custom = false; c.tracks.width = 400;
    assert.equal(generateGeometry(c).structurallyValid, false);
  }
});

test('precut gaps are not exported as machined slots; closed slots export only when requested', () => {
  const c = config(); c.tracks.enabled = true;
  let svg = createSpoilboardSvg(c, 'track-slots');
  assert.doesNotMatch(svg, /<rect /);
  c.tracks.construction = 'machined'; svg = createSpoilboardSvg(c, 'track-slots');
  assert.equal((svg.match(/<rect /g) ?? []).length, 3);
  assert.equal((svg.match(/<g id=/g) ?? []).length, 1);
});

test('asymmetric custom strips are measured inwards from selected reference corner', () => {
  for (const origin of origins) for (const direction of ['vertical', 'horizontal'] as const) {
    const c = config(); c.board = { ...c.board, width: 400, height: 400, origin };
    c.tracks = { ...c.tracks, enabled: true, count: 2, width: 20, custom: true, widths: [100, 120, 140], direction };
    const g = generateGeometry(c); noErrors(c);
    if (direction === 'vertical') {
      near(g.strips[0]!.x, origin.endsWith('right') ? 300 : 0);
      near(g.tracks[0]!.x, origin.endsWith('right') ? 280 : 100);
    } else {
      near(g.strips[0]!.y, origin.startsWith('top') ? 300 : 0);
      near(g.tracks[0]!.y, origin.startsWith('top') ? 280 : 100);
    }
  }
});

test('whole board and per-strip hole counts, including singletons, with both orientations', () => {
  for (const direction of ['vertical', 'horizontal'] as const) for (const origin of origins) {
    const c = config(); c.board.origin = origin; c.tracks = { ...c.tracks, enabled: true, count: 2, direction };
    c.inserts.enabled = true; c.inserts.layout = { ...c.inserts.layout, scope: 'strip', nx: 1, ny: 2, marginX: 20, marginY: 25 };
    let g = generateGeometry(c); assert.equal(g.holes.length, 6); noErrors(c);
    for (let i = 0; i < 3; i++) {
      const strip = g.strips[i]!, hole = g.holes[i * 2]!;
      near(hole.x, strip.x + strip.width / 2);
      near(hole.y, strip.y + (origin.startsWith('top') ? strip.height - 25 : 25));
    }
    c.inserts.layout.scope = 'board'; g = generateGeometry(c); assert.equal(g.holes.length, 2);
    c.inserts.enabled = false; c.dogs.enabled = true; c.dogs.pattern = 'grid';
    c.dogs.layout = { ...c.dogs.layout, scope: 'strip', nx: 1, ny: 1, marginX: 15, marginY: 15 };
    g = generateGeometry(c); assert.equal(g.holes.length, 3); noErrors(c);
    for (let i = 0; i < 3; i++) {
      near(g.holes[i]!.x, g.strips[i]!.x + g.strips[i]!.width / 2);
      near(g.holes[i]!.y, g.strips[i]!.y + g.strips[i]!.height / 2);
    }
  }
});

test('whole-sheet construction suppresses per-strip repeats in geometry; separate gaps retain them', () => {
  const c = config();
  c.tracks = { ...c.tracks, enabled: true, construction: 'machined', count: 2 };
  c.inserts.enabled = true;
  c.inserts.layout = { ...c.inserts.layout, scope: 'strip', nx: 2, ny: 2, marginX: 80, marginY: 80 };
  c.grid = { enabled: true, scope: 'strip', nx: 2, ny: 3 };
  const perStripSetting = generateGeometry(c);
  assert.equal(perStripSetting.holes.length, 4);
  assert.equal(perStripSetting.lines.length, 9);
  c.inserts.layout.scope = 'board'; c.grid.scope = 'board';
  const boardSetting = generateGeometry(c);
  assert.deepEqual(perStripSetting.holes, boardSetting.holes);
  assert.deepEqual(perStripSetting.lines, boardSetting.lines);
  c.inserts.layout.scope = 'strip'; c.grid.scope = 'strip';
  c.tracks.construction = 'precut';
  const strips = generateGeometry(c);
  assert.equal(strips.holes.length, 12);
  assert.equal(strips.lines.length, 15);
});

test('advanced spacing retains counts and uses selected corner of each strip', () => {
  const c = config(); c.board.origin = 'top-right'; c.tracks.enabled = true;
  c.inserts.enabled = true; c.inserts.layout = { ...c.inserts.layout, scope: 'strip', nx: 2, ny: 3, advanced: true, offsetX: 20, offsetY: 30, spacingX: 35, spacingY: 60 };
  const g = generateGeometry(c); noErrors(c);
  assert.equal(g.holes.length, 24);
  near(g.holes[0]!.x - g.holes[1]!.x, 35);
  near(g.holes[0]!.y - g.holes[2]!.y, 60);
  near(g.strips[0]!.x + g.strips[0]!.width - g.holes[0]!.x, 20);
  c.inserts.layout.spacingX = 1000;
  assert.ok(generateGeometry(c).issues.some(i => i.kind === 'outside'));
});

test('a singleton centres its axis independently of the unused margin', () => {
  const c = config(); c.inserts.enabled = true;
  c.inserts.layout = { ...c.inserts.layout, nx: 1, ny: 1, marginX: 800, marginY: 1000 };
  const g = generateGeometry(c); noErrors(c);
  near(g.holes[0]!.x, 300); near(g.holes[0]!.y, 450);
});

test('dog L always starts physical bottom-left, linked offsets and unique shared corner', () => {
  for (const origin of origins) {
    const c = config(); c.board.origin = origin; c.dogs.enabled = true;
    let g = generateGeometry(c);
    assert.equal(g.holes.length, c.dogs.nx + c.dogs.ny - 1);
    assert.equal(new Set(g.holes.map(h => h.id)).size, g.holes.length);
    assert.deepEqual({ x: g.holes[0]!.x, y: g.holes[0]!.y }, { x: 50, y: 50 });
    c.dogs.offsetY = 70; g = generateGeometry(c); near(g.holes[0]!.y, 50);
    c.dogs.linked = false; g = generateGeometry(c); near(g.holes[0]!.y, 70);
    c.dogs.nx = 1; c.dogs.ny = 1; assert.equal(generateGeometry(c).holes.length, 1);
  }
});

test('individual L centre spacings are cumulative and validated without inventing missing gaps', () => {
  const c = config(); c.dogs.enabled = true;
  c.dogs = { ...c.dogs, nx: 3, ny: 2, custom: true, spacesX: [40, 60], spacesY: [80] };
  const g = generateGeometry(c); noErrors(c);
  assert.deepEqual(g.holes.map(h => [h.x, h.y]), [[50, 50], [90, 50], [150, 50], [50, 130]]);
  c.dogs.spacesY = [];
  assert.ok(generateGeometry(c).issues.some(i => i.stage === 3 && i.kind === 'parameter'));
});

test('engraving counts mean internal vertical X and horizontal Y lines; no track bridging', () => {
  for (const direction of ['vertical', 'horizontal'] as const) {
    const c = config(); c.tracks = { ...c.tracks, enabled: true, count: 2, direction };
    c.grid = { enabled: true, scope: 'strip', nx: 2, ny: 3 };
    let g = generateGeometry(c); assert.equal(g.lines.length, 15); noErrors(c);
    for (const line of g.lines) {
      assert.ok(g.strips.some(r => line.a.x >= r.x - 1e-7 && line.b.x <= r.x + r.width + 1e-7 && line.a.y >= r.y - 1e-7 && line.b.y <= r.y + r.height + 1e-7));
    }
    c.grid.scope = 'board'; g = generateGeometry(c);
    for (const l of g.lines) for (const t of g.tracks) {
      const midpoint = { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 };
      assert.equal(circleHitsRect(midpoint, 0.001, t), false);
    }
    c.tracks.enabled = false; g = generateGeometry(c); assert.equal(g.lines.length, 5);
    c.grid.nx = 0; c.grid.ny = 0; assert.equal(generateGeometry(c).lines.length, 0);
  }
});

test('grid border exports as closed inset polyline and internal lines stay within it', () => {
  const c = config();
  c.board.width = 1000; c.board.height = 400;
  c.grid = { ...c.grid, enabled: true, scope: 'board', nx: 2, ny: 1, borderEnabled: true, borderInset: 20 };
  let g = generateGeometry(c); noErrors(c);
  assert.deepEqual(g.borders, [[
    { x: 20, y: 20 }, { x: 980, y: 20 }, { x: 980, y: 380 }, { x: 20, y: 380 }, { x: 20, y: 20 },
  ]]);
  assert.deepEqual(g.lines.map(l => l.a.x), [340, 660, 20]);
  assert.ok(g.lines.every(l => [l.a, l.b].every(p => p.x >= 20 && p.x <= 980 && p.y >= 20 && p.y <= 380)));
  const svg = createSpoilboardSvg(c, 'engraving-grid');
  assert.match(svg, /<polyline points="20,-20 980,-20 980,-380 20,-380 20,-20"\/>/);
  assert.equal((svg.match(/<polyline /g) ?? []).length, 1);
});

test('per-strip grid borders repeat on every physical strip and reject overlarge insets', () => {
  const c = config();
  c.board.width = 300; c.board.height = 200;
  c.tracks = { ...c.tracks, enabled: true, count: 2, width: 10, direction: 'vertical', construction: 'precut' };
  c.grid = { ...c.grid, enabled: true, scope: 'strip', nx: 1, ny: 1, borderEnabled: true, borderInset: 20 };
  let g = generateGeometry(c); noErrors(c);
  assert.equal(g.borders.length, 3);
  for (let i = 0; i < g.strips.length; i++) {
    const strip = g.strips[i]!, border = g.borders[i]!;
    assert.equal(border[0]!.x, strip.x + 20);
    assert.equal(border[1]!.x, strip.x + strip.width - 20);
    assert.equal(border[0]!.y, 20);
    assert.equal(border[2]!.y, 180);
    assert.deepEqual(border[0], border.at(-1));
  }
  for (const line of g.lines) {
    assert.ok(g.strips.some(r => [line.a, line.b].every(p =>
      p.x >= r.x + 20 - 1e-7 && p.x <= r.x + r.width - 20 + 1e-7
      && p.y >= 20 - 1e-7 && p.y <= 180 + 1e-7)));
  }
  assert.equal((createSpoilboardSvg(c, 'engraving-grid').match(/<polyline /g) ?? []).length, 3);
  c.grid.borderInset = 47;
  g = generateGeometry(c);
  assert.ok(g.issues.some(i => i.stage === 4 && i.kind === 'parameter'));
  assert.equal(g.borders.length, 0);
  assert.equal(g.lines.length, 0);
});

test('head recess radii determine stock, track and hole collision clearance, not only bore', () => {
  const c = config(); c.board.width = 100; c.board.height = 100;
  c.tracks = { ...c.tracks, enabled: true, count: 1, width: 10 };
  c.inserts.enabled = true; c.inserts.recess = true; c.inserts.recessDiameter = 20;
  c.inserts.layout = { ...c.inserts.layout, nx: 1, ny: 1, advanced: true, offsetX: 38, offsetY: 50 };
  let g = generateGeometry(c); assert.ok(g.issues.some(i => i.kind === 'track'));
  c.inserts.recess = false; noErrors(c);
  c.inserts.recess = true; c.inserts.layout.offsetX = 6;
  g = generateGeometry(c); assert.ok(g.issues.some(i => i.kind === 'outside'));
  c.inserts.layout.offsetX = 20;
  c.dogs.enabled = true; c.dogs.nx = 1; c.dogs.ny = 1; c.dogs.offsetX = 34; c.dogs.linked = false; c.dogs.offsetY = 50;
  g = generateGeometry(c); assert.ok(g.issues.some(i => i.kind === 'overlap'));
  c.inserts.recess = false; noErrors(c);
});

test('Automatic Spacing recentres patterns, keeps independent pitches, and preserves the safe bottom-left dog L', () => {
  const c = config();
  c.board = { ...c.board, width: 400, height: 400, origin: 'top-right' };
  c.inserts.enabled = true;
  c.inserts.diameter = 16;
  c.inserts.recess = true;
  c.inserts.recessDiameter = 24;
  c.inserts.layout = { ...c.inserts.layout, nx: 1, ny: 1, advanced: true, offsetX: 350, offsetY: 350, spacingX: 80, spacingY: 110 };
  c.dogs.enabled = true;
  c.dogs.diameter = 20;
  c.dogs.pattern = 'l';
  c.dogs.nx = 3; c.dogs.ny = 3; c.dogs.linked = true; c.dogs.offsetX = 50;
  c.dogs.offsetY = 50; c.dogs.spacingX = 70; c.dogs.spacingY = 90;
  const original = generateGeometry(c);
  assert.ok(hasInsertDogOverlap(original.holes));
  const untouched = structuredClone(c);

  const result = autoSpaceInsertDogHoles(c);
  assert.deepEqual(c, untouched, 'successful calculation returns a new layout instead of mutating the saved project');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const next = result.config;
  const geometry = generateGeometry(next);
  assert.deepEqual(geometry.issues, []);
  assert.equal(hasInsertDogOverlap(geometry.holes), false);
  assert.equal(next.inserts.layout.nx, c.inserts.layout.nx);
  assert.equal(next.inserts.layout.ny, c.inserts.layout.ny);
  assert.equal(next.inserts.diameter, c.inserts.diameter);
  assert.equal(next.inserts.recessDiameter, c.inserts.recessDiameter);
  assert.equal(next.dogs.nx, c.dogs.nx);
  assert.equal(next.dogs.ny, c.dogs.ny);
  assert.equal(next.dogs.pattern, 'l');
  assert.equal(next.dogs.linked, true);
  assert.equal(next.dogs.custom, false);
  assert.equal(next.inserts.layout.spacingX, result.spacingX);
  assert.equal(next.inserts.layout.spacingY, result.spacingY);
  assert.equal(next.dogs.spacingX, result.spacingX);
  assert.equal(next.dogs.spacingY, result.spacingY);
  assert.equal(result.spacingX, 75);
  assert.equal(result.spacingY, 100);
  const firstDog = geometry.holes.find(h => h.kind === 'dog')!;
  assert.equal(firstDog.x, next.dogs.offsetX);
  assert.equal(firstDog.y, next.dogs.offsetX);
  assert.equal(firstDog.x, 50, 'the L retains its chosen bottom-left position');
  assert.equal(firstDog.y, 50, 'the L retains its chosen bottom-left position even with a top-right general origin');
  assert.ok(firstDog.x - firstDog.radius >= next.safety.minimumEdgeWeb);
  assert.ok(firstDog.y - firstDog.radius >= next.safety.minimumEdgeWeb);
  const insert = geometry.holes.find(h => h.kind === 'insert')!;
  assert.ok(Math.min(insert.x, insert.y, next.board.width - insert.x, next.board.height - insert.y) - insert.headRadius >= next.safety.minimumEdgeWeb);
});

test('Automatic Spacing aligns insert and dog grid pitches and retains excluded holes', () => {
  const c = config();
  c.board.width = 400; c.board.height = 400;
  c.inserts.enabled = true;
  c.inserts.layout = { ...c.inserts.layout, nx: 2, ny: 3, advanced: true, offsetX: 40, offsetY: 40, spacingX: 80, spacingY: 80 };
  c.dogs.enabled = true;
  c.dogs.pattern = 'grid';
  c.dogs.layout = { ...c.dogs.layout, nx: 3, ny: 2, advanced: true, offsetX: 40, offsetY: 40, spacingX: 80, spacingY: 80 };
  c.exclusions = [generateGeometry(c).holes.find(h => h.kind === 'insert')!.id];
  assert.ok(hasInsertDogOverlap(generateGeometry(c).holes));

  const result = autoSpaceInsertDogHoles(c);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const geometry = generateGeometry(result.config);
  assert.deepEqual(geometry.issues, []);
  assert.equal(result.config.exclusions.length, 1);
  assert.ok(geometry.holes.find(h => h.id === result.config.exclusions[0])?.excluded);
  assert.equal(result.config.dogs.layout.spacingX, result.spacingX);
  assert.equal(result.config.dogs.layout.spacingY, result.spacingY);
  assert.equal(result.config.inserts.layout.spacingX, result.spacingX);
  assert.equal(result.config.inserts.layout.spacingY, result.spacingY);
  assert.equal(result.config.inserts.layout.offsetX, (c.board.width - (c.inserts.layout.nx - 1) * result.spacingX) / 2);
  assert.equal(result.config.inserts.layout.offsetY, (c.board.height - (c.inserts.layout.ny - 1) * result.spacingY) / 2);
});

test('Automatic Spacing centres per-strip patterns while preserving safe webs and the screenshot-style layout', () => {
  const c = config();
  c.board.width = 900; c.board.height = 600;
  c.safety.minimumEdgeWeb = 15;
  c.tracks.enabled = true; c.tracks.count = 5; c.tracks.width = 20; c.tracks.direction = 'vertical'; c.tracks.construction = 'precut';
  c.inserts.enabled = true; c.inserts.diameter = 8; c.inserts.recess = true; c.inserts.recessDiameter = 16;
  c.inserts.layout = { ...c.inserts.layout, scope: 'strip', nx: 2, ny: 6, advanced: true, offsetX: 35, offsetY: 63, spacingX: 97, spacingY: 90 };
  c.dogs.enabled = true; c.dogs.pattern = 'l'; c.dogs.diameter = 20; c.dogs.nx = 1; c.dogs.ny = 1;
  c.dogs.linked = false; c.dogs.offsetX = 35; c.dogs.offsetY = 63;
  c.dogs.spacingX = 96; c.dogs.spacingY = 96;
  assert.ok(hasInsertDogOverlap(generateGeometry(c).holes));

  const result = autoSpaceInsertDogHoles(c);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const geometry = generateGeometry(result.config);
  assert.deepEqual(geometry.issues, []);
  assert.equal(result.config.inserts.layout.scope, 'strip');
  assert.equal(result.config.inserts.layout.nx, 2);
  assert.equal(result.config.inserts.layout.ny, 6);
  assert.notEqual(result.spacingX, result.spacingY, 'X and Y are balanced independently');
  assert.equal(result.config.dogs.offsetX, 35);
  assert.equal(result.config.dogs.offsetY, 63);

  for (const strip of geometry.strips) {
    const holes = geometry.holes.filter(h => h.kind === 'insert' && h.x >= strip.x && h.x <= strip.x + strip.width);
    assert.equal(holes.length, 12);
    const xs = holes.map(h => h.x - strip.x).sort((a, b) => a - b);
    assert.ok(Math.abs(xs[0]! - (strip.width - xs.at(-1)!)) < 1e-6, 'each strip has balanced left and right margins');
    assert.ok(Math.min(xs[0]!, strip.width - xs.at(-1)!) - result.config.inserts.recessDiameter / 2 >= result.config.safety.minimumEdgeWeb - 1e-7);
  }
  const insertYs = geometry.holes.filter(h => h.kind === 'insert').map(h => h.y).sort((a, b) => a - b);
  assert.ok(Math.abs(insertYs[0]! - (c.board.height - insertYs.at(-1)!)) < 1e-6, 'rows are centred on the board height');
});

test('Automatic Spacing uses the full insert head-recess radius and leaves impossible layouts unchanged', () => {
  const c = config();
  c.board.width = 300; c.board.height = 300;
  c.inserts.enabled = true; c.inserts.diameter = 8; c.inserts.recess = true; c.inserts.recessDiameter = 34;
  c.inserts.layout = { ...c.inserts.layout, nx: 2, ny: 2, advanced: true, offsetX: 40, offsetY: 40, spacingX: 60, spacingY: 60 };
  c.dogs.enabled = true; c.dogs.diameter = 10; c.dogs.nx = 2; c.dogs.ny = 2; c.dogs.linked = true; c.dogs.offsetX = 40;
  assert.ok(hasInsertDogOverlap(generateGeometry(c).holes));
  const result = autoSpaceInsertDogHoles(c);
  assert.equal(result.ok, true);
  if (result.ok) {
    const holes = generateGeometry(result.config).holes;
    assert.ok(result.spacingX >= 34.1);
    assert.ok(holes.filter(h => h.kind === 'insert').every(h =>
      Math.min(h.x, h.y, result.config.board.width - h.x, result.config.board.height - h.y) - h.headRadius >= result.config.safety.minimumEdgeWeb - 1e-7));
  }

  const impossible = config();
  impossible.board.width = 20; impossible.board.height = 20;
  impossible.inserts.enabled = true; impossible.inserts.diameter = 20;
  impossible.inserts.layout = { ...impossible.inserts.layout, nx: 1, ny: 1, advanced: true, offsetX: 10, offsetY: 10 };
  impossible.dogs.enabled = true; impossible.dogs.diameter = 20; impossible.dogs.nx = 1; impossible.dogs.ny = 1;
  impossible.dogs.offsetX = 10; impossible.dogs.offsetY = 10;
  const untouched = structuredClone(impossible);
  const failed = autoSpaceInsertDogHoles(impossible);
  assert.equal(failed.ok, false);
  assert.deepEqual(impossible, untouched, 'failure must not mutate the supplied configuration');
});

test('version 1 projects without an edge-web setting receive the safe 10 mm default', () => {
  const project = JSON.parse(serializeProject(config(), 0));
  delete project.config.safety;
  const parsed = parseProject(JSON.stringify(project));
  assert.equal(parsed.config.safety.minimumEdgeWeb, 10);
});

test('explicit exclusions remove paired bore/recess only, are reversible, and never follow moved holes', () => {
  const c = config(); c.tracks.enabled = true; c.tracks.count = 1; c.tracks.width = 20;
  c.inserts.enabled = true; c.inserts.recess = true; c.inserts.layout.nx = 1; c.inserts.layout.ny = 1;
  let g = generateGeometry(c); assert.equal(g.issues[0]!.kind, 'track');
  const h = g.holes[0]!; c.exclusions = [h.id];
  g = generateGeometry(c); noErrors(c); assert.equal(g.activeExclusions.length, 1);
  const svg = createSpoilboardSvg(c); assert.doesNotMatch(svg, /<circle/);
  c.inserts.layout.advanced = true; c.inserts.layout.offsetX = 80; c.inserts.layout.offsetY = 80;
  g = generateGeometry(c); assert.equal(g.activeExclusions.length, 0); assert.deepEqual(g.staleExclusions, [h.id]); assert.equal(g.holes[0]!.excluded, false);
  c.inserts.layout.advanced = false; assert.equal(generateGeometry(c).holes[0]!.excluded, true);
  c.exclusions = []; assert.equal(generateGeometry(c).issues[0]!.kind, 'track');
});

test('all operation SVGs share physical extent, origin registration and explicit groups in both units', () => {
  for (const origin of origins) for (const unit of ['mm', 'in'] as const) {
    const c = config(); c.board.origin = origin; c.unit = unit; c.board.surfacing = true;
    c.tracks = { ...c.tracks, enabled: true, count: 2, construction: 'machined' };
    c.inserts.enabled = true; c.inserts.recess = true; c.inserts.layout.scope = 'strip';
    c.inserts.layout.nx = 1; c.inserts.layout.ny = 2;
    c.dogs.enabled = true; c.dogs.pattern = 'grid'; c.dogs.layout = { ...c.dogs.layout, scope: 'strip', nx: 1, ny: 1 };
    c.grid.enabled = true; c.grid.scope = 'strip';
    noErrors(c);
    const grouped = createSpoilboardSvg(c);
    const header = (s: string) => s.match(/<svg [^>]+>/)![0];
    const groups = [...grouped.matchAll(/<g id="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(groups, [...OPERATIONS]);
    assert.match(header(grouped), /xmlns:inkscape="http:\/\/www\.inkscape\.org\/namespaces\/inkscape"/);
    const layers = [...grouped.matchAll(/<g id="([^"]+)" inkscape:groupmode="layer" inkscape:label="([^"]+)"/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(layers, [
      ['surfacing', 'Surfacing Boundary'], ['track-slots', 'Machined T-track Slots'],
      ['insert-bores', 'Threaded Insert Bores'], ['insert-head-recesses', 'Threaded Insert Head Recesses'],
      ['dog-holes', 'Dog Holes'], ['engraving-grid', 'Grid Engraving'],
    ]);
    for (const op of OPERATIONS) {
      const single = createSpoilboardSvg(c, op);
      assert.equal(header(single), header(grouped));
      assert.match(single, /inkscape:groupmode="layer"/);
      const body = (s: string) => s.match(new RegExp(`<g id="${op}"[^>]*>([\\s\\S]*?)</g>`))![1];
      assert.equal(body(single), body(grouped));
    }
    assert.doesNotMatch(grouped, /<(text|image|mesh|path)\b|id="board"/);
    assert.match(grouped, /No G-code, cutter compensation or machining depths/);
    assert.equal((grouped.match(/<circle /g) ?? []).length, 5);
  }
});

test('combined DXF exports operation layers, correct units, origin coordinates and geometry', () => {
  for (const origin of origins) for (const unit of ['mm', 'in'] as const) {
    const c = config();
    c.board.origin = origin;
    c.unit = unit;
    c.board.surfacing = true;
    c.tracks = { ...c.tracks, enabled: true, count: 2, construction: 'machined' };
    c.inserts.enabled = true;
    c.inserts.recess = true;
    c.inserts.layout.scope = 'strip';
    c.inserts.layout.nx = 1;
    c.inserts.layout.ny = 2;
    c.dogs.enabled = true;
    c.dogs.pattern = 'grid';
    c.dogs.layout = { ...c.dogs.layout, scope: 'strip', nx: 1, ny: 1 };
    c.grid.enabled = true;
    c.grid.scope = 'strip';
    noErrors(c);

    const dxf = createSpoilboardDxf(c);
    assert.match(dxf, /0\nSECTION\n2\nHEADER/);
    assert.match(dxf, new RegExp(`9\\n\\$INSUNITS\\n70\\n${unit === 'in' ? 1 : 4}`));
    assert.match(dxf, /9\n\$ACADVER\n1\nAC1015/);
    for (const operation of OPERATIONS) {
      const name = DXF_LAYER_NAMES[operation];
      assert.match(dxf, new RegExp(`0\\nLAYER\\n2\\n${name}\\n70\\n0\\n62\\n\\d+\\n6\\nCONTINUOUS`));
      assert.match(dxf, new RegExp(`0\\n(?:CIRCLE|POLYLINE|LINE)\\n8\\n${name}\\n`));
    }
    assert.match(dxf, /0\nEOF\n?$/);
    assert.doesNotMatch(dxf, /excluded-hole/);

    const g = generateGeometry(c);
    const hole = g.holes.find(h => h.kind === 'insert')!;
    const toDxfUnits = (mm: number) => Number((mm * (unit === 'in' ? 1 / 25.4 : 1)).toFixed(9));
    const x = toDxfUnits(hole.x - g.origin.x);
    const y = toDxfUnits(hole.y - g.origin.y);
    assert.ok(dxf.includes(`0\nCIRCLE\n8\nINSERT_BORES\n10\n${x}\n20\n${y}\n30\n0\n40\n${toDxfUnits(hole.radius)}`));
  }
});

test('project round trip retains all settings, stage, excluded holes and units', () => {
  const c = config(); c.unit = 'in'; c.dogs.custom = true; c.dogs.spacesX = [30, 40, 50, 60]; c.exclusions = ['dog:50:50:10:0'];
  const text = serializeProject(c, 5); const p = parseProject(text);
  assert.deepEqual(p.config, c); assert.equal(p.stage, 5); assert.equal(p.version, 1);
  for (const bad of ['no json', '{}', text.replace('"version": 1', '"version": 2'), text.replace('"width": 600', '"width": "600"'), text.replace('"stage": 5', '"stage": 6'), text.replace('"count": 3', '"count": 3000')]) {
    assert.throws(() => parseProject(bad)); assert.deepEqual(c, p.config);
  }
  const legacy = JSON.parse(serializeProject(DEFAULT_CONFIG, 4)) as { config: { grid: Record<string, unknown> } };
  delete legacy.config.grid.borderEnabled; delete legacy.config.grid.borderInset;
  const restored = parseProject(JSON.stringify(legacy));
  assert.equal(restored.config.grid.borderEnabled, false);
  assert.equal(restored.config.grid.borderInset, 20);
});

test('editable project upload fixtures validate and malformed/unsupported fixtures are rejected', () => {
  const fixture = (name: string) => readFileSync(new URL(`./fixtures/spoilboard-${name}.json`, import.meta.url), 'utf8');
  const p = parseProject(fixture('valid')); noErrors(p.config);
  assert.equal(p.stage, 5); assert.equal(generateGeometry(p.config).holes.length, 9);
  const svg = createSpoilboardSvg(p.config);
  assert.match(svg, /width="410mm" height="410mm"/);
  assert.equal((svg.match(/<circle /g) ?? []).length, 13);
  for (const name of ['malformed', 'unsupported']) assert.throws(() => parseProject(fixture(name)));
});

test('bad inputs, overlapping holes and resource limits block export without silently moving holes', () => {
  const c = config(); c.inserts.enabled = true; c.inserts.layout.advanced = true; c.inserts.layout.spacingX = 1;
  let g = generateGeometry(c); assert.ok(g.issues.some(i => i.kind === 'overlap'));
  near(g.holes[1]!.x - g.holes[0]!.x, 1);
  assert.throws(() => createSpoilboardSvg(c));
  c.inserts.layout.spacingX = 0; assert.equal(generateGeometry(c).structurallyValid, false);
  c.inserts.layout.spacingX = NaN; assert.equal(generateGeometry(c).structurallyValid, false);
  const big = config(); big.inserts.enabled = true; big.tracks.enabled = true;
  big.inserts.layout.scope = 'strip'; big.inserts.layout.nx = 30; big.inserts.layout.ny = 30;
  g = generateGeometry(big); assert.ok(g.issues.some(i => i.message.includes('1200'))); assert.equal(g.holes.length, 0);
});

test('turning optional features off preserves config and leaves no cutting geometry behind', () => {
  const c = config(); c.inserts.enabled = true; c.dogs.enabled = true; c.grid.enabled = true;
  c.tracks.enabled = true; const original = structuredClone(c);
  c.inserts.enabled = false; c.dogs.enabled = false; c.grid.enabled = false; c.tracks.enabled = false;
  const g = generateGeometry(c); assert.equal(g.holes.length, 0); assert.equal(g.lines.length, 0); assert.equal(g.tracks.length, 0);
  c.inserts.enabled = true; c.dogs.enabled = true; c.grid.enabled = true; c.tracks.enabled = true;
  assert.deepEqual(c, original);
});
