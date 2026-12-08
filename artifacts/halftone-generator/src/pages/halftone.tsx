import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Contrast,
  Crop,
  Download,
  HelpCircle,
  ImageUp,
  Info,
  Link2,
  Link2Off,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  Square,
  WandSparkles,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  MAX_HOLE_DIAMETER_MM,
  MIN_MAX_HOLE_DIAMETER_MM,
  clampMaxHoleDiameter,
  createSvg,
  generatePattern,
  plungeDepth,
  processImage,
  type PatternResult,
  type Settings,
} from '@/lib/halftone';
import { createSampleImage } from '@/lib/sample';
import { recommendFromImage } from '@/lib/recommend';
import { MIN_PITCH_MM, PITCH_SLIDER_MAX_MM, MAX_GAP_PERCENT, gapPercentage, withPitch, withGapPercentage, effectiveMaxDiameter } from '@/lib/spacing';
import { cn } from '@/lib/utils';
import { BackgroundRemovalDialog } from '@/components/background-removal-dialog';
import type { BackgroundMask } from '@/lib/background-mask';
import { ImageCropDialog } from '@/components/image-crop-dialog';
import { cropImageBitmap, type CropRect } from '@/lib/image-crop';
import { HalftoneGuideDialog } from '@/components/halftone-guide-dialog';
import { BrandWordmark, ToolSwitcher } from '@/components/tool-switcher';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DEFAULT_MDF_SURFACE_COLOR,
  HALFTONE_FINISHES,
  MDF_SURFACE_SWATCHES,
  isHalftoneFinishId,
  sanitizeHexColor,
  type HalftoneFinishId,
} from '@/lib/halftone-3d';

const HalftonePreview3D = lazy(() => import('@/components/halftone-preview-3d'));

type Unit = 'mm' | 'in';
type View = 'source' | 'gray' | 'halftone';
type PreviewMode = '2d' | '3d';

const DRAFT_KEY = 'only-cncs:halftone-draft:v1';
const ANGLE_PRESETS = [30, 45, 60, 90, 120];
const HEAVY_HOLES = 25000;
const TEAL = '#00b9b3';

interface HalftoneDraft {
  settings: Settings;
  unit: Unit;
  lock: boolean;
  view: View;
  finish?: HalftoneFinishId;
  mdfSurfaceColor?: string;
  previewInverted: boolean;
  lastPhotoName?: string;
}

function readHalftoneDraft(): { draft: HalftoneDraft | null; error: string | null } {
  if (typeof window === 'undefined') return { draft: null, error: null };
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return { draft: null, error: null };
    const parsed = JSON.parse(raw) as Partial<HalftoneDraft>;
    if (!parsed || typeof parsed !== 'object' || !parsed.settings) return { draft: null, error: null };
    const { borderThickness: _legacyBorderThickness, ...cleanSettings } = parsed.settings as Settings & { borderThickness?: unknown };
    const merged: Settings = { ...DEFAULT_SETTINGS, ...cleanSettings };
    if (validate(merged)) return { draft: null, error: null };
    const unit: Unit = parsed.unit === 'in' ? 'in' : 'mm';
    const view: View = parsed.view === 'source' || parsed.view === 'gray' || parsed.view === 'halftone' ? parsed.view : 'halftone';
    return {
      draft: {
        settings: merged,
        unit,
        lock: typeof parsed.lock === 'boolean' ? parsed.lock : true,
        view,
        finish: isHalftoneFinishId(parsed.finish) ? parsed.finish : 'white-black',
        mdfSurfaceColor: sanitizeHexColor(parsed.mdfSurfaceColor),
        previewInverted: Boolean(parsed.previewInverted),
        lastPhotoName: typeof parsed.lastPhotoName === 'string' ? parsed.lastPhotoName : undefined,
      },
      error: null,
    };
  } catch {
    return { draft: null, error: 'Browser storage is unavailable, so settings cannot be autosaved.' };
  }
}

const toU = (mm: number, u: Unit) => (u === 'in' ? mm / 25.4 : mm);
const fromU = (v: number, u: Unit) => (u === 'in' ? v * 25.4 : v);
const fmt = (mm: number, u: Unit) => (u === 'in' ? (mm / 25.4).toFixed(3) : mm.toFixed(2));

function validate(s: Settings): string | null {
  if (!(s.width > 0) || !(s.height > 0)) return 'Width and height must be greater than zero.';
  if (!(s.pitch > 0)) return 'Pitch must be greater than zero.';
  if (!(s.maxDiameter > 0) || s.maxDiameter > MAX_HOLE_DIAMETER_MM) return 'Max hole diameter must be greater than zero and no larger than 25 mm.';
  if (s.gap < 0) return 'Edge gap cannot be negative.';
  if (!(s.angle > 0 && s.angle < 180)) return 'V-bit angle must be between 0 and 180 degrees.';
  if (s.border && (s.borderGap < 0 || s.cornerRadius < 0)) return 'Border values cannot be negative.';
  return null;
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

function Section({
  title, children, aside, collapsible = false, defaultOpen = true, summary, testId,
}: {
  title: string; children: ReactNode; aside?: ReactNode; collapsible?: boolean; defaultOpen?: boolean; summary?: string; testId?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section data-testid={testId} className="shrink-0 overflow-hidden rounded-lg border border-border/60 bg-[#0d1216]">
      <header className={cn('flex items-center justify-between gap-2 bg-muted/20 px-3 min-h-9', (!collapsible || open) && 'border-b border-border/60')}>
        {collapsible ? (
          <button
            type="button"
            data-testid={testId ? `toggle-${testId}` : undefined}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00b9b3]"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
              <span className="truncate text-xs font-semibold uppercase tracking-wider text-foreground/85">{title}</span>
            </span>
            {summary && !open && <span className="truncate font-mono text-[11px] text-muted-foreground">{summary}</span>}
          </button>
        ) : (
          <h2 className="py-2 text-xs font-semibold uppercase tracking-wider text-foreground/85">{title}</h2>
        )}
        {aside}
      </header>
      {(!collapsible || open) && <div className="p-3 space-y-3">{children}</div>}
    </section>
  );
}

function NumField({
  label, value, onCommit, suffix, step = 0.1, min, max, disabled, testId, digits = 3,
}: {
  label: string; value: number; onCommit: (v: number) => void; suffix?: string; step?: number;
  min?: number; max?: number; disabled?: boolean; testId: string; digits?: number;
}) {
  const [text, setText] = useState(String(+value.toFixed(digits)));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(+value.toFixed(digits)));
  }, [value, digits]);

  const nudge = (direction: -1 | 1) => {
    const parsed = parseFloat(text);
    const base = Number.isFinite(parsed) ? parsed : value;
    let next = base + direction * step;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    next = Number(next.toFixed(Math.max(digits, 4)));
    setText(String(+next.toFixed(digits)));
    onCommit(next);
  };

  const canDown = !disabled && (min === undefined || value - step >= min - 1e-10);
  const canUp = !disabled && (max === undefined || value + step <= max + 1e-10);

  return (
    <div className={cn('block min-w-0', disabled && 'opacity-40')}>
      <span className="block text-xs font-medium text-[#9aa6b2] mb-1 truncate">{label}</span>
      <div className="flex h-9 items-center overflow-hidden rounded-md border border-[#262c35] bg-muted/50 transition-colors focus-within:border-[#00b9b3] focus-within:ring-1 focus-within:ring-[#00b9b3]/40">
        <input
          data-testid={testId}
          type="number"
          inputMode="decimal"
          disabled={disabled}
          step={step}
          min={min}
          max={max}
          value={text}
          onFocus={() => (focused.current = true)}
          onBlur={() => {
            focused.current = false;
            setText(String(+value.toFixed(digits)));
          }}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseFloat(e.target.value);
            if (Number.isFinite(n) && (min === undefined || n >= min)) {
              const bounded = max === undefined ? n : Math.min(n, max);
              if (bounded !== n) setText(String(+bounded.toFixed(digits)));
              onCommit(bounded);
            }
          }}
          className="w-full min-w-0 bg-transparent px-2.5 font-mono text-[13px] text-[#e3e9ee] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        {suffix && <span className="pr-2 font-mono text-[11px] text-[#7d8b9a]">{suffix}</span>}
        <span className="flex h-full shrink-0 flex-col border-l border-[#262c35]">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Increase ${label}`}
            title={`Increase ${label}`}
            data-testid={`button-step-up-${testId}`}
            disabled={!canUp}
            onClick={() => nudge(1)}
            className="grid h-1/2 w-6 flex-1 place-items-center text-[#8a96a3] transition-colors hover:bg-[#00b9b3]/15 hover:text-[#5fe0db] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Decrease ${label}`}
            title={`Decrease ${label}`}
            data-testid={`button-step-down-${testId}`}
            disabled={!canDown}
            onClick={() => nudge(-1)}
            className="grid h-1/2 w-6 flex-1 place-items-center border-t border-[#262c35]/70 text-[#8a96a3] transition-colors hover:bg-[#00b9b3]/15 hover:text-[#5fe0db] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        </span>
      </div>
    </div>
  );
}

