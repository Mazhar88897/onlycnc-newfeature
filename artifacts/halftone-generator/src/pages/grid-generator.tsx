import { useState, useCallback, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { ChevronRight, FileCheck2, Play, RotateCcw, AlertTriangle, HelpCircle } from "lucide-react";
import type { GcodeParams, GcodeProgram, ToolpathMove } from "@/lib/grid-generator/gcodeEngine";
import type { DisplayUnit } from "@/lib/grid-generator/units";
import { estimateToolpathComplexity, generateGcodeProgram, MAX_PREVIEW_SEGMENTS, validateGcodeParams } from "@/lib/grid-generator/gcodeEngine";
import { GridVisualizer } from "@/components/grid-generator/GridVisualizer";
import { GcodeReviewDialog } from "@/components/grid-generator/GcodeReviewDialog";
import { GettingStartedDialog } from "@/components/grid-generator/GettingStartedDialog";
import { InputField, ToggleGroup } from "@/components/grid-generator/InputField";
import { SpindleSpeedField } from "@/components/grid-generator/SpindleSpeedField";
import { BrandWordmark, ToolSwitcher } from "@/components/tool-switcher";

const GridVisualizer3D = lazy(() => import("@/components/grid-generator/GridVisualizer3D").then(module => ({ default: module.GridVisualizer3D })));

const DRAFT_KEY = "only-cncs:grid-generator-draft:v1";
const MM_TO_IN = 1 / 25.4;

const DEFAULT_PARAMS: GcodeParams = {
  gridCols: 5,
  gridRows: 5,
  shape: "square",
  shapeSize: 15,
  spacing: 5,
  feedRateMin: 400,
  feedRateMax: 2000,
  depthMin: 0.2,
  depthMax: 1.0,
  passes: 2,
  bitDiameter: 3.175,
  stepover: 40,
  spindleSpeed: 14000,
  strategy: "raster",
  offsetDirection: "center-out",
  entry: "ramp",
  zSafety: 5,
  zStart: 0,
};

interface SectionProps {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  testId?: string;
  children: React.ReactNode;
}

function Section({ title, summary, defaultOpen = true, testId, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div data-testid={testId} className="border border-border/60 rounded-lg overflow-hidden">
      <button
        type="button"
        data-testid={testId ? `toggle-${testId}` : undefined}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-2 bg-muted/20 px-3 py-2 text-left transition-colors hover:bg-muted/35 ${open ? "border-b border-border/60" : ""}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
          <span className="text-xs font-semibold text-foreground/85 uppercase tracking-wider truncate">{title}</span>
        </span>
        {summary && !open && <span className="font-mono text-[11px] text-muted-foreground truncate">{summary}</span>}
      </button>
      {open && <div className="p-3 space-y-3">{children}</div>}
    </div>
  );
}

type Unit = DisplayUnit;

function toDisplay(mmVal: number, unit: Unit, decimals?: number): number {
  const v = unit === "in" ? mmVal * MM_TO_IN : mmVal;
  const d = decimals ?? (unit === "in" ? 4 : 3);
  return parseFloat(v.toFixed(d));
}

function toMm(displayVal: number, unit: Unit): number {
  return unit === "in" ? displayVal * 25.4 : displayVal;
}

function dimUnit(unit: Unit) {
  return unit;
}

function feedUnit(unit: Unit) {
  return unit === "in" ? "in/min" : "mm/min";
}

export default function Generator() {
  useEffect(() => {
    const previousTitle = document.title;
    const title = "Only CNCs · Feed and Speed Grid Generator";
    const description = "Quickly create a feeds and speeds test grid to help dial-in your settings";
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

  const [params, setParams] = useState<GcodeParams>(DEFAULT_PARAMS);
  const [showToolpath, setShowToolpath] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [unit, setUnit] = useState<Unit>("mm");
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [toolpathMoves, setToolpathMoves] = useState<ToolpathMove[]>([]);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"settings" | "preview">("settings");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [review, setReview] = useState<{ program: GcodeProgram; params: GcodeParams } | null>(null);
  const [draftBanner, setDraftBanner] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const draftLoadedRef = useRef(false);

  useEffect(() => {
    if (draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { params?: Partial<GcodeParams>; unit?: Unit; viewMode?: "2d" | "3d" };
        if (parsed && typeof parsed === "object" && parsed.params) {
          const merged: GcodeParams = { ...DEFAULT_PARAMS, ...parsed.params };
          if (!validateGcodeParams(merged)) {
            setParams(merged);
            if (parsed.unit === "in" || parsed.unit === "mm") setUnit(parsed.unit);
            if (parsed.viewMode === "2d" || parsed.viewMode === "3d") setViewMode(parsed.viewMode);
            if (JSON.stringify(merged) !== JSON.stringify(DEFAULT_PARAMS) || parsed.unit === "in") {
              setDraftBanner("Restored your saved Grid Generator settings.");
            }
          }
        }
      }
    } catch {
      setStorageError("Browser storage is unavailable, so settings are not autosaved.");
    }
    setDraftReady(true);
  }, []);

  const update = useCallback(<K extends keyof GcodeParams>(key: K, value: GcodeParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: value }));
    setShowToolpath(false);
    setGenerated(false);
    setToolpathMoves([]);
    setGenerationError(null);
  }, []);

  const handleShapeChange = useCallback((shape: "square" | "circle") => {
    setParams((prev) => ({
      ...prev,
      shape,
      strategy: shape === "circle" ? "offset" : prev.strategy,
    }));
    setShowToolpath(false);
    setGenerated(false);
    setToolpathMoves([]);
    setGenerationError(null);
  }, []);

  const handleUnitToggle = useCallback(() => {
    setUnit((prev) => (prev === "mm" ? "in" : "mm"));
  }, []);

  const validationError = useMemo(() => validateGcodeParams(params), [params]);

  useEffect(() => {
    if (!draftReady || validationError) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ params, unit, viewMode }));
      setStorageError(null);
    } catch {
      setStorageError("Browser storage is full or blocked, so settings could not be autosaved.");
    }
  }, [draftReady, params, unit, viewMode, validationError]);
  const complexity = useMemo(() => estimateToolpathComplexity(params), [params]);
  const previewLimitError = !validationError && complexity.estimatedPreviewSegments > MAX_PREVIEW_SEGMENTS
    ? `Preview exceeds ${MAX_PREVIEW_SEGMENTS.toLocaleString()} segments. Reduce the grid or passes to simulate; G-code generation is still available.`
    : null;
  const actionError = validationError ?? generationError;

  const handleSimulate = () => {
    if (validationError || previewLimitError) return;
    try {
      const program = generateGcodeProgram(params);
      setToolpathMoves(program.moves);
      setShowToolpath(true);
      setGenerated(false);
      setGenerationError(null);
      setMobilePanel("preview");
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : "Unable to build the toolpath");
    }
  };

  const handleGenerate = () => {
    if (validationError) return;
    try {
      const program = generateGcodeProgram(params);
      setReview({ program, params: { ...params } });
      setReviewOpen(true);
      setGenerationError(null);
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : "Unable to generate G-code");
    }
  };

  const handleDownload = () => {
    if (!review) return;
    try {
      // Download precisely the reviewed snapshot, not a regenerated file.
      const blob = new Blob([review.program.gcode], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cnc-test-grid-${review.params.gridCols}x${review.params.gridRows}-${review.params.shapeSize}mm.nc`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setGenerated(true);
      setReviewOpen(false);
      setGenerationError(null);
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : "Unable to generate G-code");
    }
  };

  const handleReset = () => {
    setParams(DEFAULT_PARAMS);
    setShowToolpath(false);
    setGenerated(false);
    setToolpathMoves([]);
    setGenerationError(null);
    setDraftBanner(null);
    try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  };

  const totalDepthMax = params.depthMax * params.passes;

  const dimStep = unit === "in" ? 0.02 : 0.5;
  const smallDimStep = unit === "in" ? 0.001 : 0.05;
  const feedStep = unit === "in" ? 2 : 50;

  const displayFeedMin = toDisplay(params.feedRateMin, unit, 1);
  const displayFeedMax = toDisplay(params.feedRateMax, unit, 1);
  const displayDepthMin = toDisplay(params.depthMin, unit, 4);
  const displayDepthMax = toDisplay(params.depthMax, unit, 4);
  const displayShapeSize = toDisplay(params.shapeSize, unit);
  const displaySpacing = toDisplay(params.spacing, unit);
  const displayBitDiameter = toDisplay(params.bitDiameter, unit, 4);
  const displayZSafety = toDisplay(params.zSafety, unit);
  const displayTotalDepthMax = toDisplay(totalDepthMax, unit, 4);

  const displayPlungeMin = toDisplay(Math.round(params.feedRateMin * 0.5), unit, 1);
  const displayPlungeMax = toDisplay(Math.round(params.feedRateMax * 0.5), unit, 1);

  return (
    <div className="flex flex-col h-dvh bg-background overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3 sm:px-4 bg-[#101317]">
        <BrandWordmark />
        <div className="hidden sm:block h-7 w-px bg-[#262c35]" />
        <ToolSwitcher current="grid" />
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <span
            data-testid="status-draft-state"
            className={`hidden xl:inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-[11px] ${
              storageError || validationError
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-[#262c35] bg-[#0b0e12] text-[#8a96a3]"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${storageError || validationError ? "bg-amber-400" : "bg-[#00b9b3]"}`} />
            {storageError ? "Not autosaved" : validationError ? "Fix errors to save" : "Draft saved locally"}
          </span>
          <button
            type="button"
            onClick={handleUnitToggle}
            title="Display units only — G-code always outputs mm (G21)"
            data-testid="toggle-unit"
            className="flex items-center border border-[#262c35] rounded-[2px] bg-[#0b1014] p-[2px] text-[11px] font-medium"
          >
            <span className={`px-2 h-6 grid place-items-center rounded-[1px] transition-colors ${unit === "mm" ? "bg-[#00b9b3] text-[#04201f]" : "text-[#8b98a5] hover:text-[#e3e9ee]"}`}>mm</span>
            <span className={`px-2 h-6 grid place-items-center rounded-[1px] transition-colors ${unit === "in" ? "bg-[#00b9b3] text-[#04201f]" : "text-[#8b98a5] hover:text-[#e3e9ee]"}`}>in</span>
          </button>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="h-8 px-2 flex items-center justify-center gap-1.5 border border-[#262c35] rounded-[2px] text-[#9aa6b2] hover:text-[#00b9b3] hover:border-[#00b9b3]/50 transition-colors"
            data-testid="button-open-guide"
            aria-label="How to use"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline text-[11.5px]">How to use</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            data-testid="button-reset"
            title="Clear saved draft and reset to defaults"
            className="h-8 px-2.5 flex items-center gap-1.5 border border-[#262c35] rounded-[2px] text-[12px] text-[#9aa6b2] hover:text-[#e3e9ee] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>
      <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden">
      <nav aria-label="Workspace panels" className="flex shrink-0 gap-2 border-b border-border p-2 lg:hidden">
        {(["settings", "preview"] as const).map(panel => (
          <button key={panel} type="button" aria-pressed={mobilePanel === panel}
            onClick={() => setMobilePanel(panel)}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${mobilePanel === panel ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>
            {panel === "settings" ? "Settings" : "Preview"}
          </button>
        ))}
      </nav>
      <div className={`${mobilePanel === "settings" ? "flex" : "hidden"} lg:flex w-full lg:w-[350px] lg:shrink-0 min-h-0 flex-1 lg:flex-none flex-col border-r border-border/60 bg-sidebar overflow-hidden`}>
        <div className="px-4 py-3 border-b border-border/60">
          <h1 className="text-[15px] font-bold text-foreground leading-tight">Feed and Speed Grid Generator</h1>
          <p className="text-[11.5px] text-muted-foreground mt-0.5">
            GRBL-compatible G-code (always outputs mm · G21)
          </p>
        </div>

        <div className="flex-1 p-3 space-y-3 overflow-y-auto">
          {draftBanner && (
            <div data-testid="status-draft-banner" role="status" className="rounded-md border border-primary/35 bg-primary/10 px-3 py-2 text-xs text-foreground/90 flex items-start justify-between gap-2">
              <span>{draftBanner}</span>
              <span className="flex shrink-0 gap-2">
                <button type="button" onClick={handleReset} className="text-primary underline">Reset</button>
                <button type="button" onClick={() => setDraftBanner(null)} className="text-muted-foreground underline">Dismiss</button>
              </span>
            </div>
          )}
          {storageError && (
            <div role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              {storageError}
            </div>
          )}

          <Section
            title="Test layout"
            testId="section-test-layout"
            summary={`${params.gridCols}×${params.gridRows} ${params.shape} · ${displayShapeSize}${dimUnit(unit)}`}
          >
            <div className="grid grid-cols-2 gap-2">
              <InputField label="Columns (X)" helpText="How many shapes are arranged across the grid horizontally." value={params.gridCols} onChange={(v) => update("gridCols", Math.max(1, Math.round(v)))} min={1} max={20} testId="input-grid-cols" />
              <InputField label="Rows (Y)" helpText="How many shapes are arranged down the grid vertically." value={params.gridRows} onChange={(v) => update("gridRows", Math.max(1, Math.round(v)))} min={1} max={20} testId="input-grid-rows" />
            </div>
            <ToggleGroup
              label="Shape Type"
              helpText="Choose whether each test shape is cut as a square or a circle."
              options={[{ value: "square", label: "Square" }, { value: "circle", label: "Circle" }]}
              value={params.shape}
              onChange={(v) => handleShapeChange(v as "square" | "circle")}
              testId="toggle-shape"
            />
            <div className="grid grid-cols-2 gap-2">
              <InputField
                label="Shape Size"
                helpText="Sets the width of each square or the diameter of each circle."
                value={displayShapeSize}
                onChange={(v) => update("shapeSize", toMm(v, unit))}
                min={1}
                unit={dimUnit(unit)}
                step={dimStep}
                testId="input-shape-size"
              />
              <InputField
                label="Spacing"
                helpText="The clear distance between neighboring shapes in the grid."
                value={displaySpacing}
                onChange={(v) => update("spacing", toMm(v, unit))}
                min={0}
                unit={dimUnit(unit)}
                step={dimStep}
                testId="input-spacing"
              />
            </div>
          </Section>

          <Section
            title="Cutting ranges"
            testId="section-cutting-ranges"
            summary={`${displayFeedMin}–${displayFeedMax} · max ${displayTotalDepthMax}${dimUnit(unit)}`}
          >
            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">X-Axis — Feed Rate</p>
              <div className="grid grid-cols-2 gap-2">
                <InputField label="Min" helpText="The slowest X-axis cutting feed used in the generated test." value={displayFeedMin} onChange={(v) => update("feedRateMin", toMm(v, unit))} min={1} unit={feedUnit(unit)} step={feedStep} testId="input-feed-min" />
                <InputField label="Max" helpText="The fastest X-axis cutting feed used in the generated test." value={displayFeedMax} onChange={(v) => update("feedRateMax", toMm(v, unit))} min={1} unit={feedUnit(unit)} step={feedStep} testId="input-feed-max" />
              </div>
            </div>
            <div className="space-y-2 border-t border-border/50 pt-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Y-Axis — Depth per Pass</p>
              <div className="grid grid-cols-2 gap-2">
                <InputField label="Min" helpText="The shallowest cutting depth tested on the Y-axis." value={displayDepthMin} onChange={(v) => update("depthMin", toMm(v, unit))} min={0.001} unit={dimUnit(unit)} step={smallDimStep} testId="input-depth-min" />
                <InputField label="Max" helpText="The deepest per-pass cutting depth tested on the Y-axis." value={displayDepthMax} onChange={(v) => update("depthMax", toMm(v, unit))} min={0.001} unit={dimUnit(unit)} step={smallDimStep} testId="input-depth-max" />
              </div>
              <InputField label="Number of Passes" helpText="How many depth steps the tool uses to reach the final depth." value={params.passes} onChange={(v) => update("passes", Math.max(1, Math.round(v)))} min={1} max={20} testId="input-passes" />
              <div className="bg-muted/30 rounded px-2.5 py-1.5 text-xs text-muted-foreground font-mono flex justify-between">
                <span>Max total depth</span>
                <span className="text-foreground font-semibold">{displayTotalDepthMax} {dimUnit(unit)}</span>
              </div>
            </div>
          </Section>

          <Section
            title="Tool and strategy"
            testId="section-tool-strategy"
            summary={`⌀${displayBitDiameter}${dimUnit(unit)} · ${params.spindleSpeed.toLocaleString()} RPM · Z${displayZSafety}`}
          >
            <div className="grid grid-cols-2 gap-2">
              <InputField label="Bit Diameter" helpText="The cutter diameter used to calculate toolpath spacing and clearance." value={displayBitDiameter} onChange={(v) => update("bitDiameter", toMm(v, unit))} min={0.001} unit={dimUnit(unit)} step={unit === "in" ? 0.001 : 0.05} testId="input-bit-diameter" />
              <InputField label="Stepover" helpText="The overlap between adjacent clearing passes, as a percentage of bit diameter." value={params.stepover} onChange={(v) => update("stepover", Math.min(100, Math.max(1, v)))} min={1} max={100} unit="%" step={5} testId="input-stepover" />
            </div>
            <SpindleSpeedField value={params.spindleSpeed} onChange={(v) => update("spindleSpeed", v)} />
            <InputField label="Z Safety" helpText="The height the tool rapids to for clearance between cutting areas." value={displayZSafety} onChange={(v) => update("zSafety", toMm(v, unit))} min={1} unit={dimUnit(unit)} step={unit === "in" ? 0.1 : 1} testId="input-z-safety" />
            <div className="space-y-3 border-t border-border/50 pt-3">
              <ToggleGroup
                label="Clearing Strategy"
                helpText="Raster clears in parallel passes; offset clears with nested loops."
                options={[
                  { value: "raster", label: "Raster", disabled: params.shape === "circle" },
                  { value: "offset", label: "Offset" },
                ]}
                value={params.strategy}
                onChange={(v) => update("strategy", v as "raster" | "offset")}
                testId="toggle-strategy"
              />
              {params.shape === "circle" && (
                <p className="text-xs text-muted-foreground font-mono">Raster is not available for circles</p>
              )}
              {params.strategy === "offset" && (
                <ToggleGroup
                  label="Offset Direction"
                  helpText="Center Out cuts from the middle outward; Edge In cuts from the boundary inward."
                  options={[
                    { value: "center-out", label: "Center Out" },
                    { value: "edge-in", label: "Edge In" },
                  ]}
                  value={params.offsetDirection ?? "center-out"}
                  onChange={(v) => update("offsetDirection", v as "center-out" | "edge-in")}
                  testId="toggle-offset-direction"
                />
              )}
              <ToggleGroup
                label="Entry Method"
                helpText="Ramp descends at 10°, starting 40% of the depth per pass above the stock surface, or the previously cleared floor on later passes. A 1 mm depth per pass gives 0.4 mm clearance. Ramp length adapts without a fixed travel limit. Plunge lowers the cutter straight down."
                options={[
                  { value: "ramp", label: "Ramp" },
                  { value: "plunge", label: "Plunge" },
                ]}
                value={params.entry}
                onChange={(v) => update("entry", v as "ramp" | "plunge")}
                testId="toggle-entry"
              />
            </div>
          </Section>

          <details className="rounded-lg border border-border/50 bg-muted/15 px-3 py-2 text-xs">
            <summary className="cursor-pointer select-none font-medium text-muted-foreground hover:text-foreground">
              Technical details ({params.gridCols * params.gridRows} shapes · G21 mm)
            </summary>
            <div className="mt-2 space-y-1 font-mono text-xs border-t border-border/40 pt-2">
              <div className="flex justify-between text-muted-foreground">
                <span>Total shapes</span>
                <span className="text-foreground">{params.gridCols * params.gridRows}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Plunge rate range</span>
                <span className="text-foreground">{displayPlungeMin}–{displayPlungeMax} {feedUnit(unit)}</span>
              </div>
              {!validationError && (
                <div className="flex justify-between text-muted-foreground" data-testid="text-path-estimate">
                  <span>Estimated motions</span>
                  <span className="text-foreground">≤ {complexity.estimatedMotionBlocks.toLocaleString()}</span>
                </div>
              )}
            </div>
          </details>
        </div>

        <div className="p-3 border-t border-border/60 space-y-2">
          {actionError && (
            <div className="flex items-start gap-2 bg-destructive/15 border border-destructive/30 rounded-md px-3 py-2" data-testid="validation-error">
              <AlertTriangle className="w-3.5 h-3.5 text-destructive mt-0.5 shrink-0" />
              <p className="text-xs text-destructive leading-relaxed">{actionError}</p>
            </div>
          )}
          {previewLimitError && (
            <p className="text-xs text-amber-400 leading-relaxed" data-testid="preview-limit-warning">{previewLimitError}</p>
          )}

          <button
            onClick={handleSimulate}
            disabled={!!validationError || !!previewLimitError}
            data-testid="button-simulate"
            className="w-full flex items-center justify-center gap-2 bg-secondary text-secondary-foreground border border-border hover:bg-secondary/80 disabled:opacity-40 disabled:cursor-not-allowed rounded-md py-2 text-sm font-medium transition-all"
          >
            <Play className="w-3.5 h-3.5" />
            Simulate Toolpath
          </button>

          <button
            onClick={handleGenerate}
            disabled={!!validationError}
            data-testid="button-generate"
            className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed rounded-md py-2 text-sm font-semibold transition-all shadow-sm"
          >
            <FileCheck2 className="w-4 h-4" />
            {generated ? "Review G-code again" : "Review G-code"}
          </button>
        </div>
      </div>

      <div className={`${mobilePanel === "preview" ? "flex" : "hidden"} lg:flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden`}>
        <div className="px-3 sm:px-4 py-3 border-b border-border/60 bg-card/50 flex flex-wrap gap-3 items-center justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Live Grid Preview</h2>
            <span className="text-xs text-muted-foreground bg-muted/40 px-2 py-0.5 rounded font-mono">
              {params.gridCols} × {params.gridRows} — {viewMode === "2d" ? "Top-Down View" : "3D View"}
            </span>
            <button
              onClick={() => setViewMode(v => v === "2d" ? "3d" : "2d")}
              className="flex items-center gap-0 bg-muted/40 border border-border rounded-md overflow-hidden text-xs font-mono font-semibold"
            >
              <span className={`px-2.5 py-1 transition-colors ${viewMode === "2d" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>2D</span>
              <span className={`px-2.5 py-1 transition-colors ${viewMode === "3d" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>3D</span>
            </button>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {showToolpath && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-orange-400/70 inline-block rounded" style={{ backgroundImage: "repeating-linear-gradient(90deg, #f97316 0px, #f97316 3px, transparent 3px, transparent 6px)" }} />
                  Travel
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-cyan-400/60 inline-block rounded" />
                  Clearing
                </span>
                {params.entry === "ramp" && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-yellow-400 inline-block rounded" style={{ backgroundImage: "repeating-linear-gradient(90deg, #facc15 0px, #facc15 3px, transparent 3px, transparent 6px)" }} />
                    Ramp entry
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#03BFB5] inline-block rounded" />
                  Perimeter
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-blue-400 inline-block rounded" />
                  Shape
                </span>
              </div>
            )}
            {!showToolpath && (
              <span className="text-muted-foreground/60 text-xs">Click "Simulate Toolpath" to overlay cutting paths</span>
            )}
          </div>
        </div>

        <div className="flex-1 p-2 sm:p-4 min-h-0">
          <div className="w-full h-full rounded-lg overflow-hidden border border-border/40">
            {viewMode === "2d" ? (
              <GridVisualizer
                params={params}
                showToolpath={showToolpath}
                validationError={validationError}
                moves={toolpathMoves}
                displayUnit={unit}
              />
            ) : (
              validationError ? (
                <div className="h-full flex items-center justify-center p-6 text-sm text-destructive text-center">{validationError}</div>
              ) : (
                <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading 3D preview…</div>}><GridVisualizer3D
                  params={params}
                  showToolpath={showToolpath}
                  moves={toolpathMoves}
                  displayUnit={unit}
                /></Suspense>
              )
            )}
          </div>
        </div>

        <div className="px-4 py-2 border-t border-border/60 bg-card/30">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs font-mono text-muted-foreground">
            <span>Feed: <span className="text-foreground">{displayFeedMin}–{displayFeedMax} {feedUnit(unit)}</span></span>
            <span>Depth: <span className="text-foreground">{displayDepthMin}–{displayDepthMax} {dimUnit(unit)}/pass</span></span>
            <span>Total depth: <span className="text-foreground">0–{displayTotalDepthMax} {dimUnit(unit)}</span></span>
            <span>Bit: <span className="text-foreground">⌀{displayBitDiameter}{dimUnit(unit)}</span></span>
            <span>RPM: <span className="text-foreground">{params.spindleSpeed.toLocaleString()}</span></span>
            <span className="ml-auto text-muted-foreground/50">GRBL Compatible · G21 · G90</span>
          </div>
        </div>
      </div>
      <GcodeReviewDialog open={reviewOpen} onOpenChange={setReviewOpen}
        program={review?.program ?? null} params={review?.params ?? params} onDownload={handleDownload} />
      <GettingStartedDialog open={guideOpen} onOpenChange={setGuideOpen} />
      </div>
    </div>
  );
}
