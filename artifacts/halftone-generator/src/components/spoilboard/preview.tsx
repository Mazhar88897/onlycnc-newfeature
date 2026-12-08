import { Component, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Box, Grid2x2, RotateCcw, ScanLine, AlertTriangle } from 'lucide-react';
import type { Geometry } from '@/lib/spoilboard/geometry';
import { Preview2D } from './preview-2d';

const Preview3D = lazy(() => import('./preview-3d'));

class CanvasBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function SpoilboardPreview({ g, stale, machined, vertical }: { g: Geometry; stale: boolean; machined: boolean; vertical: boolean }) {
  const [mode, setMode] = useState<'3d' | '2d'>('2d');
  const [failure, setFailure] = useState<string | null>(null);
  const [view, setView] = useState<'persp' | 'top'>('top');
  const [nonce, setNonce] = useState(0);
  const [boundaryKey, setBoundaryKey] = useState(0);
  const conflicts = useMemo(() => new Set(g.issues.flatMap(i => i.holeIds ?? [])), [g]);
  const show3d = mode === '3d' && !failure;
  const btn = (on: boolean) => `inline-flex items-center gap-1.5 rounded-[2px] px-2 py-1 text-[11px] transition-colors ${on ? 'bg-[#00b9b3]/15 text-[#5fe0db]' : 'text-[#8a96a3] hover:text-[#e8eef3]'}`;
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-[#1c2129] bg-[#101317] px-2 py-1.5">
        <button type="button" data-testid="button-view-3d" aria-pressed={show3d} className={btn(show3d)} onClick={() => { setFailure(null); setBoundaryKey(k => k + 1); setMode('3d'); }}><Box className="h-3.5 w-3.5" />3D</button>
        <button type="button" data-testid="button-view-2d" aria-pressed={!show3d} className={btn(!show3d)} onClick={() => setMode('2d')}><ScanLine className="h-3.5 w-3.5" />2D</button>
        {show3d && <>
          <span className="mx-1 h-4 w-px bg-[#262c35]" />
          <button type="button" data-testid="button-camera-persp" className={btn(view === 'persp')} onClick={() => { setView('persp'); setNonce(n => n + 1); }}><Box className="h-3.5 w-3.5" />Perspective</button>
          <button type="button" data-testid="button-camera-top" className={btn(view === 'top')} onClick={() => { setView('top'); setNonce(n => n + 1); }}><Grid2x2 className="h-3.5 w-3.5" />Top</button>
          <button type="button" data-testid="button-camera-reset" className={btn(false)} onClick={() => { setView('persp'); setNonce(n => n + 1); }}><RotateCcw className="h-3.5 w-3.5" />Reset</button>
        </>}
        {show3d && (
          <span className="ml-auto hidden font-mono text-[10.5px] text-[#8a96a3] md:inline">drag orbit · scroll zoom · right-drag pan</span>
        )}
      </div>
      <div className="relative min-h-0 flex-1 workspace-grid">
        {show3d ? (
          <CanvasBoundary key={boundaryKey} onError={() => setFailure('The 3D view crashed. Showing the 2D plan instead.')}>
            <Suspense fallback={<div className="absolute inset-0 animate-pulse bg-[#0d1116]" />}>
              <Preview3D g={g} conflicts={conflicts} machined={machined} vertical={vertical} view={view} nonce={nonce}
                onLost={() => setFailure('The graphics context was lost (GPU reset or too many tabs). Showing the 2D plan; press 3D to retry.')} />
            </Suspense>
          </CanvasBoundary>
        ) : (
          <div className="absolute inset-0 p-4"><Preview2D g={g} conflicts={conflicts} machined={machined} /></div>
        )}
        <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-col gap-1.5">
          {stale && <div data-testid="status-preview-stale" className="pointer-events-auto flex items-center gap-1.5 rounded-[2px] border border-[#e3a73b]/40 bg-[#14110b]/90 px-2 py-1 text-[11px] text-[#ecc98a]"><AlertTriangle className="h-3.5 w-3.5" />Showing last valid layout — fix the highlighted parameters.</div>}
          {failure && <div data-testid="status-preview-fallback" className="pointer-events-auto rounded-[2px] border border-[#e5534b]/40 bg-[#160d0c]/90 px-2 py-1 text-[11px] text-[#f0a29d]">{failure}</div>}
        </div>
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-end justify-between gap-2">
          <div className="flex flex-wrap gap-x-3 gap-y-1 rounded-[2px] bg-[#0b0e12]/85 px-2 py-1 font-mono text-[10.5px] text-[#9aa6b2]">
            <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#00e0d8]" />origin</span>
            {conflicts.size > 0 && <span className="text-[#f0a29d]"><i className="mr-1 inline-block h-2 w-2 rounded-full border border-[#ff5a4f]" />conflict ({conflicts.size})</span>}
            {g.activeExclusions.length > 0 && <span><i className="mr-1 inline-block h-2 w-2 rounded-full border border-dashed border-[#8a96a3]" />excluded ({g.activeExclusions.length})</span>}
            {g.surfacing && <span><i className="mr-1 inline-block h-0 w-3 border-t border-dashed border-[#00b9b3] align-middle" />surfacing</span>}
          </div>
          <details className="pointer-events-auto relative max-w-xs">
            <summary className="cursor-pointer list-none rounded-[2px] bg-[#0b0e12]/85 px-2 py-1 text-[9.5px] text-[#8a96a3] hover:text-[#c4ced7]">Preview information</summary>
            <p className="absolute bottom-full right-0 mb-1 w-64 rounded-[2px] border border-[#262c35] bg-[#101317]/95 px-2 py-1.5 text-[10px] leading-snug text-[#a9b4bf]">
              The 2D view shows the layout geometry. 3D material thickness and recess depths are illustrative; verify dimensions and toolpaths in your CAM software before machining.
            </p>
          </details>
        </div>
      </div>
    </div>
  );
}
