export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export const DEFAULT_MIN_CROP_PX = 24;

export function fullImageCrop(imgWidth: number, imgHeight: number): CropRect {
  const w = Math.max(1, Math.round(imgWidth));
  const h = Math.max(1, Math.round(imgHeight));
  return { x: 0, y: 0, width: w, height: h };
}

export function isFullImageCrop(crop: CropRect | null, imgWidth: number, imgHeight: number): boolean {
  if (!crop) return true;
  const w = Math.max(1, Math.round(imgWidth));
  const h = Math.max(1, Math.round(imgHeight));
  return crop.x <= 0 && crop.y <= 0 && crop.width >= w && crop.height >= h;
}

export function clampCropRect(
  crop: CropRect,
  imgWidth: number,
  imgHeight: number,
  minSize = DEFAULT_MIN_CROP_PX,
): CropRect {
  const maxW = Math.max(1, Math.round(imgWidth));
  const maxH = Math.max(1, Math.round(imgHeight));
  const minW = Math.min(maxW, Math.max(1, Math.round(minSize)));
  const minH = Math.min(maxH, Math.max(1, Math.round(minSize)));

  const width = Math.min(maxW, Math.max(minW, Math.round(crop.width)));
  const height = Math.min(maxH, Math.max(minH, Math.round(crop.height)));
  const x = Math.min(maxW - width, Math.max(0, Math.round(crop.x)));
  const y = Math.min(maxH - height, Math.max(0, Math.round(crop.y)));

  return { x, y, width, height };
}

/**
 * Computes the largest crop rectangle inside [imgWidth, imgHeight] matching `aspect` (width / height),
 * centered on `anchor` (defaults to the center of the image) and clamped within image bounds.
 */
export function fitAspectCrop(
  imgWidth: number,
  imgHeight: number,
  aspect: number,
  anchor?: { cx: number; cy: number },
  maxBounds?: { width: number; height: number },
): CropRect {
  const maxW = Math.max(1, Math.round(imgWidth));
  const maxH = Math.max(1, Math.round(imgHeight));
  if (!(aspect > 0) || !Number.isFinite(aspect)) {
    return fullImageCrop(maxW, maxH);
  }

  const limitW = maxBounds ? Math.min(maxW, Math.max(1, maxBounds.width)) : maxW;
  const limitH = maxBounds ? Math.min(maxH, Math.max(1, maxBounds.height)) : maxH;

  let width: number;
  let height: number;
  if (limitW / limitH > aspect) {
    height = limitH;
    width = height * aspect;
  } else {
    width = limitW;
    height = width / aspect;
  }

  const cx = anchor ? anchor.cx : maxW / 2;
  const cy = anchor ? anchor.cy : maxH / 2;

  return clampCropRect(
    {
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
    },
    maxW,
    maxH,
    1,
  );
}

/**
 * Applies a pointer drag delta (in source image pixels) to `start` using `handle`,
 * optionally preserving `aspectLock` (width / height), strictly clamped within image bounds.
 */
