import { useEffect, useRef, useState } from "react";
import { InputField } from "@/components/grid-generator/InputField";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { spindleSpeedWarning } from "@/lib/grid-generator/spindleSpeed";

interface SpindleSpeedFieldProps {
  value: number;
  onChange: (value: number) => void;
}

export function SpindleSpeedField({ value, onChange }: SpindleSpeedFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmedValue = useRef<number | null>(null);
  const pendingTarget = useRef<HTMLElement | null>(null);
  const pendingClick = useRef(false);
  const warningActive = useRef(false);
  const proceed = useRef(false);
  const [warning, setWarning] = useState<{ rpm: number; message: string } | null>(null);

  useEffect(() => {
    if (confirmedValue.current !== value) confirmedValue.current = null;
  }, [value]);

  function showWarning(rpm: number, target: HTMLElement | null, click = false): boolean {
    const message = spindleSpeedWarning(rpm);
    if (!message || confirmedValue.current === rpm || warningActive.current) return false;
    // A field's help button can be the next Tab stop. Resume in its input,
    // rather than focusing the icon and opening an unsolicited tooltip.
    const fieldInputId = target?.dataset.fieldInput;
    const destination = fieldInputId ? document.getElementById(fieldInputId) ?? target : target;
    pendingTarget.current = destination;
    pendingClick.current = click && destination === target;
    proceed.current = false;
    warningActive.current = true;
    setWarning({ rpm, message });
    return true;
  }

  useEffect(() => {
    // Intercept the selection before its click can activate another control.
    // Keyboard navigation is handled by the input's blur/relatedTarget instead.
    const handlePointerDown = (event: PointerEvent) => {
      const input = inputRef.current;
      if (!input || document.activeElement !== input || warningActive.current) return;
      if (!(event.target instanceof Element) || event.target === input) return;
      const rpm = input.value.trim() === "" ? Number.NaN : Number(input.value);
      const label = event.target.closest("label");
      const target = label instanceof HTMLLabelElement && label.control
        ? label.control
        : event.target.closest<HTMLElement>(
          "input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])"
        );
      if (target === input) return;
      if (showWarning(rpm, target, target?.matches("button, a[href], input[type='checkbox'], input[type='radio']") ?? false)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, []);

  return (
    <>
      <InputField
        label="Spindle Speed"
        helpText="The commanded spindle rotation speed in revolutions per minute. Speeds below 5,000 or above 26,000 RPM require confirmation."
        value={value}
        onChange={(rpm) => {
          if (rpm !== confirmedValue.current) confirmedValue.current = null;
          onChange(rpm);
        }}
        inputRef={inputRef}
        onBlur={(rpm, event) => {
          showWarning(rpm, event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null);
        }}
        min={1}
        unit="RPM"
        step={500}
        testId="input-spindle"
      />
      <AlertDialog open={warning !== null} onOpenChange={(open) => { if (!open) setWarning(null); }}>
        <AlertDialogContent
          className="w-[calc(100vw-2rem)] rounded-lg"
          data-testid="dialog-spindle-warning"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = proceed.current ? pendingTarget.current : inputRef.current;
            const resumeClick = proceed.current && pendingClick.current;
            warningActive.current = false;
            pendingTarget.current = null;
            pendingClick.current = false;
            const destination = target?.isConnected ? target : inputRef.current;
            destination?.focus();
            if (!proceed.current) inputRef.current?.select();
            if (resumeClick && destination === target) target?.click();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Check spindle speed</AlertDialogTitle>
            <AlertDialogDescription>{warning?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              data-testid="button-spindle-change"
              onClick={() => { proceed.current = false; }}
            >
              Change
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-spindle-proceed"
              onClick={() => {
                proceed.current = true;
                if (warning) confirmedValue.current = warning.rpm;
              }}
            >
              Proceed
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
