import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendFromImage } from '../src/lib/recommend.ts';
import { DEFAULT_SETTINGS, MAX_HOLE_DIAMETER_MM, clampMaxHoleDiameter, generatePattern, createSvg, plungeDepth } from '../src/lib/halftone.ts';
import { gapPercentage } from '../src/lib/spacing.ts';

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

test('preserves output constraints and gap percentage without mutating inputs', () => {
  const current = { ...DEFAULT_SETTINGS, width: 254, height: 190.5, gap: 0.8, stockThickness: 6, angle: 60, border: true, invert: true };
  const before = { ...current };
  const result = recommendFromImage(image(160, 120, x => x * 255 / 159), current);
  const changed = new Set(['brightness', 'contrast', 'gamma', 'blur', 'pitch', 'gap', 'layout', 'jitter']);
  for (const key of Object.keys(current) as (keyof typeof current)[]) {
    if (!changed.has(key)) assert.equal(result.settings[key], current[key], key);
  }
  assert.deepEqual(current, before);
  assert.equal(result.settings.layout, 'hex');
  assert.ok(result.settings.pitch >= current.maxDiameter + result.settings.gap - 1e-10);
  assert.ok(Math.abs(gapPercentage(result.settings) - gapPercentage(current)) < 1e-10);
});

test('combined recommendation adjusts image and spacing while preserving gap percentage', () => {
  const current = { ...DEFAULT_SETTINGS, layout: 'jitter' as const, jitter: 0.8, pitch: 10, brightness: 74 };
  const { settings } = recommendFromImage(image(160, 160, () => 128), current);
  assert.notEqual(settings.brightness, current.brightness);
  assert.notEqual(settings.pitch, current.pitch);
  assert.equal(settings.layout, 'hex');
  assert.equal(settings.jitter, 0);
  assert.equal(settings.maxDiameter, current.maxDiameter);
  assert.ok(Math.abs(gapPercentage(settings) - gapPercentage(current)) < 1e-10);
  assert.equal(settings.width, current.width);
  assert.equal(settings.height, current.height);
});

test('manual and slider diameter bounds use the same physical cap in both units', () => {
  assert.equal(clampMaxHoleDiameter(25), MAX_HOLE_DIAMETER_MM);
  assert.equal(clampMaxHoleDiameter(1 * 25.4), 25);
  assert.equal(clampMaxHoleDiameter(100), 25);
  assert.equal(clampMaxHoleDiameter(3.456), 3.456);
  assert.ok(clampMaxHoleDiameter(0) > 0);
  assert.throws(() => clampMaxHoleDiameter(NaN), /finite/);
  const mm = clampMaxHoleDiameter(25);
  assert.ok(Math.abs(mm / 25.4 - 0.984251968503937) < 1e-12);
});

test('engine and recommendations reject oversized diameters, including SVG exports', () => {
  const current = { ...DEFAULT_SETTINGS, maxDiameter: 25.4 };
  const source = image(10, 10, () => 0);
  const result = generatePattern(source, current);
  assert.match(result.error!, /25 mm/);
  assert.throws(() => recommendFromImage(source, current), /25 mm/);
  assert.throws(() => createSvg(result, current, 'in'), /25 mm/);
});

test('minimum size is fixed at zero, retaining tiny dots but omitting pure white', () => {
  assert.equal('minDiameter' in DEFAULT_SETTINGS, false);
  const tiny = generatePattern(image(10, 10, () => 254), { ...DEFAULT_SETTINGS });
  assert.ok(tiny.holes.length > 0);
  assert.ok(tiny.minDiameter > 0 && tiny.minDiameter < 0.3);
  const white = generatePattern(image(10, 10, () => 255), { ...DEFAULT_SETTINGS });
  assert.equal(white.holes.length, 0);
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
    ...DEFAULT_SETTINGS, width: 10, height: 10, border: true, borderGap: 6,
  }), /valid output dimensions/);
});

