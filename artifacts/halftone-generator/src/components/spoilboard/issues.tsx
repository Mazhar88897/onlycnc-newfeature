import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, CornerDownRight, EyeOff, Sparkles } from 'lucide-react';
import { STAGES, type Config } from '@/lib/spoilboard/project';
import type { Issue } from '@/lib/spoilboard/geometry';
import { NumField } from './fields';

const KIND: Record<Issue['kind'], string> = { parameter: 'Parameter', outside: 'Outside stock', track: 'Track conflict', overlap: 'Overlap' };
const PAGE = 6;
export type AutoSpacingControls = {
  minimumEdgeWeb: number;
  unit: Config['unit'];
  onEdgeWebChange: (value: number) => void;
  onApply: () => void;
};

export function IssueList({ issues, onEdit, onExclude, autoSpacing, showStageLink = true, testId = 'issues' }: {
  issues: Issue[]; onEdit: (stage: number) => void; onExclude: (ids: string[]) => void; autoSpacing?: AutoSpacingControls; showStageLink?: boolean; testId?: string;
}) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(issues.length / PAGE));
  useEffect(() => { if (page >= pages) setPage(pages - 1); }, [page, pages]);
  if (!issues.length) return null;
  const slice = issues.slice(page * PAGE, page * PAGE + PAGE);
  const trackIds = [...new Set(issues.filter(i => i.kind === 'track').flatMap(i => i.holeIds ?? []))];
  return (
    <div data-testid={testId} className="rounded-[3px] border border-[#e5534b]/35 bg-[#e5534b]/[0.04]">
      <div className="flex items-center justify-between gap-2 border-b border-[#e5534b]/20 px-2.5 py-1.5">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#f0a29d]">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span data-testid={`${testId}-count`}>{issues.length} {issues.length === 1 ? 'issue' : 'issues'} — exports blocked</span>
        </span>
        {pages > 1 && (
          <span className="flex items-center gap-1 font-mono text-[10px] text-[#8a96a3]">
            <button type="button" aria-label="Previous issues" data-testid={`${testId}-prev`} disabled={page === 0} onClick={() => setPage(p => p - 1)} className="p-0.5 disabled:opacity-30"><ChevronLeft className="h-3.5 w-3.5" /></button>
            {page + 1}/{pages}
            <button type="button" aria-label="Next issues" data-testid={`${testId}-next`} disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)} className="p-0.5 disabled:opacity-30"><ChevronRight className="h-3.5 w-3.5" /></button>
          </span>
        )}
      </div>
      {autoSpacing && (
        <div className="border-b border-[#e5534b]/20 px-2.5 py-2">
          <p className="mb-2 text-[10.5px] leading-snug text-[#a9b4bf]">Centre each grid in its usable area, keep the dog-hole L at its chosen position, and balance X/Y spacing independently while preserving the selected edge web.</p>
          <NumField label="Minimum material beyond hole edge" unit={autoSpacing.unit} min={0} max={1000}
            value={autoSpacing.minimumEdgeWeb} onChange={autoSpacing.onEdgeWebChange} testId="input-minimum-edge-web"
            hint="Measured from the widest hole or recess to the board/strip edge." />
          <button type="button" data-testid="button-automatic-spacing" onClick={autoSpacing.onApply}
            className="inline-flex min-h-7 items-center gap-1.5 rounded-[2px] border border-[#00b9b3]/50 bg-[#00b9b3]/[0.08] px-2 py-1 text-[10.5px] font-semibold text-[#5fe0db] hover:border-[#00b9b3] hover:bg-[#00b9b3]/[0.14]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />Automatic Spacing
          </button>
        </div>
      )}
      {trackIds.length > 1 && <div className="border-b border-[#e5534b]/20 px-2.5 py-2">
        <p className="mb-1 text-[10.5px] text-[#a9b4bf]">Adjust hole spacing/offsets, or explicitly skip affected holes. Exclusions can be restored in Review.</p>
        <ExcludeBtn label={`Exclude all ${trackIds.length} track-conflicting holes`} testId="button-exclude-track-conflicts" onClick={() => onExclude(trackIds)} />
      </div>}
      <ul className="divide-y divide-[#e5534b]/10">
        {slice.map((issue, i) => {
          const n = page * PAGE + i;
          return (
            <li key={n} className="px-2.5 py-2" data-testid={`${testId}-item-${n}`}>
              <div className="text-[9.5px] uppercase tracking-[0.12em] text-[#e5534b]">{KIND[issue.kind]} · {STAGES[issue.stage]}</div>
              <p className="mt-0.5 text-[11.5px] leading-snug text-[#d6dde3]">{issue.message}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {showStageLink && (
                  <button type="button" data-testid={`button-edit-issue-${n}`} onClick={() => onEdit(issue.stage)} className="inline-flex items-center gap-1 rounded-[2px] border border-[#262c35] px-1.5 py-0.5 text-[10.5px] text-[#5fe0db] hover:border-[#00b9b3]">
                    <CornerDownRight className="h-3 w-3" /> Adjust in {STAGES[issue.stage]}
                  </button>
                )}
                {issue.holeIds && issue.holeIds.length <= 2 && issue.kind !== 'parameter' && (issue.holeIds.length === 1
                  ? <ExcludeBtn label="Exclude this hole" onClick={() => onExclude(issue.holeIds!)} testId={`button-exclude-issue-${n}`} />
                  : <>
                      <ExcludeBtn label="Exclude first hole" onClick={() => onExclude([issue.holeIds![0]!])} testId={`button-exclude-a-${n}`} />
                      <ExcludeBtn label="Exclude second hole" onClick={() => onExclude([issue.holeIds![1]!])} testId={`button-exclude-b-${n}`} />
                    </>)}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ExcludeBtn({ label, onClick, testId }: { label: string; onClick: () => void; testId: string }) {
  return (
    <button type="button" data-testid={testId} onClick={onClick} className="inline-flex items-center gap-1 rounded-[2px] border border-[#262c35] px-1.5 py-0.5 text-[10.5px] text-[#ecc98a] hover:border-[#e3a73b]">
      <EyeOff className="h-3 w-3" /> {label}
    </button>
  );
}
