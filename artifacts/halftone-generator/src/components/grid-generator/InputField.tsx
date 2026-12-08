import { useEffect, useRef, useState, type FocusEvent, type Ref } from "react";
import { ChevronDown, ChevronUp, CircleHelp } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface InputFieldProps {
  label: string;
  helpText?: string;
  value: number | string;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  testId?: string;
  inputRef?: Ref<HTMLInputElement>;
  onBlur?: (value: number, event: FocusEvent<HTMLInputElement>) => void;
}

function HelpTooltip({ label, text, testId, inputId }: { label: string; text: string; testId?: string; inputId?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Help: ${label}`}
          data-field-input={inputId}
          data-testid={testId ?? `help-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
          className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-56 whitespace-normal leading-relaxed">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

function FieldLabel({ label, helpText, htmlFor, helpTestId }: { label: string; helpText?: string; htmlFor?: string; helpTestId?: string }) {
  return (
    <div className="flex min-h-4 items-center gap-1">
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {helpText && <HelpTooltip label={label} text={helpText} testId={helpTestId} inputId={htmlFor} />}
    </div>
  );
}

export function InputField({ label, helpText, value, onChange, min, max, step = 1, unit, testId, inputRef, onBlur }: InputFieldProps) {
  const [draft, setDraft] = useState(String(value));
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) {
      setDraft(typeof value === "number" && !Number.isFinite(value) ? "" : String(value));
    }
  }, [value]);

  const numericCurrent = (() => {
    const parsed = draft.trim() === "" ? Number(value) : Number(draft);
    return Number.isFinite(parsed) ? parsed : 0;
  })();

  const stepDecimals = (() => {
    const str = String(step);
    const dot = str.indexOf(".");
    return dot === -1 ? 0 : Math.min(6, str.length - dot - 1);
  })();

  const nudge = (direction: -1 | 1) => {
    let next = numericCurrent + direction * step;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    next = Number(next.toFixed(Math.max(stepDecimals, 4)));
    setDraft(String(next));
    onChange(next);
  };

  const canDown = min === undefined || numericCurrent - step >= min - 1e-10;
  const canUp = max === undefined || numericCurrent + step <= max + 1e-10;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <FieldLabel label={label} helpText={helpText} htmlFor={testId} helpTestId={testId ? `help-${testId}` : undefined} />
        {unit && <span className="text-[11px] text-muted-foreground/70">({unit})</span>}
      </div>
      <div className="flex h-9 items-center overflow-hidden rounded-md border border-border bg-muted/50 transition-colors focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/40">
        <input
          ref={inputRef}
          id={testId}
          type="number"
          value={draft}
          onFocus={() => { editing.current = true; }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            onChange(next.trim() === "" ? Number.NaN : Number(next));
          }}
          onBlur={(event) => {
            editing.current = false;
            const parsed = draft.trim() === "" ? Number.NaN : Number(draft);
            if (Number.isFinite(parsed)) setDraft(String(parsed));
            onChange(parsed);
            onBlur?.(parsed, event);
          }}
          min={min}
          max={max}
          step={step}
          data-testid={testId}
          className="w-full min-w-0 bg-transparent px-2.5 py-1.5 font-mono text-[13px] text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="flex h-full shrink-0 flex-col border-l border-border">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Increase ${label}`}
            title={`Increase ${label}`}
            data-testid={testId ? `button-step-up-${testId}` : undefined}
            disabled={!canUp}
            onClick={() => nudge(1)}
            className="grid h-1/2 w-6 flex-1 place-items-center text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Decrease ${label}`}
            title={`Decrease ${label}`}
            data-testid={testId ? `button-step-down-${testId}` : undefined}
            disabled={!canDown}
            onClick={() => nudge(-1)}
            className="grid h-1/2 w-6 flex-1 place-items-center border-t border-border/60 text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        </span>
      </div>
    </div>
  );
}

interface ToggleOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface ToggleGroupProps {
  label: string;
  helpText?: string;
  options: ToggleOption[];
  value: string;
  onChange: (val: string) => void;
  testId?: string;
}

export function ToggleGroup({ label, helpText, options, value, onChange, testId }: ToggleGroupProps) {
  return (
    <div className="flex flex-col gap-1">
      <FieldLabel label={label} helpText={helpText} helpTestId={testId ? `help-${testId}` : undefined} />
      <div className="flex gap-1 bg-muted/30 rounded-md p-0.5" data-testid={testId}>
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => !opt.disabled && onChange(opt.value)}
            disabled={opt.disabled}
            data-testid={`${testId}-${opt.value}`}
            title={opt.disabled ? "Not available for this shape" : undefined}
            className={`flex-1 text-xs py-1.5 rounded-sm transition-all font-medium ${
              value === opt.value
                ? "bg-primary text-primary-foreground shadow-sm"
                : opt.disabled
                ? "text-muted-foreground/30 cursor-not-allowed"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