test('opt-in recommendation chooses diameter independently of the previous hole size', () => {
  const source = image(200, 160, (x, y) => Math.round(128 + 110 * Math.sin(x / 6) * Math.cos(y / 5)));
  const small = recommendFromImage(source, { ...DEFAULT_SETTINGS, maxDiameter: 0.2 }, { adjustMaxDiameter: true });
  const large = recommendFromImage(source, { ...DEFAULT_SETTINGS, maxDiameter: 20 }, { adjustMaxDiameter: true });
  assert.deepEqual(small.settings, large.settings);
  assert.notEqual(small.settings.maxDiameter, 0.2);
  assert.ok(small.settings.maxDiameter > 0 && small.settings.maxDiameter <= 25);
  assert.ok(small.settings.maxDiameter <= small.settings.pitch - small.settings.gap + 1e-9);
  assert.match(small.explanation, /Maximum hole size was chosen/);
  assert.match(small.explanation, /plunge depth/);
  // The existing recommendation remains explicitly size-preserving.
  assert.equal(recommendFromImage(source, { ...DEFAULT_SETTINGS, maxDiameter: 20 }).settings.maxDiameter, 20);
});

test('automatic diameter preserves output, border, bit, stock and gap percentage', () => {
  const current = { ...DEFAULT_SETTINGS, width: 254, height: 190.5, border: true, borderGap: 3, cornerRadius: 6, angle: 60, stockThickness: 6, invert: true };
  const before = { ...current };
  const { settings } = recommendFromImage(image(200, 160, x => x * 255 / 199), current, { adjustMaxDiameter: true });
  for (const key of ['width', 'height', 'border', 'borderGap', 'cornerRadius', 'angle', 'stockThickness', 'invert'] as const) {
    assert.equal(settings[key], current[key], key);
  }
  assert.ok(Math.abs(gapPercentage(settings) - gapPercentage(current)) < 1e-10);
  assert.deepEqual(current, before);
});

test('automatic hole size observes both the 25 mm cap and configured stock depth', () => {
  const source = image(100, 100, () => 0);
  const capped = recommendFromImage(source, { ...DEFAULT_SETTINGS, width: 10000, height: 8000 }, { adjustMaxDiameter: true });
  assert.equal(capped.settings.maxDiameter, 25);
  const thin = { ...DEFAULT_SETTINGS, angle: 60, stockThickness: 0.25 };
  const { settings, explanation } = recommendFromImage(source, thin, { adjustMaxDiameter: true });
  assert.ok(plungeDepth(settings.maxDiameter, thin.angle) <= thin.stockThickness);
  assert.match(explanation, /reduced to stay within the entered stock thickness/);
  const result = generatePattern(source, settings);
  assert.equal(result.error, undefined);
  assert.ok(result.maxDepth <= thin.stockThickness);
  assert.match(createSvg(result, settings, 'in'), /width="[^"]+in"/);
});

test('automatic spacing responds to image detail and respects the candidate budget', () => {
  const simple = image(200, 200, () => 128);
  const detailed = image(200, 200, (x, y) => Math.round(128 + 120 * Math.sin(x / 2) * Math.cos(y / 2)));
  const options = { adjustMaxDiameter: true };
  const plain = recommendFromImage(simple, DEFAULT_SETTINGS, options).settings;
  const detail = recommendFromImage(detailed, DEFAULT_SETTINGS, options).settings;
  assert.ok(detail.pitch < plain.pitch);
  assert.ok(detail.maxDiameter < plain.maxDiameter);
  const sites = Math.ceil(detail.width / detail.pitch) * Math.ceil(detail.height / (detail.pitch * Math.sqrt(3) / 2));
  assert.ok(sites <= 18000);
});

test('automatic diameter rejects unusable depth limits rather than silently exceeding them', () => {
  const source = image(20, 20, () => 128);
  assert.throws(() => recommendFromImage(source, { ...DEFAULT_SETTINGS, stockThickness: 0.00001 }, { adjustMaxDiameter: true }), /no usable hole size/);
  assert.throws(() => recommendFromImage(source, { ...DEFAULT_SETTINGS, angle: 180 }, { adjustMaxDiameter: true }), /valid V-bit angle/);
});

test('full-auto replaces the previous gap, spacing and maximum diameter independently', () => {
  const source = image(160, 160, x => x * 255 / 159);
  const a = { ...DEFAULT_SETTINGS, pitch: 2, gap: 0.1, maxDiameter: 0.2 };
  const b = { ...DEFAULT_SETTINGS, pitch: 20, gap: 15, maxDiameter: 20 };
  const before = { ...b };
  const options = { adjustMaterialGap: true };
  const first = recommendFromImage(source, a, options);
  const second = recommendFromImage(source, b, options);
  assert.deepEqual(first.settings, second.settings);
  assert.notEqual(second.settings.pitch, b.pitch);
  assert.notEqual(second.settings.maxDiameter, b.maxDiameter);
  assert.notEqual(gapPercentage(second.settings), gapPercentage(b));
  assert.deepEqual(b, before);
  assert.match(second.explanation, /replaces your previous gap percentage/);
  assert.match(second.explanation, /does not assess material strength/);
});

