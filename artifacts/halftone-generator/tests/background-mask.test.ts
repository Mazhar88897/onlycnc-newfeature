import assert from 'node:assert/strict';
import test from 'node:test';
import { cloneMask, maskedAlpha, paintMask, validateMask, type BackgroundMask } from '../src/lib/background-mask.ts';
import { DEFAULT_SETTINGS, generatePattern, processImage } from '../src/lib/halftone.ts';

const emptyMask = (width = 30, height = 20): BackgroundMask => ({
  width, height, data: new Uint8ClampedArray(width * height),
});

test('remove and restore strokes continuously paint only the selected region', () => {
  const mask = emptyMask();
  paintMask(mask, 3, 10, 26, 10, 2, true);
  for (let x = 3; x <= 26; x++) assert.equal(mask.data[10 * 30 + x], 255);
  assert.equal(mask.data[0], 0);
  paintMask(mask, 10, 10, 15, 10, 2, false);
  assert.equal(mask.data[10 * 30 + 12], 0);
  assert.equal(mask.data[10 * 30 + 4], 255);
});

test('brush strokes clip at all image edges and reject invalid coordinates safely', () => {
  const mask = emptyMask(5, 5);
  paintMask(mask, -2, -2, 0, 0, 3, true);
  assert.equal(mask.data[0], 255);
  assert.equal(mask.data[24], 0);
  const before = mask.data.slice();
  paintMask(mask, NaN, 0, 4, 4, 2, true);
  paintMask(mask, 0, 0, 4, 4, -1, true);
  assert.deepEqual(mask.data, before);
  assert.equal(mask.data.length, 25);
});

test('mask snapshots are independent for undo, reset and reopening', () => {
  const original = emptyMask();
  const applied = cloneMask(original);
  paintMask(applied, 3, 3, 5, 5, 3, true);
  assert.equal(original.data.every(value => value === 0), true);
  const undo = cloneMask(applied);
  paintMask(applied, 3, 3, 5, 5, 3, false);
  assert.equal(undo.data[3 * 30 + 3], 255);
});

test('alpha compositing removes, softens or restores without inventing original pixels', () => {
  assert.equal(maskedAlpha(255, 255), 0);
  assert.equal(maskedAlpha(255, 0), 255);
  assert.equal(maskedAlpha(0, 0), 0);
  assert.equal(maskedAlpha(100, 0), 100);
  assert.equal(maskedAlpha(200, 128), 100);
});

test('mismatched masks cannot be applied', () => {
  assert.throws(() => validateMask({ width: 5, height: 5, data: new Uint8ClampedArray(20) }), /does not match/);
  assert.throws(() => validateMask(emptyMask(0, 5)), /does not match/);
});

test('removed pixels stay white and produce no holes despite brightness, blur and tone inversion', () => {
  // Minimal canvas double for the all-transparent case. It becomes white when
  // composited on stock, just as a browser canvas does.
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const width = 4, height = 4;
  let composited = false;
  const ctx = {
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    drawImage() {},
    fillRect() { composited = true; },
    getImageData() {
      const data = new Uint8ClampedArray(width * height * 4);
      if (composited) data.fill(255);
      return { width, height, data } as ImageData;
    },
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => ({ width, height, getContext: () => ctx }),
  } });
  try {
    const settings = { ...DEFAULT_SETTINGS, width: 20, height: 20, brightness: -70, contrast: 80, gamma: 0.5, blur: 2, invert: true };
    const gray = processImage({ width, height } as CanvasImageSource, settings);
    assert.equal(gray.data.every(value => value === 255), true);
    assert.equal(generatePattern(gray, settings).holes.length, 0);
  } finally {
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
