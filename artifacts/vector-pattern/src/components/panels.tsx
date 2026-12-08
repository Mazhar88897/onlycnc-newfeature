import { useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowUp, ChevronRight, Copy, Crop, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Folder, Group, Layers3, Link2, Link2Off,
  Plus, RotateCw, Spline, Trash2, Ungroup, X,
} from 'lucide-react';
import { bounds, centerOfObject } from '@/lib/geometry';
import { findRepeatOverlap } from '@/lib/repeat-overlap';
import { defaultEffect, fromUnit, toUnit, type Primitive, type Unit, type VectorObject } from '@/lib/model';
import { COORD_LIMIT, findObj, KIND_LABEL, MAX_COPIES } from '@/lib/editor';
import { cn } from '@/lib/utils';
import type { EditorApi } from '@/hooks/use-editor';
import type { GridState } from '@/components/workspace';
import { Btn, Hint, NumField, Section, Segmented, SliderField, Toggle } from '@/components/ui-kit';

const digitsFor = (u: Unit) => (u === 'in' ? 4 : u === 'px' ? 2 : 3);
const stepFor = (u: Unit) => (u === 'in' ? 0.01 : u === 'px' ? 1 : 0.1);
const LIM = COORD_LIMIT;
const CropShapeControl = Segmented<'circle' | 'rectangle'>;
const RepeatModeControl = Segmented<'circular' | 'row' | 'custom'>;

function useLen(unit: Unit) {
  return (label: string, mm: number, onMM: (v: number) => void, testId: string, opts?: { min?: number; max?: number }) => (
    <NumField
      label={label}
      testId={testId}
      value={toUnit(mm, unit)}
      onCommit={(v) => onMM(fromUnit(v, unit))}
      suffix={unit}
      step={stepFor(unit)}
      digits={digitsFor(unit)}
      min={opts?.min !== undefined ? toUnit(opts.min, unit) : toUnit(-LIM, unit)}
      max={toUnit(opts?.max ?? LIM, unit)}
    />
  );
}

/* ---------------- Document ---------------- */
export function DocumentPanel({ ed, grid, setGrid }: { ed: EditorApi; grid: GridState; setGrid: (g: GridState) => void }) {
  const d = ed.doc;
  const len = useLen(d.unit);
  return (
    <Section title="Work area" testId="panel-document" aside={<span className="font-mono text-[10px] text-[#56636f]">96 px / in</span>}>
      <div className="grid grid-cols-2 gap-2">
        {len('Width', d.width, (v) => ed.actions.setDoc({ width: v }), 'input-doc-width', { min: 0.1, max: 10000 })}
        {len('Height', d.height, (v) => ed.actions.setDoc({ height: v }), 'input-doc-height', { min: 0.1, max: 10000 })}
      </div>
      <div className="grid grid-cols-2 gap-2 items-end">
        {len('Grid spacing', grid.size, (v) => setGrid({ ...grid, size: v }), 'input-grid-size', { min: 0.01, max: 1000 })}
        <div className="space-y-2 pb-1">
          <Toggle label="Show grid" checked={grid.show} onChange={(v) => setGrid({ ...grid, show: v })} testId="toggle-grid" />
          <Toggle label="Snap" checked={grid.snap} onChange={(v) => setGrid({ ...grid, snap: v })} testId="toggle-snap" />
        </div>
      </div>
      <Hint label="Units & scale">Units only change how numbers display. Geometry is stored in millimetres and never rescaled.</Hint>
    </Section>
  );
}

