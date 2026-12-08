import { useEffect, useMemo, useRef, useState } from "react";
import { Download, TriangleAlert } from "lucide-react";
import type { GcodeParams, GcodeProgram } from "@/lib/grid-generator/gcodeEngine";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface GcodeReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  program: GcodeProgram | null;
  params: GcodeParams;
  onDownload: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function num(n: number, d = 3): string {
  return Number.isFinite(n) ? String(parseFloat(n.toFixed(d))) : "-";
}

export function GcodeReviewDialog({ open, onOpenChange, program, params, onDownload }: GcodeReviewDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (open) setAcknowledged(false);
  }, [open, program]);

  const stats = useMemo(() => {
    if (!program) return null;
    const gcode = program.gcode;
    const lines = gcode.length === 0 ? 0 : gcode.replace(/\r?\n$/, "").split(/\r?\n/).length;
    const bytes = new TextEncoder().encode(gcode).length;
    const arcs = program.moves.filter((m) => m.kind === "G2" || m.kind === "G3").length;
    return { lines, bytes, motions: program.moves.length, arcs };
  }, [program]);

  const deepest = program ? program.moves.reduce((depth, move) => Math.max(depth, -move.to[2]), 0) : 0;
  const offsetLabel = params.entry === "ramp"
    ? "Ramp entry descends at 10° from horizontal. Starting clearance is 40% of each cell's depth per pass, above the stock surface on the first pass and the previously cleared floor on later passes (e.g. 1 mm depth per pass starts 0.4 mm above that surface). Ramp length adapts to the depth with no fixed travel cap. Circular entries use GRBL-compatible helical arcs."
    : "Plunge entry: straight Z feed at half the cell feed rate from the safe plane.";

  const metrics: Array<[string, string, string]> = stats
    ? [
        ["Lines", stats.lines.toLocaleString(), "lines"],
        ["Size (UTF-8)", formatBytes(stats.bytes), "bytes"],
        ["Motions", stats.motions.toLocaleString(), "motions"],
        ["Arcs G2/G3", stats.arcs.toLocaleString(), "arcs"],
        ["Tool dia.", `${num(params.bitDiameter)} mm`, "tool"],
        ["Spindle", `${params.spindleSpeed.toLocaleString()} RPM`, "spindle"],
        ["Grid", `${params.gridCols} x ${params.gridRows}`, "grid"],
        ["Deepest cut", `Z-${num(deepest, 4)} mm`, "deepest"],
      ]
    : [];

  const assumptions = [
    "The active work coordinate system (e.g. G54) must be set by the operator before running.",
    "Work origin X0 / Y0 is the front-left reference corner of the stock.",
    "Z0 is the top surface of the stock. All cut depths are negative from there.",
    "The first shape begins 10 mm from the origin in X and Y.",
    `Safe plane for rapids is Z${num(params.zSafety)} mm. Verify it clears all stock and clamps across the full travel.`,
    offsetLabel,
    "No automatic homing, physical tool change, or collision checking is performed. T1 selects a tool number; no M6 tool change is issued.",
    "Generated files are always G21 (millimetres) and G90 (absolute positioning).",
    "Feed values assume G94 (units per minute). Check the active feed mode, machine travel limits, and tool/material feed and RPM limits before running.",
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(92dvh,900px)] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-lg border-card-border bg-card p-0"
        data-testid="dialog-gcode-review"
        onOpenAutoFocus={event => {
          event.preventDefault();
          headingRef.current?.focus();
        }}
      >
        <DialogHeader className="border-b border-border px-5 pb-3 pt-5 text-left">
          <DialogTitle ref={headingRef} tabIndex={-1} className="pr-8 text-base outline-none">Review G-code before download</DialogTitle>
          <DialogDescription className="text-xs">
            Check the program summary and machine setup assumptions. Confirm the setup to enable download.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {!program || !stats ? (
            <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid="text-no-program">
              No program has been generated. Fix parameter errors and try again.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div className="flex min-w-0 flex-col gap-4">
                <p className="text-xs text-muted-foreground">
                  Layout including margins: {num(20 + params.gridCols * (params.shapeSize + params.spacing) - params.spacing)} × {num(20 + params.gridRows * (params.shapeSize + params.spacing) - params.spacing)} mm
                </p>
                <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-4 lg:grid-cols-2">
                  {metrics.map(([label, value, id]) => (
                    <div key={id} className="bg-muted/60 px-3 py-2">
                      <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</dt>
                      <dd className="font-mono text-sm tabular-nums text-foreground" data-testid={`text-review-${id}`}>{value}</dd>
                    </div>
                  ))}
                </dl>

                <section aria-labelledby="setup-heading" className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
                  <h3 id="setup-heading" className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Physical setup assumptions
                  </h3>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-foreground/85">
                    {assumptions.map((a, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <div className="flex min-w-0 flex-col">
                <label htmlFor="gcode-review-text" className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wider">Program (read-only)</span>
                  <span className="font-mono">{stats.lines.toLocaleString()} lines</span>
                </label>
                <textarea
                  id="gcode-review-text"
                  readOnly
                  spellCheck={false}
                  wrap="off"
                  value={program.gcode}
                  className="h-64 min-h-0 w-full resize-none rounded-md border border-border bg-background p-3 font-mono text-[11px] leading-[1.55] text-foreground/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-[26rem]"
                  data-testid="textarea-gcode-review"
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col gap-3 border-t border-border bg-muted/30 px-5 py-3 sm:items-center sm:justify-between sm:space-x-0">
          <label className="flex cursor-pointer items-start gap-2 text-xs leading-snug text-foreground/90">
            <input
              type="checkbox"
              checked={acknowledged}
              disabled={!program}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
              data-testid="checkbox-acknowledge-setup"
            />
            <span>I have reviewed the program and my machine setup matches these assumptions.</span>
          </label>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="h-9 rounded-md border border-border px-4 text-sm text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="button-cancel-review"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!acknowledged || !program}
              onClick={() => { if (acknowledged && program) onDownload(); }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
              data-testid="button-confirm-download"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download G-code (.nc)
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
