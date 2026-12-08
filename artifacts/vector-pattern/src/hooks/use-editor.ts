import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { commit, defaultEffect, emptyDocument, redo as redoH, undo as undoH, uid, type Document, type Effect, type History, type Primitive, type VectorObject } from '@/lib/model';
import { bounds, cropObjects, evaluate, expandObjects, svgDocument, updatePrimitive } from '@/lib/geometry';
import { alignObjects, type Alignment, type AlignmentTarget } from '@/lib/alignment';
import {
  ancestry, countAll, exampleDocument, findObj, finite, mapObj, moveInSiblings, removeIds, reidentify, rootSelection,
  siblingsOf, transformSelection, updateObj, promoteGroupChildren, retainHiddenSubtrees, type TransformOpts,
} from '@/lib/editor';

export type Status = { tone: 'ok' | 'err' | 'warn' | 'info'; text: string; at: number };

const DRAFT_KEY = 'only-cncs:vector-pattern-draft:v1';
const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

function readSavedDocument(): { doc: Document | null; error: string | null } {
  if (typeof window === 'undefined') return { doc: null, error: null };
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return { doc: null, error: null };
    const parsed = JSON.parse(raw) as Document;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.objects) || !parsed.crop) {
      return { doc: null, error: null };
    }
    if (![parsed.width, parsed.height].every(v => Number.isFinite(v) && v > 0 && v <= 100000)) return { doc: null, error: null };
    if (![parsed.crop.x, parsed.crop.y, parsed.crop.diameter].every(Number.isFinite) || parsed.crop.diameter <= 0) return { doc: null, error: null };
    evaluate(parsed.objects);
    return { doc: parsed, error: null };
  } catch {
    return { doc: null, error: 'Browser storage is unavailable, so work cannot be autosaved.' };
  }
}