function SliderField({
  label, value, min, max, step, onChange, display, disabled, testId,
}: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
  display: string; disabled?: boolean; testId: string;
}) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn(disabled && 'opacity-40')}>
      <div className="flex items-baseline justify-between mb-0.5">
        <span className="text-[11px] text-[#7d8b9a]">{label}</span>
        <span className="font-mono text-[11.5px] text-[#d6dee5]" data-testid={`value-${testId}`}>{display}</span>
      </div>
      <input
        data-testid={`slider-${testId}`}
        type="range"
        aria-label={label}
        aria-valuetext={display}
        className="rng"
        style={{ ['--p' as string]: `${p}%` }}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-left group"
    >
      <span className="text-xs font-medium text-[#c4ced7]">{label}</span>
      <span className={cn('relative h-4 w-7 shrink-0 rounded-full border transition-colors', checked ? 'bg-[#00b9b3] border-[#00b9b3]' : 'bg-[#0b1014] border-[#323a45]')}>
        <span className={cn('absolute top-[2px] h-2.5 w-2.5 rounded-full bg-[#e8eef3] transition-transform duration-150', checked ? 'translate-x-[13px]' : 'translate-x-[2px]')} />
      </span>
    </button>
  );
}

function Segmented<const T extends string>({ value, options, onChange, testId, size = 'md' }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId: string; size?: 'sm' | 'md';
}) {
  return (
    <div className="flex rounded-md border border-[#262c35] bg-muted/30 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-testid={`${testId}-${o.value}`}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-sm font-medium transition-colors whitespace-nowrap',
            size === 'sm' ? 'px-2 h-6 text-[11px]' : 'px-2 h-7 text-xs',
            value === o.value ? 'bg-[#00b9b3] text-[#04201f] shadow-sm' : 'text-[#8b98a5] hover:text-[#e3e9ee] hover:bg-white/[0.03]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const UnitSegmented = Segmented<Unit>;
const ViewSegmented = Segmented<View>;

function Stat({ label, value, testId, warn }: { label: string; value: string; testId: string; warn?: boolean }) {
  return (
    <div className="px-3 py-2 border-r border-b border-[#262c35]">
      <div className="text-[10.5px] uppercase tracking-[0.1em] text-[#8b98a5]">{label}</div>
      <div data-testid={testId} className={cn('font-mono text-[13px] mt-0.5 tabular-nums', warn ? 'text-[#f0b04a]' : 'text-[#e3e9ee]')}>{value}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

interface Computed {
  gray: ImageData;
  result: PatternResult;
  settings: Settings;
  source: ImageBitmap;
}

export default function HalftonePage() {
  useEffect(() => {
    const previousTitle = document.title;
    const title = 'Only CNCs · Halftone Generator';
    const description = 'Convert photos into dimensionally accurate halftone SVGs for CNC V-bit plunge drilling. Browser-only, by Only CNCs.';
    const updates = [
      ['meta[name="description"]', description],
      ['meta[property="og:title"]', title],
      ['meta[property="og:description"]', description],
      ['meta[name="twitter:title"]', title],
      ['meta[name="twitter:description"]', description],
    ].map(([selector, content]) => {
      const element = document.querySelector<HTMLMetaElement>(selector);
      const previous = element?.content;
      if (element) element.content = content;
      return { element, previous };
    });
    document.title = title;
    return () => {
      document.title = previousTitle;
      for (const { element, previous } of updates) {
        if (element && previous !== undefined) element.content = previous;
      }
    };
  }, []);

  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [unit, setUnit] = useState<Unit>('mm');
  const [lock, setLock] = useState(true);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [originalImage, setOriginalImage] = useState<ImageBitmap | null>(null);
  const [rawUploadedImage, setRawUploadedImage] = useState<ImageBitmap | null>(null);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{ bitmap: ImageBitmap; name: string } | null>(null);
  const [cropEditorOpen, setCropEditorOpen] = useState(false);
  const [backgroundMask, setBackgroundMask] = useState<BackgroundMask | null>(null);
  const [backgroundEditorOpen, setBackgroundEditorOpen] = useState(false);
  const [imageName, setImageName] = useState('');
  const [isSample, setIsSample] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [computed, setComputed] = useState<Computed | null>(null);
  const [computeError, setComputeError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [view, setView] = useState<View>('halftone');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('2d');
  const [finish, setFinish] = useState<HalftoneFinishId>('white-black');
  const [mdfSurfaceColor, setMdfSurfaceColor] = useState<string>(DEFAULT_MDF_SURFACE_COLOR);
  const [previewInverted, setPreviewInverted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [recommendation, setRecommendation] = useState<{ previous: Settings; applied: Settings; explanation: string } | null>(null);
  const [recommendationInfoOpen, setRecommendationInfoOpen] = useState(false);
  const [recommendError, setRecommendError] = useState<string | null>(null);
  const [recommending, setRecommending] = useState(false);
  const [recommendationMode, setRecommendationMode] = useState<'full' | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'settings' | 'preview'>('settings');
  const [draftBanner, setDraftBanner] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const draftLoadedRef = useRef(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latestInputs = useRef({ image, settings });
  latestInputs.current = { image, settings };

  const aspect = image ? image.width / image.height : settings.width / settings.height;
  const invalid = validate(settings);
  const gapPercent = gapPercentage(settings);
  const spacingMaxDiameter = effectiveMaxDiameter(settings);
  const pitchSliderMax = Math.max(PITCH_SLIDER_MAX_MM, settings.pitch);
  const updatePitch = (pitch: number) => setSettings(s => withPitch(s, pitch));
  const updateGapPercent = (percentage: number) => setSettings(s => withGapPercentage(s, percentage));

  const set = useCallback(<K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v })), []);

  /* --- image loading --- */
  const adoptImage = useCallback((
    bmp: ImageBitmap,
    name: string,
    sample: boolean,
    opts?: { rawSource?: ImageBitmap | null; crop?: CropRect | null },
  ) => {
    setRecommendation(null);
    setRecommendError(null);
    setImage(bmp);
    setOriginalImage(bmp);
    setRawUploadedImage(sample ? null : (opts?.rawSource ?? bmp));
    setCropRect(sample ? null : (opts?.crop ?? null));
    setPendingUpload(null);
    setCropEditorOpen(false);
    setBackgroundMask(null);
    setBackgroundEditorOpen(false);
    setImageName(name);
    setIsSample(sample);
    setLoadError(null);
    setZoom(1);
    setSettings((s) => ({ ...s, height: +(s.width / (bmp.width / bmp.height)).toFixed(3) }));
  }, []);

  const loadFile = useCallback(async (file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      setLoadError('Unsupported file. Use PNG, JPG or WebP.');
      return;
    }
    try {
      const bmp = await createImageBitmap(file);
      setLoadError(null);
      setPendingUpload({ bitmap: bmp, name: file.name });
    } catch {
      setLoadError('Could not decode that image. Try another file.');
    }
  }, []);

  const applyPendingCrop = useCallback(async (nextCrop: CropRect | null) => {
    if (!pendingUpload) return;
    const { bitmap, name } = pendingUpload;
    try {
      const finalBmp = nextCrop ? await cropImageBitmap(bitmap, nextCrop) : bitmap;
      adoptImage(finalBmp, name, false, { rawSource: bitmap, crop: nextCrop });
    } catch {
      setLoadError('Could not crop that image. Using full image instead.');
      adoptImage(bitmap, name, false, { rawSource: bitmap, crop: null });
    }
  }, [pendingUpload, adoptImage]);

  const applyEditedCrop = useCallback(async (nextCrop: CropRect | null) => {
    if (!rawUploadedImage) return;
    try {
      const finalBmp = nextCrop ? await cropImageBitmap(rawUploadedImage, nextCrop) : rawUploadedImage;
      setImage(finalBmp);
      setOriginalImage(finalBmp);
      setCropRect(nextCrop);
      setBackgroundMask(null);
      setRecommendation(null);
      setRecommendError(null);
      setCropEditorOpen(false);
      setZoom(1);
      if (lock) {
        setSettings((s) => ({ ...s, height: +(s.width / (finalBmp.width / finalBmp.height)).toFixed(3) }));
      }
    } catch {
      setLoadError('Could not apply crop to that image.');
      setCropEditorOpen(false);
    }
  }, [rawUploadedImage, lock]);

  const loadSample = useCallback(async () => {
    try {
      adoptImage(await createSampleImage(), 'Sample test pattern', true);
    } catch {
      setLoadError('Could not create the sample image.');
    }
  }, [adoptImage]);

  useEffect(() => {
    if (draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    const { draft, error } = readHalftoneDraft();
    if (error) setStorageError(error);
    if (draft) {
      setSettings(draft.settings);
      setUnit(draft.unit);
      setLock(draft.lock);
      setView(draft.view);
      if (draft.finish) setFinish(draft.finish);
      if (draft.mdfSurfaceColor) setMdfSurfaceColor(draft.mdfSurfaceColor);
      setPreviewInverted(draft.previewInverted);
      const isModified =
        draft.unit !== 'mm' ||
        draft.previewInverted ||
        Boolean(draft.lastPhotoName) ||
        JSON.stringify({ ...draft.settings, height: DEFAULT_SETTINGS.height }) !== JSON.stringify(DEFAULT_SETTINGS);
      if (isModified) {
        setDraftBanner(
          draft.lastPhotoName
            ? `Restored your saved settings. Photos stay on your device — re-upload "${draft.lastPhotoName}" to continue with it.`
            : 'Restored your saved Halftone settings.',
        );
      }
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady || invalid) return;
    try {
      const payload: HalftoneDraft = {
        settings,
        unit,
        lock,
        view,
        finish,
        mdfSurfaceColor,
        previewInverted,
        lastPhotoName: !isSample && imageName ? imageName : undefined,
      };
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      setStorageError(null);
    } catch {
      setStorageError('Browser storage is full or blocked, so settings could not be autosaved.');
    }
  }, [draftReady, settings, unit, lock, view, finish, mdfSurfaceColor, previewInverted, isSample, imageName, invalid]);

  useEffect(() => {
    if (isSample || !image) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isSample, image]);

  useEffect(() => {
    loadSample();
  }, [loadSample]);

  /* --- debounced computation --- */
  useEffect(() => {
    if (!image || invalid) {
      setPending(false);
      return;
    }
    setPending(true);
    const t = window.setTimeout(() => {
      try {
        const gray = processImage(image, settings);
        const result = generatePattern(gray, settings);
        setComputed({ gray, result, settings, source: image });
        setComputeError(result.error ?? null);
      } catch (e) {
        setComputeError(e instanceof Error ? e.message : 'Halftone computation failed.');
        setComputed(null);
      }
      setPending(false);
    }, 180);
    return () => window.clearTimeout(t);
  }, [image, settings, invalid]);

  const stale = pending || !computed || computed.settings !== settings || computed.source !== image;
  const result = computed?.result;
  const canExport = !recommending && !stale && !invalid && !!result && !result.error && !computeError && result.holes.length > 0;

  /* --- workspace sizing --- */
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [previewMode]);

  const shown = computed?.settings ?? settings;
  const docAspect = view === 'halftone' ? shown.width / shown.height : aspect;
  const pad = 48;
  const fitW = Math.max(50, Math.min(box.w - pad * 2, (box.h - pad * 2) * docAspect));
  const dispW = fitW * zoom;
  const dispH = dispW / docAspect;

  /* --- draw --- */
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPx = 6000;
    const scale = Math.min(dpr, maxPx / Math.max(dispW, dispH));
    const pw = Math.max(1, Math.round(dispW * scale));
    const ph = Math.max(1, Math.round(dispH * scale));
    cv.width = pw;
    cv.height = ph;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, pw, ph);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pw, ph);
    if (view === 'source' && image) {
      ctx.filter = previewInverted ? 'invert(1)' : 'none';
      ctx.drawImage(image, 0, 0, pw, ph);
      return;
    }
    if (view === 'gray' && computed) {
      const tmp = document.createElement('canvas');
      tmp.width = computed.gray.width;
      tmp.height = computed.gray.height;
      tmp.getContext('2d')!.putImageData(computed.gray, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.filter = previewInverted ? 'invert(1)' : 'none';
      ctx.drawImage(tmp, 0, 0, pw, ph);
      return;
    }
    if (view === 'halftone' && computed) {
      const s = computed.settings;
      const k = pw / s.width; // px per mm
      const stock = previewInverted ? '#000000' : '#ffffff';
      const ink = previewInverted ? '#ffffff' : '#000000';
      ctx.fillStyle = stock;
      ctx.fillRect(0, 0, pw, ph);
      if (s.border) {
        const r = Math.min(s.cornerRadius * k, pw / 2, ph / 2);
        const lineW = Math.max(1.5, Math.min(3, k * 0.6));
        const half = lineW / 2;
        ctx.strokeStyle = TEAL;
        ctx.lineWidth = lineW;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.roundRect(half, half, pw - lineW, ph - lineW, Math.max(0, r - half));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = ink;
      ctx.beginPath();
      for (const h of computed.result.holes) {
        const r = (h.diameter / 2) * k;
        if (r <= 0) continue;
        ctx.moveTo(h.x * k + r, h.y * k);
        ctx.arc(h.x * k, h.y * k, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }, [computed, view, previewMode, previewInverted, dispW, dispH, image]);

  /* --- actions --- */
  const recommend = async () => {
    if (!image || invalid || recommending) return;
    setRecommending(true);
    setRecommendationMode('full');
    setRecommendError(null);
    // Yield a frame so the busy state paints before bounded browser analysis.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    try {
      if (latestInputs.current.image !== image || latestInputs.current.settings !== settings) return;
      const original = processImage(image, {
        ...settings, brightness: 0, contrast: 0, gamma: 1, blur: 0, invert: false,
      });
      const next = recommendFromImage(original, settings, { adjustMaxDiameter: true, adjustMaterialGap: true });
      setRecommendationInfoOpen(false);
      setRecommendation({ previous: settings, applied: next.settings, explanation: next.explanation });
      setSettings(next.settings);
      setView('halftone');
    } catch (error) {
      setRecommendError(error instanceof Error ? error.message : 'Could not analyse this image.');
    } finally {
      setRecommending(false);
      setRecommendationMode(null);
    }
  };

  const exportSvg = () => {
    if (!canExport || !result) return;
    try {
      const svg = createSvg(result, settings, unit);
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const base = (imageName || 'halftone').replace(/\.[^.]+$/, '').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
      a.href = url;
      a.download = `${base}-halftone-${fmt(settings.width, unit)}x${fmt(settings.height, unit)}${unit}.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setComputeError(e instanceof Error ? e.message : 'SVG export failed.');
    }
  };

  const reset = () => {
    setRecommendation(null);
    setRecommendError(null);
    setDraftBanner(null);
    setUnit('mm');
    setLock(true);
    setZoom(1);
    setPreviewMode('2d');
    setFinish('white-black');
    setMdfSurfaceColor(DEFAULT_MDF_SURFACE_COLOR);
    setSettings({ ...DEFAULT_SETTINGS, height: image ? +(DEFAULT_SETTINGS.width / (image.width / image.height)).toFixed(3) : DEFAULT_SETTINGS.height });
    try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  };

  const setWidth = (mm: number) => setSettings((s) => ({ ...s, width: mm, height: lock ? +(mm / aspect).toFixed(4) : s.height }));
  const setHeight = (mm: number) => setSettings((s) => ({ ...s, height: mm, width: lock ? +(mm * aspect).toFixed(4) : s.width }));

  const lenField = (label: string, k: keyof Settings, testId: string, opts?: { disabled?: boolean; min?: number }) => (
    <NumField
      label={label}
      testId={testId}
      value={toU(settings[k] as number, unit)}
      onCommit={(v) => set(k, fromU(v, unit) as never)}
      suffix={unit}
      step={unit === 'in' ? 0.01 : 0.1}
      min={opts?.min ?? 0}
      disabled={opts?.disabled}
      digits={unit === 'in' ? 4 : 3}
    />
  );

  const depthAt = (d: number) => {
    try {
      return plungeDepth(d, settings.angle);
    } catch {
      return NaN;
    }
  };
  const maxDepthPreview = depthAt(settings.maxDiameter);
  const stockWarn = settings.stockThickness > 0 && (result ? result.maxDepth : maxDepthPreview) > settings.stockThickness;
  const heavy = !!result && (result.holes.length > HEAVY_HOLES || result.candidateCount > HEAVY_HOLES);

  const recommendationControl = (
    <div className="space-y-2">
      <button
        type="button"
        data-testid="button-recommend-full-auto"
        onClick={recommend}
        disabled={!image || !!invalid || recommending}
        aria-busy={recommendationMode === 'full'}
        className="w-full min-h-9 py-2 px-2 flex items-center justify-center gap-2 border border-[#00b9b3]/60 bg-[#00b9b3]/10 text-[#00d2ca] rounded-md text-[12px] font-semibold hover:bg-[#00b9b3]/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <WandSparkles className="h-3.5 w-3.5 shrink-0" />
        {recommendationMode === 'full' ? 'Analysing image…' : 'Recommended Settings · Full Auto'}
      </button>
      <p className="text-[10.5px] leading-snug text-[#7d8b9a]">
        Recommends image settings, maximum hole size, dot spacing and material gap. Keeps output size and V-bit settings; check the physical gap and plunge depth.
      </p>
      {recommendError && <p role="alert" className="text-[11px] text-[#ef6a5e]">{recommendError}</p>}
      {recommendation && (
        <div className="space-y-2 text-[11px] leading-relaxed text-[#a4b2bf]">
          <p role="status" className="sr-only">Recommended settings applied.</p>
          <div className="flex items-center justify-between gap-2">
            <button type="button" data-testid="button-undo-recommend" onClick={() => {
              setSettings(recommendation.previous);
              setRecommendation(null);
              setRecommendError(null);
              setRecommendationInfoOpen(false);
            }} className="min-h-7 text-[#00d2ca] underline underline-offset-2 hover:text-white focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00d2ca]">Restore Previous Settings</button>
            <button
              type="button"
              data-testid="button-recommend-info"
              aria-expanded={recommendationInfoOpen}
              aria-controls="recommendation-information"
              onClick={() => setRecommendationInfoOpen((open) => !open)}
              className="min-h-7 shrink-0 text-[#00d2ca] underline underline-offset-2 hover:text-white focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00d2ca]"
            >More Information</button>
          </div>
          {recommendationInfoOpen && (
            <div id="recommendation-information" data-testid="text-recommendation-all" className="space-y-2 border-l-2 border-[#00b9b3] pl-2">
              <p>{recommendation.explanation}</p>
              {settings !== recommendation.applied && <p>Settings have been edited since the recommendation.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const status = invalid
    ? { tone: 'err', text: invalid }
    : computeError
      ? { tone: 'err', text: computeError }
      : !image
        ? { tone: 'idle', text: 'Load an image to begin' }
        : stale
          ? { tone: 'busy', text: 'Recalculating' }
          : { tone: 'ok', text: 'Ready to export' };

  const toneAdjusted = settings.brightness !== 0 || settings.contrast !== 0 || settings.gamma !== 1 || settings.blur !== 0 || settings.invert;
  const halftoneSummary = `Ø ${fmt(settings.maxDiameter, unit)} ${unit} · ${settings.layout}`;

  return (
    <div className="h-[100dvh] flex flex-col bg-[#0b1118] text-[#e3e9ee] overflow-hidden">
      {/* Top bar */}
      <header className="h-14 shrink-0 flex items-center gap-3 px-3 sm:px-4 border-b border-[#262c35] bg-[#101317]">
        <BrandWordmark />
        <div className="hidden sm:block h-7 w-px bg-[#262c35]" />
        <ToolSwitcher current="halftone" />
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <span
            data-testid="status-draft-state"
            title={!isSample && image ? 'Settings are saved locally; uploaded photos stay in browser memory and must be re-selected after reload.' : 'Settings are saved locally in this browser.'}
            className={cn(
              'hidden xl:inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]',
              storageError || (!isSample && image)
                ? 'border-[#e3a73b]/40 bg-[#e3a73b]/10 text-[#ecc98a]'
                : 'border-[#262c35] bg-[#0b0e12] text-[#8a96a3]',
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', storageError || (!isSample && image) ? 'bg-[#e3a73b]' : 'bg-[#00b9b3]')} />
            {storageError ? 'Not autosaved' : !isSample && image ? 'Settings saved · photo local only' : 'Settings saved locally'}
          </span>
          <UnitSegmented testId="toggle-unit" size="sm" value={unit} onChange={setUnit} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'in' }]} />
          <button data-testid="button-help" onClick={() => setHelpOpen(true)} className="h-8 px-2 flex items-center justify-center gap-1.5 border border-[#262c35] rounded-md text-[#9aa6b2] hover:text-[#00b9b3] hover:border-[#00b9b3]/50 transition-colors" aria-label="How to use">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline text-[11.5px]">How to use</span>
          </button>
          <button data-testid="button-reset" onClick={reset} title="Clear saved draft and reset settings" className="h-8 px-2.5 flex items-center gap-1.5 border border-[#262c35] rounded-md text-[12px] text-[#9aa6b2] hover:text-[#e3e9ee] transition-colors">
            <RotateCcw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      {/* Mobile Settings / Preview switcher */}
      <nav aria-label="Workspace panels" className="flex shrink-0 items-center gap-2 border-b border-[#262c35] bg-[#0e1217] p-2 md:hidden">
        {(['settings', 'preview'] as const).map((panel) => (
          <button
            key={panel}
            type="button"
            data-testid={`button-panel-${panel}`}
            aria-pressed={mobilePanel === panel}
            onClick={() => setMobilePanel(panel)}
            className={cn(
              'flex-1 h-9 rounded-md text-[13px] font-medium transition-colors',
              mobilePanel === panel ? 'bg-[#00b9b3] text-[#04201f]' : 'bg-[#161c24] text-[#c4ced7] border border-[#262c35]',
            )}
          >
            {panel === 'settings' ? 'Settings' : 'Preview'}
          </button>
        ))}
        <button
          type="button"
          data-testid="button-export-mobile"
          disabled={!canExport}
          onClick={exportSvg}
          className="h-9 px-3 shrink-0 inline-flex items-center gap-1.5 rounded-md bg-[#00b9b3] text-[#04201f] text-[12.5px] font-semibold disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <Download className="h-3.5 w-3.5" /> SVG
        </button>
      </nav>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* Settings panel */}
        <aside className={cn(
          mobilePanel === 'settings' ? 'flex' : 'hidden',
          'md:flex md:w-[350px] shrink-0 min-h-0 flex-1 md:flex-none flex-col overflow-y-auto thin-scroll bg-[#101317] border-r border-[#262c35] p-3 space-y-3 [&>*]:shrink-0',
        )}>
          {draftBanner && (
            <div data-testid="status-draft-banner" role="status" className="rounded-lg border border-[#00b9b3]/35 bg-[#00b9b3]/[0.07] px-2.5 py-2 text-[11px] leading-relaxed text-[#c4ced7] flex items-start justify-between gap-2">
              <span>{draftBanner}</span>
              <span className="flex shrink-0 gap-2">
                <button type="button" onClick={reset} className="text-[#5fe0db] underline">Clear</button>
                <button type="button" onClick={() => setDraftBanner(null)} className="text-[#8b98a5] underline">Dismiss</button>
              </span>
            </div>
          )}
          {storageError && (
            <div role="status" className="rounded-lg border border-[#e3a73b]/40 bg-[#e3a73b]/[0.07] px-2.5 py-2 text-[11px] text-[#ecc98a]">
              {storageError}
            </div>
          )}

          {/* 1. Upload */}
          <Section title="1. Image" aside={isSample ? <span className="text-[10px] uppercase tracking-[0.12em] text-[#f0b04a]" data-testid="badge-sample">Built-in sample</span> : null}>
            <button
              data-testid="button-upload"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) loadFile(f); }}
              className={cn('w-full flex items-center gap-3 p-2.5 border border-dashed rounded-md text-left transition-colors', dragOver ? 'border-[#00b9b3] bg-[#00b9b3]/5' : 'border-[#323a45] hover:border-[#00b9b3]/60')}
            >
              <span className="h-9 w-9 shrink-0 grid place-items-center bg-[#0b1014] border border-[#262c35] rounded-md"><ImageUp className="h-4 w-4 text-[#00b9b3]" /></span>
              <span className="min-w-0">
                <span className="block text-[12.5px] font-medium text-[#e3e9ee]">{image && !isSample ? 'Change image' : 'Upload image'}</span>
                <span className="block text-[11px] text-[#8b98a5] truncate font-mono" data-testid="text-image-name">
                  {image ? `${imageName} · ${image.width}×${image.height}px` : 'PNG, JPG or WebP · drop here'}
                </span>
              </span>
            </button>
            <input ref={fileRef} data-testid="input-file" type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; }} />
            {!isSample && rawUploadedImage && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="button-crop-image"
                    disabled={recommending}
                    onClick={() => setCropEditorOpen(true)}
                    className="min-h-8 flex items-center justify-center gap-1.5 rounded-md border border-[#323a45] bg-[#141a21] px-2 py-1.5 text-[11.5px] font-semibold text-[#d6dee5] hover:border-[#00b9b3]/60 hover:text-[#00d2ca] disabled:opacity-40 transition-colors"
                  >
                    <Crop className="h-3.5 w-3.5 shrink-0" />
                    {cropRect ? 'Edit crop' : 'Crop image'}
                  </button>
                  <button
                    type="button"
                    data-testid="button-remove-background"
                    disabled={recommending}
                    onClick={() => setBackgroundEditorOpen(true)}
                    className="min-h-8 flex items-center justify-center gap-1.5 rounded-md border border-[#00b9b3]/60 bg-[#00b9b3]/10 px-2 py-1.5 text-[11.5px] font-semibold text-[#00d2ca] hover:bg-[#00b9b3]/20 disabled:opacity-40 transition-colors"
                  >
                    <WandSparkles className="h-3.5 w-3.5 shrink-0" />
                    {backgroundMask ? 'Edit BG' : 'Remove BG'}
                  </button>
                </div>
                {(cropRect || backgroundMask) && (
                  <button
                    type="button"
                    data-testid="button-restore-original-image"
                    onClick={() => {
                      setImage(rawUploadedImage);
                      setOriginalImage(rawUploadedImage);
                      setCropRect(null);
                      setBackgroundMask(null);
                      setRecommendation(null);
                      setRecommendError(null);
                      if (lock) {
                        setSettings((s) => ({
                          ...s,
                          height: +(s.width / (rawUploadedImage.width / rawUploadedImage.height)).toFixed(3),
                        }));
                      }
                    }}
                    className="text-[11px] text-[#00d2ca] underline underline-offset-2 hover:text-white"
                  >
                    Restore original image
                  </button>
                )}
              </div>
            )}
            {!isSample && (
              <button data-testid="button-sample" onClick={loadSample} className="text-[11px] text-[#8b98a5] hover:text-[#00b9b3] underline underline-offset-2">Use built-in sample instead</button>
            )}
            {loadError && <p data-testid="text-load-error" className="text-[11px] text-[#ef6a5e]">{loadError}</p>}
          </Section>

          {/* 2. Output size & V-bit / stock */}
          <Section
            title="2. Size & V-bit"
            aside={
              <button data-testid="button-aspect-lock" onClick={() => setLock((l) => !l)} className={cn('flex items-center gap-1 text-[11px] transition-colors', lock ? 'text-[#00b9b3]' : 'text-[#8b98a5] hover:text-[#e3e9ee]')}>
                {lock ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />} {lock ? 'Ratio locked' : 'Ratio free'}
              </button>
            }
          >
            <div className="grid grid-cols-2 gap-2">
              <NumField testId="input-width" label="Width" value={toU(settings.width, unit)} onCommit={(v) => v > 0 && setWidth(fromU(v, unit))} suffix={unit} step={unit === 'in' ? 0.1 : 1} min={0} digits={unit === 'in' ? 4 : 2} />
              <NumField testId="input-height" label="Height" value={toU(settings.height, unit)} onCommit={(v) => v > 0 && setHeight(fromU(v, unit))} suffix={unit} step={unit === 'in' ? 0.1 : 1} min={0} digits={unit === 'in' ? 4 : 2} />
            </div>
            <Toggle testId="toggle-border" label="Border" checked={settings.border} onChange={(v) => set('border', v)} />
            {settings.border && (
              <div className="grid grid-cols-2 gap-2">
                {lenField('Gap', 'borderGap', 'input-border-gap')}
                {lenField('Radius', 'cornerRadius', 'input-corner-radius')}
              </div>
            )}
            <div className="border-t border-[#262c35] pt-3 space-y-2.5">
              <div>
                <span className="block text-[11.5px] text-[#9aa6b2] mb-1">V-bit angle</span>
                <div className="flex gap-1">
                  {ANGLE_PRESETS.map((a) => (
                    <button key={a} data-testid={`button-angle-${a}`} onClick={() => set('angle', a)} className={cn('flex-1 h-7 font-mono text-[11.5px] border rounded-md transition-colors', settings.angle === a ? 'bg-[#00b9b3] border-[#00b9b3] text-[#04201f] font-semibold' : 'border-[#262c35] text-[#9aa6b2] hover:text-[#e3e9ee]')}>
                      {a}°
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumField testId="input-angle" label="Custom angle" value={settings.angle} onCommit={(v) => v > 0 && v < 180 && set('angle', v)} suffix="deg" step={1} min={1} digits={2} />
                {lenField('Stock thickness (0 = off)', 'stockThickness', 'input-stock')}
              </div>
              <div className="flex items-center justify-between gap-2 border border-[#262c35] rounded-md bg-[#0b1014] px-2.5 py-1.5 font-mono text-[11.5px] text-[#c4ced7]">
                <span data-testid="text-depth-helper">
                  Max plunge: Ø {fmt(settings.maxDiameter, unit)} → {Number.isFinite(maxDepthPreview) ? fmt(maxDepthPreview, unit) : '—'} {unit}
                </span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" aria-label="Depth formula" className="text-[#8b98a5] hover:text-[#00d2ca]" title="Depth calculation formula">
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" sideOffset={6} className="z-[70] w-64 rounded-lg border-[#323b46] bg-[#151b22] p-2.5 text-[11.5px] text-[#c4ced7] shadow-xl">
                    <p className="font-semibold text-[#5fe0db]">V-bit depth formula</p>
                    <p className="mt-1 font-mono text-[11px]">depth = (Ø / 2) / tan(angle / 2)</p>
                    <p className="mt-1 text-[#9aa6b2]">Verify actual cut depth against your stock thickness in CAM before cutting.</p>
                  </PopoverContent>
                </Popover>
              </div>
              {stockWarn && (
                <p data-testid="text-stock-warning" className="flex gap-1.5 text-[11.5px] text-[#f0b04a]"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px]" /> Deepest plunge exceeds stock thickness.</p>
              )}
            </div>
          </Section>

          {/* 3. Recommended Settings */}
          <div className="border border-[#00b9b3]/35 bg-[#0d151a] rounded-lg p-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5fe0db]">3. Automatic setup</div>
            {recommendationControl}
          </div>

          {/* 4. Optional fine-tuning (collapsed by default) */}
          <Section
            title="Image adjustments"
            testId="section-preprocessing"
            collapsible
            defaultOpen={false}
            summary={toneAdjusted ? 'Adjusted' : 'Default'}
          >
            <SliderField testId="brightness" label="Brightness" min={-100} max={100} step={1} value={settings.brightness} display={`${settings.brightness > 0 ? '+' : ''}${settings.brightness}`} onChange={(v) => set('brightness', v)} />
            <SliderField testId="contrast" label="Contrast" min={-100} max={100} step={1} value={settings.contrast} display={`${settings.contrast > 0 ? '+' : ''}${settings.contrast}`} onChange={(v) => set('contrast', v)} />
            <SliderField testId="gamma" label="Gamma / midtones" min={0.1} max={3} step={0.05} value={settings.gamma} display={settings.gamma.toFixed(2)} onChange={(v) => set('gamma', v)} />
            <SliderField testId="blur" label="Gaussian blur" min={0} max={10} step={0.5} value={settings.blur} display={`${settings.blur.toFixed(1)} px`} onChange={(v) => set('blur', v)} />
            <Toggle testId="toggle-invert" label={settings.invert ? 'Inverted: light areas drill deeper' : 'Dark areas drill deeper'} checked={settings.invert} onChange={(v) => set('invert', v)} />
          </Section>

          <Section
            title="Dot pattern"
            testId="section-halftone"
            collapsible
            defaultOpen={false}
            summary={halftoneSummary}
          >
            <div className="space-y-1">
              <NumField
                label="Maximum hole diameter"
                testId="input-max-diameter"
                value={toU(settings.maxDiameter, unit)}
                onCommit={(v) => set('maxDiameter', clampMaxHoleDiameter(fromU(v, unit)))}
                suffix={unit}
                min={toU(MIN_MAX_HOLE_DIAMETER_MM, unit)}
                max={toU(MAX_HOLE_DIAMETER_MM, unit)}
                step={unit === 'in' ? 0.001 : 0.1}
                digits={unit === 'in' ? 5 : 3}
              />
              <input
                type="range"
                aria-label="Maximum hole diameter"
                aria-valuetext={`${toU(settings.maxDiameter, unit).toFixed(unit === 'in' ? 5 : 3)} ${unit}`}
                data-testid="slider-max-diameter"
                className="rng"
                min={MIN_MAX_HOLE_DIAMETER_MM}
                max={MAX_HOLE_DIAMETER_MM}
                step={0.001}
                value={settings.maxDiameter}
                style={{ ['--p' as string]: `${settings.maxDiameter / MAX_HOLE_DIAMETER_MM * 100}%` }}
                onChange={(e) => set('maxDiameter', clampMaxHoleDiameter(Number(e.target.value)))}
              />
              <div className="flex justify-between font-mono text-[10px] text-[#8b98a5]">
                <span>Min: 0 {unit}</span>
                <span>Cap: {unit === 'mm' ? '25 mm' : '0.98425 in'}</span>
              </div>
            </div>
            <div className="space-y-1">
              <NumField
                label="Dot spacing (pitch)"
                testId="input-pitch"
                value={toU(settings.pitch, unit)}
                onCommit={v => updatePitch(fromU(v, unit))}
                suffix={unit}
                step={unit === 'in' ? 0.001 : 0.1}
                min={toU(MIN_PITCH_MM, unit)}
                digits={unit === 'in' ? 5 : 3}
              />
              <input
                type="range"
                data-testid="slider-pitch"
                aria-label="Dot spacing (pitch)"
                aria-valuetext={`${toU(settings.pitch, unit).toFixed(unit === 'in' ? 5 : 3)} ${unit}`}
                className="rng"
                min={MIN_PITCH_MM}
                max={pitchSliderMax}
                step={0.01}
                value={settings.pitch}
                style={{ ['--p' as string]: `${(settings.pitch - MIN_PITCH_MM) / (pitchSliderMax - MIN_PITCH_MM) * 100}%` }}
                onChange={e => updatePitch(Number(e.target.value))}
              />
              <p className="text-[10.5px] text-[#8b98a5]">Smaller spacing gives more dots and finer detail, but increases machining time.</p>
            </div>
            <div className="space-y-1">
              <SliderField
                testId="gap-percent"
                label="Material gap (% of pitch)"
                min={0}
                max={Math.max(MAX_GAP_PERCENT, gapPercent)}
                step={0.5}
                value={gapPercent}
                onChange={value => updateGapPercent(Math.min(MAX_GAP_PERCENT, value))}
                display={`${Number(gapPercent.toFixed(2))}% · ${toU(settings.gap, unit).toFixed(unit === 'in' ? 5 : 3)} ${unit}`}
              />
              <p data-testid="text-physical-gap" className="text-[10.5px] leading-snug text-[#8b98a5]">
                Minimum material bridge: <span className="font-mono text-[#c4ced7]">{toU(settings.gap, unit).toFixed(unit === 'in' ? 5 : 3)} {unit}</span>.
              </p>
              {settings.gap === 0 && <p role="status" className="text-[11px] text-[#f0b04a]">0% leaves no guaranteed material bridge; adjacent holes may touch.</p>}
            </div>
            <div data-testid="text-effective-max-diameter" className={cn('text-[11px] leading-relaxed border border-[#262c35] rounded-md px-2 py-1.5', spacingMaxDiameter < settings.maxDiameter - 1e-7 ? 'text-[#f0b04a]' : 'text-[#8b98a5]')}>
              {spacingMaxDiameter < settings.maxDiameter - 1e-7 ? 'Spacing limits maximum hole Ø to ' : 'Maximum hole Ø allowed by spacing: '}
              <span className="font-mono">{toU(spacingMaxDiameter, unit).toFixed(unit === 'in' ? 5 : 3)} {unit}</span>.
            </div>
            <div>
              <span className="block text-[11.5px] text-[#9aa6b2] mb-1">Layout</span>
              <Segmented testId="layout" value={settings.layout} onChange={(v) => set('layout', v)} options={[{ value: 'grid', label: 'Grid' }, { value: 'hex', label: 'Hex' }, { value: 'jitter', label: 'Jittered' }]} />
            </div>
            {settings.layout === 'jitter' && (
              <SliderField testId="jitter" label="Jitter amount" min={0} max={1} step={0.01} value={settings.jitter} display={`${Math.round(settings.jitter * 100)}%`} onChange={(v) => set('jitter', v)} />
            )}
          </Section>

          <p data-testid="text-cam-notice" className="flex gap-1.5 px-1 text-[11px] leading-snug text-[#8b98a5]"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px] text-[#f0b04a]" /> The SVG is geometry only. Assign plunge/drill toolpaths in your CAM software and verify depths against your actual stock before cutting.</p>
          <button
            data-testid="button-export"
            disabled={!canExport}
            onClick={exportSvg}
            className="md:hidden w-full h-10 flex items-center justify-center gap-2 bg-[#00b9b3] text-[#04201f] font-semibold text-[13px] rounded-md disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Download className="h-4 w-4" /> Export SVG ({unit})
          </button>
        </aside>

        {/* Preview */}
        <main className={cn(
          mobilePanel === 'preview' ? 'flex' : 'hidden',
          'md:flex flex-1 min-w-0 min-h-0 flex-col',
        )}>
          <div className="min-h-11 shrink-0 flex flex-wrap md:flex-nowrap items-center gap-2 px-3 py-1.5 border-b border-[#262c35] bg-[#0d1216] overflow-x-auto thin-scroll">
            <div className="flex items-center border border-[#262c35] rounded-md bg-[#0b1014] p-[2px] shrink-0" role="group" aria-label="Preview dimension">
              <button
                type="button"
                data-testid="button-preview-2d"
                aria-pressed={previewMode === '2d'}
                onClick={() => setPreviewMode('2d')}
                className={cn(
                  'h-6 px-2.5 inline-flex items-center gap-1 rounded-sm text-[11px] font-medium transition-colors',
                  previewMode === '2d' ? 'bg-[#00b9b3] text-[#04201f] font-semibold' : 'text-[#8b98a5] hover:text-[#e3e9ee]',
                )}
              >
                <Square className="h-3 w-3" /> 2D
              </button>
              <button
                type="button"
                data-testid="button-preview-3d"
                aria-pressed={previewMode === '3d'}
                onClick={() => setPreviewMode('3d')}
                className={cn(
                  'h-6 px-2.5 inline-flex items-center gap-1 rounded-sm text-[11px] font-medium transition-colors',
                  previewMode === '3d' ? 'bg-[#00b9b3] text-[#04201f] font-semibold' : 'text-[#8b98a5] hover:text-[#e3e9ee]',
                )}
              >
                <Box className="h-3 w-3" /> 3D
              </button>
            </div>

            {previewMode === '2d' ? (
              <>
                <div className="w-[210px] sm:w-[235px] shrink-0">
                  <ViewSegmented testId="view" size="sm" value={view} onChange={setView} options={[{ value: 'source', label: 'Source' }, { value: 'gray', label: 'Grayscale' }, { value: 'halftone', label: 'Halftone' }]} />
                </div>
                <button data-testid="button-preview-bg" aria-pressed={previewInverted} onClick={() => setPreviewInverted((inverted) => !inverted)} className={cn('h-7 px-2 flex items-center gap-1.5 border rounded-md text-[11px] hover:text-[#e3e9ee] shrink-0', previewInverted ? 'border-[#00b9b3] text-[#00d2ca]' : 'border-[#262c35] text-[#9aa6b2]')} title="Invert the image preview only; machining settings and SVG export are unaffected">
                  <Contrast className="h-3.5 w-3.5" /> {previewInverted ? 'Preview inverted (visual only)' : 'Invert preview only'}
                </button>
                <div className="flex items-center border border-[#262c35] rounded-md shrink-0">
                  <button data-testid="button-zoom-out" onClick={() => setZoom((z) => Math.max(0.25, +(z / 1.25).toFixed(3)))} className="h-7 w-7 grid place-items-center text-[#9aa6b2] hover:text-[#e3e9ee]" aria-label="Zoom out"><Minus className="h-3.5 w-3.5" /></button>
                  <span data-testid="text-zoom" className="w-12 text-center font-mono text-[11px] text-[#c4ced7]">{Math.round(zoom * 100)}%</span>
                  <button data-testid="button-zoom-in" onClick={() => setZoom((z) => Math.min(12, +(z * 1.25).toFixed(3)))} className="h-7 w-7 grid place-items-center text-[#9aa6b2] hover:text-[#e3e9ee]" aria-label="Zoom in"><Plus className="h-3.5 w-3.5" /></button>
                  <button data-testid="button-zoom-fit" onClick={() => setZoom(1)} className="h-7 px-2 flex items-center gap-1 border-l border-[#262c35] text-[11px] text-[#9aa6b2] hover:text-[#e3e9ee]"><Maximize className="h-3 w-3" /> Fit</button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0" role="group" aria-label="Material finish">
                <span className="text-[10.5px] uppercase tracking-[0.1em] text-[#8b98a5] hidden lg:inline mr-0.5">Finish</span>
                {HALFTONE_FINISHES.map((opt) => {
                  const surfaceColor = opt.id === 'mdf-custom' ? mdfSurfaceColor : opt.surfacePreview;
                  const active = finish === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`button-finish-${opt.id}`}
                      aria-pressed={active}
                      title={opt.description}
                      onClick={() => setFinish(opt.id)}
                      className={cn(
                        'h-7 px-2 inline-flex items-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap',
                        active
                          ? 'border-[#00b9b3] bg-[#00b9b3]/15 text-[#e8f7f6]'
                          : 'border-[#262c35] bg-[#0b1014] text-[#9aa6b2] hover:text-[#e3e9ee] hover:border-[#3b4552]',
                      )}
                    >
                      <span
                        className="relative h-3.5 w-3.5 rounded-md border border-white/25 shrink-0 grid place-items-center"
                        style={{ backgroundColor: surfaceColor }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: opt.holePreview }}
                        />
                      </span>
                      <span>{opt.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="ml-auto flex items-center gap-3 shrink-0">
              <span data-testid="status-compute" className="flex items-center gap-1.5 text-[11px]">
                <span className={cn('h-1.5 w-1.5 rounded-full', status.tone === 'ok' && 'bg-[#00b9b3]', status.tone === 'busy' && 'bg-[#f0b04a] animate-pulse', status.tone === 'err' && 'bg-[#ef6a5e]', status.tone === 'idle' && 'bg-[#56636f]')} />
                <span className={cn('max-w-[240px] truncate', status.tone === 'err' ? 'text-[#ef6a5e]' : 'text-[#9aa6b2]')}>{status.text}</span>
              </span>
              <button
                data-testid="button-export-desktop"
                disabled={!canExport}
                onClick={exportSvg}
                className="hidden md:flex h-7 px-3 items-center gap-1.5 bg-[#00b9b3] text-[#04201f] font-semibold text-[12px] rounded-md hover:brightness-110 transition disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Download className="h-3.5 w-3.5" /> Export SVG
              </button>
            </div>
          </div>

          {previewMode === '3d' && finish === 'mdf-custom' && (
            <div
              data-testid="bar-mdf-color"
              className="shrink-0 flex flex-wrap items-center gap-2.5 px-3 py-1.5 border-b border-[#262c35] bg-[#0c1116] text-[11px]"
            >
              <label className="inline-flex items-center gap-2 text-[#c4ced7] cursor-pointer">
                <span className="text-[#8b98a5] uppercase tracking-[0.08em] text-[10.5px]">MDF surface colour</span>
                <input
                  type="color"
                  data-testid="input-mdf-color"
                  aria-label="MDF surface colour"
                  value={mdfSurfaceColor}
                  onChange={(e) => setMdfSurfaceColor(sanitizeHexColor(e.target.value))}
                  className="h-6 w-7 cursor-pointer rounded-md border border-[#323a45] bg-[#0b1014] p-0.5"
                />
                <span className="font-mono text-[11px] text-[#9aa6b2] uppercase">{mdfSurfaceColor}</span>
              </label>
              <div className="flex items-center gap-1.5" role="group" aria-label="Surface colour presets">
                {MDF_SURFACE_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    data-testid={`button-mdf-swatch-${swatch.hex.slice(1)}`}
                    title={swatch.label}
                    aria-label={`Set surface colour to ${swatch.label}`}
                    onClick={() => setMdfSurfaceColor(swatch.hex)}
                    className={cn(
                      'h-5 w-5 rounded-md border transition-transform hover:scale-110',
                      mdfSurfaceColor.toLowerCase() === swatch.hex.toLowerCase()
                        ? 'border-[#00d2ca] ring-1 ring-[#00d2ca]'
                        : 'border-white/25',
                    )}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
              <span className="ml-auto text-[10.5px] text-[#8b98a5]">
                Holes &amp; board edges reveal raw MDF underneath
              </span>
            </div>
          )}

          {previewMode === '3d' ? (
            <div className="relative flex-1 min-h-0 overflow-hidden bg-[#0b1015]">
              {image && computed ? (
                <Suspense
                  fallback={
                    <div className="flex h-full w-full items-center justify-center text-[12px] text-[#8b98a5]">
                      Loading 3D machined preview…
                    </div>
                  }
                >
                  <HalftonePreview3D
                    settings={computed.settings}
                    result={computed.result}
                    finish={finish}
                    mdfSurfaceColor={mdfSurfaceColor}
                    stale={stale}
                  />
                </Suspense>
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[12px] text-[#8b98a5]">
                  {image ? 'Calculating machined pattern…' : 'Upload an image to preview in 3D.'}
                </div>
              )}
              {isSample && image && (
                <div className="pointer-events-none absolute bottom-3 left-3 inline-block text-[10px] uppercase tracking-[0.14em] px-2 py-1 bg-[#101317]/90 border border-[#262c35] text-[#f0b04a]" data-testid="label-sample">
                  Built-in procedural sample — upload your own photo
                </div>
              )}
            </div>
          ) : (
          <div ref={workspaceRef} className="relative flex-1 min-h-0 overflow-auto thin-scroll workspace-grid light">
            {image ? (
              <div className="min-w-full min-h-full grid place-items-center" style={{ padding: pad }}>
                <div className="relative" style={{ width: dispW, height: dispH }}>
                  <canvas
                    ref={canvasRef}
                    data-testid="canvas-preview"
                    style={{ width: dispW, height: dispH }}
                    className={cn('block shadow-[0_10px_40px_-10px_rgba(0,0,0,0.6)] transition-opacity duration-200', stale && view !== 'source' ? 'opacity-60' : 'opacity-100')}
                  />
                  {view === 'halftone' && (
                    <>
                      <div className="absolute -top-5 left-0 right-0 flex items-center gap-1 font-mono text-[10px] text-[#6a7480]">
                        <span className="flex-1 h-px bg-current opacity-50" />{fmt(shown.width, unit)} {unit}<span className="flex-1 h-px bg-current opacity-50" />
                      </div>
                      <div className="absolute top-0 bottom-0 -left-5 flex flex-col items-center gap-1 font-mono text-[10px] [writing-mode:vertical-rl] rotate-180 text-[#6a7480]">
                        <span className="flex-1 w-px bg-current opacity-50" />{fmt(shown.height, unit)} {unit}<span className="flex-1 w-px bg-current opacity-50" />
                      </div>
                    </>
                  )}
                  {!computed && view !== 'source' && (
                    <div className="absolute inset-0 bg-white animate-pulse" data-testid="skeleton-preview" />
                  )}
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 grid place-items-center p-6">
                <div className="text-center max-w-xs">
                  <div className="mx-auto mb-4 h-14 w-14 grid place-items-center border border-[#262c35] bg-[#101317]"><ImageUp className="h-6 w-6 text-[#00b9b3]" /></div>
                  <p className="text-[13px] text-[#c4ced7]">No image loaded</p>
                  <p className="text-[11.5px] text-[#8b98a5] mt-1">Upload a PNG, JPG or WebP to start drilling dots.</p>
                  <button data-testid="button-empty-upload" onClick={() => fileRef.current?.click()} className="mt-4 h-8 px-3 bg-[#00b9b3] text-[#04201f] text-[12px] font-semibold rounded-md">Choose image</button>
                </div>
              </div>
            )}
            {isSample && image && (
              <div className="sticky bottom-3 left-3 ml-3 mb-3 inline-block text-[10px] uppercase tracking-[0.14em] px-2 py-1 bg-[#101317]/90 border border-[#262c35] text-[#f0b04a]" data-testid="label-sample">
                Built-in procedural sample — upload your own photo
              </div>
            )}
          </div>
          )}

          {/* Readout */}
          <div className="shrink-0 border-t border-[#262c35] bg-[#101317]">
            {(heavy || result?.clamped || stockWarn || (result && result.holes.length === 0 && !stale)) && (
              <div className="px-3 py-1.5 border-b border-[#262c35] flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#f0b04a]" data-testid="text-warnings">
                {stockWarn && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Deepest plunge exceeds stock thickness.</span>}
                {heavy && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> {result!.holes.length.toLocaleString()} holes — large files may slow CAM software. Increase spacing to reduce.</span>}
                {result?.clamped && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Hole diameters clamped to keep the minimum material gap.</span>}
                {result && result.holes.length === 0 && !stale && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> No holes generated — adjust tones, maximum hole size or spacing.</span>}
              </div>
            )}
            <div className={cn('grid grid-cols-2 sm:grid-cols-5 items-stretch transition-opacity', stale && 'opacity-60')}>
              <Stat testId="stat-dimensions" label={`Final size (${unit})`} value={`${fmt(shown.width, unit)} × ${fmt(shown.height, unit)}`} />
              <Stat testId="stat-depth" label={`Plunge depth (${unit})`} value={result && result.holes.length ? `${fmt(result.minDepth, unit)} – ${fmt(result.maxDepth, unit)}` : '—'} warn={stockWarn} />
              <Stat testId="stat-holes" label="Holes" value={result ? result.holes.length.toLocaleString() : '—'} warn={heavy} />
              <Stat testId="stat-diameter" label={`Hole Ø (${unit})`} value={result && result.holes.length ? `${fmt(result.minDiameter, unit)} – ${fmt(result.maxDiameter, unit)}` : '—'} warn={result?.clamped} />
              <div className="col-span-2 sm:col-span-1 px-3 py-2 border-b border-[#262c35] flex items-center justify-between sm:justify-center">
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      data-testid="button-readout-more"
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-[#00d2ca] underline underline-offset-2 hover:text-white"
                    >
                      <Info className="h-3.5 w-3.5" /> More info
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" side="top" sideOffset={8} className="z-[70] w-64 rounded-lg border-[#323b46] bg-[#151b22] p-3 text-[11.5px] text-[#c4ced7] shadow-xl space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[#8b98a5]">Layout · V-bit</span>
                      <span data-testid="stat-layout" className="font-mono text-[#e3e9ee]">{shown.layout} · {shown.angle}°</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#8b98a5]">Grid sites</span>
                      <span data-testid="stat-candidates" className="font-mono text-[#e3e9ee]">{result ? result.candidateCount.toLocaleString() : '—'}</span>
                    </div>
                    <div className="border-t border-[#262c35] pt-2 text-[11px] text-[#8b98a5]">
                      Formula: <span className="font-mono text-[#c4ced7]">depth = (Ø / 2) / tan(angle / 2)</span>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>
        </main>
      </div>

      {pendingUpload && (
        <ImageCropDialog
          source={pendingUpload.bitmap}
          imageName={pendingUpload.name}
          initialCrop={null}
          mode="upload"
          stockWidthMm={settings.width}
          stockHeightMm={settings.height}
          unit={unit}
          aspectLocked={lock}
          onApply={applyPendingCrop}
          onCancel={() => applyPendingCrop(null)}
        />
      )}

      {cropEditorOpen && rawUploadedImage && !pendingUpload && (
        <ImageCropDialog
          source={rawUploadedImage}
          imageName={imageName}
          initialCrop={cropRect}
          mode="edit"
          stockWidthMm={settings.width}
          stockHeightMm={settings.height}
          unit={unit}
          aspectLocked={lock}
          hasBackgroundMask={Boolean(backgroundMask)}
          onApply={applyEditedCrop}
          onCancel={() => setCropEditorOpen(false)}
        />
      )}

      {backgroundEditorOpen && originalImage && (
        <BackgroundRemovalDialog
          source={originalImage}
          initialMask={backgroundMask}
          onClose={() => setBackgroundEditorOpen(false)}
          onApply={(editedImage, mask) => {
            setImage(editedImage);
            setBackgroundMask(mask);
            setRecommendation(null);
            setRecommendError(null);
            setBackgroundEditorOpen(false);
          }}
        />
      )}

      <HalftoneGuideDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}
