import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultEffect, type Node, type VectorObject } from '../src/lib/model.ts';
import { findRepeatOverlap } from '../src/lib/repeat-overlap.ts';

const node = (x: number, y: number): Node => ({
  point: { x, y },
  handleIn: { x: 0, y: 0 },
  handleOut: { x: 0, y: 0 },
});

function shape(nodes: Node[], closed = false): VectorObject {
  return {
    id: 'repeat-source',
    name: 'Source',
    visible: true,
    nodes,
    closed,
    effect: { ...defaultEffect(), copies: 1, angle: 0 },
  };
}

test('identity repeat warns when the source and first copy are coincident', () => {
  const line = shape([node(0, 0), node(10, 0)]);
  assert.deepEqual(findRepeatOverlap(line), { firstCopy: 0, duplicateCopy: 1 });
});

test('closed paths detect rotational symmetry with shifted start anchors', () => {
  const square = shape([
    node(0, 0), node(10, 0), node(10, 10), node(0, 10),
  ], true);
  square.effect!.angle = 90;
  square.effect!.copies = 1;
  assert.deepEqual(findRepeatOverlap(square), { firstCopy: 0, duplicateCopy: 1 });
});

test('open paths detect duplicates when a reflection reverses their direction', () => {
  const line = shape([node(-5, 0), node(5, 0)]);
  line.effect!.reflectX = true;
  assert.deepEqual(findRepeatOverlap(line), { firstCopy: 0, duplicateCopy: 1 });
});

test('crossing or nearby copies do not warn unless the whole vector is coincident', () => {
  const rectangle = shape([node(0, 0), node(10, 0), node(10, 4), node(0, 4)], true);
  rectangle.effect!.angle = 90;
  assert.equal(findRepeatOverlap(rectangle), null);

  const overlappingLines = shape([node(0, 0), node(10, 0)]);
  overlappingLines.effect!.moveX = 5;
  assert.equal(findRepeatOverlap(overlappingLines), null);
});

test('hidden repeats and zero copies do not produce overlap warnings', () => {
  const line = shape([node(0, 0), node(10, 0)]);
  line.effect!.copies = 0;
  assert.equal(findRepeatOverlap(line), null);
  line.effect!.copies = 1;
  line.effect!.visible = false;
  assert.equal(findRepeatOverlap(line), null);
});
