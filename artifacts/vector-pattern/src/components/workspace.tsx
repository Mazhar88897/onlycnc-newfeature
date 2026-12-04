import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { bounds, centerOfObject, evaluate, pathData, primitiveObject } from '@/lib/geometry';
import { toUnit, uid, type Document, type Node, type Primitive, type XY } from '@/lib/model';
import {
  editNode, findObj, isPrimitiveTool, KIND_LABEL, leaves, nodesPath, primitiveDefaults, rootSelection, topAncestor, transformSelection, updateObj,
  countAll, type Box, type Tool,
} from '@/lib/editor';
import type { EditorApi } from '@/hooks/use-editor';
import { Hint } from '@/components/ui-kit';

export type ViewState = { s: number; ox: number; oy: number };
export type GridState = { size: number; show: boolean; snap: boolean };

type Drag =
  | { kind: 'pan'; sx: number; sy: number; v: ViewState }
  | { kind: 'move'; base: Document; start: XY; ids: string[]; doc?: Document }
  | { kind: 'resize'; base: Document; handle: string; b: Box; ids: string[]; doc?: Document }
  | { kind: 'rotate'; base: Document; c: XY; a0: number; ids: string[]; doc?: Document }
  | { kind: 'draw'; base: Document; start: XY; id: string; doc?: Document }
  | { kind: 'node'; base: Document; id: string; index: number; part: 'p' | 'i' | 'o'; start: XY; doc?: Document }
  | { kind: 'guide'; base: Document; part: 'c' | 'diameter' | 'width' | 'height'; off: XY; doc?: Document }
  | { kind: 'pen'; index: number };

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
const INK = '#17212b';
const TEAL = '#00b9b3';

