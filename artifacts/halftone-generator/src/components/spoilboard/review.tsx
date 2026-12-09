import { useState } from 'react';
import { Download, RotateCcw, Pencil, FileDown } from 'lucide-react';
import { STAGES, toDisplay, type Config } from '@/lib/spoilboard/project';
import type { Geometry } from '@/lib/spoilboard/geometry';
import { createSpoilboardDxf } from '@/lib/spoilboard/dxf';
import { OPERATIONS, CAM_NOTICE, createSpoilboardSvg, type Operation } from '@/lib/spoilboard/svg';
import { Section, Note } from './fields';
import { IssueList } from './issues';
import type { AutoSpacingControls } from './issues';

const LABEL: Record<Operation, string> = {
  surfacing: 'Surfacing boundary', 'track-slots': 'Track slots', 'insert-bores': 'Insert bores',
  'insert-head-recesses': 'Insert head recesses', 'dog-holes': 'Dog holes', 'engraving-grid': 'Engraving grid',
};

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReviewStage({ c, g, update, onEdit, onExclude, autoSpacing }: { c: Config; g: Geometry; update: (fn: (d: Config) => void) => void; onEdit: (s: number) => void; onExclude: (ids: string[]) => void; autoSpacing?: AutoSpacingControls }) {
  const [err, setErr] = useState<string | null>(null);
  const u = c.unit;
  const d = (mm: number) => `${Number(toDisplay(mm, u).toFixed(3))} ${u}`;
  const active = g.holes.filter(h => !h.excluded);
  const counts: Record<Operation, number> = {
    surfacing: g.surfacing ? 1 : 0,
    'track-slots': c.tracks.enabled && c.tracks.construction === 'machined' ? g.tracks.length : 0,
    'insert-bores': active.filter(h => h.kind === 'insert').length,
    'insert-head-recesses': active.filter(h => h.kind === 'insert' && h.headRadius).length,
    'dog-holes': active.filter(h => h.kind === 'dog').length,
    'engraving-grid': g.lines.length + g.borders.length,
  };
  const blocked = g.issues.length > 0;
  const hasOperations = Object.values(counts).some(n => n > 0);
  const exportSvg = (op?: Operation) => {
    setErr(null);
    try { download(`spoilboard-${op ?? 'all'}.svg`, createSpoilboardSvg(c, op), 'image/svg+xml'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Export failed.'); }
  };
  const exportDxf = () => {
    setErr(null);
    try { download('spoilboard-all-layers.dxf', createSpoilboardDxf(c), 'application/dxf'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Export failed.'); }
  };
  const restore = (ids: string[]) => update(x => { x.exclusions = x.exclusions.filter(e => !ids.includes(e)); });
  const extent = g.surfacing ?? g.board;
  const exclusionsPaused = !g.structurallyValid;
  const restoreAll = exclusionsPaused ? c.exclusions : g.activeExclusions;
  const rows: [string, string, number][] = [
    ['Board', `${d(c.board.width)} × ${d(c.board.height)}`, 0],
    ['Origin', `${c.board.origin.replace('-', ' ')} · +X right, +Y up`, 0],
    ['File extent', `${d(extent.width)} × ${d(extent.height)}${g.surfacing ? ' (surfacing)' : ''}`, 0],
    ['T-tracks', c.tracks.enabled ? `${g.tracks.length} × ${d(c.tracks.width)}, ${c.tracks.direction}, ${c.tracks.construction === 'precut' ? 'strips + gaps' : 'machined slots'}; ${g.strips.length} strips` : 'Off', 1],
    ['Inserts', c.inserts.enabled ? `${counts['insert-bores']} × ⌀${d(c.inserts.diameter)}${c.inserts.recess ? `, head ⌀${d(c.inserts.recessDiameter)}` : ''}` : 'Off', 2],
    ['Dog holes', c.dogs.enabled ? `${counts['dog-holes']} × ⌀${d(c.dogs.diameter)} · ${c.dogs.pattern === 'l' ? 'L stop' : 'grid'}` : 'Off', 3],
    ['Grid', c.grid.enabled ? `${g.lines.length} grid segments${g.borders.length ? ` · ${g.borders.length} closed border${g.borders.length === 1 ? '' : 's'}` : ''} · ${c.grid.scope === 'strip' && c.tracks.enabled && c.tracks.construction === 'precut' ? 'per strip' : 'whole board'}` : 'Off', 4],
  ];
  return (
    <div>
      <Section title="Summary">
        <dl className="divide-y divide-[#1c2129] rounded-[3px] border border-[#262c35]">
          {rows.map(([k, v, s]) => (
            <div key={k} className="flex items-center gap-2 px-2.5 py-1.5">
              <dt className="w-20 shrink-0 text-[10.5px] text-[#5f6c78]">{k}</dt>
              <dd data-testid={`text-review-${k.toLowerCase().replace(/\W+/g, '-')}`} className="min-w-0 flex-1 font-mono text-[11px] text-[#c4ced7]">{v}</dd>
              <button type="button" aria-label={`Edit ${STAGES[s]}`} data-testid={`button-review-edit-${s}-${k}`} onClick={() => onEdit(s)} className="text-[#5f6c78] hover:text-[#5fe0db]"><Pencil className="h-3 w-3" /></button>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Warnings">
        {blocked ? <IssueList issues={g.issues} onEdit={onEdit} onExclude={onExclude} autoSpacing={autoSpacing} testId="review-issues" />
          : <Note><span data-testid="text-no-issues" className="text-[#5fe0db]">{hasOperations ? 'No geometry issues. Enabled operations are ready to export.' : 'No cutting operations yet. Enable surfacing, slots, holes or engraving to export.'}</span></Note>}
      </Section>
      <Section title={exclusionsPaused ? `Excluded holes (${c.exclusions.length} saved; awaiting layout)` : `Excluded holes (${g.activeExclusions.length})`} aside={restoreAll.length > 0 && (
        <button type="button" data-testid="button-restore-all" onClick={() => restore(restoreAll)} className="text-[10.5px] text-[#5fe0db] hover:underline">Restore all</button>)}>
        {exclusionsPaused ? <Note tone="warn">Saved exclusions are retained. Matching is paused while layout parameters are invalid; fix them to recalculate active and stale exclusions, or explicitly restore all saved holes.</Note> : g.activeExclusions.length === 0 ? <p className="text-[10.5px] text-[#5f6c78]">None. Exclude a conflicting hole from a warning to skip it in exports; it can be restored here.</p> : (
          <ul className="max-h-40 overflow-auto thin-scroll space-y-1">
            {g.activeExclusions.map((id, i) => {
              const h = g.holes.find(x => x.id === id)!;
              return (
                <li key={id} className="flex items-center justify-between gap-2 rounded-[2px] bg-[#0f1318] px-2 py-1">
                  <span className="font-mono text-[10.5px] text-[#a9b4bf]">{h.kind} ⌀{d(h.radius * 2)} @ {d(h.x)}, {d(h.y)}</span>
                  <button type="button" data-testid={`button-restore-${i}`} onClick={() => restore([id])} className="inline-flex items-center gap-1 text-[10.5px] text-[#5fe0db]"><RotateCcw className="h-3 w-3" />Restore</button>
                </li>
              );
            })}
          </ul>
        )}
        {g.staleExclusions.length > 0 && (
          <Note tone="warn">
            <div data-testid="text-stale-exclusions">{g.staleExclusions.length} exclusion{g.staleExclusions.length === 1 ? '' : 's'} no longer match any hole — those holes moved or changed size, so they are active again and re-checked.</div>
            <button type="button" data-testid="button-clear-stale" onClick={() => restore(g.staleExclusions)} className="mt-1 text-[10.5px] underline">Remove stale exclusions</button>
          </Note>
        )}
      </Section>
      <Section title="Export for CAD/CAM">
        <button type="button" data-testid="button-export-dxf" disabled={blocked || !hasOperations} onClick={exportDxf}
          className="flex w-full items-center justify-center gap-2 rounded-[3px] border border-[#00b9b3]/60 bg-[#00b9b3]/10 px-3 py-2 text-[12.5px] font-semibold text-[#5fe0db] hover:bg-[#00b9b3]/15 disabled:cursor-not-allowed disabled:border-[#262c35] disabled:bg-[#1c2129] disabled:text-[#5f6c78]">
          <Download className="h-4 w-4" /> All operations, named DXF layers
        </button>
        <p className="text-[10.5px] text-[#8a96a3]">DXF contains one named layer per operation. Coordinates use the selected origin and units; choose the matching units if your CAD/CAM import dialog asks.</p>
        <button type="button" data-testid="button-export-all" disabled={blocked || !hasOperations} onClick={() => exportSvg()}
          className="flex w-full items-center justify-center gap-2 rounded-[3px] bg-[#00b9b3] px-3 py-2 text-[12.5px] font-semibold text-[#06201f] hover:bg-[#19cbc5] disabled:cursor-not-allowed disabled:bg-[#1c2129] disabled:text-[#5f6c78]">
          <Download className="h-4 w-4" /> All operations, one SVG file
        </button>
        <ul className="space-y-1">
          {OPERATIONS.map(op => (
            <li key={op} className="flex items-center justify-between gap-2 rounded-[2px] border border-[#1c2129] px-2 py-1.5">
              <span className="text-[11.5px] text-[#c4ced7]">{LABEL[op]} <span className="font-mono text-[10px] text-[#5f6c78]">({counts[op]})</span></span>
              <button type="button" aria-label={`Download ${LABEL[op]} SVG`} data-testid={`button-export-${op}`} disabled={blocked || counts[op] === 0} onClick={() => exportSvg(op)}
                className="inline-flex items-center gap-1 text-[11px] text-[#5fe0db] disabled:text-[#3a434f] disabled:cursor-not-allowed"><FileDown className="h-3.5 w-3.5" />SVG</button>
            </li>
          ))}
        </ul>
        <p className="text-[10.5px] text-[#5f6c78]">Every file shares the same origin and {g.surfacing ? 'surfacing' : 'board'} extent so layers register when imported together.</p>
        {blocked && <Note tone="error">Exports are blocked until every issue is resolved or the offending holes are excluded.</Note>}
        {err && <Note tone="error"><span data-testid="text-export-error">{err}</span></Note>}
        <Note tone="warn">{CAM_NOTICE}</Note>
      </Section>
    </div>
  );
}
