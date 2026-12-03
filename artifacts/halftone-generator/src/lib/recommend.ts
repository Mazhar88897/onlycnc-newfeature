import { MAX_HOLE_DIAMETER_MM, MIN_MAX_HOLE_DIAMETER_MM, type Settings } from './halftone.ts';
import { gapPercentage, withPitch } from './spacing.ts';

export interface Recommendation {
  settings: Settings;
  explanation: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * Fit perceived black-dot coverage to the ORIGINAL grayscale image, not the
 * user's currently adjusted image. The selected gap percentage is preserved
 * unless the caller explicitly requests the full-auto experimental mode.
 * This is a bounded local heuristic, not a guarantee of photographic fidelity.
 */
export function recommendFromImage(
  image: ImageData,
  current: Settings,
  options: { adjustMaxDiameter?: boolean; adjustMaterialGap?: boolean } = {},
): Recommendation {
  const adjustMaterialGap = options.adjustMaterialGap === true;
  const adjustMaxDiameter = adjustMaterialGap || options.adjustMaxDiameter === true;
  const inset = current.border ? current.borderThickness + current.borderGap : 0;
  const width = current.width - 2 * inset;
  const height = current.height - 2 * inset;
  if (![width, height, current.maxDiameter, current.gap].every(Number.isFinite) ||
      width <= 0 || height <= 0 || current.maxDiameter <= 0 || current.gap < 0 ||
      current.maxDiameter > MAX_HOLE_DIAMETER_MM) {
    throw new Error('Set valid output dimensions, border, maximum hole size (up to 25 mm) and minimum gap before recommending settings.');
  }
  if (image.width < 1 || image.height < 1) throw new Error('Load an image first.');
  let gapPercent = gapPercentage(current);
  if (gapPercent >= 100 && !adjustMaterialGap) throw new Error('Reduce Material Gap below 100% to leave room for holes.');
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
  if (adjustMaterialGap) {
    // Ask for enough circular coverage to reproduce darker image tones. Ignore
    // empty white space by also using a darkness-weighted mean, so a small
    // subject on a mostly removed background still receives adequate coverage.
    let cumulative = 0, percentileDarkness = 0, darkWeight = 0, darkSquaredWeight = 0;
    let percentileFound = false;
    for (let step = 0; step < 256; step++) {
      const weight = histogram[current.invert ? step : 255 - step]!;
      const darkness = step / 255;
      cumulative += weight;
      if (!percentileFound && cumulative >= total * 0.9) {
        percentileDarkness = darkness;
        percentileFound = true;
      }
      darkWeight += weight * darkness;
      darkSquaredWeight += weight * darkness ** 2;
    }
    const demand = Math.max(percentileDarkness, darkWeight > 0 ? darkSquaredWeight / darkWeight : 0);
    const hexCoverage = Math.PI / (2 * Math.sqrt(3));
    // Choose the widest gap that meets the tone demand plus a little headroom.
    // The 5–25% search range avoids touching holes, but is NOT a material
    // strength calculation: users must still check the resulting physical web.
    const desiredRatio = clamp(1 - Math.sqrt(clamp(demand + 0.04, 0, 1) / hexCoverage), 0.05, 0.25);
    gapPercent = Math.round(desiredRatio * 200) / 2;
  }
  const gapRatio = gapPercent / 100;
  const roughness = samples ? laplacian / samples : 0;
  const edgeStrength = samples ? gradient / samples : 0;
  // The opt-in mode chooses a useful dot density from source detail instead of
  // allowing the previous diameter setting to dictate the image resolution.
  const targetSites = adjustMaxDiameter ? clamp(8000 + edgeStrength * 100_000, 8000, 18_000) : 18_000;
  // Two source pixels per site avoids inventing detail that is not in the file.
  // Dense hex packing is regular (no random displacement) and maximises coverage.
  let pitch = Math.max(
    adjustMaxDiameter ? 0.01 : current.maxDiameter / (1 - gapRatio),
    width * 2 / image.width,
    height * 2 / image.height,
    Math.sqrt(width * height / (targetSites * Math.sqrt(3) / 2)),
  );
  const count = () => Math.ceil(width / pitch) * Math.ceil(height / (pitch * Math.sqrt(3) / 2));
  while (count() > 18_000) pitch *= 1.02;
  pitch = Math.ceil(pitch * 1000) / 1000;
  if (!Number.isFinite(pitch) || pitch <= 0) throw new Error('Set a valid dot spacing before recommending image settings.');
  const spacing = adjustMaterialGap ? { ...current, pitch, gap: pitch * gapRatio } : withPitch(current, pitch);
  let maxDiameter = current.maxDiameter;
  let stockLimited = false;
  if (adjustMaxDiameter) {
    if (!Number.isFinite(current.angle) || current.angle <= 0 || current.angle >= 180 ||
        !Number.isFinite(current.stockThickness) || current.stockThickness < 0) {
      throw new Error('Set a valid V-bit angle and stock thickness before recommending hole size.');
    }
    // Maximise available tonal coverage at the selected resolution, but never
    // exceed the physical hole cap, packing gap, field, or known stock depth.
    const packingLimit = Math.min(MAX_HOLE_DIAMETER_MM, pitch - spacing.gap, width, height);
    const depthLimit = current.stockThickness > 0
      ? 2 * current.stockThickness * Math.tan(current.angle * Math.PI / 360)
      : Infinity;
    stockLimited = depthLimit < packingLimit;
    maxDiameter = Math.floor(Math.min(packingLimit, depthLimit) * 1_000_000) / 1_000_000;
    if (maxDiameter < MIN_MAX_HOLE_DIAMETER_MM) {
      throw new Error('The output size, material gap or stock thickness leaves no usable hole size. Adjust these limits and try again.');
    }
  }
  const cellArea = pitch ** 2 * Math.sqrt(3) / 2;
  const coverage = Math.PI * maxDiameter ** 2 / (4 * cellArea);
  const safeDiameter = Math.max(0, Math.min(maxDiameter, pitch - spacing.gap));
  const maxDarkness = (safeDiameter / maxDiameter) ** 2;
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
          const rendered = coverage * retained;
          error += weight * (rendered - target) ** 2;
        }
        const score = error / total + 0.0005 * ((brightness / 30) ** 2 + (contrast / 60) ** 2 + (Math.log(gamma)) ** 2);
        if (score < best.score) best = { brightness, contrast, gamma, score };
      }
    }
  }
  const noisy = roughness > 0.045 && roughness > edgeStrength * 1.35;
  const blur = noisy ? (roughness > 0.12 ? 1 : 0.5) : 0;
  const settings: Settings = {
    ...spacing,
    maxDiameter,
    brightness: best.brightness,
    contrast: best.contrast,
    gamma: best.gamma,
    blur,
    pitch,
    layout: 'hex',
    jitter: 0,
  };
  const limited = coverage * maxDarkness < 0.45;
  const diameterExplanation = adjustMaxDiameter
    ? ` Maximum hole size was chosen as ${Number(maxDiameter.toFixed(3))} mm to use the available spacing while respecting the selected material gap and 25 mm cap.${stockLimited ? ' It was reduced to stay within the entered stock thickness.' : ''} Output size, border, inversion and V-bit settings were kept. Hole-size changes also change plunge depth; check the depth, material and tool before machining.`
    : ' Output size, border, maximum hole size, inversion and V-bit settings were kept.';
  const gapExplanation = adjustMaterialGap
    ? ` Material gap was chosen as ${Number(gapPercent.toFixed(2))}% of spacing (${Number(spacing.gap.toFixed(4))} mm), using the image tones to balance coverage and a nonzero bridge. This replaces your previous gap percentage. It does not assess material strength; check that the physical gap suits your stock.`
    : ` Material gap remains ${Number(gapPercent.toFixed(2))}% of spacing; its physical size scales with spacing.`;
  return {
    settings,
    explanation: `Applied image-fitted brightness, contrast and gamma, ${blur ? 'gentle noise smoothing' : 'no blur to retain detail'}, and regular hex spacing with jitter off.${adjustMaxDiameter ? ' Spacing was selected from source resolution and edge detail, independently of the previous maximum hole size.' : ''}${gapExplanation}${diameterExplanation} Minimum hole size is always zero.${limited ? ' Hole-size or material-gap limits restrict tonal detail; dark areas may look lighter than the original.' : ''} This is a recommended starting point, not a guaranteed best match; compare Source and Halftone and check the physical material gap before exporting.`,
  };
}
