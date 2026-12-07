import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FolderOpen, Save, Check, AlertTriangle } from 'lucide-react';
import onlyCncsLogo from '@/assets/grid-generator-logo.webp';
import { ToolSwitcher } from '@/components/tool-switcher';
import { STAGES, DEFAULT_CONFIG, DRAFT_KEY, configSchema, serializeProject, parseProject, toDisplay, type Config } from '@/lib/spoilboard/project';
import { generateGeometry, type Geometry } from '@/lib/spoilboard/geometry';
import { autoSpaceInsertDogHoles, hasInsertDogOverlap } from '@/lib/spoilboard/auto-spacing';
import { BoardStage, TracksStage } from '@/components/spoilboard/stages-setup';
import { InsertsStage, DogsStage, GridStage } from '@/components/spoilboard/stages-holes';
import { ReviewStage, download } from '@/components/spoilboard/review';
import { IssueList } from '@/components/spoilboard/issues';
import { SpoilboardPreview } from '@/components/spoilboard/preview';
import { DraftValidityContext, Note } from '@/components/spoilboard/fields';

type Banner = { tone: 'info' | 'warn' | 'error'; text: string } | null;

function useMeta() {
  useEffect(() => {
    const previousTitle = document.title;
    const title = 'Only CNCs · Spoilboard Generator';
    const description = 'Lay out T-tracks, threaded inserts, dog holes and a reference grid, then export registered SVG layers for your CAM.';
    const updates = [
      ['meta[name="description"]', description], ['meta[property="og:title"]', title], ['meta[property="og:description"]', description],
      ['meta[name="twitter:title"]', title], ['meta[name="twitter:description"]', description],
    ].map(([sel, content]) => {
      const el = document.querySelector<HTMLMetaElement>(sel!);
      const previous = el?.content;
      if (el) el.content = content!;
      return { el, previous };
    });
    document.title = title;
    return () => {
      document.title = previousTitle;
      for (const { el, previous } of updates) if (el && previous !== undefined) el.content = previous;
    };
  }, []);
}

