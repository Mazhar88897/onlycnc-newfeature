import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, generatePattern, createSvg } from '../src/lib/halftone.ts';
import { gapPercentage, withPitch, withGapPercentage, effectiveMaxDiameter } from '../src/lib/spacing.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const black: ImageData = { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255]), colorSpace: 'srgb' };

test('existing default pitch and physical gap display as 15% without changing geometry', () => {
  close(gapPercentage(DEFAULT_SETTINGS), 15);
  const unchanged = withPitch(DEFAULT_SETTINGS, DEFAULT_SETTINGS.pitch);
  close(unchanged.gap, 0.6);
  assert.deepEqual(generatePattern(black, unchanged).holes, generatePattern(black, DEFAULT_SETTINGS).holes);
});

test('pitch slider and manual edits scale the physical gap at a fixed percentage', () => {
  const initial = withGapPercentage(DEFAULT_SETTINGS, 20);
  close(initial.gap, 0.8);
  close(effectiveMaxDiameter(initial), 3.2);
  const smaller = withPitch(initial, 2);
  close(smaller.gap, 0.4);
  close(gapPercentage(smaller), 20);
  close(effectiveMaxDiameter(smaller), 1.6);
  const larger = withPitch(smaller, 8.125);
  close(larger.gap, 1.625);
  close(gapPercentage(larger), 20);
  close(effectiveMaxDiameter(larger), DEFAULT_SETTINGS.maxDiameter);
  assert.equal(initial.pitch, 4);
});

test('inch input and unit conversion retain the same physical gap and ratio', () => {
  const s = withPitch(withGapPercentage(DEFAULT_SETTINGS, 20), 0.25 * 25.4);
  close(s.pitch, 6.35);
  close(s.gap, 1.27);
  close(s.gap / 25.4, 0.05);
  close(gapPercentage(s), 20);
  close(withPitch(s, s.pitch / 25.4 * 25.4).gap, s.gap);
});

test('zero and high gap settings are explicit and invalid inputs are rejected', () => {
  close(withGapPercentage(DEFAULT_SETTINGS, 0).gap, 0);
  close(gapPercentage(withGapPercentage(DEFAULT_SETTINGS, 95)), 95);
  for (const value of [-1, 96, Infinity, NaN]) assert.throws(() => withGapPercentage(DEFAULT_SETTINGS, value));
  for (const value of [0, -1, 0.001, NaN, Infinity]) assert.throws(() => withPitch(DEFAULT_SETTINGS, value));
});

test('all layouts enforce the percentage-derived physical gap on every pair of holes', () => {
  for (const layout of ['grid', 'hex', 'jitter'] as const) {
    const s = withPitch(withGapPercentage({ ...DEFAULT_SETTINGS, width: 24, height: 24, layout, jitter: 1 }, 20), 3);
    const result = generatePattern(black, s);
    assert.equal(result.error, undefined);
    assert.ok(result.holes.length > 10);
    assert.ok(result.maxDiameter <= effectiveMaxDiameter(s) + 1e-9);
    for (let i = 0; i < result.holes.length; i++) {
      for (let j = i + 1; j < result.holes.length; j++) {
        const a = result.holes[i]!, b = result.holes[j]!;
        const actual = Math.hypot(a.x - b.x, a.y - b.y) - (a.diameter + b.diameter) / 2;
        assert.ok(actual >= s.gap - 1e-8, `${layout}: bridge ${actual} < ${s.gap}`);
      }
    }
    const mm = createSvg(result, s, 'mm');
    const inches = createSvg(result, s, 'in');
    assert.equal((mm.match(/<circle /g) ?? []).length, result.holes.length);
    assert.equal((inches.match(/<circle /g) ?? []).length, result.holes.length);
    const radius = Number(mm.match(/ r="([^"]+)"/)![1]);
    const inchRadius = Number(inches.match(/ r="([^"]+)"/)![1]);
    assert.ok(Math.abs(radius - inchRadius * 25.4) < 1e-6);
  }
});
