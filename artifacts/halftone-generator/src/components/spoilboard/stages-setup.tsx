import type { Config } from '@/lib/spoilboard/project';
import type { Geometry } from '@/lib/spoilboard/geometry';
import { CAM_NOTICE } from '@/lib/spoilboard/svg';
import { InfoDisclosure, NumField, Seg, Toggle, Section, Note } from './fields';
import { OriginArt } from './illustrations';

export interface StageProps { c: Config; update: (fn: (d: Config) => void) => void; g: Geometry }

const r = (n: number) => String(Number(n.toFixed(3)));

export function BoardStage({ c, update }: StageProps) {
  const u = c.unit, over = c.board.bitDiameter * 0.25;
  const d = (mm: number) => r(u === 'in' ? mm / 25.4 : mm);
  return (
    <div>
      <Section title="Stock" aside={<InfoDisclosure label="Units & storage">Values are stored in millimetres; inches only change what you see and the exported file units.</InfoDisclosure>}>
        <Seg label="Display units" value={c.unit} testId="seg-unit" onChange={v => update(x => { x.unit = v; })}
          options={[{ value: 'mm', label: 'Millimetres' }, { value: 'in', label: 'Inches' }]} />
        <div className="grid grid-cols-2 gap-2.5">
          <NumField label="Board width (X)" testId="input-board-width" unit={u} positive max={10000} value={c.board.width} onChange={n => update(x => { x.board.width = n; })} />
          <NumField label="Board height (Y)" testId="input-board-height" unit={u} positive max={10000} value={c.board.height} onChange={n => update(x => { x.board.height = n; })} />
        </div>
      </Section>
      <Section title="Work origin" aside={<InfoDisclosure label="Origin & axes">Corner distances run inwards. Export axes stay +X right and +Y up, so top/right origins give negative coordinates inside the board. The dog-hole L always uses physical bottom-left.</InfoDisclosure>}>
        <div className="flex items-start gap-3">
          <OriginArt origin={c.board.origin} />
          <Seg label="Origin corner for exports" value={c.board.origin} testId="seg-origin" onChange={v => update(x => { x.board.origin = v; })}
            options={[{ value: 'top-left', label: 'Top left' }, { value: 'top-right', label: 'Top right' }, { value: 'bottom-left', label: 'Bottom left' }, { value: 'bottom-right', label: 'Bottom right' }]} />
        </div>
      </Section>
      <Section title="Surfacing pass">
        <Toggle label="Include surfacing boundary" testId="toggle-surfacing" checked={c.board.surfacing} onChange={v => update(x => { x.board.surfacing = v; })}
          description="Overhangs every edge by 25% of the bit diameter." />
        {c.board.surfacing && (
          <>
            <NumField label="Surfacing bit diameter" testId="input-bit-diameter" unit={u} positive max={10000} value={c.board.bitDiameter} onChange={n => update(x => { x.board.bitDiameter = n; })} />
            <div data-testid="text-surfacing-extent" className="rounded-[3px] border border-[#262c35] bg-[#0b0e12] px-2.5 py-2 font-mono text-[11px] text-[#c4ced7]">
              <div>overhang / edge = {d(c.board.bitDiameter)} × 0.25 = {d(over)} {u}</div>
              <div>X: {d(c.board.width)} + 2 × {d(over)} = <span className="text-[#5fe0db]">{d(c.board.width + 2 * over)}</span> {u}</div>
              <div>Y: {d(c.board.height)} + 2 × {d(over)} = <span className="text-[#5fe0db]">{d(c.board.height + 2 * over)}</span> {u}</div>
            </div>
          </>
        )}
      </Section>
      <details className="mt-3 rounded-[3px] border border-[#262c35] px-2.5 py-2 text-[10.5px] text-[#8a96a3]">
        <summary className="cursor-pointer select-none text-[#a9b4bf]">More information about exports</summary>
        <p className="mt-2 leading-relaxed">{CAM_NOTICE}</p>
      </details>
    </div>
  );
}

const evenWidths = (c: Config, count = c.tracks.count) => {
  if (!Number.isInteger(count) || count < 1 || count > 12) return [];
  const span = c.tracks.direction === 'vertical' ? c.board.width : c.board.height;
  const w = (span - count * c.tracks.width) / (count + 1);
  return Array(count + 1).fill(Number(w.toFixed(4))) as number[];
};

