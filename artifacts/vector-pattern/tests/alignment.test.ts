import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignObjects, type Alignment } from '../src/lib/alignment.ts';
import { bounds, evaluate, primitiveObject, svgDocument } from '../src/lib/geometry.ts';
import { findObj } from '../src/lib/editor.ts';
import { commit, defaultEffect, emptyDocument, redo, undo, type History, type VectorObject } from '../src/lib/model.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
const rect = (x: number, y: number, width: number, height: number) =>
  primitiveObject({ kind: 'rectangle', x, y, width, height, radius: 0, sides: 4, inner: 0.5 });
const area = { width: 100, height: 80 };
const box = (objects: VectorObject[]) => bounds(evaluate(objects));

test('a single object centres in the work area without resizing or baking it', () => {
  const a = rect(2, 7, 10, 4);
  const [moved] = alignObjects([a], [a.id], 'center', 'work-area', { width: 40, height: 30 });
  assert.equal(moved!.id, a.id);
  assert.ok(moved!.primitive);
  const b = box([moved!]);
  near(b.x, 15); near(b.y, 13); near(b.width, 10); near(b.height, 4);
  near(a.primitive!.x, 2); near(a.primitive!.y, 7);
});

test('multiple objects centre as one collective group, retaining offsets and hierarchy', () => {
  const a = rect(2, 3, 6, 4), b = rect(20, 13, 10, 8), untouched = rect(50, 50, 3, 3);
  const original = structuredClone([a, b, untouched]);
  const result = alignObjects([a, b, untouched], [a.id, b.id], 'center', 'work-area', area);
  const combined = box(result.slice(0, 2));
  near(combined.x + combined.width / 2, 50);
  near(combined.y + combined.height / 2, 40);
  near(result[0]!.primitive!.x - a.primitive!.x, result[1]!.primitive!.x - b.primitive!.x);
  near(result[0]!.primitive!.y - a.primitive!.y, result[1]!.primitive!.y - b.primitive!.y);
  assert.equal(result[0]!.children, undefined);
  assert.equal(result[1]!.children, undefined);
  assert.equal(result[2], untouched);
  assert.deepEqual([a, b, untouched], original);
});

test('all six object-to-object alignments use the original selection bounds', () => {
  const a = rect(2, 3, 6, 4), b = rect(20, 13, 10, 8);
  const reference = box([a, b]);
  const values: Alignment[] = ['left', 'h-center', 'right', 'top', 'v-center', 'bottom'];
  for (const mode of values) {
    const aligned = alignObjects([a, b], [a.id, b.id], mode, 'selection', area);
    for (const [index, object] of aligned.entries()) {
      const moved = box([object]), before = box([[a, b][index]!]);
      near(moved.width, before.width); near(moved.height, before.height);
      if (mode === 'left') near(moved.x, reference.x);
      if (mode === 'right') near(moved.x + moved.width, reference.x + reference.width);
      if (mode === 'h-center') near(moved.x + moved.width / 2, reference.x + reference.width / 2);
      if (mode === 'top') near(moved.y, reference.y);
      if (mode === 'bottom') near(moved.y + moved.height, reference.y + reference.height);
      if (mode === 'v-center') near(moved.y + moved.height / 2, reference.y + reference.height / 2);
      if (['left', 'right', 'h-center'].includes(mode)) near(moved.y, before.y);
      else near(moved.x, before.x);
    }
  }
});

test('work-area edge and axis alignment also moves multiple selections rigidly', () => {
  const a = rect(2, 3, 6, 4), b = rect(20, 13, 10, 8);
  for (const mode of ['left', 'h-center', 'right', 'top', 'v-center', 'bottom'] as const) {
    const aligned = alignObjects([a, b], [a.id, b.id], mode, 'work-area', area);
    const combined = box(aligned);
    near(aligned[1]!.primitive!.x - aligned[0]!.primitive!.x, 18);
    near(aligned[1]!.primitive!.y - aligned[0]!.primitive!.y, 10);
    if (mode === 'left') near(combined.x, 0);
    if (mode === 'right') near(combined.x + combined.width, 100);
    if (mode === 'h-center') near(combined.x + combined.width / 2, 50);
    if (mode === 'top') near(combined.y, 0);
    if (mode === 'bottom') near(combined.y + combined.height, 80);
    if (mode === 'v-center') near(combined.y + combined.height / 2, 40);
  }
});

