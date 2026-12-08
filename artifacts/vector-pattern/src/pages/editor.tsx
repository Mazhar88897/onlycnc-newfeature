import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, Circle, Download, FilePlus2, FileUp, Hand, Hexagon, HelpCircle, Home, Info, Maximize, Minus, MousePointer2,
  PenTool, Plus, Redo2, Sparkles, Spline, Square, Star, Triangle, Undo2, X,
} from 'lucide-react';
import { toUnit, type XY } from '@/lib/model';
import type { Tool } from '@/lib/editor';
import { cn } from '@/lib/utils';
import { useEditor } from '@/hooks/use-editor';
import { Workspace, type GridState, type ViewState } from '@/components/workspace';
import { CropPanel, DocumentPanel, EffectPanel, LayersPanel, ObjectPanel } from '@/components/panels';
import { AlignmentPanel } from '@/components/alignment-panel';
import { HelpDialog } from '@/components/help-dialog';
import { Btn, Section, Segmented, Wordmark } from '@/components/ui-kit';
import { importVectorText, MAX_VECTOR_FILE_BYTES } from '@/lib/import-vector';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: <MousePointer2 className="h-4 w-4" /> },
  { id: 'node', label: 'Node', key: 'A', icon: <Spline className="h-4 w-4" /> },
  { id: 'pen', label: 'Pen', key: 'P', icon: <PenTool className="h-4 w-4" /> },
  { id: 'rectangle', label: 'Rectangle', key: 'R', icon: <Square className="h-4 w-4" /> },
  { id: 'ellipse', label: 'Ellipse', key: 'E', icon: <Circle className="h-4 w-4" /> },
  { id: 'triangle', label: 'Triangle', key: 'T', icon: <Triangle className="h-4 w-4" /> },
  { id: 'polygon', label: 'Polygon', key: 'G', icon: <Hexagon className="h-4 w-4" /> },
  { id: 'star', label: 'Star', key: 'S', icon: <Star className="h-4 w-4" /> },
  { id: 'hand', label: 'Pan', key: 'H', icon: <Hand className="h-4 w-4" /> },
];

const ONBOARDING_DISMISSED_KEY = 'vector-pattern:onboarding-dismissed';

