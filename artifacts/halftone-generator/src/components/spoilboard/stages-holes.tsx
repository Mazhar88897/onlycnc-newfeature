import { useState } from 'react';
import type { Config, Layout } from '@/lib/spoilboard/project';
import { NumField, Seg, Toggle, Section, Card, Note } from './fields';
import { ScopeArt, DogArt, InsertArt } from './illustrations';
import type { StageProps } from './stages-setup';

function LayoutEditor({ l, c, set, prefix, what }: { l: Layout; c: Config; set: (fn: (l: Layout) => void) => void; prefix: string; what: string }) {
  const u = c.unit;
  const canChooseScope = c.tracks.enabled && c.tracks.construction === 'precut';
  const perStrip = l.scope === 'strip' && canChooseScope;
  return (
    <>
      {canChooseScope ? (
        <div className="grid grid-cols-2 gap-2">
          <Card title="Whole board" testId={`card-${prefix}-board`} selected={l.scope === 'board'} onClick={() => set(x => { x.scope = 'board'; })}><ScopeArt scope="board" kind="holes" /></Card>
          <Card title="Per strip" testId={`card-${prefix}-strip`} selected={l.scope === 'strip'} onClick={() => set(x => { x.scope = 'strip'; })}
            note="Repeats inside every strip."><ScopeArt scope="strip" kind="holes" /></Card>
        </div>
      ) : (
        <p className="text-[10.5px] text-[#8a96a3]">{c.tracks.enabled ? 'One continuous sheet: layout is set across the whole board.' : 'Single board layout. Per-strip layout is available with separate strips and pre-cut gaps.'}</p>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        <NumField label={`${what} across X`} kind="count" min={1} max={30} testId={`input-${prefix}-nx`} value={l.nx} onChange={n => set(x => { x.nx = n; })} />
        <NumField label={`${what} along Y`} kind="count" min={1} max={30} testId={`input-${prefix}-ny`} value={l.ny} onChange={n => set(x => { x.ny = n; })} />
      </div>
      <p className="text-[10.5px] text-[#8a96a3]">Counts are {perStrip ? 'per strip, repeated in every strip' : 'for the entire board'}. {l.nx} × {l.ny} centres {perStrip ? 'per strip' : 'total'}. {!l.advanced && 'A count of 1 centres that axis; its margin does not position the centre.'}</p>
      <Toggle label="Advanced corner offsets" testId={`toggle-${prefix}-advanced`} checked={l.advanced} onChange={v => set(x => { x.advanced = v; })}
        description={l.advanced ? `First centre offset and fixed spacing, measured from the ${c.board.origin.replace('-', ' ')} corner of each region.` : 'Even distribution between edge margins.'} />
      {!l.advanced ? (
        <div className="grid grid-cols-2 gap-2.5">
          <NumField label="Margin X (edge to centre)" unit={u} min={0} max={10000} testId={`input-${prefix}-margin-x`} value={l.marginX} onChange={n => set(x => { x.marginX = n; })} />
          <NumField label="Margin Y (edge to centre)" unit={u} min={0} max={10000} testId={`input-${prefix}-margin-y`} value={l.marginY} onChange={n => set(x => { x.marginY = n; })} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <NumField label="Corner offset X" unit={u} min={0} max={10000} testId={`input-${prefix}-offset-x`} value={l.offsetX} onChange={n => set(x => { x.offsetX = n; })} />
          <NumField label="Corner offset Y" unit={u} min={0} max={10000} testId={`input-${prefix}-offset-y`} value={l.offsetY} onChange={n => set(x => { x.offsetY = n; })} />
          <NumField label="Spacing X" unit={u} positive max={10000} testId={`input-${prefix}-spacing-x`} value={l.spacingX} onChange={n => set(x => { x.spacingX = n; })} />
          <NumField label="Spacing Y" unit={u} positive max={10000} testId={`input-${prefix}-spacing-y`} value={l.spacingY} onChange={n => set(x => { x.spacingY = n; })} />
        </div>
      )}
    </>
  );
}

export function InsertsStage({ c, update }: StageProps) {
  const i = c.inserts, u = c.unit;
  return (
    <div>
      <Toggle label="Threaded inserts" testId="toggle-inserts" checked={i.enabled} onChange={v => update(x => { x.inserts.enabled = v; })} description="Clamping points. Disabled settings are kept." />
      <fieldset disabled={!i.enabled} className={i.enabled ? '' : 'opacity-40'}>
        <Section title="Bore">
          <InsertArt recess={i.recess} />
          <NumField label="Insert bore diameter" unit={u} positive max={10000} testId="input-insert-diameter" value={i.diameter} onChange={n => update(x => { x.inserts.diameter = n; })} />
          <Toggle label="Larger head recess" testId="toggle-recess" checked={i.recess} onChange={v => update(x => { x.inserts.recess = v; })} description="Exported as its own group. Depth and angle are yours to set in CAM." />
          {i.recess && <NumField label="Head recess diameter" unit={u} positive max={10000} testId="input-recess-diameter" value={i.recessDiameter} onChange={n => update(x => { x.inserts.recessDiameter = n; })} hint="Must be larger than the bore." />}
        </Section>
        <Section title="Layout">
          <LayoutEditor l={i.layout} c={c} prefix="insert" what="Inserts" set={fn => update(x => fn(x.inserts.layout))} />
        </Section>
      </fieldset>
    </div>
  );
}

const PRESETS = [20, 19.05];

function SpaceList({ label, values, onChange, u, prefix }: { label: string; values: number[]; onChange: (i: number, n: number) => void; u: Config['unit']; prefix: string }) {
  if (!values.length) return <p className="text-[10.5px] text-[#5f6c78]">{label}: one hole, no spacing.</p>;
  return (
    <div>
      <div className="mb-1 text-[11px] text-[#8a96a3]">{label}</div>
      <div className="grid grid-cols-3 gap-2">
        {values.map((v, i) => <NumField key={i} label={`${i + 1}→${i + 2}`} unit={u} positive max={10000} testId={`input-${prefix}-${i}`} value={v} onChange={n => onChange(i, n)} />)}
      </div>
    </div>
  );
}

const resize = (arr: number[], n: number, fill: number) => Array.from({ length: Math.max(0, n) }, (_, i) => arr[i] ?? fill);

export function DogsStage({ c, update }: StageProps) {
  const d = c.dogs, u = c.unit;
  const [customDia, setCustomDia] = useState(!PRESETS.includes(d.diameter));
  const sync = (x: Config) => {
    if (!x.dogs.custom) return;
    if (Number.isInteger(x.dogs.nx) && x.dogs.nx >= 1 && x.dogs.nx <= 30) x.dogs.spacesX = resize(x.dogs.spacesX, x.dogs.nx - 1, x.dogs.spacingX);
    if (Number.isInteger(x.dogs.ny) && x.dogs.ny >= 1 && x.dogs.ny <= 30) x.dogs.spacesY = resize(x.dogs.spacesY, x.dogs.ny - 1, x.dogs.spacingY);
  };
  return (
    <div>
      <Toggle label="Dog holes" testId="toggle-dogs" checked={d.enabled} onChange={v => update(x => { x.dogs.enabled = v; })} description="Bench-dog holes for square stops. Disabled settings are kept." />
      <fieldset disabled={!d.enabled} className={d.enabled ? '' : 'opacity-40'}>
        <Section title="Diameter">
          <Seg label="Dog diameter" testId="seg-dog-diameter" value={customDia ? 'custom' : String(d.diameter)}
            onChange={v => { if (v === 'custom') setCustomDia(true); else { setCustomDia(false); update(x => { x.dogs.diameter = Number(v); }); } }}
            options={[{ value: '20', label: '20 mm' }, { value: '19.05', label: '19.05 mm (3/4")' }, { value: 'custom', label: 'Custom' }]} />
          {customDia && <NumField label="Custom diameter" unit={u} positive max={10000} testId="input-dog-diameter" value={d.diameter} onChange={n => update(x => { x.dogs.diameter = n; })} />}
        </Section>
        <Section title="Pattern">
          <div className="grid grid-cols-2 gap-2">
            <Card title="L-shaped stop" testId="card-dog-l" selected={d.pattern === 'l'} onClick={() => update(x => { x.dogs.pattern = 'l'; })} note="Square reference from bottom-left."><DogArt pattern="l" /></Card>
            <Card title="Grid" testId="card-dog-grid" selected={d.pattern === 'grid'} onClick={() => update(x => { x.dogs.pattern = 'grid'; })} note="Regular field of holes."><DogArt pattern="grid" /></Card>
          </div>
        </Section>
        {d.pattern === 'l' ? (
          <Section title="L layout">
            <Note>The L is always measured from the physical bottom-left corner, independent of the export origin.</Note>
            <div className="grid grid-cols-2 gap-2.5">
              <NumField label="Holes along X leg" kind="count" min={1} max={30} testId="input-dog-nx" value={d.nx} onChange={n => update(x => { x.dogs.nx = n; sync(x); })} />
              <NumField label="Holes along Y leg" kind="count" min={1} max={30} testId="input-dog-ny" value={d.ny} onChange={n => update(x => { x.dogs.ny = n; sync(x); })} />
            </div>
            <p className="text-[10.5px] text-[#8a96a3]">Each leg count includes the shared corner. Total: {d.nx} + {d.ny} − 1 = {d.nx + d.ny - 1} holes. Positive offsets move right/up into stock.</p>
            <Toggle label="Link X and Y offsets" testId="toggle-dog-linked" checked={d.linked} onChange={v => update(x => { x.dogs.linked = v; })} description="Corner hole sits the same distance from both edges." />
            <div className="grid grid-cols-2 gap-2.5">
              <NumField label={d.linked ? 'Corner offset (X and Y)' : 'Offset from left edge'} unit={u} min={0} max={10000} testId="input-dog-offset-x" value={d.offsetX} onChange={n => update(x => { x.dogs.offsetX = n; })} />
              {!d.linked && <NumField label="Offset from bottom edge" unit={u} min={0} max={10000} testId="input-dog-offset-y" value={d.offsetY} onChange={n => update(x => { x.dogs.offsetY = n; })} />}
            </div>
            <Toggle label="Individual centre spacings" testId="toggle-dog-custom" checked={d.custom} onChange={v => update(x => { x.dogs.custom = v; sync(x); })} />
            {!d.custom ? (
              <div className="grid grid-cols-2 gap-2.5">
                <NumField label="Spacing X" unit={u} positive max={10000} testId="input-dog-spacing-x" value={d.spacingX} onChange={n => update(x => { x.dogs.spacingX = n; })} />
                <NumField label="Spacing Y" unit={u} positive max={10000} testId="input-dog-spacing-y" value={d.spacingY} onChange={n => update(x => { x.dogs.spacingY = n; })} />
              </div>
            ) : (
              <>
                <SpaceList label="X leg spacings" prefix="dog-space-x" u={u} values={d.spacesX} onChange={(i, n) => update(x => { x.dogs.spacesX[i] = n; })} />
                <SpaceList label="Y leg spacings" prefix="dog-space-y" u={u} values={d.spacesY} onChange={(i, n) => update(x => { x.dogs.spacesY[i] = n; })} />
              </>
            )}
          </Section>
        ) : (
          <Section title="Grid layout">
            <LayoutEditor l={d.layout} c={c} prefix="dog" what="Dogs" set={fn => update(x => fn(x.dogs.layout))} />
          </Section>
        )}
      </fieldset>
    </div>
  );
}

export function GridStage({ c, update }: StageProps) {
  const g = c.grid;
  return (
    <div>
      <Toggle label="Engraved reference grid" testId="toggle-grid" checked={g.enabled} onChange={v => update(x => { x.grid.enabled = v; })} description="Shallow lines for squaring stock. Lines stop at tracks and slots." />
      <fieldset disabled={!g.enabled} className={g.enabled ? '' : 'opacity-40'}>
        <Section title="Region">
          {c.tracks.enabled && c.tracks.construction === 'precut' ? (
            <div className="grid grid-cols-2 gap-2">
              <Card title="Whole board" testId="card-grid-board" selected={g.scope === 'board'} onClick={() => update(x => { x.grid.scope = 'board'; })}><ScopeArt scope="board" kind="lines" /></Card>
              <Card title="Per strip" testId="card-grid-strip" selected={g.scope === 'strip'} onClick={() => update(x => { x.grid.scope = 'strip'; })}
                note="Divides each strip."><ScopeArt scope="strip" kind="lines" /></Card>
            </div>
          ) : (
            <p className="text-[10.5px] text-[#8a96a3]">{c.tracks.enabled ? 'One continuous sheet: grid lines are laid out across the whole board and stop at machined slots.' : 'Single board layout. Per-strip lines are available with separate strips and pre-cut gaps.'}</p>
          )}
        </Section>
        <Section title="Edge border">
          <Toggle label="Add inset border" testId="toggle-grid-border" checked={g.borderEnabled}
            onChange={v => update(x => { x.grid.borderEnabled = v; })}
            description="Adds one closed vector line around the selected board or each strip." />
          {g.borderEnabled && (
            <>
              <NumField label="Inset from every edge" unit={c.unit} positive max={10000} testId="input-grid-border-inset"
                value={g.borderInset} onChange={n => update(x => { x.grid.borderInset = n; })}
                hint={`One continuous border per ${g.scope === 'strip' && c.tracks.enabled && c.tracks.construction === 'precut' ? 'strip' : 'board'}; internal grid lines stay inside it.`} />
              <p className="text-[10px] text-[#8a96a3] mt-1">The closed border is a single vector polyline. Verify track crossings in CAM.</p>
            </>
          )}
        </Section>
        <Section title="Internal lines">
          <svg viewBox="0 0 240 70" className="h-20 w-full" role="img" aria-label="Counting example: X equals three vertical lines, Y equals two horizontal lines. Lines sit inside the inset border; board edges do not count.">
            <g fill="#8a7d6f" fillOpacity=".35" stroke="#5f6c78"><rect x="10" y="4" width="88" height="44" /><rect x="140" y="4" width="88" height="44" /></g>
            <g fill="none" stroke="#d1a56b" strokeWidth="1.4"><rect x="16" y="9" width="76" height="34" /><rect x="146" y="9" width="76" height="34" /></g>
            <g stroke="#00b9b3">{[35, 54, 73].map(x => <line key={x} x1={x} y1="9" x2={x} y2="43" />)}{[20, 32].map(y => <line key={y} x1="146" y1={y} x2="222" y2={y} />)}</g>
            <g fill="#a9b4bf" fontSize="8" fontFamily="monospace"><text x="10" y="62">X = 3 vertical lines</text><text x="140" y="62">Y = 2 horizontal</text></g>
          </svg>
          <div className="grid grid-cols-2 gap-2.5">
            <NumField label="Vertical lines (divide X)" kind="count" min={0} max={50} testId="input-grid-nx" value={g.nx} onChange={n => update(x => { x.grid.nx = n; })} />
            <NumField label="Horizontal lines (divide Y)" kind="count" min={0} max={50} testId="input-grid-ny" value={g.ny} onChange={n => update(x => { x.grid.ny = n; })} />
          </div>
          <p className="text-[10.5px] text-[#5f6c78]">Counts are internal lines only; region edges are never counted. With a border, the lines are spaced inside its inset.</p>
        </Section>
      </fieldset>
    </div>
  );
}
