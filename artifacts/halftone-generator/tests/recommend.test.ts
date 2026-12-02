import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendFromImage } from '../src/lib/recommend.ts';
import { DEFAULT_SETTINGS } from '../src/lib/halftone.ts';

function image(width: number, height: number, value: (x: number, y: number) => number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = value(x, y);
      data[offset + 3] = 255;
    }
  }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}

test('preserves every physical constraint and does not mutate inputs', () => {
  const current = { ...DEFAULT_SETTINGS, width: 254, height: 190.5, minDiameter: 0.4, gap: 0.8, stockThickness: 6, angle: 60, border: true, invert: true };
  const before = { ...current };
  const result = recommendFromImage(image(160, 120, x => x * 255 / 159), current);
  const changed = new Set(['brightness', 'contrast', 'gamma', 'blur', 'pitch', 'layout', 'jitter']);
  for (const key of Object.keys(current) as (keyof typeof current)[]) {
    if (!changed.has(key)) assert.equal(result.settings[key], current[key], key);
  }
  assert.deepEqual(current, before);
  assert.equal(result.settings.layout, 'hex');
  assert.ok(result.settings.pitch >= current.maxDiameter + current.gap);
});

test('image-only mode preserves every halftone setting for each layout', () => {
  const source = image(120, 120, x => x * 255 / 119);
  for (const layout of ['grid', 'hex', 'jitter'] as const) {
    const current = { ...DEFAULT_SETTINGS, layout, pitch: 5.25, jitter: 0.65, brightness: 74, contrast: 37 };
    const { settings, explanation } = recommendFromImage(source, current, 'image');
    const imageFields = new Set(['brightness', 'contrast', 'gamma', 'blur']);
    for (const key of Object.keys(current) as (keyof typeof current)[]) {
      if (!imageFields.has(key)) assert.equal(settings[key], current[key], `${layout}: ${key}`);
    }
    assert.notEqual(settings.brightness, current.brightness);
    assert.match(explanation, /All halftone/);
  }
});

test('combined mode adjusts image and halftone settings without relaxing machining limits', () => {
  const current = { ...DEFAULT_SETTINGS, layout: 'jitter' as const, jitter: 0.8, pitch: 10, brightness: 74 };
  const { settings } = recommendFromImage(image(160, 160, () => 128), current, 'all');
  assert.notEqual(settings.brightness, current.brightness);
  assert.notEqual(settings.pitch, current.pitch);
  assert.equal(settings.layout, 'hex');
  assert.equal(settings.jitter, 0);
  assert.equal(settings.maxDiameter, current.maxDiameter);
  assert.equal(settings.minDiameter, current.minDiameter);
  assert.equal(settings.gap, current.gap);
  assert.equal(settings.width, current.width);
  assert.equal(settings.height, current.height);
});

test('fits midtone coverage closer to original than neutral settings', () => {
  const source = image(160, 160, () => 128);
  const { settings: s } = recommendFromImage(source, { ...DEFAULT_SETTINGS });
  const coverage = Math.PI * s.maxDiameter ** 2 / (2 * Math.sqrt(3) * s.pitch ** 2);
  const target = 1 - 128 / 255;
  const adjusted = Math.pow(Math.max(0, Math.min(1, (128 / 255 - 0.5) * (1 + s.contrast / 100) + 0.5 + s.brightness / 100)), 1 / s.gamma);
  assert.ok(Math.abs(coverage * (1 - adjusted) - target) < Math.abs(coverage * target - target));
});

test('handles solid images without inventing detail or non-finite settings', () => {
  for (const level of [0, 128, 255]) {
    const { settings } = recommendFromImage(image(40, 40, () => level), { ...DEFAULT_SETTINGS });
    for (const value of Object.values(settings)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
    assert.equal(settings.blur, 0);
    if (level === 255) {
      assert.equal(settings.brightness, 0);
      assert.equal(settings.contrast, 0);
      assert.equal(settings.gamma, 1);
    }
  }
});

test('detects high-frequency noise and keeps candidate count bounded', () => {
  const source = image(100, 100, (x, y) => (x + y) % 2 ? 255 : 0);
  const { settings: s } = recommendFromImage(source, { ...DEFAULT_SETTINGS, width: 10000, height: 8000 });
  assert.ok(s.blur > 0);
  const sites = Math.ceil(s.width / s.pitch) * Math.ceil(s.height / (s.pitch * Math.sqrt(3) / 2));
  assert.ok(sites <= 18000);
});

test('rejects constraints that leave no usable field', () => {
  assert.throws(() => recommendFromImage(image(10, 10, () => 100), {
    ...DEFAULT_SETTINGS, width: 10, height: 10, border: true, borderThickness: 4, borderGap: 2,
  }), /valid output dimensions/);
});