export default function SpoilboardGenerator() {
  useMeta();
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG);
  const [stage, setStage] = useState(0);
  const [banner, setBanner] = useState<Banner>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [panel, setPanel] = useState<'settings' | 'preview'>('settings');
  const [automaticSpacingRestore, setAutomaticSpacingRestore] = useState<Config | null>(null);
  const [unappliedInputs, setUnappliedInputs] = useState<Set<string>>(() => new Set());
  const reportInvalid = useCallback((id: string, invalid: boolean) => {
    setUnappliedInputs(previous => {
      if (previous.has(id) === invalid) return previous;
      const next = new Set(previous);
      if (invalid) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  const loaded = useRef(false);
  const [ready, setReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        try {
          const p = parseProject(raw);
          setConfig(p.config); setStage(p.stage);
          setBanner({ tone: 'info', text: `Recovered your autosaved draft at stage ${p.stage + 1}: ${STAGES[p.stage]}.` });
        } catch { setBanner({ tone: 'warn', text: 'An autosaved draft could not be read and was ignored. Starting from defaults.' }); }
      }
    } catch { setStorageError('Browser storage is blocked, so drafts are not autosaved. Allow site storage or use Save project to keep your work.'); }
    setReady(true);
  }, []);

  const schemaOk = useMemo(() => configSchema.safeParse(config).success, [config]);
  useEffect(() => {
    // The initial render must never save defaults over a recovered draft.
    // A state flag (not a ref written by the preceding effect) also protects
    // development StrictMode's repeated mount effects.
    if (!ready || !schemaOk) return;
    try { localStorage.setItem(DRAFT_KEY, serializeProject(config, stage)); setStorageError(null); }
    catch (e) {
      const quota = e instanceof DOMException && /quota/i.test(e.name);
      setStorageError(quota ? 'Browser storage is full, so this draft was not autosaved. Free space for this site or use Save project.' : 'Autosave failed — browser storage is unavailable. Use Save project to keep your work.');
    }
  }, [config, stage, schemaOk, ready]);

  const update = useCallback((fn: (d: Config) => void) => {
    setAutomaticSpacingRestore(null);
    setConfig(c => { const d = structuredClone(c); fn(d); return d; });
  }, []);
  const geometry = useMemo(() => generateGeometry(config), [config]);
  const autoSpacingAvailable = useMemo(() => hasInsertDogOverlap(geometry.holes), [geometry.holes]);
  const applyAutomaticSpacing = useCallback(() => {
    const result = autoSpaceInsertDogHoles(config);
    if (!result.ok) {
      setBanner({ tone: 'warn', text: result.message });
      return;
    }
    setAutomaticSpacingRestore(config);
    setConfig(result.config);
    setBanner({
      tone: 'info',
      text: `Automatic Spacing applied: centred layouts use ${Number(toDisplay(result.spacingX, config.unit).toFixed(3))} ${config.unit} X spacing and ${Number(toDisplay(result.spacingY, config.unit).toFixed(3))} ${config.unit} Y spacing, with ${Number(toDisplay(config.safety.minimumEdgeWeb, config.unit).toFixed(3))} ${config.unit} of material beyond the widest hole/recess at the edges. Counts and diameters were kept.`,
    });
  }, [config]);
  const autoSpacingControls = autoSpacingAvailable ? {
    minimumEdgeWeb: config.safety.minimumEdgeWeb,
    unit: config.unit,
    onEdgeWebChange: (value: number) => update(c => { c.safety.minimumEdgeWeb = value; }),
    onApply: applyAutomaticSpacing,
  } : undefined;
  const restoreAutomaticSpacing = () => {
    if (!automaticSpacingRestore) return;
    setConfig(automaticSpacingRestore);
    setAutomaticSpacingRestore(null);
    setBanner({ tone: 'info', text: 'The previous hole layout has been restored.' });
  };
  const currentPreview = { g: geometry, machined: config.tracks.enabled && config.tracks.construction === 'machined', vertical: config.tracks.direction === 'vertical' };
  const lastValid = useRef<{ g: Geometry; machined: boolean; vertical: boolean }>(currentPreview);
  if (geometry.structurallyValid) lastValid.current = currentPreview;
  const shown = geometry.structurallyValid ? currentPreview : lastValid.current;

  const exclude = useCallback((ids: string[]) => {
    const combined = [...new Set([...config.exclusions, ...ids])];
    if (combined.length > 1200) {
      setBanner({ tone: 'warn', text: 'Exclusion history is full. In Review, remove stale exclusions before excluding more holes. Your current exclusions were kept.' });
      setStage(5);
      return;
    }
    update(d => { d.exclusions = combined; });
  }, [update, config.exclusions]);
  const go = (s: number) => {
    if (unappliedInputs.size) setBanner({ tone: 'warn', text: 'Blank or non-numeric text was not applied. The last numeric values were kept; revisit that stage to change them.' });
    setStage(Math.max(0, Math.min(5, s))); setPanel('settings');
  };

  const save = () => {
    try { download('spoilboard.only-cncs.json', serializeProject(config, stage), 'application/json'); setBanner({ tone: 'info', text: 'Project saved as spoilboard.only-cncs.json.' }); }
    catch { setBanner({ tone: 'error', text: 'Cannot save while some values are outside their limits. Fix the fields marked in red, then save.' }); }
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error('Choose a spoilboard project under 1 MB. Your current project was not changed.');
      const p = parseProject(await file.text());
      setAutomaticSpacingRestore(null);
      setConfig(p.config); setStage(p.stage);
      const g = generateGeometry(p.config);
      setBanner(g.issues.length ? { tone: 'warn', text: `Opened ${file.name}. It has ${g.issues.length} geometry issue(s) to resolve before export.` } : { tone: 'info', text: `Opened ${file.name}.` });
    } catch (e) { setBanner({ tone: 'error', text: e instanceof Error ? e.message : 'Could not open file. Your current project was not changed.' }); }
    if (fileRef.current) fileRef.current.value = '';
  };

  const stageIssues = geometry.issues.filter(i => i.stage === stage);
  const counts = STAGES.map((_, i) => geometry.issues.filter(x => x.stage === i).length);
  const props = { c: config, update, g: geometry };

  return (
    <DraftValidityContext.Provider value={reportInvalid}>
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      <header className="flex min-h-14 shrink-0 items-center gap-4 border-b border-border bg-[#101317] px-3 sm:px-4">
        <span className="hidden text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground sm:block">Only CNCs toolbox</span>
        <ToolSwitcher current="spoilboard" />
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" aria-label="Open project" data-testid="button-open-project" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#262c35] px-2.5 py-1.5 text-[11.5px] text-[#c4ced7] hover:border-[#3a434f]"><FolderOpen className="h-3.5 w-3.5" /><span className="hidden sm:inline">Open</span></button>
          <button type="button" aria-label="Save project file as JSON" disabled={unappliedInputs.size > 0} title={unappliedInputs.size ? 'Finish or correct blank/non-numeric inputs before saving.' : 'Download an editable .json project file. Use Review & export for SVG geometry.'} data-testid="button-save-project" onClick={save} className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#00b9b3]/50 px-2.5 py-1.5 text-[11.5px] text-[#5fe0db] hover:bg-[#00b9b3]/10 disabled:opacity-40"><Save className="h-3.5 w-3.5" /><span className="hidden sm:inline">Save project file</span></button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" data-testid="input-open-project" aria-label="Open spoilboard project file" onChange={e => void open(e.target.files?.[0])} />
        </div>
      </header>

      <nav aria-label="Workspace panels" className="flex shrink-0 gap-2 border-b border-border p-2 lg:hidden">
        {(['settings', 'preview'] as const).map(p => (
          <button key={p} type="button" data-testid={`button-panel-${p}`} aria-pressed={panel === p} onClick={() => setPanel(p)}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${panel === p ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground'}`}>{p === 'settings' ? 'Settings' : 'Preview'}</button>
        ))}
      </nav>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <aside className={`${panel === 'settings' ? 'flex' : 'hidden'} min-h-0 w-full flex-1 flex-col border-r border-border/60 bg-sidebar lg:flex lg:w-[380px] lg:flex-none`}>
          <div className="border-b border-border/60 px-4 py-4">
            <img src={onlyCncsLogo} alt="Only CNCs" className="mb-2 h-[52px] w-auto" />
            <h1 className="text-base font-bold leading-tight">Only CNCs Spoilboard Generator</h1>
            <p className="mt-1 text-xs text-muted-foreground">Tracks, inserts, dogs and grid as registered SVG layers</p>
          </div>
          <ol className="grid grid-cols-6 border-b border-border/60" aria-label="Stages">
            {STAGES.map((s, i) => (
              <li key={s}>
                <button type="button" data-testid={`button-stage-${i}`} aria-current={stage === i ? 'step' : undefined} title={s} onClick={() => go(i)}
                  className={`relative flex w-full flex-col items-center gap-0.5 py-2 text-[10px] transition-colors ${stage === i ? 'text-[#5fe0db]' : 'text-[#5f6c78] hover:text-[#c4ced7]'}`}>
                  <span className={`font-mono text-[12px] ${counts[i] ? 'text-[#e5534b]' : ''}`}>{String(i + 1).padStart(2, '0')}</span>
                  <span aria-hidden="true" className="text-[9px]">{['Board', 'Tracks', 'Inserts', 'Dogs', 'Grid', 'Review'][i]}</span>
                  <span className="sr-only">{s}{counts[i] ? `, ${counts[i]} issues` : ''}</span>
                  {stage === i && <span className="absolute bottom-0 left-1 right-1 h-[2px] bg-[#00b9b3]" />}
                </button>
              </li>
            ))}
          </ol>
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="mb-3 flex items-baseline justify-between">
              <div className="flex items-center gap-2">
                <h2 data-testid="text-stage-title" className="text-[13px] font-semibold">{STAGES[stage]}</h2>
                {stage >= 1 && stage <= 4 && <span className="rounded-sm border border-[#262c35] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#8a96a3]">Optional</span>}
              </div>
              <span className="font-mono text-[10px] text-[#5f6c78]">{stage + 1} / 6</span>
            </div>
            {stage >= 1 && stage <= 4 && <p className="mb-3 text-[10.5px] text-[#5f6c78]">Skip this step if you do not need it. Skipping keeps the current settings unchanged.</p>}
            <div className="mb-3 space-y-2">
              {banner && <div data-testid="status-banner" role="status"><Note tone={banner.tone}><span className="flex flex-wrap items-start justify-between gap-2"><span>{banner.text}</span><span className="flex shrink-0 gap-2">{automaticSpacingRestore && <button type="button" data-testid="button-restore-automatic-spacing" onClick={restoreAutomaticSpacing} className="underline">Restore previous spacing</button>}<button type="button" data-testid="button-dismiss-banner" onClick={() => setBanner(null)} className="underline">Dismiss</button></span></span></Note></div>}
              {storageError && <div data-testid="status-storage"><Note tone="warn">{storageError}</Note></div>}
              {!schemaOk && <div data-testid="status-unsaved"><Note tone="warn"><span className="inline-flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Some values are outside their limits. These edits are not autosaved or savable until fixed; the last valid draft is kept.</span></Note></div>}
              {unappliedInputs.size > 0 && <Note tone="warn">Finish or correct blank/non-numeric inputs. The preview and saved draft still use the last numeric values.</Note>}
            </div>
            {stage === 0 && <BoardStage {...props} />}
            {stage === 1 && <TracksStage {...props} />}
            {stage === 2 && <InsertsStage {...props} />}
            {stage === 3 && <DogsStage {...props} />}
            {stage === 4 && <GridStage {...props} />}
            {stage === 5 && <ReviewStage c={config} g={geometry} update={update} onEdit={go} onExclude={exclude} autoSpacing={autoSpacingControls} />}
            {stage < 5 && stageIssues.length > 0 && <div className="mt-4"><IssueList issues={stageIssues} onEdit={go} onExclude={exclude} autoSpacing={autoSpacingControls} showStageLink={false} testId="stage-issues" /></div>}
          </div>
          <div className="flex items-center gap-2 border-t border-border/60 bg-[#0e1115] px-4 py-2.5">
            <button type="button" data-testid="button-back" disabled={stage === 0} onClick={() => go(stage - 1)} className="inline-flex items-center gap-1 rounded-[3px] border border-[#262c35] px-3 py-1.5 text-[12px] text-[#c4ced7] disabled:opacity-30"><ChevronLeft className="h-3.5 w-3.5" />Back</button>
            {stage >= 1 && stage <= 4 && <button type="button" data-testid="button-skip-stage" title="Move to the next step without changing these settings." onClick={() => go(stage + 1)} className="rounded-[3px] px-2 py-1.5 text-[11px] text-[#8a96a3] hover:text-[#c4ced7]">Skip step</button>}
            <span data-testid="status-issue-total" className={`flex-1 text-center font-mono text-[10.5px] ${geometry.issues.length ? 'text-[#e5534b]' : 'text-[#5fe0db]'}`}>
              {geometry.issues.length ? `${geometry.issues.length} issue${geometry.issues.length === 1 ? '' : 's'}` : unappliedInputs.size ? 'Unapplied input' : <span className="inline-flex items-center gap-1"><Check className="h-3 w-3" />valid</span>}
            </span>
            <button type="button" data-testid="button-next" disabled={stage === 5} onClick={() => go(stage + 1)} className="inline-flex items-center gap-1 rounded-[3px] bg-[#00b9b3] px-3 py-1.5 text-[12px] font-semibold text-[#06201f] disabled:opacity-30">{stage === 4 ? 'Review' : 'Next'}<ChevronRight className="h-3.5 w-3.5" /></button>
          </div>
        </aside>
        <main className={`${panel === 'preview' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col lg:flex`}>
          <SpoilboardPreview {...shown} stale={!geometry.structurallyValid} />
        </main>
      </div>
    </div>
    </DraftValidityContext.Provider>
  );
}
