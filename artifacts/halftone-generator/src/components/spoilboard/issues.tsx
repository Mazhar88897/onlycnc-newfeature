import { AlertTriangle, CornerDownRight, EyeOff, Sparkles } from 'lucide-react';
import { STAGES, type Config } from '@/lib/spoilboard/project';
import type { Issue } from '@/lib/spoilboard/geometry';
import { NumField } from './fields';

const KIND: Record<Issue['kind'], string> = { parameter: 'Parameter', outside: 'Outside stock', track: 'Track conflict', overlap: 'Overlap' };
export type AutoSpacingControls = {
  minimumEdgeWeb: number;
  unit: Config['unit'];
  onEdgeWebChange: (value: number) => void;
  onApply: () => void;
};

export function IssueList({ issues, onEdit, onExclude, autoSpacing, showStageLink = true, testId = 'issues' }: {
  issues: Issue[]; onEdit: (stage: number) => void; onExclude: (ids: string[]) => void; autoSpacing?: AutoSpacingControls; showStageLink?: boolean; testId?: string;
}) {
  if (!issues.length) return null;
  const grouped = new Map<string, { kind: Issue['kind']; stage: number; issues: Issue[] }>();
  for (const issue of issues) {
    const key = `${issue.kind}:${issue.stage}`;
    const group = grouped.get(key) ?? { kind: issue.kind, stage: issue.stage, issues: [] };
    group.issues.push(issue);
    grouped.set(key, group);
  }
  const groups = [...grouped.values()];
  const trackIds = [...new Set(issues.filter(i => i.kind === 'track').flatMap(i => i.holeIds ?? []))];
  return (
    <div data-testid={testId} className="rounded-[3px] border border-[#e5534b]/35 bg-[#e5534b]/[0.04]">
      <div className="flex items-center justify-between gap-2 border-b border-[#e5534b]/20 px-2.5 py-1.5">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#f0a29d]">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span data-testid={`${testId}-count`}>{issues.length} {issues.length === 1 ? 'issue' : 'issues'} — exports blocked</span>
        </span>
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
      <ul className="space-y-1.5 p-2">
        {groups.map(group => {
          const groupId = `${group.kind}-${group.stage}`;
          return (
            <li key={groupId} className="rounded-[2px] border border-[#e5534b]/15 bg-[#0b0e12]/45">
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <details data-testid={`${testId}-group-${groupId}`} className="min-w-0 flex-1">
                  <summary className="cursor-pointer select-none text-[10.5px] text-[#d6dde3]">
                    {KIND[group.kind]} · {STAGES[group.stage]} <span className="font-mono text-[#f0a29d]">({group.issues.length})</span>
                  </summary>
                  <ul className="thin-scroll mt-1 max-h-56 divide-y divide-[#e5534b]/10 overflow-y-auto border-t border-[#e5534b]/10">
                    {group.issues.map((issue, i) => {
                      const n = `${groupId}-${i}`;
                      return (
                        <li key={n} className="px-1 py-2" data-testid={`${testId}-item-${n}`}>
                          <p className="text-[11px] leading-snug text-[#a9b4bf]">{issue.message}</p>
                          {issue.holeIds && issue.holeIds.length <= 2 && issue.kind !== 'parameter' && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {issue.holeIds.length === 1
                                ? <ExcludeBtn label="Exclude this hole" onClick={() => onExclude(issue.holeIds!)} testId={`button-exclude-issue-${testId}-${n}`} />
                                : <>
                                    <ExcludeBtn label="Exclude first hole" onClick={() => onExclude([issue.holeIds![0]!])} testId={`button-exclude-a-${testId}-${n}`} />
                                    <ExcludeBtn label="Exclude second hole" onClick={() => onExclude([issue.holeIds![1]!])} testId={`button-exclude-b-${testId}-${n}`} />
                                  </>}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </details>
                {showStageLink && (
                  <button type="button" data-testid={`button-edit-issue-${testId}-${groupId}`} onClick={() => onEdit(group.stage)} className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#262c35] px-1.5 py-0.5 text-[10px] text-[#5fe0db] hover:border-[#00b9b3]">
                    <CornerDownRight className="h-3 w-3" /> Adjust
                  </button>
                )}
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
