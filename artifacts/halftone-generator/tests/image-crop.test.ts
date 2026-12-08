import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCropRect,
  fitAspectCrop,
  fullImageCrop,
  isFullImageCrop,
  resizeCropRect,
} from '../src/lib/image-crop.ts';

test('identifies full-image crops accurately', () => {
  const full = fullImageCrop(1200, 800);
  assert.deepEqual(full, { x: 0, y: 0, width: 1200, height: 800 });
  assert.equal(isFullImageCrop(full, 1200, 800), true);
  assert.equal(isFullImageCrop(null, 1200, 800), true);
  assert.equal(isFullImageCrop({ x: 10, y: 0, width: 1190, height: 800 }, 1200, 800), false);
});

test('clamps out-of-bounds and undersized crop rectangles', () => {
  assert.deepEqual(clampCropRect({ x: -20, y: 900, width: 10, height: 10 }, 1000, 800, 24), {
    x: 0,
    y: 776,
    width: 24,
    height: 24,
  });
});

test('fits a centered aspect-locked crop inside landscape and portrait bounds', () => {
  const square = fitAspectCrop(1200, 800, 1);
  assert.deepEqual(square, { x: 200, y: 0, width: 800, height: 800 });

  const wide = fitAspectCrop(800, 1200, 16 / 9);
  assert.equal(wide.width, 800);
  assert.equal(wide.height, 450);
  assert.equal(wide.y, 375);
});

test('moves crop without leaving image boundaries', () => {
  const start = { x: 100, y: 100, width: 300, height: 200 };
  assert.deepEqual(resizeCropRect(start, 'move', 800, 700, 600, 500, null), {
    x: 300,
    y: 300,
    width: 300,
    height: 200,
  });
  assert.deepEqual(resizeCropRect(start, 'move', -500, -500, 600, 500, null), {
    x: 0,
    y: 0,
    width: 300,
    height: 200,
  });
});

test('resizes freely from corners and edges while honoring minimum size', () => {
  const start = { x: 100, y: 100, width: 300, height: 200 };
  assert.deepEqual(resizeCropRect(start, 'se', 50, -40, 1000, 800, null), {
    x: 100,
    y: 100,
    width: 350,
    height: 160,
  });
  const collapsed = resizeCropRect(start, 'nw', 500, 500, 1000, 800, null, 24);
  assert.equal(collapsed.width, 24);
  assert.equal(collapsed.height, 24);
  assert.equal(collapsed.x + collapsed.width, 400);
  assert.equal(collapsed.y + collapsed.height, 300);
});

test('preserves aspect ratio on corner and edge drags without exceeding bounds', () => {
  const start = { x: 100, y: 100, width: 400, height: 200 }; // 2:1
  const resized = resizeCropRect(start, 'se', 100, 0, 1000, 800, 2);
  assert.equal(resized.x, 100);
  assert.equal(resized.y, 100);
  assert.equal(resized.width, 500);
  assert.equal(resized.height, 250);

  const clamped = resizeCropRect(start, 'se', 2000, 2000, 1000, 400, 2);
  assert.ok(clamped.x + clamped.width <= 1000);
  assert.ok(clamped.y + clamped.height <= 400);
  assert.ok(Math.abs(clamped.width / clamped.height - 2) < 0.05);
});
