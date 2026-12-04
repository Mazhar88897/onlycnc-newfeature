import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centerOfObject, evaluate, primitiveObject } from '../src/lib/geometry.ts';
import { defaultEffect, type Primitive } from '../src/lib/model.ts';

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
const closeRounded = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${actual} != ${expected}`);

const shape = (kind: Primitive['kind'], sides = 5, radius = 0) =>
  primitiveObject({ kind, x: 10, y: 20, width: 40, height: 30, sides, inner: 0.45, radius });

test('odd-sided polygons and stars use their actual area centre, not their bounds midpoint', () => {
  for (const object of [shape('star', 5), shape('triangle'), shape('polygon', 7)]) {
    const centre = centerOfObject(object);
    close(centre.x, 30);
    close(centre.y, 35);
  }
  const star = shape('star', 5);
  const top = Math.min(...star.nodes.map((n) => n.point.y));
  const bottom = Math.max(...star.nodes.map((n) => n.point.y));
  assert.ok(Math.abs((top + bottom) / 2 - 35) > 0.5, 'the star silhouette bounds should not define its centre');
});

test('the centre stays correct for rounded stars and regular hexagons', () => {
  for (const object of [shape('star', 5, 1), shape('polygon', 6, 1)]) {
    const centre = centerOfObject(object);
    closeRounded(centre.x, 30);
    closeRounded(centre.y, 35);
  }
});

test('the default centre repeat scales odd-sided shapes around their actual centre', () => {
  const object = shape('star', 5);
  object.effect = { ...defaultEffect(), copies: 1, angle: 0, scaleX: 200, scaleY: 200 };
  const [source, copy] = evaluate([object]);
  const centre = centerOfObject(object);
  source!.nodes.forEach((node, i) => {
    const actual = copy!.nodes[i]!.point;
    close(actual.x, centre.x + (node.point.x - centre.x) * 2);
    close(actual.y, centre.y + (node.point.y - centre.y) * 2);
  });
});