export function resizeCropRect(
  start: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  imgWidth: number,
  imgHeight: number,
  aspectLock: number | null,
  minSize = DEFAULT_MIN_CROP_PX,
): CropRect {
  const maxW = Math.max(1, Math.round(imgWidth));
  const maxH = Math.max(1, Math.round(imgHeight));
  const minW = Math.min(maxW, Math.max(1, Math.round(minSize)));
  const minH = Math.min(maxH, Math.max(1, Math.round(minSize)));

  if (handle === 'move') {
    return {
      x: Math.min(maxW - start.width, Math.max(0, Math.round(start.x + dx))),
      y: Math.min(maxH - start.height, Math.max(0, Math.round(start.y + dy))),
      width: start.width,
      height: start.height,
    };
  }

  const left0 = start.x;
  const top0 = start.y;
  const right0 = start.x + start.width;
  const bottom0 = start.y + start.height;

  if (!aspectLock || !(aspectLock > 0) || !Number.isFinite(aspectLock)) {
    let left = left0;
    let right = right0;
    let top = top0;
    let bottom = bottom0;

    if (handle.includes('w')) left = Math.min(right0 - minW, Math.max(0, left0 + dx));
    if (handle.includes('e')) right = Math.max(left0 + minW, Math.min(maxW, right0 + dx));
    if (handle.includes('n')) top = Math.min(bottom0 - minH, Math.max(0, top0 + dy));
    if (handle.includes('s')) bottom = Math.max(top0 + minH, Math.min(maxH, bottom0 + dy));

    return clampCropRect(
      { x: left, y: top, width: right - left, height: bottom - top },
      maxW,
      maxH,
      minSize,
    );
  }

  // Aspect-locked resizing
  const minLockedW = Math.min(maxW, Math.max(minW, minH * aspectLock));
  const minLockedH = minLockedW / aspectLock;

  if (handle === 'n' || handle === 's') {
    const cx = (left0 + right0) / 2;
    const rawH = handle === 'n' ? bottom0 - (top0 + dy) : (bottom0 + dy) - top0;
    const availH = handle === 'n' ? bottom0 : maxH - top0;
    const availW = 2 * Math.min(cx, maxW - cx);
    const maxLockedH = Math.min(availH, availW / aspectLock);
    const height = Math.max(Math.min(minLockedH, maxLockedH), Math.min(maxLockedH, rawH));
    const width = height * aspectLock;
    const y = handle === 'n' ? bottom0 - height : top0;
    return clampCropRect({ x: cx - width / 2, y, width, height }, maxW, maxH, 1);
  }

  if (handle === 'e' || handle === 'w') {
    const cy = (top0 + bottom0) / 2;
    const rawW = handle === 'w' ? right0 - (left0 + dx) : (right0 + dx) - left0;
    const availW = handle === 'w' ? right0 : maxW - left0;
    const availH = 2 * Math.min(cy, maxH - cy);
    const maxLockedW = Math.min(availW, availH * aspectLock);
    const width = Math.max(Math.min(minLockedW, maxLockedW), Math.min(maxLockedW, rawW));
    const height = width / aspectLock;
    const x = handle === 'w' ? right0 - width : left0;
    return clampCropRect({ x, y: cy - height / 2, width, height }, maxW, maxH, 1);
  }

  // Corner handles: anchor opposite corner
  const anchorX = handle.includes('w') ? right0 : left0;
  const anchorY = handle.includes('n') ? bottom0 : top0;
  const availW = handle.includes('w') ? anchorX : maxW - anchorX;
  const availH = handle.includes('n') ? anchorY : maxH - anchorY;
  const maxLockedW = Math.min(availW, availH * aspectLock);

  const rawW = handle.includes('w') ? anchorX - (left0 + dx) : (right0 + dx) - anchorX;
  const rawH = handle.includes('n') ? anchorY - (top0 + dy) : (bottom0 + dy) - anchorY;

  // Use whichever axis moved further proportionally so dragging feels natural
  const candidateW = Math.abs(dx) >= Math.abs(dy) * aspectLock ? rawW : rawH * aspectLock;
  const width = Math.max(Math.min(minLockedW, maxLockedW), Math.min(maxLockedW, candidateW));
  const height = width / aspectLock;

  const x = handle.includes('w') ? anchorX - width : anchorX;
  const y = handle.includes('n') ? anchorY - height : anchorY;

  return clampCropRect({ x, y, width, height }, maxW, maxH, 1);
}

/**
 * Creates a cropped ImageBitmap from `source` in browser memory, preserving transparency.
 */
export async function cropImageBitmap(source: ImageBitmap, crop: CropRect): Promise<ImageBitmap> {
  const safe = clampCropRect(crop, source.width, source.height, 1);
  if (isFullImageCrop(safe, source.width, source.height)) {
    return source;
  }
  const canvas = document.createElement('canvas');
  canvas.width = safe.width;
  canvas.height = safe.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create canvas context for cropping.');
  }
  ctx.drawImage(
    source,
    safe.x,
    safe.y,
    safe.width,
    safe.height,
    0,
    0,
    safe.width,
    safe.height,
  );
  return createImageBitmap(canvas);
}