export function useEditor() {
  const [hist, setHist] = useState<History>({ past: [], present: emptyDocument(), future: [] });
  const [draft, setDraft] = useState<Document | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>({ tone: 'info', text: 'Empty workspace. Draw a shape or load the example.', at: 0 });
  const [draftRestored, setDraftRestored] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const draftLoadedRef = useRef(false);
  const draftRef = useRef<Document | null>(null);
  draftRef.current = draft;

  const base = hist.present;
  const doc = draft ?? base;
  const sel = useMemo(() => selection.filter((id) => !!findObj(doc.objects, id)), [selection, doc.objects]);
  const roots = useMemo(() => rootSelection(doc.objects, sel), [doc.objects, sel]);

  useEffect(() => {
    if (draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    const { doc: saved, error } = readSavedDocument();
    if (error) setStorageError(error);
    if (saved) {
      setHist({ past: [], present: saved, future: [] });
      if (saved.objects.length > 0) {
        setDraftRestored(true);
        setStatus({ tone: 'info', text: `Restored saved draft (${saved.objects.length} top-level object${saved.objects.length === 1 ? '' : 's'}).`, at: Date.now() });
      }
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(base));
      setStorageError(null);
    } catch {
      setStorageError('Browser storage is full or blocked — export SVG to keep your work.');
    }
  }, [draftReady, base]);

  const notify = useCallback((tone: Status['tone'], text: string) => setStatus({ tone, text, at: Date.now() }), []);
  const apply = useCallback((next: Document) => {
    try {
      if (![next.width,next.height].every(v => Number.isFinite(v) && v > 0 && v <= 100000)) throw new Error('Work area dimensions must be greater than zero and at most 100,000 mm.');
      if (![next.crop.x,next.crop.y,next.crop.diameter].every(Number.isFinite) || next.crop.diameter <= 0) throw new Error('Circle guide dimensions must be finite and diameter greater than zero.');
      evaluate(next.objects);
      setDraft(null); setHist((h) => commit(h, next));
      notify('ok', 'Document updated.');
      return true;
    } catch (e) {
      setDraft(null);
      notify('err', msg(e, 'Edit rejected. Document unchanged.'));
      return false;
    }
  }, [notify]);
  const preview = useCallback((next: Document) => setDraft(next), []);
  const cancelPreview = useCallback(() => setDraft(null), []);
  const commitDraft = useCallback(() => { if (draftRef.current) apply(draftRef.current); }, [apply]);
  const undo = useCallback(() => {
    setDraft(null);
    if (!hist.past.length) return;
    setHist((h) => undoH(h));
    notify('info', 'Undid the last document edit.');
  }, [hist.past.length, notify]);
  const redo = useCallback(() => {
    setDraft(null);
    if (!hist.future.length) return;
    setHist((h) => redoH(h));
    notify('info', 'Redid the last document edit.');
  }, [hist.future.length, notify]);

  /** Apply guarded: engine/validation errors surface instead of crashing. */
  const tryApply = (fn: () => Document | null, ok?: string) => {
    try {
      const next = fn();
      if (!next) return false;
      if (!apply(next)) return false;
      if (ok) notify('ok', ok);
      return true;
    } catch (e) {
      notify('err', msg(e, 'Operation failed.'));
      return false;
    }
  };
  const tryPreview = (fn: () => Document) => {
    try { preview(fn()); } catch (e) { notify('err', msg(e, 'Preview failed.')); }
  };

  const setObjects = (objects: VectorObject[]) => ({ ...base, objects });

  const actions = {
    align: (alignment: Alignment, target: AlignmentTarget) => {
      if (!rootSelection(base.objects, selection).length) return notify('warn', 'Select an object to align.');
      tryApply(() => setObjects(alignObjects(base.objects, selection, alignment, target, base)),
        target === 'work-area' ? 'Aligned the selection as one group to the work area.' : 'Aligned objects to the selection bounds.');
    },
    setDoc: (patch: Partial<Document>) => tryApply(() => ({ ...base, ...patch })),
    setCrop: (patch: Partial<Document['crop']>) => tryApply(() => ({ ...base, crop: { ...base.crop, ...patch } })),
    previewCrop: (patch: Partial<Document['crop']>) => preview({ ...base, crop: { ...base.crop, ...patch } }),
    update: (id: string, fn: (o: VectorObject) => VectorObject, ok?: string) => tryApply(() => setObjects(updateObj(base.objects, id, fn)), ok),
    previewUpdate: (id: string, fn: (o: VectorObject) => VectorObject) => tryPreview(() => setObjects(updateObj(base.objects, id, fn))),
    transform: (t: TransformOpts) => {
      const ids = rootSelection(base.objects, selection);
      if (!ids.length) return;
      tryApply(() => {
        const objects = transformSelection(base.objects, ids, t);
        const b = bounds(ids.map((id) => findObj(objects, id)!));
        if (![b.x, b.y, b.width, b.height].every(finite)) throw new Error('Result exceeds the 1,000,000 mm coordinate limit.');
        return setObjects(objects);
      });
    },
    setPrimitive: (id: string, p: Primitive) => tryApply(() => setObjects(updateObj(base.objects, id, (o) => updatePrimitive(o, p)))),
    previewPrimitive: (id: string, p: Primitive) => tryPreview(() => setObjects(updateObj(base.objects, id, (o) => updatePrimitive(o, p)))),
    setEffect: (id: string, patch: Partial<Effect>) => tryApply(() => {
      const objects = updateObj(base.objects, id, (o) => ({ ...o, effect: { ...(o.effect ?? defaultEffect()), ...patch } }));
      evaluate(objects.filter((o) => o.visible)); // validate guards (copies, path/node limits) before committing
      return setObjects(objects);
    }),
    previewEffect: (id: string, patch: Partial<Effect>) => tryPreview(() => setObjects(updateObj(base.objects, id, (o) => ({ ...o, effect: { ...(o.effect ?? defaultEffect()), ...patch } })))),
    addEffect: (id: string) => tryApply(() => setObjects(updateObj(base.objects, id, (o) => ({ ...o, effect: defaultEffect() }))), 'Repeat effect added. Edit the source and the copies follow live.'),
    removeEffect: (id: string) => tryApply(() => setObjects(updateObj(base.objects, id, (o) => { const n = { ...o }; delete n.effect; return n; })), 'Repeat effect removed.'),
    remove: () => {
      const ids = rootSelection(base.objects, selection);
      if (!ids.length) return;
      if (tryApply(() => setObjects(removeIds(base.objects, new Set(ids))), `Deleted ${ids.length} object${ids.length > 1 ? 's' : ''}.`)) setSelection([]);
    },
    duplicate: (offset: number) => {
      const ids = rootSelection(base.objects, selection);
      if (!ids.length) return;
      const fresh: string[] = [];
      let objects = base.objects;
      for (const id of ids) {
        objects = mapObj(objects, id, (o) => {
          const c = reidentify(o);
          c.name = `${o.name} copy`;
          fresh.push(c.id);
          return [o, c];
        });
      }
      if (tryApply(() => setObjects(transformSelection(objects, fresh, { translateX: offset, translateY: offset })), `Duplicated ${ids.length} object${ids.length > 1 ? 's' : ''}.`)) setSelection(fresh);
    },
    group: () => {
      const ids = rootSelection(base.objects, selection);
      if (ids.length < 2) return notify('warn', 'Select at least two objects to group (Shift-click).');
      const parents = new Set(ids.map((id) => ancestry(base.objects, id)!.slice(-2, -1)[0]?.id ?? 'root'));
      if (parents.size > 1) return notify('warn', 'Grouping needs objects that share the same parent layer.');
      const sibs = siblingsOf(base.objects, ids[0]).filter((o) => ids.includes(o.id));
      const group: VectorObject = { id: uid(), name: `Group ${countAll(base.objects) + 1}`, visible: true, nodes: [], closed: false, children: sibs };
      const anchor = sibs[0].id;
      const others = new Set(ids.filter((i) => i !== anchor));
      if (tryApply(() => setObjects(mapObj(removeIds(base.objects, others), anchor, () => [group])), `Grouped ${ids.length} objects.`)) setSelection([group.id]);
    },
    ungroup: () => {
      const groups = rootSelection(base.objects, selection).map((id) => findObj(base.objects, id)!).filter((o) => o.children);
      if (!groups.length) return notify('warn', 'Select a group to ungroup.');
      const hadEffect = groups.some((g) => g.effect?.visible);
      let objects = base.objects;
      const kids: string[] = [];
      for (const g of groups) {
        const result = promoteGroupChildren(g);
        objects = mapObj(objects, g.id, () => result);
        kids.push(...result.map(c => c.id));
      }
      if (tryApply(() => setObjects(objects), hadEffect ? 'Ungrouped and materialized the group repeat so no visible geometry was lost.' : 'Ungrouped.')) setSelection(kids);
    },
    reorder: (id: string, dir: -1 | 1) => tryApply(() => setObjects(moveInSiblings(base.objects, id, dir))),
    expand: () => {
      const ids = rootSelection(base.objects, selection).filter((id) => findObj(base.objects, id)?.effect);
      if (!ids.length) return notify('warn', 'Select an object with a repeat effect to expand.');
      const fresh: string[] = [];
      let total = 0;
      const ok = tryApply(() => {
        let objects = base.objects;
        for (const id of ids) {
          objects = mapObj(objects, id, (o) => {
            const r = expandObjects([o]);
            total += r.length;
            const g: VectorObject = { id: uid(), name: `${o.name} expanded`, visible: o.visible, nodes: [], closed: false, children: r };
            fresh.push(g.id);
            return [g];
          });
        }
        return setObjects(objects);
      });
      if (ok) { setSelection(fresh); notify('ok', `Expanded into ${total} independent paths. The live effect is gone; undo to restore it.`); }
    },
    crop: () => {
      const visible = base.objects.filter((o) => o.visible);
      if (!visible.length) return notify('warn', 'Nothing visible to crop.');
      let n = 0;
      const id = uid();
      const ok = tryApply(() => {
        const evaluated = evaluate(base.objects);
        const res = cropObjects(evaluated, base.crop);
        n = res.length;
        if (!res.length) throw new Error('Crop produced no geometry. Move the crop guide over the pattern.');
        const shape = base.crop.shape ?? 'circle';
        const cropWidth = base.crop.width ?? base.crop.diameter;
        const cropHeight = (base.crop.square ?? true) ? cropWidth : base.crop.height ?? base.crop.diameter;
        const sizeLabel = shape === 'circle'
          ? `Ø${+base.crop.diameter.toFixed(3)} mm`
          : `${+cropWidth.toFixed(3)} × ${+cropHeight.toFixed(3)} mm`;
        const group: VectorObject = { id, name: `Cropped ${sizeLabel}`, visible: true, nodes: [], closed: false, children: res };
        return setObjects([...retainHiddenSubtrees(base.objects), group]);
      });
      if (ok) {
        setSelection([id]);
        const shape = base.crop.shape ?? 'circle';
        notify('ok', `Cropped ${base.crop.mode} to the ${shape}: ${n} paths${base.crop.includeBoundary ? ' including the boundary' : ''}. Undo restores the editable sources.`);
      }
    },
    importObjects: (objects: VectorObject[], successMessage: string) => {
      if (!objects.length) {
        notify('warn', 'The selected file did not contain any editable paths.');
        return false;
      }
      const ids = objects.map((object) => object.id);
      const ok = tryApply(() => ({ ...base, objects: [...base.objects, ...objects] }), successMessage);
      if (ok) setSelection(ids);
      return ok;
    },
    exportSvg: () => {
      try {
        const svg = svgDocument(base);
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `only-cncs-pattern-${+base.width.toFixed(2)}x${+base.height.toFixed(2)}mm.svg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify('ok', `SVG downloaded in ${base.unit}. Document unchanged.`);
      } catch (e) {
        notify('err', msg(e, 'SVG export failed.'));
      }
    },
    loadExample: () => { setDraftRestored(false); if (tryApply(() => ({ ...exampleDocument(), unit: base.unit }), 'Example loaded: petal rosette, stepped rim and spiral star. Undo to go back.')) setSelection([]); },
    clear: () => {
      setDraftRestored(false);
      if (tryApply(() => ({ ...emptyDocument(), unit: base.unit }), 'Workspace cleared. Undo to restore.')) setSelection([]);
      try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    },
  };

  return { hist, base, doc, draft, sel, roots, selection, setSelection, status, notify, apply, preview, cancelPreview, commitDraft, undo, redo, actions, draftRestored, setDraftRestored, storageError };
}

export type EditorApi = ReturnType<typeof useEditor>;
