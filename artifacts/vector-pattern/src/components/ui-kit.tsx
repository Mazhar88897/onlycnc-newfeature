import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { ChevronDown, ChevronRight, ChevronUp, Info } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import onlyCncsLogo from '@/assets/only-cncs-logo.webp';

export function Section({ title, children, aside, testId, collapsible = false }: { title: string; children: ReactNode; aside?: ReactNode; testId?: string; collapsible?: boolean }) {
  const [open, setOpen] = useState(true);
  const contentId = testId ? `${testId}-content` : undefined;
  return (
    <section data-testid={testId} className="panel-in shrink-0 overflow-hidden rounded-lg border border-border/60 bg-[#0d1216]">
      <header className={cn('flex items-center justify-between gap-2 bg-muted/20 px-3 min-h-9', (!collapsible || open) && 'border-b border-border/60')}>
        {collapsible ? (
          <button
            type="button"
            data-testid={`button-toggle-${testId}`}
            aria-expanded={open}
            aria-controls={contentId}
            onClick={() => setOpen((value) => !value)}
            className="flex min-w-0 flex-1 items-center gap-1.5 py-2 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00b9b3]"
          >
            <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
            <span className="truncate text-xs font-semibold uppercase tracking-wider text-foreground/85">{title}</span>
          </button>
        ) : <h2 className="py-2 text-xs font-semibold uppercase tracking-wider text-foreground/85">{title}</h2>}
        {aside}
      </header>
      {(!collapsible || open) && <div id={contentId} className="p-3 space-y-3">{children}</div>}
    </section>
  );
}

const fmtN = (v: number, d: number) => (Number.isFinite(v) ? String(+v.toFixed(d)) : '');

/** Numeric input committing once on Enter / blur so each edit is one history step. */
export function NumField({
  label, value, onCommit, suffix, step = 0.1, min, max, disabled, testId, digits = 3, integer,
}: {
  label: string; value: number; onCommit: (v: number) => void; suffix?: string; step?: number;
  min?: number; max?: number; disabled?: boolean; testId: string; digits?: number; integer?: boolean;
}) {
  const [text, setText] = useState(fmtN(value, digits));
  const [bad, setBad] = useState(false);
  const focused = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmtN(value, digits));
  }, [value, digits]);
  const commit = () => {
    if (!dirty.current) return;
    dirty.current = false;
    const n = parseFloat(text);
    if (!Number.isFinite(n)) { setText(fmtN(value, digits)); setBad(false); return; }
    let v = integer ? Math.round(n) : n;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    setBad(false);
    setText(fmtN(v, digits));
    if (Math.abs(v - value) > 1e-9) onCommit(v);
  };
  const nudge = (direction: -1 | 1) => {
    const base = Number.isFinite(parseFloat(text)) ? parseFloat(text) : value;
    let next = base + direction * step;
    if (integer) next = Math.round(next);
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    next = Number(next.toFixed(Math.max(digits, 4)));
    dirty.current = false;
    setBad(false);
    setText(fmtN(next, digits));
    if (Math.abs(next - value) > 1e-9) onCommit(next);
  };
  const canDown = !disabled && (min === undefined || value - step >= min - 1e-10);
  const canUp = !disabled && (max === undefined || value + step <= max + 1e-10);
  return (
    <div className={cn('block min-w-0', disabled && 'opacity-40')}>
      <span className="block text-xs font-medium text-[#9aa6b2] mb-1 truncate">{label}</span>
      <div className={cn('flex h-9 items-center overflow-hidden rounded-md border bg-muted/50 transition-colors', bad ? 'border-[#f0b04a]' : 'border-[#262c35] focus-within:border-[#00b9b3] focus-within:ring-1 focus-within:ring-[#00b9b3]/40')}>
        <input
          data-testid={testId}
          type="number"
          inputMode="decimal"
          disabled={disabled}
          step={step}
          min={min}
          max={max}
          value={focused.current ? text : fmtN(value, digits)}
          onFocus={(e) => { focused.current = true; dirty.current = false; e.currentTarget.select(); }}
          onBlur={() => { focused.current = false; commit(); }}
          onChange={(e) => {
            dirty.current = true;
            setText(e.target.value);
            const n = parseFloat(e.target.value);
            setBad(!Number.isFinite(n) || (min !== undefined && n < min) || (max !== undefined && n > max));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') { dirty.current = false; setText(fmtN(value, digits)); setBad(false); focused.current = false; e.currentTarget.blur(); }
          }}
          className="w-full min-w-0 bg-transparent px-2.5 font-mono text-[13px] text-[#e3e9ee] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        {suffix && <span className="pr-2 font-mono text-[11px] text-[#7d8b9a]">{suffix}</span>}
        <span className="flex h-full shrink-0 flex-col border-l border-[#262c35]">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Increase ${label}`}
            title={`Increase ${label}`}
            data-testid={`button-step-up-${testId}`}
            disabled={!canUp}
            onClick={() => nudge(1)}
            className="grid h-1/2 w-6 flex-1 place-items-center text-[#8a96a3] transition-colors hover:bg-[#00b9b3]/15 hover:text-[#5fe0db] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Decrease ${label}`}
            title={`Decrease ${label}`}
            data-testid={`button-step-down-${testId}`}
            disabled={!canDown}
            onClick={() => nudge(-1)}
            className="grid h-1/2 w-6 flex-1 place-items-center border-t border-[#262c35]/70 text-[#8a96a3] transition-colors hover:bg-[#00b9b3]/15 hover:text-[#5fe0db] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        </span>
      </div>
    </div>
  );
}

