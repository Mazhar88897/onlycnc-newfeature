/** Physical geometry is always calculated in millimetres. */
export interface Settings {
  width: number;
  height: number;
  brightness: number;
  contrast: number;
  gamma: number;
  blur: number;
  invert: boolean;
  maxDiameter: number;
  pitch: number;
  gap: number;
  layout: 'grid' | 'hex' | 'jitter';
  jitter: number;
  border: boolean;
  borderThickness: number;
  borderGap: number;
  cornerRadius: number;
  angle: number;
  stockThickness: number;
}

export interface Hole { x: number; y: number; diameter: number }
export interface PatternResult {
  holes: Hole[];
  minDiameter: number;
  maxDiameter: number;
  minDepth: number;
  maxDepth: number;
  clamped: boolean;
  candidateCount: number;
  error?: string;
}

export const MAX_HOLE_DIAMETER_MM = 25;
export const MIN_MAX_HOLE_DIAMETER_MM = 0.001;

/** Used by both manual input and the slider; values are physical mm. */
export function clampMaxHoleDiameter(mm: number): number {
  if (!Number.isFinite(mm)) throw new Error('Maximum hole diameter must be a finite number.');
  return Math.max(MIN_MAX_HOLE_DIAMETER_MM, Math.min(MAX_HOLE_DIAMETER_MM, mm));
}

export const DEFAULT_SETTINGS: Settings = {
  width: 300, height: 300,
  brightness: 0, contrast: 0, gamma: 1, blur: 0,
  invert: false, maxDiameter: 3.2,
  pitch: 4, gap: 0.6, layout: 'hex', jitter: 0.25,
  border: false, borderThickness: 2, borderGap: 5,
  cornerRadius: 0, angle: 90, stockThickness: 0,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const MAX_CANDIDATES = 200_000;

export function plungeDepth(diameter: number, angle: number): number {
  if (!Number.isFinite(diameter) || diameter < 0 || !Number.isFinite(angle) || angle <= 0 || angle >= 180) return 0;
  return diameter / (2 * Math.tan(angle * Math.PI / 360));
}

function validate(s: Settings): string | undefined {
  for (const [name, value] of Object.entries(s)) {
    if (typeof value === 'number' && !Number.isFinite(value)) return `${name} must be a finite number.`;
  }
  if (s.width <= 0 || s.height <= 0) return 'Width and height must be greater than zero.';
  if (s.pitch <= 0) return 'Dot spacing must be greater than zero.';
  if (s.maxDiameter <= 0 || s.maxDiameter > MAX_HOLE_DIAMETER_MM) return 'Maximum hole diameter must be greater than zero and no larger than 25 mm.';
  if (s.gap < 0) return 'Minimum material gap cannot be negative.';
  if (s.angle <= 0 || s.angle >= 180) return 'V-bit angle must be between 0° and 180°.';
  if (s.gamma <= 0 || s.gamma > 10 || s.blur < 0 || s.blur > 30) return 'Gamma must be greater than zero and smoothing between 0 and 30.';
  if (s.jitter < 0 || s.jitter > 1) return 'Jitter amount must be between zero and one.';
  if (s.stockThickness < 0 || s.borderThickness < 0 || s.borderGap < 0 || s.cornerRadius < 0) return 'Stock thickness and border values cannot be negative.';
  if (s.border && s.borderThickness <= 0) return 'Border thickness must be greater than zero.';
  if (s.border && 2 * (s.borderThickness + s.borderGap) >= Math.min(s.width, s.height)) return 'The border and margin leave no space for holes.';
  if (!['grid', 'hex', 'jitter'].includes(s.layout)) return 'Choose a valid pattern layout.';
  return undefined;
}

/** True separable Gaussian smoothing with clamped edges. */
function gaussian(data: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (sigma <= 0) return data;
  const radius = Math.ceil(sigma * 3);
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
    sum += kernel[i + radius]!;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] = kernel[i]! / sum;
  const horizontal = new Float32Array(data.length);
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = 0;
      for (let k = -radius; k <= radius; k++) value += data[y * width + clamp(x + k, 0, width - 1)]! * kernel[k + radius]!;
      horizontal[y * width + x] = value;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = 0;
      for (let k = -radius; k <= radius; k++) value += horizontal[clamp(y + k, 0, height - 1) * width + x]! * kernel[k + radius]!;
      out[y * width + x] = value;
    }
  }
  return out;
}

