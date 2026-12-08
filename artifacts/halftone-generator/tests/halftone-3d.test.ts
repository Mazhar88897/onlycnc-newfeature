import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, type PatternResult } from '../src/lib/halftone.ts';
import {
  DEFAULT_MDF_SURFACE_COLOR,
  HALFTONE_FINISHES,
  isHalftoneFinishId,
  resolvePreviewStockThicknessMm,
  sanitizeHexColor,
} from '../src/lib/halftone-3d.ts';

const sampleResult: PatternResult = {
  holes: [{ x: 10, y: 10, diameter: 3.2 }],
  minDiameter: 3.2,
  maxDiameter: 3.2,
  minDepth: 1.6,
  maxDepth: 1.6,
  clamped: false,
  candidateCount: 1,
};

test('exposes all four requested machined finishes', () => {
  assert.deepEqual(
    HALFTONE_FINISHES.map((f) => f.id),
    ['white-black', 'black-white', 'wood-black', 'mdf-custom'],
  );
  assert.equal(isHalftoneFinishId('mdf-custom'), true);
  assert.equal(isHalftoneFinishId('unknown'), false);
});

test('sanitizes custom MDF surface hex colors safely', () => {
  assert.equal(DEFAULT_MDF_SURFACE_COLOR, '#ffffff');
  assert.equal(sanitizeHexColor('#AbC123'), '#abc123');
  assert.equal(sanitizeHexColor('  #123456  '), '#123456');
  assert.equal(sanitizeHexColor('not-a-color'), DEFAULT_MDF_SURFACE_COLOR);
  assert.equal(sanitizeHexColor('#123'), DEFAULT_MDF_SURFACE_COLOR);
  assert.equal(sanitizeHexColor(null), DEFAULT_MDF_SURFACE_COLOR);
});

test('resolves realistic stock thickness for 3D preview', () => {
  // Uses explicit stock thickness when set
  assert.equal(
    resolvePreviewStockThicknessMm({ ...DEFAULT_SETTINGS, stockThickness: 18 }, sampleResult),
    18,
  );
  // Falls back to at least 12 mm when stockThickness is 0 (off)
  assert.equal(
    resolvePreviewStockThicknessMm({ ...DEFAULT_SETTINGS, stockThickness: 0 }, sampleResult),
    12,
  );
  // Scales up for deep plunges when stockThickness is off
  assert.equal(
    resolvePreviewStockThicknessMm({ ...DEFAULT_SETTINGS, stockThickness: 0 }, { ...sampleResult, maxDepth: 8 }),
    24,
  );
});
