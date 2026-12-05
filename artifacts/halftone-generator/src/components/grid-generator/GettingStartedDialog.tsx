import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleHelp, Grid2X2, Layers3, Move3D, Route, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface GettingStartedDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const steps = [
  {
    title: "Grid & units",
    icon: Grid2X2,
    paragraphs: [
      "Set the number of columns (X) and rows (Y), then choose each shape’s size and the spacing between shapes.",
      "The first cut is offset 10 mm from the X and Y origin. Display units affect inputs and the preview; exported G-code remains in millimetres.",
    ],
  },
  {
    title: "Build the test",
    icon: Layers3,
    paragraphs: [
      "X columns vary the feed rate from its minimum to maximum. Y rows vary depth per pass from its minimum to maximum.",
      "Passes multiply the depth per pass. So if the depth per pass is 0.5 mm and you have 2 passes, total depth will be 1.0 mm.",
    ],
  },
  {
    title: "Tool & clearance",
    icon: Move3D,
    paragraphs: [
      "Bit diameter affects toolpath offsets. Stepover sets overlap as a percentage of the bit diameter. Spindle RPM is the commanded value.",
      "Z Safety is the rapid clearance height. Set it to clear your clamps and stock throughout the toolpath.",
    ],
  },
  {
    title: "Choose a strategy and simulate",
    icon: Route,
    paragraphs: [
      "Raster uses parallel lines. Offset uses nested loops and can start from centre and work out, or the edge and work in. Ramp entry descends at 10° and starts at a clearance of 40% of the depth per pass above the stock surface, or the previously cleared floor on later passes. For a 1 mm depth per pass, that clearance is 0.4 mm. Ramp length adjusts to suit the depth, with no fixed travel limit. Plunge entry goes straight down.",
      "Simulate, then compare the actual paths in the 2D or 3D preview. 3D preview can be controlled using your mouse.",
    ],
  },
  {
    title: "Review before cutting",
    icon: ShieldCheck,
    paragraphs: [
      "Once you are happy with the simulation, you can click the Download G-code button. This will generate you a .NC file to run on your CNC machine.",
      "Important: The start position (your Zero Point) for the job will always be the bottom-left-hand corner and top surface of your material.",
    ],
    reminder: "Take time to verify the setup and toolpath for your machine before cutting.",
  },
];

export function GettingStartedDialog({ open, onOpenChange }: GettingStartedDialogProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];
  const StepIcon = step.icon;

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(88dvh,620px)] w-[calc(100vw-1.25rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-lg border-card-border bg-card p-0"
        data-testid="dialog-getting-started"
        aria-describedby="getting-started-description"
      >
        <DialogHeader className="border-b border-border px-5 pb-4 pt-5 text-left sm:px-6">
          <div className="mb-3 flex items-center justify-between gap-3 pr-8">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
              <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
              Quick guide
            </span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {String(stepIndex + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
            </span>
          </div>
          <div className="mb-3 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Guide progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1}>
            <div className="h-full origin-left rounded-full bg-primary transition-transform duration-300" style={{ transform: `scaleX(${(stepIndex + 1) / steps.length})` }} />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-primary/20 bg-primary/10 text-primary">
              <StepIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold leading-tight">{step.title}</DialogTitle>
              <DialogDescription id="getting-started-description" className="mt-1 text-xs">
                Only CNCs Feed and Speed Grid Generator · Step {stepIndex + 1} of {steps.length}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-[190px] flex-1 overflow-y-auto px-5 py-5 sm:min-h-[210px] sm:px-6">
          <div className="space-y-4 text-sm leading-relaxed text-foreground/85">
            {step.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {step.reminder && (
              <p className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5 text-xs text-foreground/90">
                {step.reminder}
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col gap-3 border-t border-border bg-muted/20 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:space-x-0 sm:px-6">
          <button
            type="button"
            onClick={close}
            className="order-3 text-left text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:order-1"
            data-testid="button-skip-guide"
          >
            Skip guide
          </button>
          <div className="order-1 flex w-full gap-2 sm:order-2 sm:w-auto">
            <button
              type="button"
              onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
              disabled={stepIndex === 0}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
              data-testid="button-guide-back"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </button>
            {stepIndex < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIndex((current) => Math.min(steps.length - 1, current + 1))}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
                data-testid="button-guide-next"
              >
                Next
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={close}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
                data-testid="button-guide-done"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Done
              </button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
