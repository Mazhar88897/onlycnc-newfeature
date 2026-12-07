import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Clock3,
  Eraser,
  LoaderCircle,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import {
  applyBackgroundMask,
  cloneMask,
  paintMask,
  prepareMaskImage,
  type BackgroundMask,
} from '@/lib/background-mask';
import { detectBackground, type DetectionProgress } from '@/lib/background-detection';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type BrushMode = 'remove' | 'restore';
type PreviewMode = 'edit' | 'result';
type DetectionState = 'preparing' | 'detecting' | 'ready' | 'error';

const MAX_UNDO = 12;

function isCompatibleMask(mask: BackgroundMask | null, width: number, height: number): mask is BackgroundMask {
  return !!mask && mask.width === width && mask.height === height && mask.data.length === width * height;
}

function drawCanvases(
  pixels: ImageData | null,
  mask: BackgroundMask | null,
  editor: HTMLCanvasElement | null,
  result: HTMLCanvasElement | null,
) {
  if (!pixels || !mask) return;
  const { width, height, data } = pixels;

  if (editor) {
    if (editor.width !== width || editor.height !== height) {
      editor.width = width;
      editor.height = height;
    }
    const ctx = editor.getContext('2d');
    if (ctx) {
      const shown = new ImageData(new Uint8ClampedArray(data), width, height);
      for (let i = 0; i < mask.data.length; i++) {
        const amount = mask.data[i]!;
        if (!amount) continue;
        const alpha = (amount / 255) * 0.48;
        const at = i * 4;
        shown.data[at] = Math.round(shown.data[at]! * (1 - alpha) + 0 * alpha);
        shown.data[at + 1] = Math.round(shown.data[at + 1]! * (1 - alpha) + 210 * alpha);
        shown.data[at + 2] = Math.round(shown.data[at + 2]! * (1 - alpha) + 199 * alpha);
      }
      ctx.putImageData(shown, 0, 0);
    }
  }

  if (result) {
    if (result.width !== width || result.height !== height) {
      result.width = width;
      result.height = height;
    }
    const ctx = result.getContext('2d');
    if (ctx) {
      const shown = new ImageData(new Uint8ClampedArray(data), width, height);
      for (let i = 0; i < mask.data.length; i++) {
        shown.data[i * 4 + 3] = Math.round(shown.data[i * 4 + 3]! * (255 - mask.data[i]!) / 255);
      }
      ctx.putImageData(shown, 0, 0);
    }
  }
}

function countRemoved(mask: BackgroundMask | null) {
  if (!mask) return 0;
  let removed = 0;
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i]! >= 250) removed++;
  return removed;
}