export function Workspace({ ed, tool, view, setView, grid, fitKey, onCursor }: {
  ed: EditorApi; tool: Tool; view: ViewState; setView: (v: ViewState) => void; grid: GridState; fitKey: number; onCursor: (p: XY | null) => void;
}) {
  const { doc, base, sel, roots } = ed;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const space = useRef(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [pen, setPen] = useState<Node[]>([]);
  const [cursor, setCursor] = useState<XY | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  /* sizing + fit */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitDone = useRef(-1);
  useEffect(() => {
    if (!box.w || !box.h || fitDone.current === fitKey) return;
    fitDone.current = fitKey;
    const pad = box.w < 500 ? 24 : 56;
    const s = Math.max(0.05, Math.min((box.w - pad * 2) / doc.width, (box.h - pad * 2) / doc.height));
    setView({ s, ox: (box.w - doc.width * s) / 2, oy: (box.h - doc.height * s) / 2 });
  }, [box, fitKey, doc.width, doc.height, setView]);

  /* wheel zoom about cursor */
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5 && e.deltaMode === 0 && !e.altKey) {
        setView({ ...v, ox: v.ox - e.deltaX, oy: v.oy - e.deltaY });
        return;
      }
      const s = Math.max(0.05, Math.min(4000, v.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
      setView({ s, ox: mx - ((mx - v.ox) / v.s) * s, oy: my - ((my - v.oy) / v.s) * s });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setView]);

  /* pen reset + keyboard */
  useEffect(() => { if (tool !== 'pen') setPen([]); }, [tool]);
  const penRef = useRef(pen);
  penRef.current = pen;
  const finishPen = (closed: boolean) => {
    const nodes = penRef.current;
    if (nodes.length < 2) { ed.notify('warn', 'A path needs at least two points.'); return; }
    const id = uid();
    ed.apply({ ...ed.base, objects: [...ed.base.objects, { id, name: `Path ${countAll(ed.base.objects) + 1}`, visible: true, nodes, closed }] });
    ed.setSelection([id]);
    setPen([]);
    ed.notify('ok', `${closed ? 'Closed' : 'Open'} path created with ${nodes.length} nodes.`);
  };
  const finishRef = useRef(finishPen);
  finishRef.current = finishPen;
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.code === 'Space') { space.current = true; }
      if (tool === 'pen' && penRef.current.length) {
        if (e.key === 'Enter') { e.preventDefault(); finishRef.current(false); }
        if (e.key === 'Escape') { e.preventDefault(); setPen([]); ed.notify('info', 'Path cancelled.'); }
      }
      if (e.key === 'Escape' && drag.current) { drag.current = null; ed.cancelPreview(); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [tool, ed]);

  /* geometry */
  const preview = useMemo(() => {
    try {
      return { paths: evaluate(doc.objects).map((o) => ({ d: pathData(o), closed: o.closed })), error: null as string | null };
    } catch (e) {
      return { paths: leaves(doc.objects, true).map((o) => ({ d: safeD(o), closed: o.closed })), error: e instanceof Error ? e.message : 'Preview failed.' };
    }
  }, [doc.objects]);
  const hits = useMemo(() => leaves(doc.objects, true).map((o) => ({ id: o.id, d: safeD(o), closed: o.closed })), [doc.objects]);
  const selSet = useMemo(() => new Set(sel), [sel]);
  const selLeaves = useMemo(() => {
    const out: { id: string; d: string }[] = [];
    for (const id of roots) { const o = findObj(doc.objects, id); if (o) for (const l of leaves([o])) out.push({ id: l.id, d: safeD(l) }); }
    return out;
  }, [roots, doc.objects]);
  const selBox = useMemo<Box | null>(() => {
    if (!roots.length) return null;
    try { const b = bounds(roots.map((id) => findObj(doc.objects, id)!)); return Number.isFinite(b.x) ? b : null; } catch { return null; }
  }, [roots, doc.objects]);
  const selCenter = useMemo(() => {
    if (!selBox) return null;
    if (roots.length === 1) {
      const object = findObj(doc.objects, roots[0]!);
      if (object) return centerOfObject(object);
    }
    return { x: selBox.x + selBox.width / 2, y: selBox.y + selBox.height / 2 };
  }, [roots, doc.objects, selBox]);

  const { s, ox, oy } = view;
  const X = (x: number) => x * s + ox;
  const Y = (y: number) => y * s + oy;
  const g = grid.size;
  const snap = (v: number) => (grid.snap && g > 0 ? Math.round(v / g) * g : v);
  const snapP = (p: XY) => ({ x: snap(p.x), y: snap(p.y) });
  const toMM = (e: { clientX: number; clientY: number }): XY => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - ox) / s, y: (e.clientY - r.top - oy) / s };
  };

  const nodeObj = tool === 'node' && sel.length === 1 ? findObj(doc.objects, sel[0]) : undefined;
  const nodeEditable = !!nodeObj && !nodeObj.children;

  const down = (e: RPE<SVGSVGElement>) => {
    const p = toMM(e);
    const t = e.target as Element;
    if (e.button === 1 || tool === 'hand' || space.current) {
      svgRef.current!.setPointerCapture(e.pointerId);
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, v: view };
      return;
    }
    if (e.button !== 0) return;
    svgRef.current!.setPointerCapture(e.pointerId);
    const handle = t.getAttribute('data-handle');
    const guide = t.getAttribute('data-guide') as 'c' | 'diameter' | 'width' | 'height' | null;
    const node = t.getAttribute('data-node');
    const objId = t.getAttribute('data-obj');

    if (tool === 'pen') {
      const first = pen[0];
      if (first && pen.length >= 2 && Math.hypot(X(first.point.x) - X(p.x), Y(first.point.y) - Y(p.y)) < 10) { finishPen(true); return; }
      const q = snapP(p);
      setPen((n) => [...n, { point: q, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } }]);
      drag.current = { kind: 'pen', index: pen.length };
      return;
    }
    if (isPrimitiveTool(tool)) {
      drag.current = { kind: 'draw', base, start: snapP(p), id: uid() };
      return;
    }
    if (guide && tool === 'select') {
      const c = { x: base.crop.x, y: base.crop.y };
      drag.current = { kind: 'guide', base, part: guide, off: { x: p.x - c.x, y: p.y - c.y } };
      return;
    }
    if (tool === 'select') {
      if (handle && selBox) {
        if (handle === 'rot') {
          const c = selCenter ?? { x: selBox.x + selBox.width / 2, y: selBox.y + selBox.height / 2 };
          drag.current = { kind: 'rotate', base, c, a0: Math.atan2(p.y - c.y, p.x - c.x), ids: roots };
        } else drag.current = { kind: 'resize', base, handle, b: selBox, ids: roots };
        return;
      }
      if (objId) {
        const id = e.altKey ? objId : topAncestor(doc.objects, objId);
        let next = sel;
        if (e.shiftKey) next = selSet.has(id) ? sel.filter((i) => i !== id) : [...sel, id];
        else if (!selSet.has(id)) next = [id];
        ed.setSelection(next);
        const ids = rootSelection(base.objects, next);
        if (ids.length && next.includes(id)) drag.current = { kind: 'move', base, start: p, ids };
        return;
      }
      if (!e.shiftKey) ed.setSelection([]);
      return;
    }
    if (tool === 'node') {
      if (node && nodeObj) {
        const [i, part] = node.split(':');
        drag.current = { kind: 'node', base, id: nodeObj.id, index: Number(i), part: part as 'p' | 'i' | 'o', start: p };
        return;
      }
      if (objId) {
        ed.setSelection([objId]);
        return;
      }
      ed.setSelection([]);
    }
  };

  const move = (e: RPE<SVGSVGElement>) => {
    const p = toMM(e);
    setCursor(p);
    onCursor(p);
    const d = drag.current;
    if (!d) return;
    try {
      if (d.kind === 'pan') { setView({ ...d.v, ox: d.v.ox + e.clientX - d.sx, oy: d.v.oy + e.clientY - d.sy }); return; }
      if (d.kind === 'pen') {
        setPen((ns) => ns.map((n, i) => {
          if (i !== d.index) return n;
          const h = { x: p.x - n.point.x, y: p.y - n.point.y };
          if (Math.hypot(h.x, h.y) * s < 3) return { ...n, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } };
          return { ...n, handleOut: h, handleIn: { x: -h.x, y: -h.y } };
        }));
        return;
      }
      if (d.kind === 'draw') {
        const q = snapP(p);
        let w = q.x - d.start.x, h = q.y - d.start.y;
        if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
        if (Math.abs(w) * s < 2 && Math.abs(h) * s < 2) { d.doc = undefined; ed.cancelPreview(); return; }
        const kind = tool as Primitive['kind'];
        const prim = { kind, x: Math.min(d.start.x, d.start.x + w), y: Math.min(d.start.y, d.start.y + h), width: Math.max(Math.abs(w), 0.01), height: Math.max(Math.abs(h), 0.01), ...primitiveDefaults(kind) };
        const obj = { ...primitiveObject(prim), id: d.id, name: `${KIND_LABEL[kind]} ${countAll(d.base.objects) + 1}`, visible: true };
        d.doc = { ...d.base, objects: [...d.base.objects, obj] };
        ed.preview(d.doc);
        return;
      }
      if (d.kind === 'move') {
        let dx = p.x - d.start.x, dy = p.y - d.start.y;
        if (grid.snap) { dx = snap(dx); dy = snap(dy); }
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (Math.hypot(dx, dy) * s < 1 && !d.doc) return;
        d.doc = { ...d.base, objects: transformSelection(d.base.objects, d.ids, { translateX: dx, translateY: dy }) };
        ed.preview(d.doc);
        return;
      }
      if (d.kind === 'resize') {
        const b = d.b, h = d.handle, q = snapP(p);
        const hasW = h.includes('w'), hasE = h.includes('e'), hasN = h.includes('n'), hasS = h.includes('s');
        const px = hasW ? b.x + b.width : b.x, py = hasN ? b.y + b.height : b.y;
        let sx = 1, sy = 1;
        if ((hasE || hasW) && b.width > 1e-6) sx = (hasE ? q.x - px : px - q.x) / b.width;
        if ((hasN || hasS) && b.height > 1e-6) sy = (hasS ? q.y - py : py - q.y) / b.height;
        if (e.shiftKey) {
          if ((hasE || hasW) && (hasN || hasS)) { const u = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = sy = u; }
          else if (hasE || hasW) sy = sx; else sx = sy;
        }
        sx = Math.max(0.01, sx); sy = Math.max(0.01, sy);
        d.doc = { ...d.base, objects: transformSelection(d.base.objects, d.ids, { scaleX: sx, scaleY: sy, pivot: { x: px, y: py } }) };
        ed.preview(d.doc);
        return;
      }
      if (d.kind === 'rotate') {
        let a = ((Math.atan2(p.y - d.c.y, p.x - d.c.x) - d.a0) * 180) / Math.PI;
        if (e.shiftKey) a = Math.round(a / 15) * 15;
        d.doc = { ...d.base, objects: transformSelection(d.base.objects, d.ids, { angle: a, pivot: d.c }) };
        ed.preview(d.doc);
        return;
      }
      if (d.kind === 'node') {
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) * s < 1) return;
        const q = snapP(p);
        d.doc = {
          ...d.base,
          objects: updateObj(d.base.objects, d.id, (o) => editNode(o, d.index, d.part, q, e.shiftKey)),
        };
        ed.preview(d.doc);
        return;
      }
      if (d.kind === 'guide') {
        const c = d.base.crop;
        if (d.part === 'c') d.doc = { ...d.base, crop: { ...c, x: snap(p.x - d.off.x), y: snap(p.y - d.off.y) } };
        else if (d.part === 'diameter') d.doc = { ...d.base, crop: { ...c, diameter: Math.max(0.1, snap(2 * Math.hypot(p.x - c.x, p.y - c.y))) } };
        else if (d.part === 'width') {
          const width = Math.max(0.1, snap(2 * Math.abs(p.x - c.x)));
          d.doc = { ...d.base, crop: { ...c, width, ...((c.square ?? true) ? { height: width } : {}) } };
        } else {
          const height = Math.max(0.1, snap(2 * Math.abs(p.y - c.y)));
          d.doc = { ...d.base, crop: { ...c, height, ...((c.square ?? true) ? { width: height } : {}) } };
        }
        ed.preview(d.doc);
      }
    } catch (err) {
      ed.notify('err', err instanceof Error ? err.message : 'Edit failed.');
    }
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.kind === 'pan' || d.kind === 'pen') return;
    if (d.doc) {
      const applied = ed.apply(d.doc);
      if (applied && d.kind === 'draw') {
        ed.setSelection([d.id]);
        ed.notify('ok', 'Shape created. Select it to move, repeat or edit its parameters.');
      }
    }
  };

  const cursorCss = tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : 'crosshair';
  const showGrid = grid.show && g > 0 && g * s >= 4;
  const firstPen = pen[0];
  const penD = nodesPath(pen, false);
  const lastPen = pen[pen.length - 1];
  const nearStart = firstPen && cursor && pen.length >= 2 && Math.hypot(X(firstPen.point.x) - X(cursor.x), Y(firstPen.point.y) - Y(cursor.y)) < 10;
  const crop = doc.crop;
  const cropShape = crop.shape ?? 'circle';
  const cropSquare = crop.square ?? true;
  const cropWidth = crop.width ?? crop.diameter;
  const cropHeight = cropSquare ? cropWidth : crop.height ?? crop.diameter;
  const cropTop = cropShape === 'circle' ? crop.y - crop.diameter / 2 : crop.y - cropHeight / 2;

  return (
    <div ref={wrapRef} className="absolute inset-0 canvas-dots overflow-hidden">
      <svg
        ref={svgRef}
        data-testid="canvas-workspace"
        className="absolute inset-0 h-full w-full touch-none select-none"
        style={{ cursor: cursorCss }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { drag.current = null; ed.cancelPreview(); }}
        onPointerLeave={() => { setCursor(null); onCursor(null); }}
        onDoubleClick={() => { if (tool === 'pen' && pen.length >= 2) finishPen(false); }}
      >
        <defs>
          {showGrid && (
            <>
              <pattern id="gmin" width={g} height={g} patternUnits="userSpaceOnUse">
                <path d={`M${g} 0L0 0 0 ${g}`} fill="none" stroke="rgba(20,40,60,.07)" strokeWidth={1 / s} />
              </pattern>
              <pattern id="gmaj" width={g * 10} height={g * 10} patternUnits="userSpaceOnUse">
                <rect width={g * 10} height={g * 10} fill="url(#gmin)" />
                <path d={`M${g * 10} 0L0 0 0 ${g * 10}`} fill="none" stroke="rgba(20,40,60,.16)" strokeWidth={1 / s} />
              </pattern>
            </>
          )}
        </defs>
        <rect x={ox + 3} y={oy + 5} width={doc.width * s} height={doc.height * s} fill="rgba(0,0,0,.45)" />
        <g transform={`translate(${ox} ${oy}) scale(${s})`}>
          <rect data-testid="surface-work-area" x={0} y={0} width={doc.width} height={doc.height} fill="#ffffff" />
          {showGrid && <rect x={0} y={0} width={doc.width} height={doc.height} fill="url(#gmaj)" pointerEvents="none" />}
          <g pointerEvents="none">
            {preview.paths.map((p, i) => (
              <path key={i} d={p.d} fill="none" stroke={INK} strokeWidth={1.1} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            ))}
          </g>
          {(tool === 'select' || tool === 'node') && (
            <g>
              {hits.map((h) => (
                <path key={h.id} data-obj={h.id} d={h.d} fill={h.closed ? 'transparent' : 'none'} stroke="transparent" strokeWidth={10} vectorEffect="non-scaling-stroke" pointerEvents={h.closed ? 'all' : 'stroke'} />
              ))}
            </g>
          )}
          <g pointerEvents="none">
            {selLeaves.map((l) => (
              <path key={l.id} d={l.d} fill="none" stroke={TEAL} strokeWidth={2} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        </g>

        {/* circle guide */}
        {crop.visible && (
          <g>
            {cropShape === 'circle'
              ? <circle cx={X(crop.x)} cy={Y(crop.y)} r={(crop.diameter / 2) * s} fill="none" stroke={TEAL} strokeWidth={1.25} strokeDasharray="6 4" className="march" pointerEvents="none" />
              : <rect x={X(crop.x - cropWidth / 2)} y={Y(crop.y - cropHeight / 2)} width={cropWidth * s} height={cropHeight * s} fill="none" stroke={TEAL} strokeWidth={1.25} strokeDasharray="6 4" className="march" pointerEvents="none" />}
            <text x={X(crop.x)} y={Y(cropTop) - 6} textAnchor="middle" fontSize={10} fontFamily="JetBrains Mono" fill="#00897f" pointerEvents="none">
              {cropShape === 'circle'
                ? `Ø ${toUnit(crop.diameter, doc.unit).toFixed(doc.unit === 'in' ? 4 : 2)} ${doc.unit}`
                : `${toUnit(cropWidth, doc.unit).toFixed(doc.unit === 'in' ? 3 : 1)} × ${toUnit(cropHeight, doc.unit).toFixed(doc.unit === 'in' ? 3 : 1)} ${doc.unit}`}
            </text>
            {tool === 'select' && (
              <>
                <g data-testid="handle-guide-center">
                  <circle data-guide="c" cx={X(crop.x)} cy={Y(crop.y)} r={7} fill="rgba(0,185,179,.12)" stroke={TEAL} strokeWidth={1} style={{ cursor: 'move' }} />
                  <path d={`M${X(crop.x) - 4} ${Y(crop.y)}h8M${X(crop.x)} ${Y(crop.y) - 4}v8`} stroke={TEAL} pointerEvents="none" />
                </g>
                {cropShape === 'circle'
                  ? <rect data-guide="diameter" data-testid="handle-guide-edge" x={X(crop.x + crop.diameter / 2) - 5} y={Y(crop.y) - 5} width={10} height={10} fill="#0d1216" stroke={TEAL} strokeWidth={1.5} style={{ cursor: 'ew-resize' }} />
                  : <>
                      <rect data-guide="width" data-testid="handle-guide-width" x={X(crop.x + cropWidth / 2) - 5} y={Y(crop.y) - 5} width={10} height={10} fill="#0d1216" stroke={TEAL} strokeWidth={1.5} style={{ cursor: 'ew-resize' }} />
                      <rect data-guide="height" data-testid="handle-guide-height" x={X(crop.x) - 5} y={Y(crop.y + cropHeight / 2) - 5} width={10} height={10} fill="#0d1216" stroke={TEAL} strokeWidth={1.5} style={{ cursor: 'ns-resize' }} />
                    </>}
              </>
            )}
          </g>
        )}

        {/* selection frame */}
        {tool === 'select' && selBox && (
          <g>
            {roots.length === 1 && findObj(doc.objects, roots[0]!)?.primitive && selCenter && (
              <g pointerEvents="none" data-testid="selection-visual-centre">
                <circle cx={X(selCenter.x)} cy={Y(selCenter.y)} r={3.5} fill="#ffffff" stroke={TEAL} strokeWidth={1.5} />
                <path d={`M${X(selCenter.x) - 5} ${Y(selCenter.y)}h10M${X(selCenter.x)} ${Y(selCenter.y) - 5}v10`} stroke={TEAL} strokeWidth={1} />
              </g>
            )}
            <rect x={X(selBox.x)} y={Y(selBox.y)} width={selBox.width * s} height={selBox.height * s} fill="none" stroke={TEAL} strokeWidth={1} strokeDasharray="3 3" pointerEvents="none" />
            <line x1={X(selBox.x + selBox.width / 2)} y1={Y(selBox.y)} x2={X(selBox.x + selBox.width / 2)} y2={Y(selBox.y) - 22} stroke={TEAL} pointerEvents="none" />
            <circle data-handle="rot" data-testid="handle-rotate" cx={X(selBox.x + selBox.width / 2)} cy={Y(selBox.y) - 26} r={5} fill="#0d1216" stroke={TEAL} strokeWidth={1.5} style={{ cursor: 'grab' }} />
            {HANDLES.map((h) => {
              const hx = selBox.x + selBox.width * (h.includes('w') ? 0 : h.includes('e') ? 1 : 0.5);
              const hy = selBox.y + selBox.height * (h.includes('n') ? 0 : h.includes('s') ? 1 : 0.5);
              return <rect key={h} data-handle={h} data-testid={`handle-resize-${h}`} x={X(hx) - 4} y={Y(hy) - 4} width={8} height={8} fill="#ffffff" stroke={TEAL} strokeWidth={1.5} style={{ cursor: `${h}-resize` }} />;
            })}
          </g>
        )}

        {/* node editing */}
        {nodeEditable && nodeObj && (
          <g>
            {nodeObj.nodes.map((n, i) => {
              const ax = X(n.point.x), ay = Y(n.point.y);
              const hi = { x: X(n.point.x + n.handleIn.x), y: Y(n.point.y + n.handleIn.y) };
              const ho = { x: X(n.point.x + n.handleOut.x), y: Y(n.point.y + n.handleOut.y) };
              const showIn = Math.hypot(n.handleIn.x, n.handleIn.y) > 1e-6;
              const showOut = Math.hypot(n.handleOut.x, n.handleOut.y) > 1e-6;
              return (
                <g key={i}>
                  {showIn && <line x1={ax} y1={ay} x2={hi.x} y2={hi.y} stroke="#7d8b9a" pointerEvents="none" />}
                  {showOut && <line x1={ax} y1={ay} x2={ho.x} y2={ho.y} stroke="#7d8b9a" pointerEvents="none" />}
                  {showIn && <circle data-node={`${i}:i`} data-testid={`node-handle-in-${i}`} cx={hi.x} cy={hi.y} r={4} fill="#ffffff" stroke={TEAL} strokeWidth={1.25} style={{ cursor: 'pointer' }} />}
                  {showOut && <circle data-node={`${i}:o`} data-testid={`node-handle-out-${i}`} cx={ho.x} cy={ho.y} r={4} fill="#ffffff" stroke={TEAL} strokeWidth={1.25} style={{ cursor: 'pointer' }} />}
                  <rect data-node={`${i}:p`} data-testid={`node-anchor-${i}`} x={ax - 4.5} y={ay - 4.5} width={9} height={9} fill={TEAL} stroke="#04201f" strokeWidth={1} style={{ cursor: 'move' }} />
                </g>
              );
            })}
          </g>
        )}

        {/* pen preview */}
        {tool === 'pen' && pen.length > 0 && (
          <g pointerEvents="none">
            <path d={penD} transform={`translate(${ox} ${oy}) scale(${s})`} fill="none" stroke={TEAL} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
            {cursor && lastPen && !drag.current && (
              <line x1={X(lastPen.point.x)} y1={Y(lastPen.point.y)} x2={X(nearStart ? firstPen.point.x : snap(cursor.x))} y2={Y(nearStart ? firstPen.point.y : snap(cursor.y))} stroke={TEAL} strokeDasharray="4 3" />
            )}
            {pen.map((n, i) => (
              <g key={i}>
                {Math.hypot(n.handleOut.x, n.handleOut.y) > 0 && (
                  <>
                    <line x1={X(n.point.x + n.handleIn.x)} y1={Y(n.point.y + n.handleIn.y)} x2={X(n.point.x + n.handleOut.x)} y2={Y(n.point.y + n.handleOut.y)} stroke="#7d8b9a" />
                    <circle cx={X(n.point.x + n.handleOut.x)} cy={Y(n.point.y + n.handleOut.y)} r={3} fill="#fff" stroke={TEAL} />
                  </>
                )}
                <rect x={X(n.point.x) - 4} y={Y(n.point.y) - 4} width={8} height={8} fill={i === 0 && nearStart ? '#f0b04a' : TEAL} stroke="#04201f" />
              </g>
            ))}
          </g>
        )}
      </svg>

      {preview.error && (
        <div role="alert" data-testid="text-preview-error" className="absolute left-3 top-3 max-w-[420px] border border-[#ef6a5e]/50 bg-[#1a1112]/95 px-3 py-2 text-[11.5px] text-[#f2a49b] rounded-[2px]">
          Preview limited: {preview.error} Showing sources only.
        </div>
      )}
      {tool === 'pen' && (
        <div data-testid="text-pen-hint" className="absolute left-1/2 -translate-x-1/2 top-3 flex items-center gap-3 border border-[#262c35] bg-[#101317]/95 px-3 py-1 text-[11px] text-[#a4b2bf] rounded-[2px]">
          {pen.length > 0 && <span>{pen.length} node{pen.length > 1 ? 's' : ''}</span>}
          <Hint label="Pen tool help">Click for corners or drag for smooth Bézier handles. Enter finishes an open path, clicking the first node closes it, and Escape cancels the unfinished path.</Hint>
        </div>
      )}
    </div>
  );
}

function safeD(o: Parameters<typeof pathData>[0]) {
  try { return pathData(o); } catch { return nodesPath(o.nodes, o.closed); }
}