test('selected parent and descendant move only once and preserve hidden group children', () => {
  const child = rect(2, 3, 6, 4), hidden = { ...rect(70, 60, 4, 4), visible: false };
  const group: VectorObject = { id: 'group', name: 'Group', visible: true, nodes: [], closed: false, children: [child, hidden] };
  const [result] = alignObjects([group], [group.id, child.id, group.id], 'center', 'work-area', area);
  near(findObj([result!], child.id)!.primitive!.x, 47);
  near(findObj([result!], hidden.id)!.primitive!.x, 115);
  assert.equal(result!.children![1]!.visible, false);
  assert.equal(result!.children!.length, 2);
});

test('live repeats with fixed custom pivots align without distorting any copies or curves', () => {
  const ellipse = primitiveObject({ kind: 'ellipse', x: 8, y: 2, width: 5, height: 9, radius: 0, sides: 4, inner: 0.5 });
  ellipse.effect = { ...defaultEffect(), copies: 4, angle: 36, scaleX: 90, scaleY: 85, customPivot: { x: 20, y: 20 } };
  const group: VectorObject = { id: 'group', name: 'Group', visible: true, nodes: [], closed: false, children: [ellipse],
    effect: { ...defaultEffect(), copies: 2, angle: 90, customPivot: { x: 25, y: 25 } } };
  const before = evaluate([group]), previous = box([group]);
  const [aligned] = alignObjects([group], [group.id], 'center', 'work-area', area);
  const after = evaluate([aligned!]), moved = box([aligned!]);
  const dx = 50 - previous.x - previous.width / 2, dy = 40 - previous.y - previous.height / 2;
  near(moved.x + moved.width / 2, 50); near(moved.y + moved.height / 2, 40);
  assert.equal(after.length, before.length);
  after.forEach((object, i) => object.nodes.forEach((n, j) => {
    const old = before[i]!.nodes[j]!;
    near(n.point.x - old.point.x, dx); near(n.point.y - old.point.y, dy);
    near(n.handleIn.x, old.handleIn.x); near(n.handleOut.y, old.handleOut.y);
  }));
  near(aligned!.effect!.customPivot!.x, 25 + dx);
  near(aligned!.children![0]!.effect!.customPivot!.y, 20 + dy);
  assert.ok(aligned!.children![0]!.primitive);
});

test('alignment is one undoable edit and SVG export retains the aligned physical size', () => {
  const a = rect(2, 3, 6, 4), b = rect(20, 13, 10, 8);
  const initial = { ...emptyDocument(), ...area, objects: [a, b] };
  const next = { ...initial, objects: alignObjects(initial.objects, [a.id, b.id], 'center', 'work-area', area) };
  const history: History = { past: [], present: initial, future: [] };
  const changed = commit(history, next);
  assert.equal(changed.past.length, 1);
  assert.deepEqual(undo(changed).present, initial);
  assert.deepEqual(redo(undo(changed)).present, next);
  for (const unit of ['mm', 'in', 'px'] as const) {
    const svg = svgDocument({ ...next, unit });
    assert.match(svg, /viewBox=/);
    assert.deepEqual(alignObjects(initial.objects, [a.id, b.id], 'center', 'work-area', { ...area }), next.objects);
  }
});

test('invalid alignment operations fail without changing the source document', () => {
  const a = rect(2, 3, 6, 4), before = structuredClone(a);
  assert.throws(() => alignObjects([a], [a.id], 'left', 'selection', area), /at least two/);
  assert.throws(() => alignObjects([{ ...a, visible: false }], [a.id], 'center', 'work-area', area), /Show the selected/);
  assert.throws(() => alignObjects([a], [a.id], 'center', 'work-area', { width: Infinity, height: 40 }), /valid work area/);
  assert.throws(() => alignObjects([a], [a.id], 'center', 'work-area', { width: 1e9, height: 40 }), /coordinate limit/);
  const group: VectorObject = { id: 'group', name: 'Repeated group', visible: true, nodes: [], closed: false, children: [a], effect: defaultEffect() };
  assert.throws(() => alignObjects([group], [a.id], 'center', 'work-area', area), /parent repeat group/);
  assert.deepEqual(a, before);
});
