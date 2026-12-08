import type { PatternResult, Settings } from './halftone.ts';
import { plungeDepth } from './halftone.ts';

export type HalftoneFinishId = 'white-black' | 'black-white' | 'wood-black' | 'mdf-custom';

export interface HalftoneFinishOption {
  id: HalftoneFinishId;
  label: string;
  shortLabel: string;
  description: string;
  surfacePreview: string;
  holePreview: string;
}

export const DEFAULT_MDF_SURFACE_COLOR = '#1f3652';
export const MDF_CORE_HEX = '#9f825e';
export const MDF_CORE_SHADOW_HEX = '#6b5336';

export const MDF_SURFACE_SWATCHES: { label: string; hex: string }[] = [
  { label: 'Matte Black', hex: '#1c2026' },
  { label: 'Deep Navy', hex: '#1f3652' },
  { label: 'Forest Green', hex: '#234738' },
  { label: 'Workshop Teal', hex: '#165252' },
  { label: 'Terracotta', hex: '#9a4934' },
  { label: 'Warm Cream', hex: '#e7e0d2' },
];

export const HALFTONE_FINISHES: HalftoneFinishOption[] = [
  {
    id: 'white-black',
    label: 'White · Black holes',
    shortLabel: 'White / Black',
    description: 'White coated stock with black machined V-bit holes',
    surfacePreview: '#f2f4f5',
    holePreview: '#121519',
  },
  {
    id: 'black-white',
    label: 'Black · White holes',
    shortLabel: 'Black / White',
    description: 'Black coated stock with white machined V-bit holes',
    surfacePreview: '#171a1f',
    holePreview: '#f2f5f7',
  },
  {
    id: 'wood-black',
    label: 'Wood · Black holes',
    shortLabel: 'Wood / Black',
    description: 'Natural hardwood grain with dark black machined holes',
    surfacePreview: '#c49663',
    holePreview: '#14110f',
  },
  {
    id: 'mdf-custom',
    label: 'Painted MDF · Raw MDF holes',
    shortLabel: 'Painted MDF',
    description: 'Custom painted surface over raw MDF — holes reveal the MDF core',
    surfacePreview: DEFAULT_MDF_SURFACE_COLOR,
    holePreview: MDF_CORE_HEX,
  },
];

export function isHalftoneFinishId(value: unknown): value is HalftoneFinishId {
  return value === 'white-black' || value === 'black-white' || value === 'wood-black' || value === 'mdf-custom';
}

export function sanitizeHexColor(value: unknown, fallback = DEFAULT_MDF_SURFACE_COLOR): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

/**
 * Computes a realistic visual stock thickness in mm for the 3D preview.
 * Uses the user's configured stockThickness when set; otherwise picks a
 * plausible board thickness (at least 12 mm and deeper than the max plunge).
 */
export function resolvePreviewStockThicknessMm(settings: Settings, result: PatternResult): number {
  if (settings.stockThickness > 0 && Number.isFinite(settings.stockThickness)) {
    return Math.max(2, settings.stockThickness);
  }
  const minSafe = Math.max(12, Math.ceil(result.maxDepth * 2.5 + 4));
  return Math.min(40, minSafe);
}

/** Deterministic fast PRNG for repeatable wood grain & MDF fiber textures. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawWoodSurface(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = mulberry32(4109);
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#cfa270');
  baseGrad.addColorStop(0.5, '#c2905c');
  baseGrad.addColorStop(1, '#c99864');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle plank bands & long organic grain lines running horizontally
  const bandCount = 5;
  for (let b = 0; b < bandCount; b++) {
    const y0 = (b / bandCount) * h;
    const bh = h / bandCount;
    const tint = b % 2 === 0 ? 'rgba(92, 56, 24, 0.055)' : 'rgba(255, 232, 198, 0.045)';
    ctx.fillStyle = tint;
    ctx.fillRect(0, y0, w, bh);
  }

  const lines = Math.min(360, Math.max(120, Math.round(h * 0.28)));
  for (let i = 0; i < lines; i++) {
    const baseY = (i / lines) * h + (rand() - 0.5) * 4;
    const amp = 1.5 + rand() * 5.5;
    const freq = (0.5 + rand() * 1.8) * Math.PI * 2;
    const phase = rand() * Math.PI * 2;
    const dark = rand() > 0.35;
    ctx.strokeStyle = dark
      ? `rgba(88, 52, 22, ${(0.04 + rand() * 0.1).toFixed(3)})`
      : `rgba(244, 214, 174, ${(0.04 + rand() * 0.08).toFixed(3)})`;
    ctx.lineWidth = 0.7 + rand() * 1.8;
    ctx.beginPath();
    const steps = 28;
    for (let s = 0; s <= steps; s++) {
      const px = (s / steps) * w;
      const py = baseY + Math.sin((s / steps) * freq + phase) * amp;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Fine wood pores
  const pores = Math.min(1800, Math.round((w * h) / 700));
  ctx.fillStyle = 'rgba(72, 42, 18, 0.11)';
  for (let i = 0; i < pores; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const pw = 4 + rand() * 16;
    ctx.fillRect(px, py, pw, 0.9);
  }
}

export function drawMdfTexture(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = mulberry32(9027);
  ctx.fillStyle = MDF_CORE_HEX;
  ctx.fillRect(0, 0, w, h);

  const specks = Math.min(4500, Math.round((w * h) / 220));
  for (let i = 0; i < specks; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const sz = 1 + rand() * 2.2;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(68, 49, 28, ${(0.08 + rand() * 0.12).toFixed(3)})`
      : `rgba(218, 194, 158, ${(0.07 + rand() * 0.11).toFixed(3)})`;
    ctx.fillRect(px, py, sz, sz * 0.8);
  }
}

export interface HalftoneTopCanvases {
  colorCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
}

/**
 * Generates paired high-resolution color and cone-depth bump canvases for the
 * machined top surface of the halftone board.
 */