export function TracksStage({ c, update }: StageProps) {
  const t = c.tracks, u = c.unit;
  const span = t.direction === 'vertical' ? c.board.width : c.board.height;
  const even = (span - t.count * t.width) / (t.count + 1);
  const sum = t.widths.reduce((a, b) => a + b, 0) + t.count * t.width;
  const diff = span - sum;
  const d = (mm: number) => r(u === 'in' ? mm / 25.4 : mm);
  const fine = (mm: number) => String(Number((u === 'in' ? mm / 25.4 : mm).toPrecision(7)));
  const fitWidths = (x: Config) => {
    const w = evenWidths(x);
    if (!w.length) return [];
    const rest = (x.tracks.direction === 'vertical' ? x.board.width : x.board.height) - x.tracks.count * x.tracks.width - w.slice(0, -1).reduce((a, b) => a + b, 0);
    w[w.length - 1] = rest;
    return w;
  };
  return (
    <div>
      <Toggle label="Use T-tracks" testId="toggle-tracks" checked={t.enabled} onChange={v => update(x => { x.tracks.enabled = v; })}
        description="Turning this off keeps every setting below for later." />
      <fieldset disabled={!t.enabled} className={t.enabled ? '' : 'opacity-40'}>
        <Section title="Tracks">
          <div className="grid grid-cols-2 gap-2.5">
            <NumField label="Track count" kind="count" testId="input-track-count" min={1} max={12} value={t.count}
              onChange={n => update(x => { x.tracks.count = n; })} />
            <NumField label="Track width" testId="input-track-width" unit={u} positive max={10000} value={t.width} onChange={n => update(x => { x.tracks.width = n; })} />
          </div>
          <Seg label="Track runs" value={t.direction} testId="seg-track-direction" onChange={v => update(x => { x.tracks.direction = v; })}
            options={[{ value: 'vertical', label: 'Along Y (vertical)' }, { value: 'horizontal', label: 'Along X (horizontal)' }]} />
          <Seg label="Construction" value={t.construction} testId="seg-construction" onChange={v => update(x => { x.tracks.construction = v; })}
            options={[{ value: 'precut', label: 'Separate strips, tracks in gaps' }, { value: 'machined', label: 'One sheet, machined slots' }]} />
          <p className="text-[10.5px] text-[#5f6c78]">{t.construction === 'precut' ? 'Gaps between strips are physical — no slot geometry is exported.' : 'Slots are exported as a track-slots group. The preview shows a slot floor under each track.'}</p>
        </Section>
        <Section title="Strip widths">
          <Toggle label="Custom strip widths" testId="toggle-custom-strips" checked={t.custom}
            onChange={v => update(x => { x.tracks.custom = v; if (v && x.tracks.widths.length !== x.tracks.count + 1) x.tracks.widths = fitWidths(x); })}
            description={`Strips plus tracks must equal ${d(span)} ${u} exactly.`} />
          {!t.custom ? (
            <div data-testid="text-even-strip" className="font-mono text-[11px] text-[#c4ced7]">
              {t.count + 1} strips × <span className={even > 0 ? 'text-[#5fe0db]' : 'text-[#e5534b]'}>{d(even)} {u}</span>
            </div>
          ) : (
            <>
              {t.widths.length !== t.count + 1 && <Note tone="warn">This count needs {t.count + 1} widths. Existing custom widths have been retained. Use Reset to even to explicitly create a new set.</Note>}
              <div className="grid grid-cols-2 gap-2.5">
                {t.widths.map((w, i) => (
                  <NumField key={i} label={`Strip ${i + 1}${i === 0 ? ` (${t.direction === 'vertical' ? (c.board.origin.endsWith('right') ? 'right' : 'left') : (c.board.origin.startsWith('top') ? 'top' : 'bottom')} edge)` : ''}`} testId={`input-strip-${i}`} unit={u} positive max={10000} value={w} onChange={n => update(x => { x.tracks.widths[i] = n; })} />
                ))}
              </div>
              <p className="text-[10.5px] text-[#5f6c78]">Strips are numbered inwards from the {c.board.origin.replace('-', ' ')} origin corner.</p>
              <div data-testid="text-strip-fit" className={`font-mono text-[11px] ${Math.abs(diff) <= 1e-7 && t.widths.length === t.count + 1 ? 'text-[#5fe0db]' : 'text-[#ecc98a]'}`}>
                strips + tracks = {d(sum)} / {d(span)} {u} · {Math.abs(diff) <= 1e-7 && t.widths.length === t.count + 1 ? 'exact fit' : `${diff > 0 ? 'remaining' : 'over by'} ${fine(Math.abs(diff))} ${u}`}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" data-testid="button-fit-last" onClick={() => update(x => { const w = x.tracks.widths; if (w.length) w[w.length - 1] = w[w.length - 1]! + diff; })}
                  className="rounded-[3px] border border-[#262c35] px-2 py-1 text-[11px] text-[#5fe0db] hover:border-[#00b9b3]">Fit last strip to remainder</button>
                <button type="button" data-testid="button-reset-even" onClick={() => update(x => { x.tracks.widths = fitWidths(x); })}
                  className="rounded-[3px] border border-[#262c35] px-2 py-1 text-[11px] text-[#a9b4bf] hover:border-[#3a434f]">Reset to even</button>
              </div>
            </>
          )}
        </Section>
      </fieldset>
    </div>
  );
}