/* ---------------- Layers ---------------- */
export function LayersPanel({ ed }: { ed: EditorApi }) {
  const objs = ed.doc.objects;
  const hasGroup = ed.roots.some((id) => findObj(objs, id)?.children);
  return (
    <Section
      title="Layers"
      testId="panel-layers"
      collapsible
      aside={<span className="font-mono text-[10px] text-[#56636f]" data-testid="text-selection-count">{ed.sel.length ? `${ed.sel.length} selected` : `${objs.length} top-level`}</span>}
    >
      {objs.length === 0 ? (
        <div className="flex items-center gap-3 border border-dashed border-[#262c35] p-3 rounded-[2px]">
          <Layers3 className="h-4 w-4 text-[#3c4753]" />
          <p className="text-[11.5px] text-[#7d8b9a]">No layers yet. Shapes you draw stack here, top of the list drawn last.</p>
        </div>
      ) : (
        <div className="-mx-1 max-h-[280px] overflow-y-auto thin-scroll" role="tree">
          {objs.map((o) => <LayerRow key={o.id} o={o} depth={0} ed={ed} />)}
        </div>
      )}
      <div className="grid grid-cols-4 gap-1.5">
        <Btn testId="button-duplicate" title="Duplicate (Ctrl+D)" disabled={!ed.roots.length} onClick={() => ed.actions.duplicate(1)}><Copy className="h-3.5 w-3.5" /></Btn>
        <Btn testId="button-group" title="Group (Ctrl+G)" disabled={ed.roots.length < 2} onClick={ed.actions.group}><Group className="h-3.5 w-3.5" /></Btn>
        <Btn testId="button-ungroup" title="Ungroup (Ctrl+Shift+G)" disabled={!hasGroup} onClick={ed.actions.ungroup}><Ungroup className="h-3.5 w-3.5" /></Btn>
        <Btn testId="button-delete" tone="danger" title="Delete (Del)" disabled={!ed.roots.length} onClick={ed.actions.remove}><Trash2 className="h-3.5 w-3.5" /></Btn>
      </div>
      <Hint label="Selecting objects">Shift-click to multi-select. Canvas clicks pick the top group; Alt-click picks inside it.</Hint>
    </Section>
  );
}

