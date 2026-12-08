import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeftRight, Check, Crop, Maximize2, RotateCcw, X } from 'lucide-react';
import {
  clampCropRect,
  fitAspectCrop,
  fullImageCrop,
  isFullImageCrop,
  resizeCropRect,
  type CropHandle,
  type CropRect,
} from '@/lib/image-crop';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type AspectPresetId = 'free' | 'original' | 'stock' | '1:1' | '4:3' | '3:2' | '16:9';

interface DragState {
  handle: CropHandle;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startCrop: CropRect;
  scaleX: number;
  scaleY: number;
}

export interface ImageCropDialogProps {
  source: ImageBitmap;
  imageName: string;
  initialCrop: CropRect | null;
  mode: 'upload' | 'edit';
  stockWidthMm: number;
  stockHeightMm: number;
  unit: 'mm' | 'in';
  aspectLocked: boolean;
  hasBackgroundMask?: boolean;
  onApply: (crop: CropRect | null) => void;
  onCancel: () => void;
}

const fmtDim = (mm: number, unit: 'mm' | 'in') => (unit === 'in' ? (mm / 25.4).toFixed(2) : mm.toFixed(1));

export function ImageCropDialog({
  source,
  imageName,
  initialCrop,
  mode,
  stockWidthMm,
  stockHeightMm,
  unit,
  aspectLocked,
  hasBackgroundMask = false,
  onApply,
  onCancel,
}: ImageCropDialogProps) {
  const [crop, setCrop] = useState<CropRect>(() =>
    initialCrop
      ? clampCropRect(initialCrop, source.width, source.height)
      : fullImageCrop(source.width, source.height),
  );
  const [preset, setPreset] = useState<AspectPresetId>('free');
  const [swapped, setSwapped] = useState(false);

  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const previewSize = useMemo(() => {
    const maxDim = 2048;
    const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
    return {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(source.height * scale)),
    };
  }, [source]);

  const originalAspect = source.width / source.height;
  const stockAspect = stockWidthMm > 0 && stockHeightMm > 0 ? stockWidthMm / stockHeightMm : originalAspect;

  const activeAspect = useMemo<number | null>(() => {
    let base: number | null = null;
    switch (preset) {
      case 'free':
        return null;
      case 'original':
        base = originalAspect;
        break;
      case 'stock':
        base = stockAspect;
        break;
      case '1:1':
        return 1;
      case '4:3':
        base = 4 / 3;
        break;
      case '3:2':
        base = 3 / 2;
        break;
      case '16:9':
        base = 16 / 9;
        break;
    }
    if (!base) return null;
    return swapped ? 1 / base : base;
  }, [preset, swapped, originalAspect, stockAspect]);

  // Draw the source image as soon as the portal-mounted canvas is attached (and whenever source changes)
  useEffect(() => {
    if (!canvasEl) return;
    canvasEl.width = previewSize.width;
    canvasEl.height = previewSize.height;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, previewSize.width, previewSize.height);
    ctx.drawImage(source, 0, 0, previewSize.width, previewSize.height);
  }, [canvasEl, source, previewSize]);

  const applyPreset = (nextPreset: AspectPresetId, nextSwapped = false) => {
    setPreset(nextPreset);
    setSwapped(nextSwapped);
    if (nextPreset === 'free') return;

    let base: number;
    if (nextPreset === 'original') base = originalAspect;
    else if (nextPreset === 'stock') base = stockAspect;
    else if (nextPreset === '1:1') base = 1;
    else if (nextPreset === '4:3') base = 4 / 3;
    else if (nextPreset === '3:2') base = 3 / 2;
    else base = 16 / 9;

    const targetAspect = nextSwapped ? 1 / base : base;
    setCrop((prev) =>
      fitAspectCrop(
        source.width,
        source.height,
        targetAspect,
        { cx: prev.x + prev.width / 2, cy: prev.y + prev.height / 2 },
      ),
    );
  };

  const toggleSwap = () => {
    if (preset === 'free' || preset === '1:1') return;
    applyPreset(preset, !swapped);
  };

  const resetFull = () => {
    setPreset('free');
    setSwapped(false);
    setCrop(fullImageCrop(source.width, source.height));
  };

  const startDrag = (handle: CropHandle, e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const box = overlayRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      handle,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: crop,
      scaleX: source.width / box.width,
      scaleY: source.height / box.height,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startClientX) * drag.scaleX;
    const dy = (e.clientY - drag.startClientY) * drag.scaleY;
    setCrop(
      resizeCropRect(
        drag.startCrop,
        drag.handle,
        dx,
        dy,
        source.width,
        source.height,
        activeAspect,
      ),
    );
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore if capture already released
    }
  };

  const isFull = isFullImageCrop(crop, source.width, source.height);
  const leftPct = (crop.x / source.width) * 100;
  const topPct = (crop.y / source.height) * 100;
  const widthPct = (crop.width / source.width) * 100;
  const heightPct = (crop.height / source.height) * 100;

  const previewHeightMm = aspectLocked
    ? stockWidthMm / (crop.width / crop.height)
    : stockHeightMm;

  const presets: { id: AspectPresetId; label: string }[] = [
    { id: 'free', label: 'Free' },
    { id: 'original', label: 'Original' },
    { id: 'stock', label: 'Stock ratio' },
    { id: '1:1', label: '1:1' },
    { id: '4:3', label: '4:3' },
    { id: '3:2', label: '3:2' },
    { id: '16:9', label: '16:9' },
  ];

  const handles: { id: Exclude<CropHandle, 'move'>; className: string; label: string }[] = [
    { id: 'nw', className: '-top-2 -left-2 cursor-nwse-resize', label: 'Resize top-left corner' },
    { id: 'ne', className: '-top-2 -right-2 cursor-nesw-resize', label: 'Resize top-right corner' },
    { id: 'sw', className: '-bottom-2 -left-2 cursor-nesw-resize', label: 'Resize bottom-left corner' },
    { id: 'se', className: '-bottom-2 -right-2 cursor-nwse-resize', label: 'Resize bottom-right corner' },
    { id: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize', label: 'Resize top edge' },
    { id: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize', label: 'Resize bottom edge' },
    { id: 'w', className: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize', label: 'Resize left edge' },
    { id: 'e', className: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize', label: 'Resize right edge' },
  ];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        data-testid="dialog-image-crop"
        className="w-[min(96vw,880px)] max-w-none max-h-[92dvh] flex flex-col gap-0 p-0 bg-[#101317] border-[#262c35] text-[#e3e9ee] rounded-[3px] overflow-hidden [&>button]:hidden"
      >
        <DialogHeader className="px-4 py-3 border-b border-[#262c35] bg-[#0d1216] flex-row items-center justify-between space-y-0">
          <div className="min-w-0">
            <DialogTitle className="flex items-center gap-2 text-[14px] font-semibold text-[#e3e9ee]">
              <Crop className="h-4 w-4 text-[#00b9b3] shrink-0" />
              {mode === 'upload' ? 'Crop uploaded image (optional)' : 'Crop image'}
            </DialogTitle>
            <DialogDescription className="text-[11.5px] text-[#8b98a5] truncate mt-0.5">
              {mode === 'upload'
                ? `Drag the frame to focus on your subject, or continue with the full image · ${imageName}`
                : `Adjust the crop area from the original upload without losing resolution · ${imageName}`}
            </DialogDescription>
          </div>
          <button
            type="button"
            data-testid="button-crop-close"
            onClick={onCancel}
            aria-label="Close crop dialog"
            className="h-8 w-8 shrink-0 grid place-items-center rounded-[2px] border border-[#262c35] text-[#8b98a5] hover:text-[#e3e9ee] hover:border-[#3b4552]"
          >
            <X className="h-4 w-4" />
          </button>
        </DialogHeader>

        {/* Aspect ratio toolbar */}
        <div className="px-4 py-2.5 border-b border-[#262c35] bg-[#0e1318] flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] uppercase tracking-[0.1em] text-[#8b98a5] mr-1">Aspect</span>
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              data-testid={`button-crop-preset-${p.id}`}
              onClick={() => applyPreset(p.id, false)}
              className={cn(
                'h-7 px-2.5 rounded-[2px] border text-[11.5px] font-medium transition-colors',
                preset === p.id
                  ? 'bg-[#00b9b3] border-[#00b9b3] text-[#04201f] font-semibold'
                  : 'border-[#262c35] bg-[#0b1014] text-[#9aa6b2] hover:text-[#e3e9ee] hover:border-[#3b4552]',
              )}
            >
              {p.label}
            </button>
          ))}
          {preset !== 'free' && preset !== '1:1' && (
            <button
              type="button"
              data-testid="button-crop-swap"
              onClick={toggleSwap}
              title="Swap landscape and portrait orientation"
              className="h-7 px-2 inline-flex items-center gap-1 rounded-[2px] border border-[#262c35] bg-[#0b1014] text-[11px] text-[#9aa6b2] hover:text-[#00d2ca] hover:border-[#00b9b3]/50"
            >
              <ArrowLeftRight className="h-3 w-3" /> Flip
            </button>
          )}
          <button
            type="button"
            data-testid="button-crop-reset"
            disabled={isFull && preset === 'free'}
            onClick={resetFull}
            className="ml-auto h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[2px] border border-[#262c35] bg-[#0b1014] text-[11px] text-[#9aa6b2] hover:text-[#e3e9ee] disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <RotateCcw className="h-3 w-3" /> Full image
          </button>
        </div>

        {/* Interactive crop workspace */}
        <div className="flex-1 min-h-[260px] bg-[#080c10] p-4 sm:p-6 grid place-items-center overflow-hidden select-none">
          <div
            ref={overlayRef}
            data-testid="crop-stage"
            className="relative inline-block max-w-full max-h-[54dvh] leading-none"
            style={{ aspectRatio: `${source.width} / ${source.height}` }}
          >
            <canvas
              ref={setCanvasEl}
              width={previewSize.width}
              height={previewSize.height}
              className="block max-w-full max-h-[54dvh] w-auto h-auto rounded-[1px]"
            />

            {/* Dimmed masks around the active crop rectangle */}
            <div className="pointer-events-none absolute inset-0">
              <div
                className="absolute top-0 left-0 right-0 bg-[#040a0e]/70"
                style={{ height: `${topPct}%` }}
              />
              <div
                className="absolute bottom-0 left-0 right-0 bg-[#040a0e]/70"
                style={{ height: `${Math.max(0, 100 - topPct - heightPct)}%` }}
              />
              <div
                className="absolute left-0 bg-[#040a0e]/70"
                style={{ top: `${topPct}%`, height: `${heightPct}%`, width: `${leftPct}%` }}
              />
              <div
                className="absolute right-0 bg-[#040a0e]/70"
                style={{
                  top: `${topPct}%`,
                  height: `${heightPct}%`,
                  width: `${Math.max(0, 100 - leftPct - widthPct)}%`,
                }}
              />
            </div>

            {/* Active draggable crop frame */}
            <div
              data-testid="crop-frame"
              role="application"
              aria-label="Crop selection area"
              onPointerDown={(e) => startDrag('move', e)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="absolute border-2 border-[#00b9b3] shadow-[0_0_0_1px_rgba(4,10,14,0.8)] cursor-move touch-none"
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
              }}
            >
              {/* Rule-of-thirds guides */}
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/25" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/25" />
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/25" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/25" />
              </div>

              {/* Resize handles */}
              {handles.map((h) => {
                const isCorner = h.id.length === 2;
                return (
                  <button
                    key={h.id}
                    type="button"
                    data-testid={`crop-handle-${h.id}`}
                    aria-label={h.label}
                    onPointerDown={(e) => startDrag(h.id, e)}
                    onPointerMove={onPointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className={cn(
                      'absolute grid place-items-center touch-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-white',
                      isCorner ? 'h-4 w-4' : 'h-3.5 w-3.5',
                      h.className,
                    )}
                  >
                    <span
                      className={cn(
                        'block rounded-[1px] bg-[#00d2ca] border border-[#04201f] shadow',
                        isCorner ? 'h-3 w-3' : 'h-2.5 w-2.5',
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Status + Actions footer */}
        <div className="px-4 py-3 border-t border-[#262c35] bg-[#0d1216] flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-[#c4ced7]">
              <span data-testid="text-crop-pixels">
                Selection: {crop.width} × {crop.height} px
              </span>
              <span className="text-[#56636f]">|</span>
              <span data-testid="text-crop-physical" className="text-[#8b98a5]">
                Output: {fmtDim(stockWidthMm, unit)} × {fmtDim(previewHeightMm, unit)} {unit}
              </span>
            </div>
            {hasBackgroundMask && (
              <p className="text-[11px] text-[#f0b04a]">
                Changing the crop clears your current background removal mask.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {mode === 'upload' ? (
              <>
                <button
                  type="button"
                  data-testid="button-crop-skip"
                  onClick={() => onApply(null)}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-[2px] border border-[#323a45] bg-[#141a21] text-[12px] font-medium text-[#d6dee5] hover:border-[#00b9b3]/60 hover:text-white transition-colors"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-[#8b98a5]" /> Use full image
                </button>
                <button
                  type="button"
                  data-testid="button-crop-apply"
                  onClick={() => onApply(isFull ? null : crop)}
                  className="h-9 px-4 inline-flex items-center gap-1.5 rounded-[2px] bg-[#00b9b3] text-[#04201f] text-[12px] font-semibold hover:brightness-110 transition"
                >
                  <Check className="h-3.5 w-3.5" /> {isFull ? 'Continue' : 'Apply crop'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="button-crop-cancel"
                  onClick={onCancel}
                  className="h-9 px-3 rounded-[2px] border border-[#262c35] text-[12px] text-[#9aa6b2] hover:text-[#e3e9ee] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="button-crop-apply"
                  onClick={() => onApply(isFull ? null : crop)}
                  className="h-9 px-4 inline-flex items-center gap-1.5 rounded-[2px] bg-[#00b9b3] text-[#04201f] text-[12px] font-semibold hover:brightness-110 transition"
                >
                  <Check className="h-3.5 w-3.5" /> {isFull ? 'Use full image' : 'Apply crop'}
                </button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
