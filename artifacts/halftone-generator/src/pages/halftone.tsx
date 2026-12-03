import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Contrast,
  Download,
  HelpCircle,
  ImageUp,
  Link2,
  Link2Off,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

type Unit = 'mm' | 'in';
type View = 'source' | 'gray' | 'halftone';

const GRID_GENERATOR_URL = 'https://e47254bb-fe50-4bfa-8dab-030ab9cd8ef4-00-1trl0i8hwayw4.picard.replit.dev/';
const ANGLE_PRESETS = [30, 45, 60, 90, 120];
const HEAVY_HOLES = 25000;
const TEAL = '#00b9b3';

const toU = (mm: number, u: Unit) => (u === 'in' ? mm / 25.4 : mm);
const fromU = (v: number, u: Unit) => (u === 'in' ? v * 25.4 : v);
const fmt = (mm: number, u: Unit) => (u === 'in' ? (mm / 25.4).toFixed(3) : mm.toFixed(2));

function validate(s: Settings): string | null {
  if (!(s.width > 0) || !(s.height > 0)) return 'Width and height must be greater than zero.';
  if (!(s.pitch > 0)) return 'Pitch must be greater than zero.';
  if (!(s.maxDiameter > 0) || s.maxDiameter > MAX_HOLE_DIAMETER_MM) return 'Max hole diameter must be greater than zero and no larger than 25 mm.';
  if (s.gap < 0) return 'Edge gap cannot be negative.';
  if (!(s.angle > 0 && s.angle < 180)) return 'V-bit angle must be between 0 and 180 degrees.';
  if (s.border && (s.borderThickness < 0 || s.borderGap < 0)) return 'Border values cannot be negative.';
  return null;
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border border-[#262c35] bg-[#0d1216] rounded-[3px]">
      <header className="flex items-center justify-between px-3 h-8 border-b border-[#262c35]">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#7d8b9a]">{title}</h2>
        {aside}
      </header>
      <div className="p-3 space-y-3">{children}</div>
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
  return (
    <label className={cn('block', disabled && 'opacity-40')}>
      <span className="block text-[11px] text-[#7d8b9a] mb-1">{label}</span>
      <div className="flex items-center h-8 border border-[#262c35] bg-[#0b1014] rounded-[2px] focus-within:border-[#00b9b3] transition-colors">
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
          className="w-full min-w-0 bg-transparent px-2 font-mono text-[12.5px] text-[#e3e9ee] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        {suffix && <span className="pr-2 font-mono text-[10.5px] text-[#56636f]">{suffix}</span>}
      </div>
    </label>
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
      <span className="text-[12px] text-[#c4ced7]">{label}</span>
      <span className={cn('relative h-[18px] w-8 rounded-[2px] border transition-colors', checked ? 'bg-[#00b9b3]/20 border-[#00b9b3]' : 'bg-[#0b1014] border-[#323a45]')}>
        <span className={cn('absolute top-[2px] h-3 w-3 rounded-[1px] transition-transform duration-150', checked ? 'translate-x-[15px] bg-[#00b9b3]' : 'translate-x-[2px] bg-[#56636f]')} />
      </span>
    </button>
  );
}

function Segmented<const T extends string>({ value, options, onChange, testId, size = 'md' }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId: string; size?: 'sm' | 'md';
}) {
  return (
    <div className="flex border border-[#262c35] rounded-[2px] bg-[#0b1014] p-[2px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-testid={`${testId}-${o.value}`}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-[1px] font-medium transition-colors whitespace-nowrap',
            size === 'sm' ? 'px-2 h-6 text-[11px]' : 'px-2 h-7 text-[11.5px]',
            value === o.value ? 'bg-[#00b9b3] text-[#04201f]' : 'text-[#8b98a5] hover:text-[#e3e9ee] hover:bg-white/[0.03]',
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
      <div className="text-[10px] uppercase tracking-[0.12em] text-[#5f6c78]">{label}</div>
      <div data-testid={testId} className={cn('font-mono text-[13px] mt-0.5 tabular-nums', warn ? 'text-[#f0b04a]' : 'text-[#e3e9ee]')}>{value}</div>
    </div>
  );
}

function Wordmark() {
  return (
    <div className="leading-none select-none" data-testid="text-wordmark">
      <div className="text-[10px] font-bold tracking-[0.32em] text-[#00b9b3]">ONLY</div>
      <div className="text-[22px] font-extrabold tracking-[-0.02em] text-[#f1f5f8] -mt-[1px]">CNCs</div>
      <div className="text-[7.5px] font-semibold tracking-[0.28em] text-[#5f6c78] mt-[3px]">MAKING CNC EASY</div>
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
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [unit, setUnit] = useState<Unit>('mm');
  const [lock, setLock] = useState(true);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [originalImage, setOriginalImage] = useState<ImageBitmap | null>(null);
  const [backgroundMask, setBackgroundMask] = useState<BackgroundMask | null>(null);
  const [backgroundEditorOpen, setBackgroundEditorOpen] = useState(false);
  const [imageName, setImageName] = useState('');
  const [isSample, setIsSample] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [computed, setComputed] = useState<Computed | null>(null);
  const [computeError, setComputeError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [view, setView] = useState<View>('halftone');
  const [previewInverted, setPreviewInverted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [recommendation, setRecommendation] = useState<{ previous: Settings; applied: Settings; explanation: string } | null>(null);
  const [recommendationInfoOpen, setRecommendationInfoOpen] = useState(false);
  const [recommendError, setRecommendError] = useState<string | null>(null);
  const [recommending, setRecommending] = useState(false);
  const [recommendationMode, setRecommendationMode] = useState<'fixed' | 'auto' | 'full' | null>(null);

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
  const adoptImage = useCallback((bmp: ImageBitmap, name: string, sample: boolean) => {
    setRecommendation(null);
    setRecommendError(null);
    setImage(bmp);
    setOriginalImage(bmp);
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
      adoptImage(bmp, file.name, false);
    } catch {
      setLoadError('Could not decode that image. Try another file.');
    }
  }, [adoptImage]);

  const loadSample = useCallback(async () => {
    try {
      adoptImage(await createSampleImage(), 'Sample test pattern', true);
    } catch {
      setLoadError('Could not create the sample image.');
    }
  }, [adoptImage]);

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
  }, []);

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
      if (s.border && s.borderThickness > 0) {
        const t = s.borderThickness * k;
        const r = Math.min(s.cornerRadius * k, pw / 2, ph / 2);
        ctx.fillStyle = TEAL;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.roundRect(0, 0, pw, ph, r);
        ctx.roundRect(t, t, pw - 2 * t, ph - 2 * t, Math.max(0, r - t));
        ctx.fill('evenodd');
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
  }, [computed, view, previewInverted, dispW, dispH, image]);

  /* --- actions --- */
  const recommend = async (adjustMaxDiameter = false, adjustMaterialGap = false) => {
    if (!image || invalid || recommending) return;
    setRecommending(true);
    setRecommendationMode(adjustMaterialGap ? 'full' : adjustMaxDiameter ? 'auto' : 'fixed');
    setRecommendError(null);
    // Yield a frame so the busy state paints before bounded browser analysis.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    try {
      if (latestInputs.current.image !== image || latestInputs.current.settings !== settings) return;
      const original = processImage(image, {
        ...settings, brightness: 0, contrast: 0, gamma: 1, blur: 0, invert: false,
      });
      const next = recommendFromImage(original, settings, { adjustMaxDiameter, adjustMaterialGap });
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
    setUnit('mm');
    setLock(true);
    setZoom(1);
    setSettings({ ...DEFAULT_SETTINGS, height: image ? +(DEFAULT_SETTINGS.width / (image.width / image.height)).toFixed(3) : DEFAULT_SETTINGS.height });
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
        data-testid="button-recommend-all"
        onClick={() => recommend()}
        disabled={!image || !!invalid || recommending}
        aria-busy={recommendationMode === 'fixed'}
        className="w-full min-h-9 py-2 px-2 flex items-center justify-center gap-2 border border-[#00b9b3]/60 bg-[#00b9b3]/10 text-[#00d2ca] rounded-[2px] text-[12px] font-semibold hover:bg-[#00b9b3]/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <WandSparkles className="h-3.5 w-3.5 shrink-0" />
        {recommendationMode === 'fixed' ? 'Analysing image…' : 'Recommended Settings'}
      </button>
      <p className="text-[10.5px] leading-snug text-[#7d8b9a]">
        Adjusts image tones and smoothing, plus halftone spacing and layout. Keeps your gap percentage, output size, border, maximum hole size and V-bit settings.
      </p>
      <button
        type="button"
        data-testid="button-recommend-hole-size"
        onClick={() => recommend(true)}
        disabled={!image || !!invalid || recommending}
        aria-busy={recommendationMode === 'auto'}
        className="w-full min-h-9 py-2 px-2 flex items-center justify-center gap-2 border border-[#00b9b3]/60 bg-[#00b9b3]/10 text-[#00d2ca] rounded-[2px] text-[12px] font-semibold hover:bg-[#00b9b3]/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <WandSparkles className="h-3.5 w-3.5 shrink-0" />
        {recommendationMode === 'auto' ? 'Analysing image…' : 'Recommended Settings + Hole Size'}
      </button>
      <p className="text-[10.5px] leading-snug text-[#7d8b9a]">
        Experimental: also chooses maximum hole size for the image detail. Respects entered stock thickness; check plunge depth before machining.
      </p>
      <button
        type="button"
        data-testid="button-recommend-full-auto"
        onClick={() => recommend(true, true)}
        disabled={!image || !!invalid || recommending}
        aria-busy={recommendationMode === 'full'}
        className="w-full min-h-9 py-2 px-2 flex items-center justify-center gap-2 border border-[#00b9b3]/60 bg-[#00b9b3]/10 text-[#00d2ca] rounded-[2px] text-[12px] font-semibold hover:bg-[#00b9b3]/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <WandSparkles className="h-3.5 w-3.5 shrink-0" />
        {recommendationMode === 'full' ? 'Analysing image…' : 'Recommended Settings · Full Auto'}
      </button>
      <p className="text-[10.5px] leading-snug text-[#7d8b9a]">
        Experimental: chooses image settings, max hole, dot spacing and material gap. Keeps output size and V-bit settings; check the physical gap and plunge depth.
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

  return (
    <div className="min-h-[100dvh] md:h-[100dvh] flex flex-col bg-[#0b1118] text-[#e3e9ee]">
      {/* Top bar */}
      <header className="h-14 shrink-0 flex items-center gap-4 px-4 border-b border-[#262c35] bg-[#101317]">
        <Wordmark />
        <div className="hidden sm:block h-7 w-px bg-[#262c35]" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button data-testid="button-tools" className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 text-[12px] text-[#c4ced7] border border-transparent hover:border-[#262c35] rounded-[2px] transition-colors">
              <span className="text-[#5f6c78]">Tools /</span> Halftone Generator <ChevronDown className="h-3.5 w-3.5 text-[#5f6c78]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64 rounded-[3px] border-[#262c35] bg-[#101317]">
            <DropdownMenuLabel className="text-[10px] uppercase tracking-[0.14em] text-[#5f6c78]">Only CNCs tools</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <a data-testid="link-grid-generator" href={GRID_GENERATOR_URL} target="_blank" rel="noreferrer" className="flex flex-col items-start gap-0.5 cursor-pointer">
                <span className="text-[12.5px]">Grid Gcode Generator</span>
                <span className="text-[10.5px] text-[#5f6c78]">Development link</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-[#262c35]" />
            <DropdownMenuItem data-testid="link-halftone" className="flex flex-col items-start gap-0.5">
              <span className="text-[12.5px] text-[#00b9b3]">Halftone Generator</span>
              <span className="text-[10.5px] text-[#5f6c78]">Current tool</span>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a data-testid="link-vector-pattern" href="/vector-pattern/" className="flex flex-col items-start gap-0.5 cursor-pointer">
                <span className="text-[12.5px]">Vector Pattern Tool</span>
                <span className="text-[10.5px] text-[#5f6c78]">Draw, repeat and trim stroke paths</span>
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center gap-2">
          <UnitSegmented testId="toggle-unit" size="sm" value={unit} onChange={setUnit} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'in' }]} />
          <button data-testid="button-help" onClick={() => setHelpOpen(true)} className="h-8 w-8 grid place-items-center border border-[#262c35] rounded-[2px] text-[#8b98a5] hover:text-[#00b9b3] hover:border-[#00b9b3]/50 transition-colors" aria-label="Help">
            <HelpCircle className="h-4 w-4" />
          </button>
          <button data-testid="button-reset" onClick={reset} className="h-8 px-2.5 flex items-center gap-1.5 border border-[#262c35] rounded-[2px] text-[12px] text-[#8b98a5] hover:text-[#e3e9ee] transition-colors">
            <RotateCcw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Settings panel */}
        <aside className="md:w-[340px] shrink-0 md:overflow-y-auto thin-scroll bg-[#101317] border-r border-[#262c35] p-3 space-y-3 order-2 md:order-1">
          <Section title="Image" aside={isSample ? <span className="text-[9.5px] uppercase tracking-[0.12em] text-[#f0b04a]" data-testid="badge-sample">Built-in sample</span> : null}>
            <button
              data-testid="button-upload"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) loadFile(f); }}
              className={cn('w-full flex items-center gap-3 p-2.5 border border-dashed rounded-[2px] text-left transition-colors', dragOver ? 'border-[#00b9b3] bg-[#00b9b3]/5' : 'border-[#323a45] hover:border-[#00b9b3]/60')}
            >
              <span className="h-9 w-9 shrink-0 grid place-items-center bg-[#0b1014] border border-[#262c35] rounded-[2px]"><ImageUp className="h-4 w-4 text-[#00b9b3]" /></span>
              <span className="min-w-0">
                <span className="block text-[12.5px] text-[#e3e9ee]">{image && !isSample ? 'Change image' : 'Upload image'}</span>
                <span className="block text-[10.5px] text-[#5f6c78] truncate font-mono" data-testid="text-image-name">
                  {image ? `${imageName} · ${image.width}×${image.height}px` : 'PNG, JPG or WebP · drop here'}
                </span>
              </span>
            </button>
            <input ref={fileRef} data-testid="input-file" type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; }} />
            {!isSample && originalImage && (
              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="button-remove-background"
                  disabled={recommending}
                  onClick={() => setBackgroundEditorOpen(true)}
                  className="w-full min-h-8 flex items-center justify-center gap-2 rounded-[2px] border border-[#00b9b3]/60 bg-[#00b9b3]/10 px-2 py-1.5 text-[11.5px] font-semibold text-[#00d2ca] hover:bg-[#00b9b3]/20 disabled:opacity-40"
                >
                  <WandSparkles className="h-3.5 w-3.5" />
                  {backgroundMask ? 'Edit Background Removal' : 'Remove Background'}
                </button>
                {backgroundMask && (
                  <button
                    type="button"
                    data-testid="button-restore-original-image"
                    onClick={() => {
                      setImage(originalImage);
                      setBackgroundMask(null);
                      setRecommendation(null);
                      setRecommendError(null);
                    }}
                    className="text-[11px] text-[#00d2ca] underline underline-offset-2 hover:text-white"
                  >Restore original image</button>
                )}
              </div>
            )}
            {!isSample && (
              <button data-testid="button-sample" onClick={loadSample} className="text-[11px] text-[#7d8b9a] hover:text-[#00b9b3] underline underline-offset-2">Use built-in sample instead</button>
            )}
            {loadError && <p data-testid="text-load-error" className="text-[11px] text-[#ef6a5e]">{loadError}</p>}
          </Section>

          <Section title="Pre-processing">
            <SliderField testId="brightness" label="Brightness" min={-100} max={100} step={1} value={settings.brightness} display={`${settings.brightness > 0 ? '+' : ''}${settings.brightness}`} onChange={(v) => set('brightness', v)} />
            <SliderField testId="contrast" label="Contrast" min={-100} max={100} step={1} value={settings.contrast} display={`${settings.contrast > 0 ? '+' : ''}${settings.contrast}`} onChange={(v) => set('contrast', v)} />
            <SliderField testId="gamma" label="Gamma / midtones" min={0.1} max={3} step={0.05} value={settings.gamma} display={settings.gamma.toFixed(2)} onChange={(v) => set('gamma', v)} />
            <SliderField testId="blur" label="Gaussian blur" min={0} max={10} step={0.5} value={settings.blur} display={`${settings.blur.toFixed(1)} px`} onChange={(v) => set('blur', v)} />
            <Toggle testId="toggle-invert" label={settings.invert ? 'Inverted: light areas drill deeper' : 'Dark areas drill deeper'} checked={settings.invert} onChange={(v) => set('invert', v)} />
          </Section>

          <Section
            title="Output size"
            aside={
              <button data-testid="button-aspect-lock" onClick={() => setLock((l) => !l)} className={cn('flex items-center gap-1 text-[10.5px] transition-colors', lock ? 'text-[#00b9b3]' : 'text-[#5f6c78] hover:text-[#c4ced7]')}>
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
              <div className="grid grid-cols-3 gap-2">
                {lenField('Thickness', 'borderThickness', 'input-border-thickness')}
                {lenField('Gap', 'borderGap', 'input-border-gap')}
                {lenField('Radius', 'cornerRadius', 'input-corner-radius')}
              </div>
            )}
          </Section>

          <div className="border border-[#262c35] bg-[#0d1216] rounded-[3px] p-3">
            {recommendationControl}
          </div>

          <Section title="Halftone">
            <div className="space-y-1">
              <NumField
                label="Max hole Ø — drag the slider or type a value"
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
              <div className="flex justify-between font-mono text-[10px] text-[#7d8b9a]">
                <span>Min hole: 0 {unit}</span>
                <span>Cap: {unit === 'mm' ? '25 mm' : '0.98425 in'}</span>
              </div>
            </div>
            <div className="space-y-1">
              <NumField
                label="Dot Spacing — Pitch (centre-to-centre)"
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
                aria-label="Dot Spacing — Pitch"
                aria-valuetext={`${toU(settings.pitch, unit).toFixed(unit === 'in' ? 5 : 3)} ${unit}`}
                className="rng"
                min={MIN_PITCH_MM}
                max={pitchSliderMax}
                step={0.01}
                value={settings.pitch}
                style={{ ['--p' as string]: `${(settings.pitch - MIN_PITCH_MM) / (pitchSliderMax - MIN_PITCH_MM) * 100}%` }}
                onChange={e => updatePitch(Number(e.target.value))}
              />
              <p className="text-[10.5px] text-[#7d8b9a]">Smaller spacing gives more dots and potentially finer detail, but increases machining time.</p>
            </div>
            <div className="space-y-1">
              <SliderField
                testId="gap-percent"
                label="Material Gap (% of Pitch)"
                min={0}
                max={Math.max(MAX_GAP_PERCENT, gapPercent)}
                step={0.5}
                value={gapPercent}
                onChange={value => updateGapPercent(Math.min(MAX_GAP_PERCENT, value))}
                display={`${Number(gapPercent.toFixed(2))}% · ${toU(settings.gap, unit).toFixed(unit === 'in' ? 5 : 3)} ${unit}`}
              />
              <p data-testid="text-physical-gap" className="text-[10.5px] leading-snug text-[#7d8b9a]">
                Minimum material bridge: <span className="font-mono text-[#c4ced7]">{toU(settings.gap, unit).toFixed(unit === 'in' ? 5 : 3)} {unit}</span>. Scales with spacing—check it suits your stock.
              </p>
              {settings.gap === 0 && <p role="status" className="text-[11px] text-[#f0b04a]">0% leaves no guaranteed material bridge; adjacent holes may touch.</p>}
            </div>
            <div data-testid="text-effective-max-diameter" className={cn('text-[11px] leading-relaxed border border-[#262c35] rounded-[2px] px-2 py-1.5', spacingMaxDiameter < settings.maxDiameter - 1e-7 ? 'text-[#f0b04a]' : 'text-[#7d8b9a]')}>
              {spacingMaxDiameter < settings.maxDiameter - 1e-7 ? 'Spacing limits maximum hole Ø to ' : 'Maximum hole Ø allowed by spacing: '}
              <span className="font-mono">{toU(spacingMaxDiameter, unit).toFixed(unit === 'in' ? 5 : 3)} {unit}</span>.
              {' Borders'}{settings.layout === 'jitter' ? ' and jittered neighbours' : ''} may reduce individual holes further.
            </div>
            <div>
              <span className="block text-[11px] text-[#7d8b9a] mb-1">Layout</span>
              <Segmented testId="layout" value={settings.layout} onChange={(v) => set('layout', v)} options={[{ value: 'grid', label: 'Grid' }, { value: 'hex', label: 'Hex' }, { value: 'jitter', label: 'Jittered' }]} />
            </div>
            {settings.layout === 'jitter' && (
              <SliderField testId="jitter" label="Jitter amount" min={0} max={1} step={0.01} value={settings.jitter} display={`${Math.round(settings.jitter * 100)}%`} onChange={(v) => set('jitter', v)} />
            )}
          </Section>

          <Section title="V-bit & depth">
            <div>
              <span className="block text-[11px] text-[#7d8b9a] mb-1">Bit angle</span>
              <div className="flex gap-1">
                {ANGLE_PRESETS.map((a) => (
                  <button key={a} data-testid={`button-angle-${a}`} onClick={() => set('angle', a)} className={cn('flex-1 h-7 font-mono text-[11.5px] border rounded-[2px] transition-colors', settings.angle === a ? 'bg-[#00b9b3] border-[#00b9b3] text-[#04201f]' : 'border-[#262c35] text-[#8b98a5] hover:text-[#e3e9ee]')}>
                    {a}°
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField testId="input-angle" label="Custom angle" value={settings.angle} onCommit={(v) => v > 0 && v < 180 && set('angle', v)} suffix="deg" step={1} min={1} digits={2} />
              {lenField('Stock (0 = off)', 'stockThickness', 'input-stock')}
            </div>
            <div className="border border-[#262c35] rounded-[2px] bg-[#0b1014] px-2.5 py-2 font-mono text-[11px] text-[#7d8b9a] leading-relaxed">
              <div>depth = (Ø / 2) / tan(angle / 2)</div>
              <div className="text-[#c4ced7]" data-testid="text-depth-helper">
                Ø {fmt(settings.maxDiameter, unit)} → {Number.isFinite(maxDepthPreview) ? fmt(maxDepthPreview, unit) : '—'} {unit} deep
              </div>
            </div>
            {stockWarn && (
              <p data-testid="text-stock-warning" className="flex gap-1.5 text-[11px] text-[#f0b04a]"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px]" /> Deepest plunge exceeds stock thickness.</p>
            )}
          </Section>

          <p data-testid="text-cam-notice" className="flex gap-1.5 px-1 text-[10.5px] leading-snug text-[#7d8b9a]"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px] text-[#f0b04a]" /> The SVG is geometry only. Assign plunge/drill toolpaths in your CAM software and verify depths against your actual stock before cutting.</p>
          <button
            data-testid="button-export"
            disabled={!canExport}
            onClick={exportSvg}
            className="md:hidden w-full h-10 flex items-center justify-center gap-2 bg-[#00b9b3] text-[#04201f] font-semibold text-[13px] rounded-[2px] disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Download className="h-4 w-4" /> Export SVG ({unit})
          </button>
        </aside>

        {/* Preview */}
        <main className="flex-1 min-w-0 flex flex-col order-1 md:order-2">
          <div className="h-11 shrink-0 flex items-center gap-2 px-3 border-b border-[#262c35] bg-[#0d1216] overflow-x-auto thin-scroll">
            <div className="w-[250px] shrink-0">
              <ViewSegmented testId="view" size="sm" value={view} onChange={setView} options={[{ value: 'source', label: 'Source' }, { value: 'gray', label: 'Grayscale' }, { value: 'halftone', label: 'Halftone' }]} />
            </div>
            <button data-testid="button-preview-bg" aria-pressed={previewInverted} onClick={() => setPreviewInverted((inverted) => !inverted)} className={cn('h-7 px-2 flex items-center gap-1.5 border rounded-[2px] text-[11px] hover:text-[#e3e9ee] shrink-0', previewInverted ? 'border-[#00b9b3] text-[#00d2ca]' : 'border-[#262c35] text-[#8b98a5]')} title="Invert the image preview only; the white workspace, machining settings and export are unaffected">
              <Contrast className="h-3.5 w-3.5" /> {previewInverted ? 'Inverted preview' : 'Invert preview'}
            </button>
            <div className="flex items-center border border-[#262c35] rounded-[2px] shrink-0">
              <button data-testid="button-zoom-out" onClick={() => setZoom((z) => Math.max(0.25, +(z / 1.25).toFixed(3)))} className="h-7 w-7 grid place-items-center text-[#8b98a5] hover:text-[#e3e9ee]" aria-label="Zoom out"><Minus className="h-3.5 w-3.5" /></button>
              <span data-testid="text-zoom" className="w-12 text-center font-mono text-[11px] text-[#c4ced7]">{Math.round(zoom * 100)}%</span>
              <button data-testid="button-zoom-in" onClick={() => setZoom((z) => Math.min(12, +(z * 1.25).toFixed(3)))} className="h-7 w-7 grid place-items-center text-[#8b98a5] hover:text-[#e3e9ee]" aria-label="Zoom in"><Plus className="h-3.5 w-3.5" /></button>
              <button data-testid="button-zoom-fit" onClick={() => setZoom(1)} className="h-7 px-2 flex items-center gap-1 border-l border-[#262c35] text-[11px] text-[#8b98a5] hover:text-[#e3e9ee]"><Maximize className="h-3 w-3" /> Fit</button>
            </div>
            <div className="ml-auto flex items-center gap-3 shrink-0">
              <span data-testid="status-compute" className="flex items-center gap-1.5 text-[11px]">
                <span className={cn('h-1.5 w-1.5 rounded-full', status.tone === 'ok' && 'bg-[#00b9b3]', status.tone === 'busy' && 'bg-[#f0b04a] animate-pulse', status.tone === 'err' && 'bg-[#ef6a5e]', status.tone === 'idle' && 'bg-[#56636f]')} />
                <span className={cn('max-w-[260px] truncate', status.tone === 'err' ? 'text-[#ef6a5e]' : 'text-[#7d8b9a]')}>{status.text}</span>
              </span>
              <button
                data-testid="button-export-desktop"
                disabled={!canExport}
                onClick={exportSvg}
                className="hidden md:flex h-7 px-3 items-center gap-1.5 bg-[#00b9b3] text-[#04201f] font-semibold text-[12px] rounded-[2px] hover:brightness-110 transition disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Download className="h-3.5 w-3.5" /> Export SVG
              </button>
            </div>
          </div>

          <div ref={workspaceRef} className="relative flex-1 min-h-[58vh] md:min-h-0 overflow-auto thin-scroll workspace-grid light">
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
                  <p className="text-[11.5px] text-[#5f6c78] mt-1">Upload a PNG, JPG or WebP to start drilling dots.</p>
                  <button data-testid="button-empty-upload" onClick={() => fileRef.current?.click()} className="mt-4 h-8 px-3 bg-[#00b9b3] text-[#04201f] text-[12px] font-semibold rounded-[2px]">Choose image</button>
                </div>
              </div>
            )}
            {isSample && image && (
              <div className="sticky bottom-3 left-3 ml-3 mb-3 inline-block text-[10px] uppercase tracking-[0.14em] px-2 py-1 bg-[#101317]/90 border border-[#262c35] text-[#f0b04a]" data-testid="label-sample">
                Built-in procedural sample — upload your own photo
              </div>
            )}
          </div>

          {/* Readout */}
          <div className="shrink-0 border-t border-[#262c35] bg-[#101317]">
            {(heavy || result?.clamped || (result && result.holes.length === 0 && !stale)) && (
              <div className="px-3 py-1.5 border-b border-[#262c35] flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#f0b04a]" data-testid="text-warnings">
                {heavy && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> {result!.holes.length.toLocaleString()} holes / {result!.candidateCount.toLocaleString()} sites — large files may slow CAM software. Increase pitch to reduce.</span>}
                {result?.clamped && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Hole diameters clamped to keep the minimum web.</span>}
                {result && result.holes.length === 0 && !stale && <span className="flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> No holes generated — adjust tones, maximum hole size or spacing.</span>}
              </div>
            )}
            <div className={cn('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 transition-opacity', stale && 'opacity-60')}>
              <Stat testId="stat-holes" label="Holes" value={result ? result.holes.length.toLocaleString() : '—'} warn={heavy} />
              <Stat testId="stat-diameter" label={`Hole Ø (${unit})`} value={result && result.holes.length ? `${fmt(result.minDiameter, unit)} – ${fmt(result.maxDiameter, unit)}` : '—'} warn={result?.clamped} />
              <Stat testId="stat-depth" label={`Plunge depth (${unit})`} value={result && result.holes.length ? `${fmt(result.minDepth, unit)} – ${fmt(result.maxDepth, unit)}` : '—'} warn={stockWarn} />
              <Stat testId="stat-dimensions" label={`Final size (${unit})`} value={`${fmt(shown.width, unit)} × ${fmt(shown.height, unit)}`} />
              <Stat testId="stat-layout" label="Layout · bit" value={`${shown.layout} · ${shown.angle}°`} />
              <Stat testId="stat-candidates" label="Grid sites" value={result ? result.candidateCount.toLocaleString() : '—'} />
            </div>
          </div>
        </main>
      </div>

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

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-lg rounded-[3px] border-[#262c35] bg-[#101317]">
          <DialogHeader>
            <DialogTitle className="text-[15px]">How the Halftone Generator works</DialogTitle>
            <DialogDescription className="text-[12px] text-[#7d8b9a]">Photo in, drill-ready SVG out. Everything runs in your browser; nothing is uploaded.</DialogDescription>
          </DialogHeader>
          <ol className="space-y-2.5 text-[12.5px] text-[#c4ced7] list-decimal pl-4 marker:text-[#00b9b3] marker:font-mono">
            <li>Load a PNG, JPG or WebP. Tune brightness, contrast, gamma and blur while watching the Grayscale view.</li>
            <li>Set the physical width/height. With the ratio locked, the other side follows the image proportions.</li>
            <li>Set maximum hole diameter with the slider or type its value (up to 25 mm, approximately 0.98425 in). Minimum hole size is always zero; white areas have no hole. Adjust Dot Spacing with the slider or numeric input, then Material Gap as a percentage of spacing. For example, 4 mm spacing at 20% leaves 0.8 mm between holes and permits at most a 3.2 mm hole.</li>
            <li>The gap percentage stays fixed when spacing changes, including recommendations, so the physical bridge changes too. Check the displayed mm/in gap suits your stock. Hole diameters are automatically reduced when spacing, borders or jitter require it.</li>
            <li>After uploading, Remove Background opens a local editor. Review the highlighted background, paint with Remove or Restore, then apply. You can reopen the mask or restore your original image. Removed areas remain uncut, including with inverted machining tones.</li>
            <li>Pick Grid, Hex or Jittered layout. Jitter keeps the same clearance rules.</li>
            <li>Select your V-bit angle. Depth = (Ø / 2) / tan(angle / 2). Set stock thickness to get a warning if a plunge would cut through.</li>
            <li>Export SVG. The file has exact physical width/height, a <span className="font-mono text-[#00b9b3]">border</span> group and a <span className="font-mono text-[#00b9b3]">vbit-holes</span> group of circles — assign a drilling or V-carve plunge toolpath in VCarve, Aspire, Fusion 360 or Carbide Create.</li>
          </ol>
          <p className="text-[11px] text-[#5f6c78]">Invert preview swaps the image colours while keeping the surrounding workspace white. It never changes machining settings, the preprocessing tone inversion or SVG export geometry.</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
