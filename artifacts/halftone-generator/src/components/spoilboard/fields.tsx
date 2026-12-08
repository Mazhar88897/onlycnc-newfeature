import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import { toDisplay, fromDisplay, type Config } from '@/lib/spoilboard/project';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const fmt = (n: number) => (Number.isFinite(n) ? String(Number(n.toFixed(4))) : '');
export const DraftValidityContext = createContext<((id: string, invalid: boolean) => void) | null>(null);

interface NumProps {
  label: string;
  value: number;
  onChange: (n: number) => void;
  unit?: Config['unit'];
  kind?: 'length' | 'count';
  min?: number; max?: number;
  positive?: boolean;
  hint?: string;
  testId: string;
  disabled?: boolean;
}

/** Number input that keeps a local text draft: blank or non-numeric text never reaches the model. */
export function NumField({ label, value, onChange, unit = 'mm', kind = 'length', min, max, positive, hint, testId, disabled }: NumProps) {
  const id = useId();
  const reportInvalid = useContext(DraftValidityContext);
  const shown = kind === 'length' ? toDisplay(value, unit) : value;
  const [text, setText] = useState(fmt(shown));
  const [error, setError] = useState<string | null>(null);
  const unapplied = text.trim() === '' || !Number.isFinite(Number(text));
  useEffect(() => {
    reportInvalid?.(id, unapplied);
    return () => reportInvalid?.(id, false);
  }, [id, unapplied, reportInvalid]);
  useEffect(() => {
    if (Number(text) !== Number(fmt(shown)) || text.trim() === '') { setText(fmt(shown)); setError(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  const suffix = kind === 'length' ? unit : '';
  const minD = min === undefined ? undefined : kind === 'length' ? toDisplay(min, unit) : min;
  const maxD = max === undefined ? undefined : kind === 'length' ? toDisplay(max, unit) : max;
  const limits = `${positive ? `> ${fmt(minD ?? 0)}` : minD !== undefined ? `≥ ${fmt(minD)}` : ''}${maxD !== undefined ? `, ≤ ${fmt(maxD)}` : ''}${kind === 'count' ? ', whole number' : ''}`;
  const step = kind === 'count' ? 1 : unit === 'in' ? 0.01 : 1;
  const lowerBound = positive ? Math.max(step, minD ?? 0) : minD;
  const commit = (t: string) => {
    setText(t);
    if (t.trim() === '') { setError('Blank — the last valid value is still used.'); return; }
    const n = Number(t);
    if (!Number.isFinite(n)) { setError('Enter a finite number.'); return; }
    let msg: string | null = null;
    if (kind === 'count' && !Number.isInteger(n)) msg = 'Must be a whole number.';
    else if (positive && n <= (minD ?? 0)) msg = `Must be greater than ${fmt(minD ?? 0)}.`;
    else if (minD !== undefined && n < minD) msg = `Minimum is ${fmt(minD)}.`;
    else if (maxD !== undefined && n > maxD) msg = `Maximum is ${fmt(maxD)}.`;
    setError(msg);
    onChange(kind === 'length' ? fromDisplay(n, unit) : n);
  };
  const nudge = (direction: -1 | 1) => {
    const draft = text.trim() === '' ? shown : Number(text);
    const current = Number.isFinite(draft) ? draft : shown;
    let next = current + direction * step;
    if (direction < 0 && maxD !== undefined && next > maxD) next = maxD;
    if (lowerBound !== undefined) next = Math.max(next, lowerBound);
    if (maxD !== undefined) next = Math.min(next, maxD);
    next = kind === 'count' ? Math.round(next) : Number(next.toFixed(unit === 'in' ? 5 : 4));
    const draftText = fmt(next);
    setError(null);
    commit(draftText);
  };
  const canDown = !disabled && Number.isFinite(Number(text)) && (lowerBound === undefined || Number(text) - step >= lowerBound - 1e-10);
  const canUp = !disabled && (maxD === undefined || Number(text) < maxD - 1e-10);
  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="mb-1 flex items-center justify-between gap-1">
        <label htmlFor={id} className="block text-xs font-medium text-[#9aa6b2]">{label}</label>
        {limits && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`${label} limits`}
                title={`Valid range: ${limits}`}
                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#6d7a87] hover:text-[#c4ced7]"
              >
                <Info className="h-3 w-3" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={6} className="z-[70] w-56 rounded-lg border-[#323b46] bg-[#151b22] p-2.5 text-[11.5px] leading-relaxed text-[#c4ced7] shadow-xl">
              <p className="font-medium text-[#e8eef3]">{label}</p>
              <p className="mt-0.5 text-[#9aa6b2]">Allowed range: {limits}</p>
            </PopoverContent>
          </Popover>
        )}
      </div>
      <div className={`mt-auto flex h-9 items-center overflow-hidden rounded-md border bg-muted/50 transition-colors ${error ? 'border-[#e5534b]' : 'border-[#262c35] focus-within:border-[#00b9b3] focus-within:ring-1 focus-within:ring-[#00b9b3]/40'}`}>
        <input
          id={id} data-testid={testId} type="number" step={step}
          min={positive ? Math.max(step, minD ?? step) : minD}
          max={maxD} disabled={disabled}
          value={text} onChange={e => commit(e.target.value)}
          aria-invalid={!!error} aria-describedby={error || hint ? `${id}-h` : undefined}
          className="spoilboard-number-input w-full min-w-0 bg-transparent px-2.5 py-1.5 font-mono text-[13px] text-[#e8eef3] outline-none disabled:opacity-40"
        />
        {suffix && <span className="pr-2 font-mono text-[11px] text-[#7d8b9a]">{suffix}</span>}
        <span className="flex h-full shrink-0 flex-col border-l border-[#262c35]">
          <button type="button" tabIndex={-1} aria-label={`Increase ${label}`} title={`Increase ${label}`} data-testid={`button-step-up-${testId}`}
            disabled={!canUp} onClick={() => nudge(1)} className="grid h-1/2 w-6 flex-1 place-items-center text-[#8a96a3] transition-colors hover:bg-[#00b9b3]/15 hover:text-[#5fe0db] disabled:cursor-not-allowed disabled:opacity-30">
            <ChevronUp className="h-3 w-3" />
          </button>
          <button type="button" tabIndex={-1} aria-label={`Decrease ${label}`} title={`Decrease ${label}`} data-testid={`button-step-down-${testId}`}
            disabled={!canDown} onClick={() => nudge(-1)} className="grid h-1/2 w-6 flex-1 place-items-center border-t border-[#262c35]/70 text-[#8a96a3] transition-colors hover:bg-[#00b9b3]/15 hover:text-[#5fe0db] disabled:cursor-not-allowed disabled:opacity-30">
            <ChevronDown className="h-3 w-3" />
          </button>
        </span>
      </div>
      {(error || hint) && (
        <p id={`${id}-h`} className={`mt-1 text-[10.5px] leading-snug ${error ? 'text-[#e5534b]' : 'text-[#8a96a3]'}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function Seg<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="min-w-0">
      <div className="mb-1 text-xs font-medium text-[#9aa6b2]">{label}</div>
      <div className="flex flex-wrap gap-1 rounded-md bg-muted/30 p-0.5">
        {options.map(o => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} data-testid={`${testId}-${o.value}`}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-sm px-2.5 py-1.5 text-xs font-medium transition-all ${value === o.value ? 'bg-[#00b9b3] text-[#04201f] shadow-sm' : 'text-[#9aa6b2] hover:text-[#e8eef3]'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, testId, description }: { label: string; checked: boolean; onChange: (v: boolean) => void; testId: string; description?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} data-testid={testId} onClick={() => onChange(!checked)}
      className="flex w-full items-start gap-2.5 text-left group">
      <span className={`mt-0.5 relative h-4 w-7 shrink-0 rounded-full border transition-colors ${checked ? 'bg-[#00b9b3] border-[#00b9b3]' : 'bg-[#0b0e12] border-[#323a45]'}`}>
        <span className={`absolute top-[2px] h-2.5 w-2.5 rounded-full bg-[#e8eef3] transition-transform ${checked ? 'translate-x-[13px]' : 'translate-x-[2px]'}`} />
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] text-[#e8eef3]">{label}</span>
        {description && <span className="block text-[10.5px] text-[#5f6c78] leading-snug">{description}</span>}
      </span>
    </button>
  );
}

export function Card({ selected, onClick, title, children, testId, disabled, note }: { selected: boolean; onClick: () => void; title: string; children: ReactNode; testId: string; disabled?: boolean; note?: string }) {
  return (
    <button type="button" aria-pressed={selected} data-testid={testId} disabled={disabled} onClick={onClick}
      className={`flex flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${selected ? 'border-[#00b9b3] bg-[#00b9b3]/[0.07]' : 'border-[#262c35] hover:border-[#3a434f]'}`}>
      <div className="aspect-[4/3] w-full rounded-md bg-[#0b0e12] p-1.5">{children}</div>
      <span className={`text-xs font-medium ${selected ? 'text-[#5fe0db]' : 'text-[#c4ced7]'}`}>{title}</span>
      {note && <span className="text-[10.5px] text-[#7d8b9a] leading-snug">{note}</span>}
    </button>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="shrink-0 mt-3 first:mt-0 overflow-hidden rounded-lg border border-border/60 bg-[#0d1216]">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-3 py-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/85">{title}</h3>
        {aside}
      </div>
      <div className="space-y-3 p-3">{children}</div>
    </section>
  );
}

export function InfoDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-6 items-center gap-1.5 text-left text-[11px] text-[#8a96a3] underline underline-offset-2 hover:text-[#5fe0db] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00b9b3]"
        >
          <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="z-[70] w-72 max-w-[calc(100vw-24px)] rounded-lg border-[#323b46] bg-[#151b22] p-3 text-[11.5px] leading-relaxed text-[#c4ced7] shadow-xl">
        <p className="mb-1 text-[11px] font-semibold text-[#5fe0db]">{label}</p>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'error' }) {
  const c = tone === 'error' ? 'border-[#e5534b]/40 bg-[#e5534b]/[0.06] text-[#f0a29d]' : tone === 'warn' ? 'border-[#e3a73b]/40 bg-[#e3a73b]/[0.06] text-[#ecc98a]' : 'border-[#262c35] bg-[#0f1318] text-[#9aa6b2]';
  return <div className={`rounded-[3px] border px-2.5 py-2 text-[11px] leading-relaxed ${c}`}>{children}</div>;
}