export function processImage(source: CanvasImageSource, settings: Settings): ImageData {
  const image = source as unknown as { naturalWidth?: number; naturalHeight?: number; width: number; height: number };
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!(sourceWidth > 0 && sourceHeight > 0)) throw new Error('The image could not be decoded.');
  const scale = Math.min(1, 1200 / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas image processing is not supported in this browser.');
  // Remember transparency separately: removed areas must stay uncut even when
  // brightness, blur or machining tone inversion would turn white pixels dark.
  ctx.drawImage(source, 0, 0, width, height);
  const sourcePixels = ctx.getImageData(0, 0, width, height);
  // Composite RGB on white before filtering to avoid dark transparent-edge halos.
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  const pixels = ctx.getImageData(0, 0, width, height);
  let gray: Float32Array = new Float32Array(width * height);
  const contrast = (100 + clamp(settings.contrast, -100, 100)) / 100;
  for (let i = 0; i < gray.length; i++) {
    const index = i * 4;
    let v = (pixels.data[index]! * 0.2126 + pixels.data[index + 1]! * 0.7152 + pixels.data[index + 2]! * 0.0722) / 255;
    v = clamp((v - 0.5) * contrast + 0.5 + settings.brightness / 100, 0, 1);
    v = Math.pow(v, 1 / Math.max(0.01, settings.gamma));
    gray[i] = settings.invert ? 1 - v : v;
  }
  gray = gaussian(gray, width, height, clamp(settings.blur, 0, 30));
  for (let i = 0; i < gray.length; i++) {
    const alpha = sourcePixels.data[i * 4 + 3]! / 255;
    const value = Math.round((clamp(gray[i]!, 0, 1) * alpha + 1 - alpha) * 255);
    pixels.data[i * 4] = value;
    pixels.data[i * 4 + 1] = value;
    pixels.data[i * 4 + 2] = value;
    pixels.data[i * 4 + 3] = 255;
  }
  return pixels;
}

function sample(image: ImageData, x: number, y: number): number {
  const px = clamp(x * (image.width - 1), 0, image.width - 1);
  const py = clamp(y * (image.height - 1), 0, image.height - 1);
  const left = Math.floor(px), top = Math.floor(py);
  const right = Math.min(left + 1, image.width - 1), bottom = Math.min(top + 1, image.height - 1);
  const fx = px - left, fy = py - top;
  const at = (xx: number, yy: number) => image.data[(yy * image.width + xx) * 4]! / 255;
  return (at(left, top) * (1 - fx) + at(right, top) * fx) * (1 - fy) +
    (at(left, bottom) * (1 - fx) + at(right, bottom) * fx) * fy;
}

