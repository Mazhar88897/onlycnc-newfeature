import type { Settings } from './halftone';

export interface Recommendation {
  settings: Settings;
  explanation: string;
}

export type RecommendationMode = 'image' | 'all';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * Fit perceived black-dot coverage to the ORIGINAL grayscale image, not the
 * user's currently adjusted image. Machining constraints are never relaxed.
 * This is a bounded local heuristic, not a guarantee of photographic fidelity.
 */
export function recommendFromImage(image: ImageData, current: Settings, mode: RecommendationMode = 'all'): Recommendation {
  const inset = current.border ? current.borderThickness + current.borderGap : 0;
  const width = current.width - 2 * inset;
  const height = current.height - 2 * inset;
  if (![width, height, current.maxDiameter, current.minDiameter, current.gap].every(Number.isFinite) ||
      width <= 0 || height <= 0 || current.maxDiameter <= 0 || current.gap < 0 ||
      current.minDiameter < 0 || current.minDiameter > current.maxDiameter) {
    throw new Error('Set valid output dimensions, border, hole limits and minimum gap before recommending settings.');
  }
  if (Math.min(width, height) < current.minDiameter) {
    throw new Error('The minimum hole diameter is too large for the available image area.');
  }
  if (image.width < 1 || image.height < 1) throw new Error('Load an image first.');
  const histogram = new Float64Array(256);
  let gradient = 0, laplacian = 0, samples = 0;
  const at = (x: number, y: number) => image.data[(y * image.width + x) * 4]! / 255;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const v = at(x, y);
      histogram[Math.round(v * 255)]!++;
      if (x > 0 && x < image.width - 1 && y > 0 && y < image.height - 1) {
        gradient += Math.abs(at(x + 1, y) - at(x - 1, y)) / 2;
        laplacian += Math.abs(4 * v - at(x - 1, y) - at(x + 1, y) - at(x, y - 1) - at(x, y + 1)) / 4;
        samples++;
      }
    }
  }
  const total = image.width * image.height;
  // Two source pixels per site avoids inventing detail that is not in the file.
  // Dense hex packing is regular (no random displacement) and maximises coverage.
  let pitch = Math.max(
    current.maxDiameter + current.gap,
    width * 2 / image.width,
    height * 2 / image.height,
    Math.sqrt(width * height / (18_000 * Math.sqrt(3) / 2)),
  );
  const count = () => Math.ceil(width / pitch) * Math.ceil(height / (pitch * Math.sqrt(3) / 2));
  while (count() > 18_000) pitch *= 1.02;
  pitch = Math.ceil(pitch * 1000) / 1000;
  if (mode === 'image') pitch = current.pitch;
  if (!Number.isFinite(pitch) || pitch <= 0) throw new Error('Set a valid dot spacing before recommending image settings.');
  const layout = mode === 'all' ? 'hex' : current.layout;
  const cellArea = pitch ** 2 * (layout === 'grid' ? 1 : Math.sqrt(3) / 2);
  const coverage = Math.PI * current.maxDiameter ** 2 / (4 * cellArea);
  const safeDiameter = Math.max(0, Math.min(current.maxDiameter, pitch - current.gap));
  const maxDarkness = (safeDiameter / current.maxDiameter) ** 2;
  const threshold = (current.minDiameter / current.maxDiameter) ** 2;
  let best = { brightness: 0, contrast: 0, gamma: 1, score: Infinity };
  // Search a small, deterministic set. Score actual circle-area coverage, with
  // small regularisation to avoid unnecessary exposure changes and lost tones.
  for (const brightness of [-30, -25, -20, -15, -10, -5, 0, 5, 10]) {
    for (const contrast of [-20, 0, 15, 30, 45, 60]) {
      for (const gamma of [0.45, 0.55, 0.65, 0.75, 0.85, 1, 1.15, 1.3, 1.5]) {
        let error = 0;
        for (let i = 0; i < 256; i++) {
          const weight = histogram[i]!;
          if (!weight) continue;
          const original = i / 255;
          const adjusted = Math.pow(clamp((original - 0.5) * (1 + contrast / 100) + 0.5 + brightness / 100, 0, 1), 1 / gamma);
          const darkness = current.invert ? adjusted : 1 - adjusted;
          const target = current.invert ? original : 1 - original;
          const retained = Math.min(darkness, maxDarkness);
          const rendered = retained < threshold ? 0 : coverage * retained;
          error += weight * (rendered - target) ** 2;
        }
        const score = error / total + 0.0005 * ((brightness / 30) ** 2 + (contrast / 60) ** 2 + (Math.log(gamma)) ** 2);
        if (score < best.score) best = { brightness, contrast, gamma, score };
      }
    }
  }
  const roughness = samples ? laplacian / samples : 0;
  const edgeStrength = samples ? gradient / samples : 0;
  const noisy = roughness > 0.045 && roughness > edgeStrength * 1.35;
  const blur = noisy ? (roughness > 0.12 ? 1 : 0.5) : 0;
  const settings: Settings = {
    ...current,
    brightness: best.brightness,
    contrast: best.contrast,
    gamma: best.gamma,
    blur,
    ...(mode === 'all' ? { pitch, layout: 'hex' as const, jitter: 0 } : {}),
  };
  const limited = coverage * maxDarkness < 0.45 || current.minDiameter > current.maxDiameter * 0.4;
  return {
    settings,
    explanation: `Applied image-fitted brightness, contrast and gamma, ${blur ? 'gentle noise smoothing' : 'no blur to retain detail'}${mode === 'all' ? ', and regular hex spacing with jitter off' : ''}. ${mode === 'image' ? 'All halftone, output and V-bit settings were kept.' : 'Output size, border, hole limits, material gap, inversion and V-bit settings were kept.'}${limited ? ' Your hole limits or material gap restrict tonal detail; dark areas may look lighter than the original.' : ''} This is a recommended starting point, not a guaranteed best match; compare Source and Halftone before exporting.`,
  };
}