function LayerRow({ o, depth, ed }: { o: VectorObject; depth: number; ed: EditorApi }) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const selected = ed.sel.includes(o.id);
  const kind = o.children ? 'Group' : o.primitive ? KIND_LABEL[o.primitive.kind] : o.closed ? 'Closed path' : 'Open path';
  return (
    <div role="treeitem" aria-selected={selected}>
      <div
        data-testid={`row-layer-${o.id}`}
        onClick={(e) => {
          if (e.shiftKey) ed.setSelection(selected ? ed.sel.filter((i) => i !== o.id) : [...ed.sel, o.id]);
          else ed.setSelection([o.id]);
        }}
        onDoubleClick={() => setEditing(true)}
        className={cn('group flex items-center h-7 pr-1 gap-1 cursor-pointer rounded-[2px] border-l-2', selected ? 'bg-[#00b9b3]/12 border-[#00b9b3]' : 'border-transparent hover:bg-white/[0.03]')}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        {o.children ? (
          <button type="button" data-testid={`button-expand-layer-${o.id}`} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className="h-5 w-4 grid place-items-center text-[#56636f]">
            <ChevronRight className={cn('h-3 w-3 transition-transform', open && 'rotate-90')} />
          </button>
        ) : <span className="w-4" />}
        {o.children ? <Folder className="h-3.5 w-3.5 shrink-0 text-[#7d8b9a]" /> : <Spline className="h-3.5 w-3.5 shrink-0 text-[#56636f]" />}
        {editing ? (
          <input
            autoFocus
            data-testid={`input-layer-name-${o.id}`}
            defaultValue={o.name}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => { setEditing(false); const v = e.target.value.trim(); if (v && v !== o.name) ed.actions.update(o.id, (x) => ({ ...x, name: v.slice(0, 80) })); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
            className="flex-1 min-w-0 h-5 bg-[#0b1014] border border-[#00b9b3] px-1 text-[12px] outline-none"
          />
        ) : (
          <span className={cn('flex-1 min-w-0 truncate text-[12px]', o.visible ? 'text-[#d6dee5]' : 'text-[#56636f] line-through')}>{o.name}</span>
        )}
        {o.effect && <span className="font-mono text-[9.5px] px-1 border border-[#00b9b3]/40 text-[#00b9b3] rounded-[1px]" title="Live repeat effect">×{o.effect.copies}</span>}
        <span className="hidden sm:inline text-[9.5px] text-[#4b5662] mr-0.5">{kind}</span>
        <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100">
          <IconMini testId={`button-layer-up-${o.id}`} label="Move up" onClick={() => ed.actions.reorder(o.id, -1)}><ArrowUp className="h-3 w-3" /></IconMini>
          <IconMini testId={`button-layer-down-${o.id}`} label="Move down" onClick={() => ed.actions.reorder(o.id, 1)}><ArrowDown className="h-3 w-3" /></IconMini>
        </span>
        <IconMini testId={`button-visibility-${o.id}`} label={o.visible ? 'Hide' : 'Show'} onClick={() => ed.actions.update(o.id, (x) => ({ ...x, visible: !x.visible }))}>
          {o.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-[#f0b04a]" />}
        </IconMini>
      </div>
      {o.children && open && o.children.map((c) => <LayerRow key={c.id} o={c} depth={depth + 1} ed={ed} />)}
    </div>
  );
}

function IconMini({ children, onClick, label, testId }: { children: React.ReactNode; onClick: () => void; label: string; testId: string }) {
  return (
    <button type="button" aria-label={label} title={label} data-testid={testId} onClick={(e) => { e.stopPropagation(); onClick(); }} className="h-6 w-6 grid place-items-center text-[#7d8b9a] hover:text-[#00d2ca] rounded-[2px]">
      {children}
    </button>
  );
}

/* ---------------- Object: transform + primitive + nodes ---------------- */
export function ObjectPanel({ ed }: { ed: EditorApi }) {
  const unit = ed.doc.unit;
  const len = useLen(unit);
  const [lock, setLock] = useState(true);
  const [rot, setRot] = useState(15);
  const objs = useMemo(() => ed.roots.map((id) => findObj(ed.doc.objects, id)!).filter(Boolean), [ed.roots, ed.doc.objects]);
  const b = useMemo(() => { try { return objs.length ? bounds(objs) : null; } catch { return null; } }, [objs]);
  if (!objs.length || !b) {
    return (
      <Section title="Object" testId="panel-object">
        <Hint label="Object controls">Select a shape to move, resize, rotate or edit its parameters numerically.</Hint>
      </Section>
    );
  }
  const single = objs.length === 1 ? objs[0] : null;
  const p = single?.primitive;
  const center = single ? centerOfObject(single) : { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const setW = (w: number) => {
    const sx = b.width > 1e-9 ? w / b.width : 1;
    ed.actions.transform({ scaleX: sx, scaleY: lock ? sx : 1, pivot: { x: b.x, y: b.y } });
  };
  const setH = (h: number) => {
    const sy = b.height > 1e-9 ? h / b.height : 1;
    ed.actions.transform({ scaleY: sy, scaleX: lock ? sy : 1, pivot: { x: b.x, y: b.y } });
  };
  const setPrim = (patch: Partial<Primitive>) => p && single && ed.actions.setPrimitive(single.id, { ...p, ...patch });

  return (
    <Section
      title={single ? 'Object' : `${objs.length} objects`}
      testId="panel-object"
      aside={<span className="text-[10px] text-[#56636f] truncate max-w-[150px]" data-testid="text-object-kind">{single ? (single.children ? 'Group' : p ? `Live ${KIND_LABEL[p.kind].toLowerCase()}` : `${single.nodes.length} nodes`) : 'Selection bounds'}</span>}
    >
      <div className="grid grid-cols-2 gap-2">
        {len('X', b.x, (v) => ed.actions.transform({ translateX: v - b.x }), 'input-obj-x')}
        {len('Y', b.y, (v) => ed.actions.transform({ translateY: v - b.y }), 'input-obj-y')}
        {len('W', b.width, setW, 'input-obj-w', { min: 0.001 })}
        <div className="flex items-end gap-1">
          <div className="flex-1 min-w-0">{len('H', b.height, setH, 'input-obj-h', { min: 0.001 })}</div>
          <button type="button" data-testid="button-lock-ratio" aria-label="Lock proportions" onClick={() => setLock(!lock)} className={cn('h-8 w-8 shrink-0 grid place-items-center border rounded-[2px]', lock ? 'border-[#00b9b3]/60 text-[#00b9b3]' : 'border-[#262c35] text-[#56636f]')}>
            {lock ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1"><NumField label="Rotate by" value={rot} onCommit={setRot} suffix="°" step={1} min={-360} max={360} testId="input-rotate-by" /></div>
        <Btn testId="button-rotate-apply" tone="teal" onClick={() => ed.actions.transform({ angle: rot, pivot: center })}><RotateCw className="h-3.5 w-3.5" /> Apply</Btn>
      </div>
      <Hint label="Transform notes">Rotation and stretching rounded corners bake the shape into nodes to preserve its exact curves. Other moves and positive scaling keep it parametric.</Hint>

      {single && p && (
        <div className="space-y-3 border-t border-[#262c35] pt-3" data-testid="group-primitive">
          <div className="text-[10px] uppercase tracking-[0.14em] text-[#5f6c78]">{KIND_LABEL[p.kind]} parameters</div>
          {(p.kind === 'polygon' || p.kind === 'star') && (
            <NumField label={p.kind === 'star' ? 'Points' : 'Sides'} value={p.sides} integer min={3} max={64} step={1} digits={0} onCommit={(v) => setPrim({ sides: v })} testId="input-prim-sides" />
          )}
          {p.kind === 'star' && (
            <SliderField label="Inner ratio" value={p.inner} min={0.05} max={0.95} step={0.01} display={p.inner.toFixed(2)} testId="prim-inner"
              onPreview={(v) => ed.actions.previewPrimitive(single.id, { ...p, inner: v })} onCommit={ed.commitDraft} />
          )}
          {p.kind !== 'ellipse' && len('Corner radius', p.radius, (v) => setPrim({ radius: Math.max(0, v) }), 'input-prim-radius', { min: 0, max: Math.min(p.width, p.height) / 2 })}
        </div>
      )}
      {single && !single.children && (
        <div className="border-t border-[#262c35] pt-3 space-y-2">
          {p
            ? <Hint label="Node editing help">The Node tool shows anchors immediately. Dragging an anchor or handle turns this live shape into a regular path, so its shape-specific controls no longer apply. Its repeat effect is retained.</Hint>
            : <Hint label="Node editing help">Node tool (A): drag anchors and Bézier handles. Hold Shift on a handle to mirror its partner.</Hint>}
        </div>
      )}
    </Section>
  );
}

/* ---------------- Repeat effect ---------------- */
const ORIGIN_LABELS = ['Top left', 'Top', 'Top right', 'Left', 'Centre', 'Right', 'Bottom left', 'Bottom', 'Bottom right'];
type RepeatPreset = 'circular' | 'row' | 'custom';

function inferRepeatPreset(e: NonNullable<VectorObject['effect']>): RepeatPreset {
  const scaledOrReflected = Math.abs(e.scaleX - 100) > 1e-6 || Math.abs(e.scaleY - 100) > 1e-6 || e.reflectX || e.reflectY;
  if (scaledOrReflected) return 'custom';
  const moved = Math.abs(e.moveX) > 1e-6 || Math.abs(e.moveY) > 1e-6;
  const rotated = Math.abs(e.angle) > 1e-6;
  if (moved && !rotated) return 'row';
  if (!moved) return 'circular';
  return 'custom';
}

export function EffectPanel({ ed }: { ed: EditorApi }) {
  const unit = ed.doc.unit;
  const len = useLen(unit);
  const [linkScale, setLinkScale] = useState(true);
  const [modeById, setModeById] = useState<Record<string, RepeatPreset>>({});
  const o = ed.roots.length === 1 ? findObj(ed.doc.objects, ed.roots[0]) : undefined;
  const overlap = useMemo(() => o ? findRepeatOverlap(o) : null, [o]);
  if (!o) {
    return (
      <Section title="Repeat effect" testId="panel-effect">
        <Hint label="Repeat effect help">Select one object or group to add a live repeat. Copies stay linked to the source until you expand.</Hint>
      </Section>
    );
  }
  if (!o.effect) {
    return (
      <Section title="Repeat effect" testId="panel-effect">
        <Btn testId="button-add-effect" tone="teal" className="w-full" onClick={() => ed.actions.addEffect(o.id)}><Plus className="h-3.5 w-3.5" /> Add repeat to {o.name}</Btn>
        <Hint label="How repeats work">Each copy applies the transform to the previous one: scale and reflection about a fixed pivot, then rotate, then move.</Hint>
      </Section>
    );
  }
  const e = o.effect;
  const preset: RepeatPreset = modeById[o.id] ?? inferRepeatPreset(e);
  const set = (patch: Partial<typeof e>) => ed.actions.setEffect(o.id, patch);
  const prev = (patch: Partial<typeof e>) => ed.actions.previewEffect(o.id, patch);
  const pct = (v: number) => Math.max(0.01, Math.min(1000, v));
  let sourceBounds: ReturnType<typeof bounds> | null = null;
  let pb: { x: number; y: number } | null = null;
  try {
    sourceBounds = bounds([{ ...o, effect: undefined }]);
    pb = { x: sourceBounds.x + sourceBounds.width / 2, y: sourceBounds.y + sourceBounds.height / 2 };
  } catch {
    sourceBounds = null;
    pb = null;
  }

  const switchPreset = (next: RepeatPreset) => {
    setModeById((m) => ({ ...m, [o.id]: next }));
    if (next === 'circular') {
      const copies = Math.max(1, e.copies);
      const angle = Math.abs(e.angle) > 1e-6 ? e.angle : +(360 / (copies + 1)).toFixed(4);
      set({
        copies,
        angle,
        moveX: 0,
        moveY: 0,
        scaleX: 100,
        scaleY: 100,
        reflectX: false,
        reflectY: false,
      });
    } else if (next === 'row') {
      const copies = Math.max(1, e.copies);
      const defaultStep = sourceBounds && sourceBounds.width > 0.1 ? +(sourceBounds.width * 1.25).toFixed(3) : 10;
      const hasMove = Math.abs(e.moveX) > 1e-6 || Math.abs(e.moveY) > 1e-6;
      set({
        copies,
        angle: 0,
        moveX: hasMove ? e.moveX : defaultStep,
        moveY: hasMove ? e.moveY : 0,
        scaleX: 100,
        scaleY: 100,
        reflectX: false,
        reflectY: false,
        customPivot: null,
      });
    }
  };

  const fitFullCircle = () => {
    const copies = Math.max(1, e.copies);
    const evenAngle = +(360 / (copies + 1)).toFixed(4);
    set({
      copies,
      angle: evenAngle,
      moveX: 0,
      moveY: 0,
      scaleX: 100,
      scaleY: 100,
      reflectX: false,
      reflectY: false,
    });
  };

  return (
    <Section
      title="Repeat effect"
      testId="panel-effect"
      aside={
        <button type="button" data-testid="button-remove-effect" onClick={() => ed.actions.removeEffect(o.id)} className="flex items-center gap-1 text-[11px] text-[#9aa6b2] hover:text-[#ef6a5e]">
          <X className="h-3 w-3" /> Remove
        </button>
      }
    >
      <Toggle label="Show copies" checked={e.visible} onChange={(v) => set({ visible: v })} testId="toggle-effect-visible" />
      <RepeatModeControl
        testId="toggle-repeat-mode"
        value={preset}
        onChange={switchPreset}
        options={[
          { value: 'circular', label: 'Circular' },
          { value: 'row', label: 'Row' },
          { value: 'custom', label: 'Custom' },
        ]}
      />
      <div className="grid grid-cols-[1fr_88px] gap-2 items-end">
        <SliderField label="Copies" value={e.copies} min={0} max={MAX_COPIES} step={1} display={`${e.copies} + source`} testId="effect-copies" onPreview={(v) => prev({ copies: Math.round(v) })} onCommit={ed.commitDraft} />
        <NumField label="Exact" value={e.copies} integer min={0} max={MAX_COPIES} step={1} digits={0} onCommit={(v) => set({ copies: v })} testId="input-effect-copies" />
      </div>
      {overlap && (
        <div data-testid="warning-repeat-overlap" role="status" className="flex items-start gap-2 border border-[#f0b04a]/35 bg-[#f0b04a]/[0.07] px-2.5 py-2 text-[11px] leading-snug text-[#f0c77f]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong className="font-semibold">
              {overlap.firstCopy === 0 ? `Source and copy ${overlap.duplicateCopy}` : `Copies ${overlap.firstCopy} and ${overlap.duplicateCopy}`} overlap exactly.
            </strong>{' '}
            Exporting may create a duplicate cut. Reduce to {overlap.safeCopies} {overlap.safeCopies === 1 ? 'copy' : 'copies'}.
          </span>
          <button
            type="button"
            data-testid="button-fix-repeat-overlap"
            title={`Set copies to ${overlap.safeCopies}`}
            onClick={() => set({ copies: overlap.safeCopies })}
            className="ml-auto shrink-0 rounded-[2px] border border-[#f0b04a]/50 bg-[#f0b04a]/15 px-2 py-1 text-[10px] font-semibold text-[#f4cd8b] transition-colors hover:bg-[#f0b04a]/25 hover:text-[#fff0cc]"
          >
            Fix
          </button>
        </div>
      )}

      {(preset === 'circular' || preset === 'custom') && (
        <>
          <div className="grid grid-cols-[1fr_88px] gap-2 items-end">
            <SliderField label="Angle per copy" value={Math.max(-180, Math.min(180, e.angle))} min={-180} max={180} step={0.5} display={`${+e.angle.toFixed(3)}°`} testId="effect-angle" onPreview={(v) => prev({ angle: v })} onCommit={ed.commitDraft} />
            <NumField label="Exact" value={e.angle} min={-3600} max={3600} step={0.1} suffix="°" onCommit={(v) => set({ angle: v })} testId="input-effect-angle" />
          </div>
          {preset === 'circular' && (
            <div className="flex flex-wrap items-center gap-2">
              <Btn testId="button-fit-full-circle" tone="teal" className="flex-1" onClick={fitFullCircle}>
                <RotateCw className="h-3.5 w-3.5" /> Fit full circle ({+(360 / (Math.max(1, e.copies) + 1)).toFixed(2)}°)
              </Btn>
              <button
                type="button"
                data-testid="button-pivot-to-guide"
                onClick={() => set({ customPivot: { x: ed.doc.crop.x, y: ed.doc.crop.y } })}
                className="text-[11px] text-[#00d2ca] underline underline-offset-2"
              >
                Pivot at guide centre
              </button>
            </div>
          )}
        </>
      )}

      {(preset === 'row' || preset === 'custom') && (
        <div className="grid grid-cols-2 gap-2">
          {len(preset === 'row' ? 'Step X' : 'Move X', e.moveX, (v) => set({ moveX: v }), 'input-effect-move-x')}
          {len(preset === 'row' ? 'Step Y' : 'Move Y', e.moveY, (v) => set({ moveY: v }), 'input-effect-move-y')}
        </div>
      )}

      {preset === 'custom' && (
        <>
          <div className="flex items-end gap-1">
            <div className="grid grid-cols-2 gap-2 flex-1">
              <NumField label="Scale X" value={e.scaleX} suffix="%" step={1} min={0.01} max={1000} onCommit={(v) => set(linkScale ? { scaleX: pct(v), scaleY: pct(v) } : { scaleX: pct(v) })} testId="input-effect-scale-x" />
              <NumField label="Scale Y" value={e.scaleY} suffix="%" step={1} min={0.01} max={1000} onCommit={(v) => set(linkScale ? { scaleX: pct(v), scaleY: pct(v) } : { scaleY: pct(v) })} testId="input-effect-scale-y" />
            </div>
            <button type="button" data-testid="button-link-scale" aria-label="Link scale" onClick={() => setLinkScale(!linkScale)} className={cn('h-8 w-8 shrink-0 grid place-items-center border rounded-[2px]', linkScale ? 'border-[#00b9b3]/60 text-[#00b9b3]' : 'border-[#262c35] text-[#56636f]')}>
              {linkScale ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
            </button>
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-3 items-start">
            <div>
              <span className="block text-[11px] text-[#9aa6b2] mb-1">Pivot</span>
              <div className="grid grid-cols-3 gap-[3px] p-[3px] border border-[#262c35] bg-[#0b1014] rounded-[2px] w-[66px]">
                {ORIGIN_LABELS.map((l, i) => {
                  const on = !e.customPivot && e.origin === i;
                  return (
                    <button key={i} type="button" title={l} aria-label={`Pivot ${l}`} data-testid={`button-origin-${i}`} onClick={() => set({ origin: i, customPivot: null })}
                      className={cn('h-[18px] grid place-items-center rounded-[1px]', on ? 'bg-[#00b9b3]' : 'hover:bg-white/[0.06]')}>
                      <span className={cn('h-1.5 w-1.5 rounded-full', on ? 'bg-[#04201f]' : 'bg-[#3c4753]')} />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <Toggle label="Custom pivot" checked={!!e.customPivot} testId="toggle-custom-pivot"
                onChange={(v) => set({ customPivot: v ? (pb ?? { x: ed.doc.crop.x, y: ed.doc.crop.y }) : null })} />
              {e.customPivot && <Hint label="Custom pivot notes">Fixed document coordinates; source edits do not move this pivot. Alignment moves the complete pattern and its pivot together.</Hint>}
              {e.customPivot && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {len('Pivot X', e.customPivot.x, (v) => set({ customPivot: { ...e.customPivot!, x: v } }), 'input-pivot-x')}
                    {len('Pivot Y', e.customPivot.y, (v) => set({ customPivot: { ...e.customPivot!, y: v } }), 'input-pivot-y')}
                  </div>
                  <button type="button" data-testid="button-pivot-to-guide" onClick={() => set({ customPivot: { x: ed.doc.crop.x, y: ed.doc.crop.y } })} className="text-[11px] text-[#00d2ca] underline underline-offset-2">Use circle guide centre</button>
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ReflectBtn on={e.reflectX} onClick={() => set({ reflectX: !e.reflectX })} testId="toggle-reflect-x"><FlipHorizontal2 className="h-3.5 w-3.5" /> Reflect X</ReflectBtn>
            <ReflectBtn on={e.reflectY} onClick={() => set({ reflectY: !e.reflectY })} testId="toggle-reflect-y"><FlipVertical2 className="h-3.5 w-3.5" /> Reflect Y</ReflectBtn>
          </div>
        </>
      )}

      <div className="flex gap-2">
        <Btn testId="button-reset-effect" className="flex-1" onClick={() => set({ ...defaultEffect() })}>Reset values</Btn>
        <Btn testId="button-expand" tone="teal" className="flex-1" onClick={ed.actions.expand}>Expand once</Btn>
      </div>
      <Hint label="Expanding copies">Expand turns the live copies into independent paths. Do it only when you need to edit copies individually.</Hint>
    </Section>
  );
}

function ReflectBtn({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} onClick={onClick}
      className={cn('h-8 flex items-center justify-center gap-1.5 border rounded-[2px] text-[11.5px] transition-colors', on ? 'border-[#00b9b3] bg-[#00b9b3]/15 text-[#00d2ca]' : 'border-[#262c35] text-[#8b98a5] hover:text-[#e3e9ee]')}>
      {children}
    </button>
  );
}

/* ---------------- Crop ---------------- */
export function CropPanel({ ed }: { ed: EditorApi }) {
  const c = ed.doc.crop;
  const shape = c.shape ?? 'circle';
  const square = c.square ?? true;
  const len = useLen(ed.doc.unit);
  const width = c.width ?? c.diameter;
  const height = square ? width : c.height ?? c.diameter;
  return (
    <Section title="Crop guide & crop" testId="panel-crop">
      <CropShapeControl
        testId="toggle-crop-shape"
        value={shape}
        onChange={(next) => ed.actions.setCrop({ shape: next, width, height, square })}
        options={[{ value: 'circle', label: 'Circle' }, { value: 'rectangle', label: 'Square / rectangle' }]}
      />
      <Toggle label="Show crop guide" checked={c.visible} onChange={(v) => ed.actions.setCrop({ visible: v })} testId="toggle-guide-visible" />
      <div className="grid grid-cols-3 gap-2">
        {len('Centre X', c.x, (v) => ed.actions.setCrop({ x: v }), 'input-crop-x')}
        {len('Centre Y', c.y, (v) => ed.actions.setCrop({ y: v }), 'input-crop-y')}
        {shape === 'circle'
          ? len('Diameter', c.diameter, (v) => ed.actions.setCrop({ diameter: v }), 'input-crop-diameter', { min: 0.01, max: 100000 })
          : <div className="col-span-3 grid grid-cols-2 gap-2">
              {len('Width', width, (v) => ed.actions.setCrop(square ? { width: v, height: v } : { width: v }), 'input-crop-width', { min: 0.01, max: 100000 })}
              {len('Height', height, (v) => ed.actions.setCrop(square ? { width: v, height: v } : { height: v }), 'input-crop-height', { min: 0.01, max: 100000 })}
            </div>}
      </div>
      {shape === 'rectangle' && <Toggle label="Keep width and height equal" checked={square} onChange={(v) => ed.actions.setCrop(v ? { square: true, height: width } : { square: false })} testId="toggle-crop-square" />}
      <button type="button" data-testid="button-center-guide" onClick={() => ed.actions.setCrop({ x: ed.doc.width / 2, y: ed.doc.height / 2 })} className="text-[11px] text-[#00d2ca] underline underline-offset-2">Centre on work area</button>
      <Segmented testId="toggle-crop-mode" value={c.mode} onChange={(m) => ed.actions.setCrop({ mode: m })} options={[{ value: 'open', label: 'Open (trim lines)' }, { value: 'closed', label: 'Closed (shapes)' }]} />
      {c.mode === 'open'
        ? <Hint label="Open crop notes">Open: every path is trimmed to the {shape} boundary and outside pieces are discarded. Works for any topology.</Hint>
        : <div className="space-y-1">
            <p className="text-[10.5px] text-[#f0b04a]">Closed crop adds boundary cutting {shape === 'circle' ? 'arcs' : 'edges'}.</p>
            <Hint tone="warn" label="Closed crop warning">Closed mode adds cutting {shape === 'circle' ? 'arcs along the circle' : 'edges along the rectangle'} boundary. Open paths and self-intersecting contours are rejected as a whole; nothing is changed if any fail.</Hint>
          </div>}
      <Toggle label={`Include boundary ${shape === 'circle' ? 'circle' : 'rectangle'}`} checked={c.includeBoundary} onChange={(v) => ed.actions.setCrop({ includeBoundary: v })} testId="toggle-include-boundary" />
      <Btn testId="button-crop" tone="teal" className="w-full" disabled={!ed.doc.objects.some((o) => o.visible)} onClick={ed.actions.crop}><Crop className="h-3.5 w-3.5" /> Crop all visible objects</Btn>
      <Hint label="Crop & undo notes">Crops evaluated geometry, live copies included. Hidden layers are left untouched. Undo restores editable sources.</Hint>
    </Section>
  );
}
