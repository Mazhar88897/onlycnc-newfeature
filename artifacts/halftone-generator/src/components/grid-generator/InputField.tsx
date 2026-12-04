import { useEffect, useRef, useState, type FocusEvent, type Ref } from "react";
import { CircleHelp } from "lucide-react";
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
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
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

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <FieldLabel label={label} helpText={helpText} htmlFor={testId} helpTestId={testId ? `help-${testId}` : undefined} />
        {unit && <span className="text-xs text-muted-foreground/60 normal-case">({unit})</span>}
      </div>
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
        className="w-full bg-muted/50 border border-border rounded-md px-3 py-1.5 text-sm font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
      />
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