test('full-auto varies the gap with tone demand, within a nonzero 5 to 25 percent range', () => {
  const options = { adjustMaterialGap: true };
  const dark = recommendFromImage(image(40, 40, () => 0), DEFAULT_SETTINGS, options).settings;
  const mid = recommendFromImage(image(40, 40, () => 128), DEFAULT_SETTINGS, options).settings;
  const light = recommendFromImage(image(40, 40, () => 255), DEFAULT_SETTINGS, options).settings;
  assert.ok(gapPercentage(dark) < gapPercentage(mid));
  assert.ok(gapPercentage(mid) < gapPercentage(light));
  for (const s of [dark, mid, light]) {
    assert.ok(gapPercentage(s) >= 5 - 1e-9 && gapPercentage(s) <= 25 + 1e-9);
    assert.ok(s.gap > 0);
    for (const value of Object.values(s)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
  }
});

test('full-auto retains coverage for small subjects on otherwise white backgrounds', () => {
  const options = { adjustMaterialGap: true };
  const white = recommendFromImage(image(40, 40, () => 255), DEFAULT_SETTINGS, options).settings;
  const smallSubject = recommendFromImage(image(40, 40, (x, y) => x < 5 && y < 5 ? 0 : 255), DEFAULT_SETTINGS, options).settings;
  assert.ok(gapPercentage(smallSubject) < gapPercentage(white));
});

test('full-auto preserves physical setup, caps depth and exports nonoverlapping holes', () => {
  const current = { ...DEFAULT_SETTINGS, width: 64, height: 64, pitch: 4, gap: 3, angle: 60, stockThickness: 0.4, border: true, borderGap: 2, cornerRadius: 3, invert: true };
  const source = image(16, 16, () => 128);
  const { settings } = recommendFromImage(source, current, { adjustMaterialGap: true });
  for (const key of ['width', 'height', 'angle', 'stockThickness', 'border', 'borderGap', 'cornerRadius', 'invert'] as const) {
    assert.equal(settings[key], current[key], key);
  }
  assert.ok(settings.maxDiameter <= MAX_HOLE_DIAMETER_MM);
  assert.ok(plungeDepth(settings.maxDiameter, settings.angle) <= current.stockThickness);
  const result = generatePattern(source, settings);
  assert.equal(result.error, undefined);
  assert.ok(result.holes.length > 0);
  for (let i = 0; i < result.holes.length; i++) {
    for (let j = i + 1; j < result.holes.length; j++) {
      const a = result.holes[i]!, b = result.holes[j]!;
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - (a.diameter + b.diameter) / 2 >= settings.gap - 1e-9);
    }
  }
  assert.match(createSvg(result, settings, 'mm'), /width="64mm"/);
});

test('border generates cleanly with zero gap and exports a single outer profile rect', () => {
  const settings = { ...DEFAULT_SETTINGS, width: 100, height: 80, border: true, borderGap: 0, cornerRadius: 8 };
  const result = generatePattern(image(40, 32, () => 80), settings);
  assert.equal(result.error, undefined);
  assert.ok(result.holes.length > 0);
  const svg = createSvg(result, settings, 'mm');
  const borderGroup = svg.match(/<g id="border"[\s\S]*?<\/g>/)?.[0] ?? '';
  const rects = borderGroup.match(/<rect\b/g) ?? [];
  assert.equal(rects.length, 1);
  assert.match(borderGroup, /rx="8"/);
});

test('only full-auto changes the selected material-gap percentage', () => {
  const source = image(80, 80, () => 128);
  const current = { ...DEFAULT_SETTINGS, gap: 1.2 };
  assert.ok(Math.abs(gapPercentage(recommendFromImage(source, current).settings) - 30) < 1e-9);
  assert.ok(Math.abs(gapPercentage(recommendFromImage(source, current, { adjustMaxDiameter: true }).settings) - 30) < 1e-9);
  assert.ok(gapPercentage(recommendFromImage(source, current, { adjustMaterialGap: true }).settings) < 30);
});