/** Slider previewing live; commits a single history entry on release. */
export function SliderField({
  label, value, min, max, step, onPreview, onCommit, display, disabled, testId,
}: {
  label: string; value: number; min: number; max: number; step: number; onPreview: (v: number) => void; onCommit: () => void;
  display: string; disabled?: boolean; testId: string;
}) {
  const p = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className={cn(disabled && 'opacity-40')}>
      <div className="flex items-baseline justify-between mb-0.5">
        <span className="text-[11px] text-[#7d8b9a]">{label}</span>
        <span className="font-mono text-[11.5px] text-[#d6dee5]" data-testid={`value-${testId}`}>{display}</span>
      </div>
      <input
        data-testid={`slider-${testId}`}
        type="range"
        aria-label={label}
        className="rng"
        style={{ ['--p' as string]: `${p}%` }}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onPreview(parseFloat(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
    </div>
  );
}

export function Toggle({ checked, onChange, label, testId, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      data-testid={testId}
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-left disabled:opacity-40"
    >
      <span className="text-xs font-medium text-[#c4ced7]">{label}</span>
      <span className={cn('relative h-4 w-7 shrink-0 rounded-full border transition-colors', checked ? 'bg-[#00b9b3] border-[#00b9b3]' : 'bg-[#0b1014] border-[#323a45]')}>
        <span className={cn('absolute top-[2px] h-2.5 w-2.5 rounded-full bg-[#e8eef3] transition-transform duration-150', checked ? 'translate-x-[13px]' : 'translate-x-[2px]')} />
      </span>
    </button>
  );
}

export function Segmented<const T extends string>({ value, options, onChange, testId, size = 'md' }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId: string; size?: 'sm' | 'md';
}) {
  return (
    <div className="flex rounded-md border border-[#262c35] bg-muted/30 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-testid={`${testId}-${o.value}`}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-sm font-medium transition-colors whitespace-nowrap',
            size === 'sm' ? 'px-2 h-6 text-[11px]' : 'px-2 h-7 text-xs',
            value === o.value ? 'bg-[#00b9b3] text-[#04201f] shadow-sm' : 'text-[#8b98a5] hover:text-[#e3e9ee] hover:bg-white/[0.03]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Btn({ children, onClick, disabled, testId, tone = 'ghost', className, title }: {
  children: ReactNode; onClick: () => void; disabled?: boolean; testId: string; tone?: 'ghost' | 'teal' | 'solid' | 'danger'; className?: string; title?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'min-h-8 px-2.5 flex items-center justify-center gap-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed',
        tone === 'ghost' && 'border-[#262c35] text-[#c4ced7] hover:border-[#00b9b3]/50 hover:text-[#e3e9ee]',
        tone === 'teal' && 'border-[#00b9b3]/60 bg-[#00b9b3]/10 text-[#00d2ca] hover:bg-[#00b9b3]/20 font-semibold',
        tone === 'solid' && 'border-[#00b9b3] bg-[#00b9b3] text-[#04201f] hover:bg-[#13cbc4] font-semibold',
        tone === 'danger' && 'border-[#262c35] text-[#ef6a5e] hover:border-[#ef6a5e]/60',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Wordmark() {
  return (
    <a
      href="/"
      aria-label="Only CNCs toolbox home"
      data-testid="link-brand-home"
      className="flex shrink-0 items-center rounded-[2px] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00b9b3]"
    >
      <img
        src={onlyCncsLogo}
        alt="Only CNCs — Making CNC Easy"
        data-testid="text-wordmark"
        className="h-9 sm:h-10 w-auto shrink-0 select-none object-contain"
      />
    </a>
  );
}

export function Hint({ children, tone = 'muted', label = 'More information' }: { children: ReactNode; tone?: 'muted' | 'warn' | 'err'; label?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn('inline-flex min-h-6 items-center gap-1.5 text-left text-[10.5px] underline underline-offset-2 hover:brightness-125 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00b9b3]', tone === 'muted' && 'text-[#7d8b9a]', tone === 'warn' && 'text-[#f0b04a]', tone === 'err' && 'text-[#ef6a5e]')}>
          <Info className="h-3 w-3 shrink-0" /> {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} onKeyDown={(event) => event.stopPropagation()} className="z-[70] w-72 max-w-[calc(100vw-24px)] border-[#323b46] bg-[#151b22] p-3 text-[11.5px] leading-relaxed text-[#c4ced7] shadow-xl rounded-[3px]">
        <p className="mb-1.5 text-[11px] font-semibold text-[#00d2ca]">{label}</p>
        {children}
      </PopoverContent>
    </Popover>
  );
}
