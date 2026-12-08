import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultEffect, type Node, type VectorObject } from '../src/lib/model.ts';
import { findRepeatOverlap, findRotationalSymmetrySweep, fitFullCircleAngle } from '../src/lib/repeat-overlap.ts';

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
  const overlap = findRepeatOverlap(line);
  assert.deepEqual(overlap, { firstCopy: 0, duplicateCopy: 1, safeCopies: 0 });
  line.effect!.copies = overlap!.safeCopies;
  assert.equal(findRepeatOverlap(line), null);
});

test('closed paths detect rotational symmetry with shifted start anchors', () => {
  const square = shape([
    node(0, 0), node(10, 0), node(10, 10), node(0, 10),
  ], true);
  square.effect!.angle = 90;
  square.effect!.copies = 1;
  assert.deepEqual(findRepeatOverlap(square), { firstCopy: 0, duplicateCopy: 1, safeCopies: 0 });
});

test('the automatic fix keeps the greatest count before a later rotational duplicate', () => {
  const asymmetrical = shape([
    node(0, 0), node(6, 0), node(6, 2), node(2, 2), node(2, 5), node(0, 5),
  ], true);
  asymmetrical.effect!.angle = 30;
  asymmetrical.effect!.copies = 12;
  const overlap = findRepeatOverlap(asymmetrical);
  assert.deepEqual(overlap, { firstCopy: 0, duplicateCopy: 12, safeCopies: 11 });
  asymmetrical.effect!.copies = overlap!.safeCopies;
  assert.equal(findRepeatOverlap(asymmetrical), null);
});

test('open paths detect duplicates when a reflection reverses their direction', () => {
  const line = shape([node(-5, 0), node(5, 0)]);
  line.effect!.reflectX = true;
  assert.deepEqual(findRepeatOverlap(line), { firstCopy: 0, duplicateCopy: 1, safeCopies: 0 });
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

test('symmetry-aware fit full circle uses 180° for centred ellipses/rectangles and avoids duplicates', () => {
  const rect = shape([node(0, 0), node(10, 0), node(10, 4), node(0, 4)], true);
  rect.effect!.copies = 11;
  assert.equal(findRotationalSymmetrySweep(rect), 180);
  const angle = fitFullCircleAngle(rect);
  assert.equal(angle, 15);
  rect.effect!.angle = angle;
  assert.equal(findRepeatOverlap(rect), null);
});

test('symmetry-aware fit full circle uses 90° for a centred square and 360° when off-centre or asymmetrical', () => {
  const square = shape([node(0, 0), node(10, 0), node(10, 10), node(0, 10)], true);
  square.effect!.copies = 5;
  assert.equal(findRotationalSymmetrySweep(square), 90);
  assert.equal(fitFullCircleAngle(square), 15);

  // Move pivot off-centre -> symmetry drops to 360°
  square.effect!.customPivot = { x: 25, y: 25 };
  assert.equal(findRotationalSymmetrySweep(square), 360);
  assert.equal(fitFullCircleAngle(square), 60);

  // Asymmetrical shape centred on its pivot -> 360°
  const asymmetrical = shape([
    node(0, 0), node(6, 0), node(6, 2), node(2, 2), node(2, 5), node(0, 5),
  ], true);
  asymmetrical.effect!.copies = 11;
  assert.equal(findRotationalSymmetrySweep(asymmetrical), 360);
  assert.equal(fitFullCircleAngle(asymmetrical), 30);
});
