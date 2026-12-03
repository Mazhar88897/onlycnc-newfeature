/** Background opacity: 0 keeps the original pixel, 255 removes it. */
export interface BackgroundMask {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export function validateMask(mask: BackgroundMask): void {
  if (!Number.isInteger(mask.width) || !Number.isInteger(mask.height) ||
      mask.width < 1 || mask.height < 1 || mask.data.length !== mask.width * mask.height) {
    throw new Error('The background selection does not match the image.');
  }
}

export function cloneMask(mask: BackgroundMask): BackgroundMask {
  return { width: mask.width, height: mask.height, data: mask.data.slice() };
}

/** Paint a continuous, round-ended stroke, even when pointer events are far apart. */
export function paintMask(
  mask: BackgroundMask, fromX: number, fromY: number, toX: number, toY: number,
  radius: number, remove: boolean,
): void {
  validateMask(mask);
  if (![fromX, fromY, toX, toY, radius].every(Number.isFinite) || radius <= 0) return;
  const dx = toX - fromX, dy = toY - fromY, lengthSquared = dx * dx + dy * dy;
  const minX = Math.max(0, Math.floor(Math.min(fromX, toX) - radius));
  const maxX = Math.min(mask.width - 1, Math.ceil(Math.max(fromX, toX) + radius));
  const minY = Math.max(0, Math.floor(Math.min(fromY, toY) - radius));
  const maxY = Math.min(mask.height - 1, Math.ceil(Math.max(fromY, toY) + radius));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - fromX) * dx + (y - fromY) * dy) / lengthSquared));
      if ((x - fromX - t * dx) ** 2 + (y - fromY - t * dy) ** 2 <= radius ** 2) {
        mask.data[y * mask.width + x] = remove ? 255 : 0;
      }
    }
  }
}

/** Retain original transparency: restoring a mask never invents image pixels. */
export function maskedAlpha(originalAlpha: number, removal: number): number {
  return Math.round(originalAlpha * (255 - removal) / 255);
}

export function prepareMaskImage(source: ImageBitmap, maxEdge = 1600): ImageData {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Image editing is not supported in this browser.');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Apply a reviewed mask at the original image resolution without changing its size. */
export async function applyBackgroundMask(source: ImageBitmap, mask: BackgroundMask): Promise<ImageBitmap> {
  validateMask(mask);
  const alpha = document.createElement('canvas');
  alpha.width = mask.width;
  alpha.height = mask.height;
  const alphaCtx = alpha.getContext('2d');
  if (!alphaCtx) throw new Error('Image editing is not supported in this browser.');
  const pixels = alphaCtx.createImageData(mask.width, mask.height);
  for (let i = 0; i < mask.data.length; i++) pixels.data[i * 4 + 3] = 255 - mask.data[i]!;
  alphaCtx.putImageData(pixels, 0, 0);
  const result = document.createElement('canvas');
  result.width = source.width;
  result.height = source.height;
  const ctx = result.getContext('2d');
  if (!ctx) throw new Error('Image editing is not supported in this browser.');
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(alpha, 0, 0, result.width, result.height);
  return createImageBitmap(result);
}