function random(row: number, col: number, axis: number): number {
  let n = Math.imul(row + 1, 374761393) ^ Math.imul(col + 1, 668265263) ^ Math.imul(axis + 1, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function generatePattern(image: ImageData, s: Settings): PatternResult {
  const result: PatternResult = { holes: [], minDiameter: 0, maxDiameter: 0, minDepth: 0, maxDepth: 0, clamped: false, candidateCount: 0 };
  const error = validate(s);
  if (error) return { ...result, error };
  if (image.width < 1 || image.height < 1) return { ...result, error: 'Upload an image before generating a pattern.' };
  const inset = s.border ? s.borderThickness + s.borderGap : 0;
  const fieldWidth = s.width - inset * 2, fieldHeight = s.height - inset * 2;
  const rowStep = s.layout === 'grid' ? s.pitch : s.pitch * Math.sqrt(3) / 2;
  const cols = Math.max(1, Math.ceil(fieldWidth / s.pitch));
  const rows = Math.max(1, Math.ceil(fieldHeight / rowStep));
  result.candidateCount = cols * rows;
  if (!Number.isSafeInteger(result.candidateCount) || result.candidateCount > MAX_CANDIDATES) {
    return { ...result, error: 'This pattern exceeds 200,000 candidate holes. Increase spacing or reduce output size before generating or exporting.' };
  }
  // Radius cannot exceed half of the field or the grid clearance limit.
  const regularLimit = Math.max(0, s.pitch - s.gap);
  const maxD = Math.min(s.maxDiameter, fieldWidth, fieldHeight, regularLimit);
  result.clamped = maxD < s.maxDiameter;
  // Cells large enough that all possibly colliding neighbours lie in the 3x3 cells.
  const cellSize = Math.max(s.maxDiameter + s.gap, s.pitch);
  const buckets = new Map<string, Hole[]>();
  const startX = inset + (fieldWidth - (cols - 1) * s.pitch) / 2;
  const startY = inset + (fieldHeight - (rows - 1) * rowStep) / 2;
  let minD = Infinity, largest = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const stagger = s.layout !== 'grid' && row % 2 ? s.pitch / 2 : 0;
      let x = startX + col * s.pitch + stagger;
      let y = startY + row * rowStep;
      if (s.layout === 'jitter') {
        x += (random(row, col, 0) - 0.5) * s.pitch * s.jitter;
        y += (random(row, col, 1) - 0.5) * rowStep * s.jitter;
      }
      if (x <= inset || x >= s.width - inset || y <= inset || y >= s.height - inset) continue;
      const darkness = clamp(1 - sample(image, (x - inset) / fieldWidth, (y - inset) / fieldHeight), 0, 1);
      // Area-linear tone mapping; true white is omitted rather than forcing a peck.
      const wanted = s.maxDiameter * Math.sqrt(darkness);
      if (wanted <= 1e-7) continue;
      const roundRadius = s.border ? Math.max(0, Math.min(s.cornerRadius, Math.min(s.width, s.height) / 2) - inset) : 0;
      const qx = Math.abs(x - s.width / 2) - (fieldWidth / 2 - roundRadius);
      const qy = Math.abs(y - s.height / 2) - (fieldHeight / 2 - roundRadius);
      const signedDistance = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - roundRadius;
      let diameter = Math.min(wanted, maxD, -2 * signedDistance);
      const bx = Math.floor(x / cellSize), by = Math.floor(y / cellSize);
      for (let iy = by - 1; iy <= by + 1; iy++) {
        for (let ix = bx - 1; ix <= bx + 1; ix++) {
          const neighbours = buckets.get(`${ix},${iy}`);
          if (!neighbours) continue;
          for (const h of neighbours) {
            diameter = Math.min(diameter, 2 * (Math.hypot(h.x - x, h.y - y) - s.gap) - h.diameter - 1e-8);
          }
        }
      }
      if (diameter < wanted - 1e-7) result.clamped = true;
      if (diameter <= 1e-7) continue;
      const hole = { x, y, diameter };
      result.holes.push(hole);
      const key = `${bx},${by}`;
      const bucket = buckets.get(key);
      if (bucket) bucket.push(hole); else buckets.set(key, [hole]);
      minD = Math.min(minD, diameter);
      largest = Math.max(largest, diameter);
    }
  }
  result.minDiameter = result.holes.length ? minD : 0;
  result.maxDiameter = largest;
  result.minDepth = plungeDepth(result.minDiameter, s.angle);
  result.maxDepth = plungeDepth(largest, s.angle);
  return result;
}

export function createSvg(result: PatternResult, s: Settings, unit: 'mm' | 'in'): string {
  const error = validate(s) || result.error;
  if (error) throw new Error(error);
  if (!result.holes.length) throw new Error('There are no holes to export. Adjust the image or pattern settings.');
  const factor = unit === 'in' ? 1 / 25.4 : 1;
  const f = (value: number) => (value * factor).toFixed(8).replace(/\.?0+$/, '');
  const width = f(s.width), height = f(s.height);
  const thickness = s.borderThickness;
  const radius = Math.min(s.cornerRadius, Math.min(s.width, s.height) / 2);
  // Two nested closed rect contours make a physical border band without stroke expansion.
  const border = s.border ? `
  <g id="border" fill="none" stroke="#000000" stroke-width="${f(0.01)}">
    <rect x="0" y="0" width="${width}" height="${height}" rx="${f(radius)}"/>
    <rect x="${f(thickness)}" y="${f(thickness)}" width="${f(s.width - 2 * thickness)}" height="${f(s.height - 2 * thickness)}" rx="${f(Math.max(0, radius - thickness))}"/>
  </g>` : '\n  <g id="border"/>';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}${unit}" height="${height}${unit}" viewBox="0 0 ${width} ${height}">
  <title>Only CNCs Halftone — ${result.holes.length} V-bit holes</title>
  <desc>Geometry units: ${unit}. V-bit angle: ${s.angle} degrees. SVG geometry only; assign and verify toolpaths in CAM. Border uses outer and inner profile contours.</desc>${border}
  <g id="vbit-holes" fill="#000000" stroke="none">
${result.holes.map(h => `    <circle cx="${f(h.x)}" cy="${f(h.y)}" r="${f(h.diameter / 2)}"/>`).join('\n')}
  </g>
</svg>
`;
}