function Button({
  children,
  onClick,
  disabled,
  active = false,
  className = '',
  testId,
  label,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  testId?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-[2px] border px-3 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3]/70 disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? 'border-[#00b9b3] bg-[#00b9b3]/15 text-[#26d8d0]'
          : 'border-[#303945] bg-[#0b1014] text-[#aab6c1] hover:border-[#00b9b3]/60 hover:text-[#e3e9ee]'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export interface BackgroundRemovalDialogProps {
  source: ImageBitmap;
  initialMask: BackgroundMask | null;
  onApply: (image: ImageBitmap, mask: BackgroundMask) => void;
  onClose: () => void;
}

export function BackgroundRemovalDialog({
  source,
  initialMask,
  onApply,
  onClose,
}: BackgroundRemovalDialogProps) {
  const [pixels, setPixels] = useState<ImageData | null>(null);
  const [mask, setMask] = useState<BackgroundMask | null>(null);
  const [detectionState, setDetectionState] = useState<DetectionState>('preparing');
  const [progress, setProgress] = useState<DetectionProgress>({ message: 'Preparing image for editing…' });
  const [error, setError] = useState<string | null>(null);
  const [brush, setBrush] = useState<BrushMode>('remove');
  const [brushSize, setBrushSize] = useState(36);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('edit');
  const [version, setVersion] = useState(0);
  const [undoCount, setUndoCount] = useState(0);
  const [manualEdits, setManualEdits] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const pixelsRef = useRef<ImageData | null>(null);
  const maskRef = useRef<BackgroundMask | null>(null);
  const baselineRef = useRef<BackgroundMask | null>(null);
  const editorRef = useRef<HTMLCanvasElement>(null);
  const resultRef = useRef<HTMLCanvasElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const undoRef = useRef<BackgroundMask[]>([]);
  const strokeRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    before: BackgroundMask;
  } | null>(null);
  const mountedRef = useRef(true);
  const applyingRef = useRef(false);

  const publishMask = useCallback((next: BackgroundMask | null) => {
    maskRef.current = next;
    setMask(next);
    setVersion((value) => value + 1);
  }, []);

  const runDetection = useCallback(async (imagePixels: ImageData, controller: AbortController) => {
    setDetectionState('detecting');
    setError(null);
    setProgress({ message: 'Starting automatic background estimate…' });
    abortRef.current = controller;
    try {
      const detected = await detectBackground(imagePixels, (nextProgress) => {
        if (!controller.signal.aborted && mountedRef.current) setProgress(nextProgress);
      }, controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      const accepted = cloneMask(detected);
      baselineRef.current = cloneMask(accepted);
      undoRef.current = [];
      setUndoCount(0);
      setManualEdits(false);
      publishMask(accepted);
      setDetectionState('ready');
      setProgress({ message: 'Automatic estimate ready. Inspect the edges before applying.' });
    } catch (caught) {
      if (controller.signal.aborted || !mountedRef.current) return;
      const message = caught instanceof Error ? caught.message : 'Automatic detection failed. Select the background manually.';
      setError(message);
      setDetectionState('error');
      setProgress({ message: 'Automatic estimate unavailable.' });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [publishMask]);

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    let disposed = false;
    setDetectionState('preparing');
    setProgress({ message: 'Preparing image for editing…' });
    setError(null);
    pixelsRef.current = null;
    maskRef.current = null;
    baselineRef.current = null;
    undoRef.current = [];
    setPixels(null);
    publishMask(null);

    try {
      const prepared = prepareMaskImage(source);
      if (disposed) return () => {};
      pixelsRef.current = prepared;
      setPixels(prepared);
      if (isCompatibleMask(initialMask, prepared.width, prepared.height)) {
        const existing = cloneMask(initialMask);
        baselineRef.current = cloneMask(existing);
        maskRef.current = existing;
        setMask(existing);
        setDetectionState('ready');
        setProgress({ message: 'Saved background selection loaded. Review it before applying.' });
      } else {
        // Show the original photo immediately while the detector downloads/runs.
        publishMask({
          width: prepared.width,
          height: prepared.height,
          data: new Uint8ClampedArray(prepared.width * prepared.height),
        });
        void runDetection(prepared, controller);
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not prepare this image for editing.';
      setError(message);
      setDetectionState('error');
      setProgress({ message: 'Image preparation failed.' });
    }

    return () => {
      disposed = true;
      mountedRef.current = false;
      controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
    };
  }, [source, initialMask, publishMask, runDetection]);

  useEffect(() => {
    drawCanvases(pixelsRef.current, maskRef.current, editorRef.current, resultRef.current);
  }, [pixels, version]);

  const enterManualMode = useCallback(() => {
    if (applyingRef.current) return;
    const wasDetecting = detectionState === 'detecting' || detectionState === 'preparing';
    abortRef.current?.abort();
    abortRef.current = null;
    setError(null);
    setDetectionState('ready');
    if (!maskRef.current || wasDetecting) {
      const currentPixels = pixelsRef.current;
      if (currentPixels) {
        const blank: BackgroundMask = {
          width: currentPixels.width,
          height: currentPixels.height,
          data: new Uint8ClampedArray(currentPixels.width * currentPixels.height),
        };
        baselineRef.current = cloneMask(blank);
        undoRef.current = [];
        setUndoCount(0);
        setManualEdits(false);
        publishMask(blank);
      }
    }
    setProgress({
      message: wasDetecting
        ? 'Automatic estimate stopped. The selection is clear; paint areas to remove.'
        : 'Manual editing is ready. Paint the areas to remove or restore.',
    });
  }, [detectionState, publishMask]);

  const chooseBrush = useCallback((nextBrush: BrushMode) => {
    if ((!maskRef.current && pixelsRef.current) || detectionState !== 'ready') enterManualMode();
    setBrush(nextBrush);
    setPreviewMode('edit');
  }, [detectionState, enterManualMode]);

  const retryDetection = useCallback(() => {
    if (!pixelsRef.current || detectionState === 'detecting' || manualEdits || applyingRef.current) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    void runDetection(pixelsRef.current, controller);
  }, [detectionState, manualEdits, runDetection]);

  const toMaskPoint = (event: PointerEvent<HTMLCanvasElement>) => {
    const currentMask = maskRef.current;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!currentMask || !bounds.width || !bounds.height) return null;
    return {
      x: Math.max(0, Math.min(currentMask.width - 1, (event.clientX - bounds.left) * currentMask.width / bounds.width)),
      y: Math.max(0, Math.min(currentMask.height - 1, (event.clientY - bounds.top) * currentMask.height / bounds.height)),
    };
  };

  const paintAt = (fromX: number, fromY: number, toX: number, toY: number) => {
    const current = maskRef.current;
    const currentPixels = pixelsRef.current;
    if (!current || !currentPixels) return;
    const scale = current.width / source.width;
    paintMask(
      current,
      fromX,
      fromY,
      toX,
      toY,
      Math.max(1, brushSize * scale / 2),
      brush === 'remove',
    );
    drawCanvases(currentPixels, current, editorRef.current, resultRef.current);
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (applying || !maskRef.current || detectionState !== 'ready' || !event.isPrimary || event.button !== 0) return;
    const point = toMaskPoint(event);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    strokeRef.current = {
      pointerId: event.pointerId,
      lastX: point.x,
      lastY: point.y,
      before: cloneMask(maskRef.current),
    };
    paintAt(point.x, point.y, point.x, point.y);
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const stroke = strokeRef.current;
    if (!stroke || stroke.pointerId !== event.pointerId) return;
    const point = toMaskPoint(event);
    if (!point) return;
    event.preventDefault();
    paintAt(stroke.lastX, stroke.lastY, point.x, point.y);
    stroke.lastX = point.x;
    stroke.lastY = point.y;
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const stroke = strokeRef.current;
    if (!stroke || stroke.pointerId !== event.pointerId) return;
    strokeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const history = undoRef.current;
    history.push(stroke.before);
    if (history.length > MAX_UNDO) history.shift();
    setUndoCount(history.length);
    setManualEdits(true);
    setVersion((value) => value + 1);
  };

  const undo = () => {
    const previous = undoRef.current.pop();
    if (!previous) return;
    publishMask(previous);
    setUndoCount(undoRef.current.length);
    setManualEdits(undoRef.current.length > 0);
  };

  const resetSelection = () => {
    if (!baselineRef.current || applying) return;
    undoRef.current = [];
    setUndoCount(0);
    setManualEdits(false);
    publishMask(cloneMask(baselineRef.current));
  };

  const apply = async () => {
    const currentMask = maskRef.current;
    if (!currentMask || countRemoved(currentMask) >= currentMask.data.length || applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    setApplyError(null);
    try {
      const output = await applyBackgroundMask(source, currentMask);
      if (!mountedRef.current) {
        output.close();
        return;
      }
      onApply(output, cloneMask(currentMask));
    } catch (caught) {
      if (mountedRef.current) {
        setApplyError(caught instanceof Error ? caught.message : 'Could not apply the selection. Your edits are still here.');
      }
    } finally {
      applyingRef.current = false;
      if (mountedRef.current) setApplying(false);
    }
  };

  const removedCount = countRemoved(mask);
  const blankSelection = !!mask && removedCount >= mask.data.length;
  const percentRemoved = mask?.data.length ? Math.round(removedCount * 100 / mask.data.length) : 0;
  const busy = detectionState === 'preparing' || detectionState === 'detecting';
  const aspectRatio = pixels ? `${pixels.width} / ${pixels.height}` : `${source.width} / ${source.height}`;
  const aspectValue = pixels ? pixels.width / pixels.height : source.width / source.height;
  const canvasFrameStyle = {
    aspectRatio,
    width: `min(100%, calc(42dvh * ${aspectValue}))`,
  };
  const close = () => {
    if (!applyingRef.current) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        data-testid="dialog-background-removal"
        onEscapeKeyDown={(event) => {
          if (applyingRef.current) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (applyingRef.current) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (applyingRef.current) event.preventDefault();
        }}
        className="!flex !max-h-[calc(100dvh-24px)] !w-[calc(100vw-20px)] !max-w-[1080px] !flex-col !gap-0 !overflow-hidden !rounded-[3px] !border-[#303945] !bg-[#101317] !p-0 !text-[#e3e9ee] shadow-2xl"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className="shrink-0 border-b border-[#262c35] px-4 py-3 pr-14 text-left sm:px-5">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center border border-[#00b9b3]/35 bg-[#00b9b3]/10 text-[#00d2ca]">
                <Eraser className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <DialogTitle className="text-[14px] font-semibold tracking-[0.01em] text-[#e3e9ee]">Remove background</DialogTitle>
                <DialogDescription className="mt-1 text-[10.5px] leading-snug text-[#768492]">
                  Review the estimate, then refine the selection for your drilled artwork.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex shrink-0 justify-center gap-1 border-b border-[#303945] bg-[#101317] p-1 lg:hidden">
            <button
              type="button"
              data-testid="button-background-edit"
              aria-pressed={previewMode === 'edit'}
              onClick={() => setPreviewMode('edit')}
              className={`min-h-8 px-3 text-[10px] transition-colors ${previewMode === 'edit' ? 'bg-[#00b9b3]/15 text-[#22d2ca]' : 'text-[#8996a2] hover:text-white'}`}
            >Selection</button>
            <button
              type="button"
              data-testid="button-background-result"
              aria-pressed={previewMode === 'result'}
              onClick={() => setPreviewMode('result')}
              className={`min-h-8 px-3 text-[10px] transition-colors ${previewMode === 'result' ? 'bg-[#00b9b3]/15 text-[#22d2ca]' : 'text-[#8996a2] hover:text-white'}`}
            >Result preview</button>
          </div>

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
            {busy && (
              <div
                data-testid="status-background-estimate-loading"
                role="status"
                aria-live="polite"
                className="mx-3 mt-3 flex items-start gap-3 border border-[#e3a73b]/45 bg-[#e3a73b]/[0.09] px-3 py-2.5 sm:mx-4"
              >
                <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-[#f0b04a]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold text-[#f0c36f]">Background removal may take a few seconds</p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#b8c4ce]">
                    On first use, the detector may need to download before it can finish. Your photo stays on this device, and you can stop the estimate to edit manually at any time.
                  </p>
                </div>
              </div>
            )}
            <div className="grid gap-3 p-3 sm:gap-4 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(240px,0.78fr)]">
              <section className={`${previewMode === 'result' ? 'hidden lg:block' : ''} min-w-0`}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8d9aa7]">Selection</h3>
                    <p className="mt-0.5 text-[10px] text-[#5f6c78]">Teal overlay marks pixels to remove.</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#73818e]">
                    {pixels ? `${pixels.width} × ${pixels.height}` : `${source.width} × ${source.height}`} px
                  </span>
                </div>
                <div className="relative overflow-hidden border border-[#303945] bg-[#0b1014]">
                  <div
                    className="mx-auto max-h-[42dvh] max-w-full"
                    style={canvasFrameStyle}
                  >
                    <canvas
                      ref={editorRef}
                      data-testid="canvas-background-editor"
                      aria-label="Background selection editor. Drag to paint with the selected brush. Use arrow keys only on brush controls."
                      aria-describedby="background-canvas-instructions"
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerUp}
                      className={`h-full w-full touch-none object-contain ${applying ? 'cursor-wait' : 'cursor-crosshair'}`}
                    />
                  </div>
                  {busy && (
                    <div className="absolute inset-x-0 bottom-0 border-t border-[#303945] bg-[#101317]/95 px-3 py-2">
                      <div className="flex items-center gap-2 text-[10.5px] text-[#b8c4ce]" role="status">
                        <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-[#00b9b3]" />
                        <span className="min-w-0">{progress.message}</span>
                      </div>
                      {typeof progress.percent === 'number' && (
                        <div className="mt-2 h-1 overflow-hidden bg-[#252d36]" aria-label={`Automatic estimate ${progress.percent}% complete`}>
                          <div className="h-full bg-[#00b9b3] transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(100, progress.percent))}%` }} />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <p id="background-canvas-instructions" className="mt-2 text-[10px] leading-relaxed text-[#667482]">
                  Drag across the image to paint. Remove adds to the teal area; Restore protects detail. Brush size is measured in source-image pixels.
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    testId="button-background-remove-brush"
                    active={brush === 'remove'}
                    onClick={() => chooseBrush('remove')}
                    disabled={applying || !pixels}
                  >
                    <Eraser className="h-3.5 w-3.5" /> Remove
                  </Button>
                  <Button
                    testId="button-background-restore-brush"
                    active={brush === 'restore'}
                    onClick={() => chooseBrush('restore')}
                    disabled={applying || !pixels}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                  <Button
                    testId="button-background-undo"
                    onClick={undo}
                    disabled={!undoCount || applying}
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                    {undoCount > 0 && <span className="font-mono text-[9px] text-[#71808c]">{undoCount}</span>}
                  </Button>
                  <Button
                    testId="button-background-reset"
                    onClick={resetSelection}
                    disabled={!mask || !baselineRef.current || applying || (!manualEdits && detectionState === 'ready')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset selection
                  </Button>
                </div>

                <div className="mt-3 flex items-center gap-3 border-t border-[#262c35] pt-3">
                  <label htmlFor="background-brush-size" className="shrink-0 text-[10.5px] text-[#84919d]">Brush size</label>
                  <input
                    id="background-brush-size"
                    data-testid="slider-background-brush"
                    type="range"
                    min={8}
                    max={Math.max(160, Math.min(420, Math.round(Math.max(source.width, source.height) / 2)))}
                    step={2}
                    value={brushSize}
                    onChange={(event) => setBrushSize(Number(event.target.value))}
                    disabled={applying}
                    aria-valuetext={`${brushSize} source pixels`}
                    className="rng min-w-0 flex-1"
                  />
                  <span className="w-12 shrink-0 text-right font-mono text-[10px] tabular-nums text-[#b4c0ca]">{brushSize} px</span>
                </div>
              </section>

              <section className={`${previewMode === 'edit' ? 'hidden lg:block' : ''} min-w-0`}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8d9aa7]">Cutout preview</h3>
                    <p className="mt-0.5 text-[10px] text-[#5f6c78]">Transparent areas appear over this checkerboard.</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#73818e]">{percentRemoved}% removed</span>
                </div>
                <div
                  className="overflow-hidden border border-[#303945] bg-[#0b1014]"
                  style={{
                    backgroundImage: 'linear-gradient(45deg, #202730 25%, transparent 25%), linear-gradient(-45deg, #202730 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #202730 75%), linear-gradient(-45deg, transparent 75%, #202730 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
                  }}
                >
                  <div className="mx-auto max-h-[42dvh] max-w-full" style={canvasFrameStyle}>
                    <canvas
                      ref={resultRef}
                      data-testid="canvas-background-result"
                      aria-label="Preview of the transparent image after removing the selected background"
                      className="h-full w-full object-contain"
                    />
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2 border border-[#303945] bg-[#0c1116] px-2.5 py-2">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${busy ? 'animate-pulse bg-[#f0b04a]' : error ? 'bg-[#ef6a5e]' : 'bg-[#00b9b3]'}`} />
                    <p data-testid="text-background-status" role="status" aria-live="polite" className="min-w-0 text-[10.5px] leading-snug text-[#acb8c2]">
                      {applyError ? `Apply failed: ${applyError}` : error ?? progress.message}
                    </p>
                  </div>
                  {error && (
                    <p className="text-[10px] leading-relaxed text-[#85929e]">
                      You can still use the Remove and Restore brushes. Automatic detection never changes or uploads your original photo.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {(busy || error) && (
                      <Button
                        testId="button-background-manual"
                        onClick={enterManualMode}
                        disabled={!pixels || applying}
                        className="min-h-8 px-2.5"
                      >
                        <Eraser className="h-3 w-3" /> {busy ? 'Stop and edit manually' : 'Edit manually'}
                      </Button>
                    )}
                    <Button
                      testId="button-background-retry"
                      onClick={retryDetection}
                      disabled={!pixels || busy || manualEdits || applying}
                      className="min-h-8 px-2.5"
                    >
                      Retry estimate
                    </Button>
                    {manualEdits && (
                      <span className="text-[9.5px] text-[#72808d]">Reset your edits to retry the estimate.</span>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>

          <footer className="shrink-0 border-t border-[#262c35] bg-[#0e1216] px-3 py-3 sm:px-5">
            {blankSelection && (
              <div className="mb-2 flex items-center gap-2 text-[10.5px] text-[#f0b04a]" role="alert">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                The entire image is selected for removal. Restore some pixels before applying.
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-[9.5px] leading-snug text-[#667482]">
                <span className="hidden h-1.5 w-1.5 shrink-0 rounded-full bg-[#00b9b3] sm:block" />
                  <span>Photos stay on this device. Detection works best on people; inspect complex objects and edges before applying.</span>
              </div>
              <div className="flex w-full shrink-0 gap-2 sm:w-auto">
                <Button testId="button-background-cancel" onClick={close} disabled={applying} className="flex-1 sm:flex-none">
                  <X className="h-3.5 w-3.5" /> Cancel
                </Button>
                <button
                  type="button"
                  data-testid="button-background-apply"
                  onClick={apply}
                  disabled={!mask || busy || blankSelection || applying || detectionState !== 'ready'}
                  aria-busy={applying}
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-[2px] border border-[#00b9b3] bg-[#00b9b3] px-4 text-[11.5px] font-semibold text-[#062422] transition-colors hover:bg-[#18cec6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3]/70 disabled:cursor-not-allowed disabled:border-[#33434a] disabled:bg-[#263139] disabled:text-[#71808a] sm:flex-none"
                >
                  {applying ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {applying ? 'Applying…' : 'Apply cutout'}
                </button>
              </div>
            </div>
            {applyError && <p className="mt-2 text-[10.5px] text-[#ef8b80]" role="alert">{applyError}</p>}
          </footer>
        </div>

      </DialogContent>
    </Dialog>
  );
}
