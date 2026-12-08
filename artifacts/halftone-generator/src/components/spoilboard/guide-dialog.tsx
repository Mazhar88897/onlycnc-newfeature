import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Download,
  Grid3X3,
  Layers,
  LayoutGrid,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

const steps: { title: string; icon: LucideIcon; paragraphs: string[]; reminder?: string }[] = [
  {
    title: 'Set board size & work origin',
    icon: Ruler,
    paragraphs: [
      'Start on Stage 01 (Board) by entering your spoilboard width (X) and height (Y) in millimetres or inches. Display units can be switched at any time without altering underlying geometry.',
      'Choose the work origin corner that matches your CAM setup, and optionally include a surfacing boundary that overhangs every edge by 25% of your surfacing bit diameter.',
    ],
  },
  {
    title: 'Configure optional stages',
    icon: Layers,
    paragraphs: [
      'Stages 02–05 (Tracks, Inserts, Dogs, and Grid) are all optional. Each stage shows an Included or Not included badge so you can see at a glance what will be exported.',
      'Use Keep settings & continue to move to the next stage without turning a feature off, or flip the toggle on a stage to exclude its geometry while keeping your typed values.',
    ],
  },
  {
    title: 'T-tracks, inserts & dog holes',
    icon: LayoutGrid,
    paragraphs: [
      'Choose vertical or horizontal T-tracks as either separate precut strips or machined slots. When using threaded inserts or bench dog holes, enter both the bore diameter and head-recess diameter.',
      'Dog hole L-arrays always start from the physical bottom-left corner so you have a repeatable reference square on the machine bed.',
    ],
  },
  {
    title: 'Check clearances & exclusions',
    icon: ShieldCheck,
    paragraphs: [
      'The generator checks full head-recess radii against board edges, track channels, and neighbouring holes. Any conflicts are highlighted on the 2D/3D preview and listed in the stage panel.',
      'Use Automatic Spacing to recenter overlapping insert and dog patterns safely, or exclude individual conflicting holes without moving the rest of the grid.',
    ],
    reminder: 'Export is blocked while unresolved collisions or out-of-range dimensions remain.',
  },
  {
    title: 'Engraved grid & 2D / 3D preview',
    icon: Grid3X3,
    paragraphs: [
      'Optionally add internal X and Y reference lines and an inset border on Stage 05. Lines stop cleanly at track channels so cutters never bridge across T-tracks.',
      'Switch between 2D and 3D views above the preview to inspect recess depths, strip gaps, and origin registration before exporting.',
    ],
  },
  {
    title: 'Save, reset & export for CAM',
    icon: Download,
    paragraphs: [
      'Your work autosaves locally in this browser. Use Save project and Open in the top bar to back up or share editable .json project files, or Reset to start fresh from defaults.',
      'On Stage 06 (Review), download true-scale SVG layers that all share the same physical extent and origin corner, ready to assign toolpaths in your CAM software.',
    ],
  },
];

export function SpoilboardGuideDialog({ open, onOpenChange }: Props) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex]!;
  const StepIcon = step.icon;

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[min(88dvh,650px)] w-[calc(100vw-1.25rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-[3px] border-[#262c35] bg-[#101317] p-0 text-[#e3e9ee]"
        data-testid="dialog-spoilboard-guide"
        aria-describedby="spoilboard-guide-description"
      >
        <DialogHeader className="border-b border-[#262c35] px-5 pb-4 pt-5 text-left sm:px-6">
          <div className="mb-3 flex items-center justify-between gap-3 pr-8">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#00b9b3]">
              <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
              How to use
            </span>
            <span className="font-mono text-xs tabular-nums text-[#7d8b9a]" aria-live="polite">
              {String(stepIndex + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}
            </span>
          </div>
          <div
            className="mb-3 h-1 overflow-hidden rounded-full bg-[#262c35]"
            role="progressbar"
            aria-label="Guide progress"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={stepIndex + 1}
          >
            <div
              className="h-full origin-left rounded-full bg-[#00b9b3] transition-transform duration-300"
              style={{ transform: `scaleX(${(stepIndex + 1) / steps.length})` }}
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[#00b9b3]/30 bg-[#00b9b3]/10 text-[#00b9b3]">
              <StepIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold leading-tight">{step.title}</DialogTitle>
              <DialogDescription id="spoilboard-guide-description" className="mt-0.5 text-xs text-[#8b98a5]">
                Only CNCs · Spoilboard Generator guide
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="thin-scroll flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-3 text-[13px] leading-relaxed text-[#c4ced7]">
          {step.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
          {step.reminder && (
            <div className="rounded-[2px] border border-[#f0b04a]/35 bg-[#f0b04a]/10 px-3 py-2 text-[12px] text-[#f5d08a]">
              {step.reminder}
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-[#262c35] bg-[#0d1216] px-5 py-3 sm:px-6 flex-row items-center justify-between gap-2">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-[#262c35] px-3 text-[12px] text-[#c4ced7] hover:border-[#3b4552] disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStepIndex(i)}
                className={`h-1.5 rounded-full transition-all ${i === stepIndex ? 'w-4 bg-[#00b9b3]' : 'w-1.5 bg-[#323a45] hover:bg-[#56636f]'}`}
              />
            ))}
          </div>
          {stepIndex < steps.length - 1 ? (
            <button
              type="button"
              data-testid="button-spoilboard-guide-next"
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-3.5 text-[12px] font-semibold text-[#04201f] hover:brightness-110"
            >
              Next <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="button-spoilboard-guide-done"
              onClick={close}
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-3.5 text-[12px] font-semibold text-[#04201f] hover:brightness-110"
            >
              <Check className="h-3.5 w-3.5" /> Done
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
