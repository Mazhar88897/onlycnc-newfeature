import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editNode, makeNodeEditable } from '../src/lib/editor.ts';
import { defaultEffect, type Primitive } from '../src/lib/model.ts';
import { primitiveObject } from '../src/lib/geometry.ts';

const star = () => primitiveObject({
  kind: 'star', x: 2, y: 3, width: 12, height: 10, sides: 5, inner: 0.45, radius: 0,
} satisfies Primitive);

test('node editing keeps a live shape unchanged until an actual point edit', () => {
  const source = star();
  source.effect = { ...defaultEffect(), copies: 4, angle: 28 };
  const unchanged = makeNodeEditable(source);
  assert.notEqual(unchanged, source);
  assert.equal(unchanged.primitive, undefined);
  assert.deepEqual(unchanged.nodes, source.nodes);
  assert.deepEqual(unchanged.effect, source.effect);
  assert.ok(source.primitive, 'the original remains parametric for undo');
});

test('dragging an anchor converts to a path while retaining the repeat effect', () => {
  const source = star();
  source.effect = { ...defaultEffect(), copies: 2 };
  const result = editNode(source, 0, 'p', { x: 0, y: 1 });
  assert.equal(result.primitive, undefined);
  assert.deepEqual(result.nodes[0]!.point, { x: 0, y: 1 });
  assert.deepEqual(result.effect, source.effect);
  assert.ok(source.primitive);
});

test('handle edits mirror only when Shift is held', () => {
  const source = star();
  const plain = editNode(source, 0, 'o', { x: 4, y: 5 });
  assert.deepEqual(plain.nodes[0]!.handleOut, { x: 4 - source.nodes[0]!.point.x, y: 5 - source.nodes[0]!.point.y });
  assert.deepEqual(plain.nodes[0]!.handleIn, source.nodes[0]!.handleIn);
  const mirrored = editNode(source, 0, 'o', { x: 4, y: 5 }, true);
  assert.deepEqual(mirrored.nodes[0]!.handleIn, {
    x: source.nodes[0]!.point.x - 4, y: source.nodes[0]!.point.y - 5,
  });
});