function readOnboardingDismissed() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function EditorPage() {
  const ed = useEditor();
  const [tool, setTool] = useState<Tool>('select');
  const [view, setView] = useState<ViewState>({ s: 10, ox: 40, oy: 40 });
  const [grid, setGrid] = useState<GridState>({ size: 1, show: true, snap: false });
  const [fitKey, setFitKey] = useState(0);
  const [help, setHelp] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(readOnboardingDismissed);
  const [cursor, setCursor] = useState<XY | null>(null);
  const [importing, setImporting] = useState(false);
  const wsRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const unit = ed.doc.unit;
  const empty = ed.doc.objects.length === 0 && !ed.draft;
  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, 'true');
    } catch {
      ed.notify('warn', 'The guide is closed, but this browser could not save that preference.');
    }
  };

  const zoomBy = useCallback((k: number) => {
    const el = wsRef.current;
    const w = el?.clientWidth ?? 800, h = el?.clientHeight ?? 600;
    setView((v) => {
      const s = Math.max(0.05, Math.min(4000, v.s * k));
      return { s, ox: w / 2 - ((w / 2 - v.ox) / v.s) * s, oy: h / 2 - ((h / 2 - v.oy) / v.s) * s };
    });
  }, []);

  /* keyboard */
  const edRef = useRef(ed);
  edRef.current = ed;
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const importFile = async (file: File) => {
    if (importing) return;
    if (file.size > MAX_VECTOR_FILE_BYTES) {
      edRef.current.notify('err', 'Vector files must be 10 MB or smaller. The workspace was not changed.');
      return;
    }
    const extension = file.name.split('.').at(-1)?.toLowerCase();
    if (extension === 'eps' || extension === 'ai') {
      edRef.current.notify('err', `${extension.toUpperCase()} files are not supported yet. Export or save the artwork as SVG or DXF, then import that file.`);
      return;
    }
    setImporting(true);
    try {
      const text = await file.text();
      const source = edRef.current.doc;
      const result = await importVectorText(file.name, text, source.unit, { width: source.width, height: source.height });
      const current = edRef.current;
      const digits = current.doc.unit === 'in' ? 3 : current.doc.unit === 'px' ? 1 : 2;
      const width = toUnit(result.sourceSizeMm.width, current.doc.unit).toFixed(digits);
      const height = toUnit(result.sourceSizeMm.height, current.doc.unit).toFixed(digits);
      const assumption = result.assumedUnits ? ` DXF had no unit setting; assumed ${result.assumedUnits}.` : ` Source units: ${result.sourceUnits}.`;
      current.actions.importObjects(
        result.objects,
        `Imported ${result.objects.length} editable paths from ${file.name} (${width} × ${height} ${current.doc.unit}). Original scale kept; artwork centred in the work area.${assumption}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The vector file could not be imported.';
      edRef.current.notify('err', `${message} The workspace was not changed.`);
    } finally {
      setImporting(false);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const E = edRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) E.redo(); else E.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); E.redo(); return; }
      if (mod && k === 'd') { e.preventDefault(); E.actions.duplicate(gridRef.current.size || 1); return; }
      if (mod && k === 'g') { e.preventDefault(); if (e.shiftKey) E.actions.ungroup(); else E.actions.group(); return; }
      if (mod && k === 's') { e.preventDefault(); E.actions.exportSvg(); return; }
      if (mod) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); E.actions.remove(); return; }
      if (e.key === 'Escape' && tool !== 'pen') { E.setSelection([]); return; }
      if (e.key.startsWith('Arrow') && E.roots.length) {
        e.preventDefault();
        const st = (gridRef.current.snap ? gridRef.current.size : 0.1) * (e.shiftKey ? 10 : 1);
        const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0;
        const dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0;
        E.actions.transform({ translateX: dx, translateY: dy });
        return;
      }
      if (k === 'f') { setFitKey((n) => n + 1); return; }
      if (k === '=' || k === '+') { zoomBy(1.25); return; }
      if (k === '-') { zoomBy(0.8); return; }
      if (k === '?') { setHelp(true); return; }
      if (k === 'i' && !importing) { importInputRef.current?.click(); return; }
      const found = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (found) setTool(found.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, zoomBy, importing]);

  const st = ed.status;
  const fmt = (mm: number) => toUnit(mm, unit).toFixed(unit === 'in' ? 3 : unit === 'px' ? 1 : 2);

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] flex flex-col bg-[#0b1118] text-[#e3e9ee]">
      <header className="min-h-14 sm:h-14 shrink-0 flex flex-wrap sm:flex-nowrap items-center gap-x-2 sm:gap-3 gap-y-2 px-3 sm:px-4 py-2 sm:py-0 border-b border-[#262c35] bg-[#101317]">
        <Wordmark />
        <div className="hidden sm:block h-7 w-px bg-[#262c35]" />
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <a
            href="/"
            data-testid="button-home"
            aria-label="Toolbox home"
            title="Back to CNC Toolbox home"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[2px] border border-transparent px-2 text-[12px] text-[#9aa6b2] transition-colors hover:border-[#262c35] hover:text-[#e3e9ee]"
          >
            <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Home</span>
          </a>
          <span className="h-4 w-px bg-[#262c35] shrink-0" aria-hidden="true" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button data-testid="button-tools" aria-label="Choose Only CNCs tool" className="flex items-center gap-1.5 h-8 px-1.5 sm:px-2.5 text-[12px] text-[#d6dee5] border border-transparent hover:border-[#262c35] rounded-[2px] transition-colors">
                <span className="text-[#8b98a5]">Tools</span><span className="hidden md:inline">/ Vector Pattern Tool</span><ChevronDown className="h-3.5 w-3.5 text-[#8b98a5]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72 rounded-[3px] border-[#262c35] bg-[#101317]">
              <DropdownMenuLabel className="text-[10.5px] uppercase tracking-[0.14em] text-[#8b98a5]">Only CNCs tools</DropdownMenuLabel>
              <DropdownMenuItem asChild>
                <a data-testid="link-toolbox-home" href="/" className="flex flex-col items-start gap-0.5 cursor-pointer">
                  <span className="text-[12.5px]">CNC Toolbox</span>
                  <span className="text-[11px] text-[#8b98a5]">Choose a CNC workflow</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-[#262c35]" />
              <DropdownMenuItem asChild>
                <a data-testid="link-grid-generator" href="/grid-generator/" className="flex flex-col items-start gap-0.5 cursor-pointer">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[12.5px]">Feed and Speed Grid Generator</span>
                    <span className="font-mono text-[10px] text-[#8b98a5]">G-code</span>
                  </div>
                  <span className="text-[11px] text-[#8b98a5]">Quickly create a feeds and speeds test grid to help dial-in your settings</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-[#262c35]" />
              <DropdownMenuItem asChild>
                <a data-testid="link-halftone" href="/halftone" className="flex flex-col items-start gap-0.5 cursor-pointer">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[12.5px]">Halftone Generator</span>
                    <span className="font-mono text-[10px] text-[#8b98a5]">SVG</span>
                  </div>
                  <span className="text-[11px] text-[#8b98a5]">Image to V-bit hole pattern</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-[#262c35]" />
              <DropdownMenuItem data-testid="link-vector-pattern" className="flex flex-col items-start gap-0.5">
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-[#00d2ca]">Vector Pattern Tool</span>
                  <span className="font-mono text-[10px] text-[#00d2ca]">SVG</span>
                </div>
                <span className="text-[11px] text-[#8b98a5]">Current tool</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-[#262c35]" />
              <DropdownMenuItem asChild>
                <a data-testid="link-spoilboard-generator" href="/spoilboard-generator/" className="flex flex-col items-start gap-0.5 cursor-pointer">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[12.5px]">Spoilboard Generator</span>
                    <span className="font-mono text-[10px] text-[#8b98a5]">SVG</span>
                  </div>
                  <span className="text-[11px] text-[#8b98a5]">Plan strips, tracks and holes; export CAD/CAM vectors</span>
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="ml-auto w-full sm:w-auto flex justify-end items-center gap-1.5 sm:gap-2">
          <span
            data-testid="status-draft-state"
            className={cn(
              'hidden xl:inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-[11px]',
              ed.storageError
                ? 'border-[#e3a73b]/40 bg-[#e3a73b]/10 text-[#ecc98a]'
                : 'border-[#262c35] bg-[#0b0e12] text-[#8a96a3]',
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', ed.storageError ? 'bg-[#e3a73b]' : 'bg-[#00b9b3]')} />
            {ed.storageError ? 'Not autosaved' : 'Draft saved locally'}
          </span>
          <div className="flex">
            <button data-testid="button-undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!ed.hist.past.length} onClick={ed.undo} className="h-8 w-8 grid place-items-center border border-[#262c35] rounded-l-[2px] text-[#9aa6b2] hover:text-[#00b9b3] disabled:opacity-30"><Undo2 className="h-4 w-4" /></button>
            <button data-testid="button-redo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!ed.hist.future.length} onClick={ed.redo} className="h-8 w-8 grid place-items-center border border-l-0 border-[#262c35] rounded-r-[2px] text-[#9aa6b2] hover:text-[#00b9b3] disabled:opacity-30"><Redo2 className="h-4 w-4" /></button>
          </div>
          <Segmented testId="toggle-unit" size="sm" value={unit} onChange={(u) => ed.actions.setDoc({ unit: u })} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'in' }, { value: 'px', label: 'px' }]} />
          <button data-testid="button-help" onClick={() => setHelp(true)} className="h-8 px-2 flex items-center justify-center gap-1.5 border border-[#262c35] rounded-[2px] text-[#9aa6b2] hover:text-[#00b9b3] hover:border-[#00b9b3]/50 transition-colors" aria-label="How to use">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline text-[11.5px]">How to use</span>
          </button>
          <button data-testid="button-new" onClick={ed.actions.clear} disabled={empty} title="Clear workspace and saved draft" className="hidden sm:flex h-8 px-2.5 items-center gap-1.5 border border-[#262c35] rounded-[2px] text-[12px] text-[#9aa6b2] hover:text-[#e3e9ee] disabled:opacity-30">
            <FilePlus2 className="h-3.5 w-3.5" /> New
          </button>
          <Btn testId="button-export" title="Export SVG" tone="solid" disabled={!ed.doc.objects.length} onClick={ed.actions.exportSvg}><Download className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Export SVG</span></Btn>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* tool rail */}
        <nav aria-label="Tools" className="shrink-0 flex lg:flex-col gap-1 p-1.5 overflow-x-auto thin-scroll border-b lg:border-b-0 lg:border-r border-[#262c35] bg-[#101317]">
          <input
            ref={importInputRef}
            type="file"
            accept=".svg,.dxf,.eps,.ai"
            disabled={importing}
            className="sr-only"
            aria-label="Choose an SVG or DXF file to import"
            data-testid="input-import-vector"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void importFile(file);
              event.currentTarget.value = '';
            }}
          />
          {TOOLS.map((t, i) => (
            <div key={t.id} className="contents">
              {(i === 3 || i === 8) && <span className="shrink-0 w-px h-8 lg:h-px lg:w-8 bg-[#262c35] mx-0.5 lg:my-1 self-center" />}
              <button
                type="button"
                data-testid={`tool-${t.id}`}
                aria-label={`${t.label} (${t.key})`}
                aria-pressed={tool === t.id}
                title={`${t.label} (${t.key})`}
                onClick={() => setTool(t.id)}
                className={cn('relative h-9 w-9 shrink-0 grid place-items-center rounded-[2px] border transition-colors',
                  tool === t.id ? 'bg-[#00b9b3] border-[#00b9b3] text-[#04201f]' : 'border-transparent text-[#8b98a5] hover:text-[#e3e9ee] hover:border-[#262c35]')}
              >
                {t.icon}
                <span className={cn('absolute bottom-[1px] right-[3px] font-mono text-[8px]', tool === t.id ? 'text-[#04201f]/70' : 'text-[#4b5662]')}>{t.key}</span>
              </button>
            </div>
          ))}
          <span aria-hidden="true" className="shrink-0 w-px h-8 lg:h-px lg:w-8 bg-[#262c35] mx-0.5 lg:my-1 self-center" />
          <button
            type="button"
            data-testid="tool-import-vector"
            aria-label="Import vector artwork (I)"
            title="Import SVG or DXF. EPS and AI must be exported as SVG or DXF."
            disabled={importing}
            onClick={() => importInputRef.current?.click()}
            className="relative h-9 w-9 shrink-0 grid place-items-center rounded-[2px] border border-transparent text-[#8b98a5] hover:text-[#e3e9ee] hover:border-[#262c35] transition-colors disabled:opacity-40"
          >
            <FileUp className="h-4 w-4" />
            <span className="absolute bottom-[1px] right-[3px] font-mono text-[8px] text-[#4b5662]">{importing ? '…' : 'I'}</span>
          </button>
        </nav>

        {/* workspace */}
        <main className="relative flex-none lg:flex-1 min-w-0 min-h-[420px] lg:min-h-0 flex flex-col h-[62dvh] lg:h-auto">
          <div ref={wsRef} className="relative flex-1 min-h-0">
            <Workspace ed={ed} tool={tool} view={view} setView={setView} grid={grid} fitKey={fitKey} onCursor={setCursor} />
            {empty && tool === 'select' && !onboardingDismissed && <Onboarding onExample={ed.actions.loadExample} onDraw={() => setTool('star')} onHelp={() => setHelp(true)} onDismiss={dismissOnboarding} />}
            <div className="absolute right-3 bottom-3 flex items-center border border-[#262c35] bg-[#101317]/95 rounded-[2px]">
              <button data-testid="button-zoom-out" aria-label="Zoom out" onClick={() => zoomBy(0.8)} className="h-8 w-8 grid place-items-center text-[#8b98a5] hover:text-[#00b9b3]"><Minus className="h-3.5 w-3.5" /></button>
              <span data-testid="text-zoom" className="w-14 text-center font-mono text-[11px] text-[#c4ced7]">{Math.round((view.s / (96 / 25.4)) * 100)}%</span>
              <button data-testid="button-zoom-in" aria-label="Zoom in" onClick={() => zoomBy(1.25)} className="h-8 w-8 grid place-items-center text-[#8b98a5] hover:text-[#00b9b3]"><Plus className="h-3.5 w-3.5" /></button>
              <button data-testid="button-fit" aria-label="Fit work area" onClick={() => setFitKey((n) => n + 1)} className="h-8 w-8 grid place-items-center border-l border-[#262c35] text-[#8b98a5] hover:text-[#00b9b3]"><Maximize className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <footer className="h-8 shrink-0 flex items-center gap-3 px-3 border-t border-[#262c35] bg-[#101317] text-[11px]">
            <span key={st.at} data-testid="status-message" role="status" className={cn('panel-in flex min-w-0 items-center gap-1.5 truncate',
              st.tone === 'ok' && 'text-[#00d2ca]', st.tone === 'err' && 'text-[#ef6a5e]', st.tone === 'warn' && 'text-[#f0b04a]', st.tone === 'info' && 'text-[#8b98a5]')}>
              {st.tone === 'ok' ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : st.tone === 'info' ? <Info className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{st.text}</span>
            </span>
            <span className="ml-auto hidden sm:inline font-mono text-[10.5px] text-[#5f6c78] tabular-nums" data-testid="text-cursor">
              {cursor ? `x ${fmt(cursor.x)}  y ${fmt(cursor.y)} ${unit}` : `${fmt(ed.doc.width)} × ${fmt(ed.doc.height)} ${unit}`}
            </span>
          </footer>
        </main>

        {/* inspector */}
        <aside className="lg:w-[340px] shrink-0 lg:overflow-y-auto thin-scroll bg-[#101317] border-t lg:border-t-0 lg:border-l border-[#262c35] p-3 space-y-3">
          {ed.draftRestored && (
            <div data-testid="status-draft-banner" role="status" className="rounded-[3px] border border-[#00b9b3]/35 bg-[#00b9b3]/[0.07] px-2.5 py-2 text-[11px] leading-relaxed text-[#c4ced7] flex items-start justify-between gap-2">
              <span>Restored your saved Vector Pattern draft.</span>
              <span className="flex shrink-0 gap-2">
                <button type="button" onClick={ed.actions.clear} className="text-[#5fe0db] underline">Clear</button>
                <button type="button" onClick={() => ed.setDraftRestored(false)} className="text-[#8b98a5] underline">Dismiss</button>
              </span>
            </div>
          )}
          {ed.storageError && (
            <div role="status" className="rounded-[3px] border border-[#e3a73b]/40 bg-[#e3a73b]/[0.07] px-2.5 py-2 text-[11px] text-[#ecc98a]">
              {ed.storageError}
            </div>
          )}

          {empty ? (
            <>
              <Section title="Start a pattern" testId="panel-start">
                <p className="text-[11.5px] leading-relaxed text-[#9aa6b2]">
                  Draw a starting shape on the canvas, import an SVG or DXF, or open the example rosette.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Btn testId="button-inspector-draw-star" tone="solid" onClick={() => setTool('star')}><Star className="h-3.5 w-3.5" /> Draw star</Btn>
                  <Btn testId="button-inspector-import" tone="teal" onClick={() => importInputRef.current?.click()}><FileUp className="h-3.5 w-3.5" /> Import</Btn>
                </div>
                <Btn testId="button-inspector-example" className="w-full" onClick={ed.actions.loadExample}><Sparkles className="h-3.5 w-3.5" /> Load example pattern</Btn>
              </Section>
              <DocumentPanel ed={ed} grid={grid} setGrid={setGrid} />
            </>
          ) : (
            <>
              <LayersPanel ed={ed} />
              {ed.roots.length > 0 ? (
                <>
                  <ObjectPanel ed={ed} />
                  <AlignmentPanel ed={ed} />
                  {ed.roots.length === 1 && <EffectPanel ed={ed} />}
                </>
              ) : (
                <div data-testid="hint-select-object" className="rounded-[3px] border border-[#262c35] bg-[#0d1216] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#9aa6b2]">
                  Select a shape on the canvas or in Layers to edit its size, alignment, or repeat effect.
                </div>
              )}
              <CropPanel ed={ed} />
              <DocumentPanel ed={ed} grid={grid} setGrid={setGrid} />
            </>
          )}
          <p className="px-1 text-[10.5px] leading-snug text-[#8b98a5]" data-testid="text-memory-note">
            Drafts autosave in this browser. Export SVG to keep a permanent copy.
          </p>
        </aside>
      </div>
      <HelpDialog open={help} onOpenChange={setHelp} />
    </div>
  );
}

function Onboarding({ onExample, onDraw, onHelp, onDismiss }: { onExample: () => void; onDraw: () => void; onHelp: () => void; onDismiss: () => void }) {
  const steps = ['Draw', 'Repeat', 'Expand', 'Crop', 'Export'];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-3">
      <div data-testid="panel-onboarding" className="panel-in pointer-events-auto w-full max-w-[460px] border border-[#262c35] bg-[#101317]/97 rounded-[3px] shadow-[0_18px_40px_-18px_rgba(0,0,0,.8)]">
        <div className="px-4 pt-3.5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#00b9b3]">Empty workspace</div>
              <h2 className="mt-1 text-[15px] font-semibold text-[#f1f5f8]">Build a coin pattern from one shape.</h2>
            </div>
            <button
              type="button"
              data-testid="button-close-onboarding"
              aria-label="Close empty workspace guide"
              title="Close guide"
              onClick={onDismiss}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-[2px] border border-transparent text-[#7d8b9a] transition-colors hover:border-[#262c35] hover:bg-[#1a2028] hover:text-[#f1f5f8]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ol className="mt-3 flex items-center gap-1 font-mono text-[10.5px] text-[#7d8b9a]">
            {steps.map((s, i) => (
              <li key={s} className="flex items-center gap-1">
                <span className="text-[#00b9b3]">{String(i + 1).padStart(2, '0')}</span> {s}
                {i < steps.length - 1 && <span className="text-[#323a45] px-0.5">/</span>}
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-[#262c35] px-4 py-3">
          <Btn testId="button-start-drawing" tone="solid" onClick={onDraw}><Star className="h-3.5 w-3.5" /> Draw a star</Btn>
          <Btn testId="button-load-example" tone="teal" onClick={onExample}><Sparkles className="h-3.5 w-3.5" /> Load example</Btn>
          <Btn testId="button-onboarding-help" onClick={onHelp}>How it works</Btn>
        </div>
      </div>
    </div>
  );
}