export function buildHalftoneTopCanvases(
  settings: Settings,
  result: PatternResult,
  finish: HalftoneFinishId,
  mdfSurfaceColor: string,
  maxTexDim = 1536,
): HalftoneTopCanvases {
  const aspect = settings.width / settings.height;
  const width = aspect >= 1 ? maxTexDim : Math.max(256, Math.round(maxTexDim * aspect));
  const height = aspect >= 1 ? Math.max(256, Math.round(maxTexDim / aspect)) : maxTexDim;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  // 1. Paint flat top surface
  if (finish === 'white-black') {
    cCtx.fillStyle = '#f2f4f5';
    cCtx.fillRect(0, 0, width, height);
  } else if (finish === 'black-white') {
    cCtx.fillStyle = '#171a1f';
    cCtx.fillRect(0, 0, width, height);
  } else if (finish === 'wood-black') {
    drawWoodSurface(cCtx, width, height);
  } else {
    cCtx.fillStyle = sanitizeHexColor(mdfSurfaceColor);
    cCtx.fillRect(0, 0, width, height);
  }

  // Flat top of bump map = 255 (highest surface)
  bCtx.fillStyle = '#ffffff';
  bCtx.fillRect(0, 0, width, height);

  const pxPerMmX = width / settings.width;
  const pxPerMmY = height / settings.height;
  const pxPerMm = (pxPerMmX + pxPerMmY) / 2;

  // Hole rim / deep colors for realistic V-bit conical shading
  const holePalette =
    finish === 'white-black'
      ? { rim: '#272c33', mid: '#14171b', tip: '#07090b' }
      : finish === 'black-white'
        ? { rim: '#f5f7f9', mid: '#dfe5ea', tip: '#bcc5ce' }
        : finish === 'wood-black'
          ? { rim: '#26201b', mid: '#13100e', tip: '#070605' }
          : { rim: '#b49670', mid: MDF_CORE_HEX, tip: MDF_CORE_SHADOW_HEX };

  // Optional carved border groove
  if (settings.border && settings.borderThickness > 0) {
    const t = settings.borderThickness * pxPerMm;
    const r = Math.min(settings.cornerRadius * pxPerMm, width / 2, height / 2);
    cCtx.fillStyle = holePalette.mid;
    cCtx.beginPath();
    cCtx.roundRect(0, 0, width, height, r);
    cCtx.roundRect(t, t, width - 2 * t, height - 2 * t, Math.max(0, r - t));
    cCtx.fill('evenodd');

    bCtx.fillStyle = '#555555';
    bCtx.beginPath();
    bCtx.roundRect(0, 0, width, height, r);
    bCtx.roundRect(t, t, width - 2 * t, height - 2 * t, Math.max(0, r - t));
    bCtx.fill('evenodd');
  }

  const maxDepth = Math.max(0.001, result.maxDepth || plungeDepth(settings.maxDiameter, settings.angle));

  // 2. Render every machined V-bit conical dimple onto both color and bump maps
  for (const h of result.holes) {
    const r = (h.diameter / 2) * pxPerMm;
    if (r <= 0.15) continue;
    const cx = h.x * pxPerMmX;
    const cy = h.y * pxPerMmY;

    // Color cone: slightly offset highlight inside the cone for crisp V-bit bevel feel
    if (r >= 2.2) {
      const grad = cCtx.createRadialGradient(cx - r * 0.18, cy - r * 0.18, r * 0.05, cx, cy, r);
      grad.addColorStop(0, holePalette.tip);
      grad.addColorStop(0.55, holePalette.mid);
      grad.addColorStop(1, holePalette.rim);
      cCtx.fillStyle = grad;
    } else {
      cCtx.fillStyle = holePalette.mid;
    }
    cCtx.beginPath();
    cCtx.arc(cx, cy, r, 0, Math.PI * 2);
    cCtx.fill();

    // Bump cone: true proportional plunge depth from rim (255) to tip
    const depth = plungeDepth(h.diameter, settings.angle);
    const depthNorm = Math.min(1, Math.max(0.08, depth / maxDepth));
    const tipGray = Math.round(255 * (1 - depthNorm * 0.92));
    if (r >= 1.5) {
      const bGrad = bCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
      bGrad.addColorStop(0, `rgb(${tipGray},${tipGray},${tipGray})`);
      bGrad.addColorStop(0.92, `rgb(${Math.min(255, tipGray + 150)},${Math.min(255, tipGray + 150)},${Math.min(255, tipGray + 150)})`);
      bGrad.addColorStop(1, '#ffffff');
      bCtx.fillStyle = bGrad;
    } else {
      bCtx.fillStyle = `rgb(${tipGray},${tipGray},${tipGray})`;
    }
    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  return { colorCanvas, bumpCanvas };
}

export function buildEdgeCanvas(finish: HalftoneFinishId): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  if (finish === 'mdf-custom') {
    drawMdfTexture(ctx, 256, 128);
  } else if (finish === 'wood-black') {
    drawWoodSurface(ctx, 256, 128);
  } else if (finish === 'white-black') {
    ctx.fillStyle = '#dde1e5';
    ctx.fillRect(0, 0, 256, 128);
  } else {
    ctx.fillStyle = '#111418';
    ctx.fillRect(0, 0, 256, 128);
  }
  return canvas;
}
