import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleHelp, Image, SlidersHorizontal, ScanEye, Ruler, CircleDot, Drill, Download } from 'lucide-react';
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
    title: 'Load an image',
    icon: Image,
    paragraphs: [
      'Upload a PNG, JPG or WebP, or start with Use built-in sample. Image processing and background removal run locally in this browser; the image is not uploaded.',
      'The sample is a quick way to explore the controls before choosing your own artwork.',
    ],
  },
  {
    title: 'Remove a background',
    icon: ScanEye,
    paragraphs: [
      'After uploading, choose Remove Background to open the local mask editor. Paint with Remove or Restore, then apply the mask. Reopen the editor to refine it.',
      'Removed regions remain uncut. Choose Restore original image to discard the mask and return to the uploaded source.',
    ],
  },
  {
    title: 'Read the preview',
    icon: ScanEye,
    paragraphs: [
      'Switch between Source, Grayscale and Halftone. Use + / − to zoom and Fit to return to the fitted view.',
      'Invert preview changes only how the image is displayed. It does not change machining tones, settings or exported geometry.',
    ],
  },
  {
    title: 'Tune image tones',
    icon: SlidersHorizontal,
    paragraphs: [
      'Brightness shifts overall lightness; contrast separates light and dark; gamma / midtones reshapes the middle tones; Gaussian blur softens detail before dot sizing.',
      'Machining tone inversion is separate from preview inversion: normally dark areas drill deeper; enable the tone toggle when you want light areas deeper.',
    ],
  },
  {
    title: 'Set physical size',
    icon: Ruler,
    paragraphs: [
      'Set output width and height in the chosen mm or inch units. With Ratio locked, changing one dimension keeps the image proportions; unlock it to set both independently.',
      'Enable Border for an optional outline, then set its thickness, gap and corner radius.',
    ],
  },
  {
    title: 'Choose dots and layout',
    icon: CircleDot,
    paragraphs: [
      'Maximum hole diameter controls the largest possible opening and is capped at 25 mm. Hole sizes can shrink all the way to 0 based on image tone, so pure-white areas produce no holes.',
      'Pitch is centre-to-centre spacing. Material Gap is a percentage of pitch and represents the minimum physical bridge left between neighbouring holes. For example, 20% of 4 mm pitch leaves a 0.8 mm bridge.',
      'Choose Grid, Hex or Jittered sites. Spacing, border and jitter can further reduce individual holes to preserve clearance.',
    ],
  },
  {
    title: 'Check the bit and recommendations',
    icon: Drill,
    paragraphs: [
      'Choose the V-bit angle and enter stock thickness to see a warning if the deepest plunge exceeds the stock. Depth is calculated as (hole Ø / 2) / tan(angle / 2). Verify this against your actual setup.',
      'Use the single Recommended Settings · Full Auto action to analyze the image. It adjusts tones, blur, maximum hole size, spacing and material gap, and sets the layout to Hex. It keeps output size, border, inversion and V-bit settings. It replaces your gap percentage; check the displayed physical bridge and plunge depth before exporting.',
    ],
    reminder: 'Recommendations are a starting point, not a substitute for checking stock, bit and machine clearances.',
  },
  {
    title: 'Export for CAM',
    icon: Download,
    paragraphs: [
      'Export SVG creates physical-size geometry only—it is not G-code and contains no assigned machining operation. The SVG needs a plunge / drill toolpath in your CAM software.',
      'Confirm the imported size, tool, depth and stock in CAM, then simulate the toolpath and verify it is safe for your machine before cutting.',
    ],
  },
];

export function HalftoneGuideDialog({ open, onOpenChange }: Props) {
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
        className="flex max-h-[min(88dvh,650px)] w-[calc(100vw-1.25rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-[3px] border-[#262c35] bg-[#101317] p-0 text-[#e3e9ee]"
        data-testid="dialog-halftone-guide"
        aria-describedby="halftone-guide-description"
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
          <div className="mb-3 h-1 overflow-hidden rounded-full bg-[#262c35]" role="progressbar" aria-label="Guide progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1}>
            <div className="h-full origin-left rounded-full bg-[#00b9b3] transition-transform duration-300" style={{ transform: `scaleX(${(stepIndex + 1) / steps.length})` }} />
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[#00b9b3]/30 bg-[#00b9b3]/10 text-[#00b9b3]">
              <StepIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold leading-tight">{step.title}</DialogTitle>
              <DialogDescription id="halftone-guide-description" className="mt-1 text-xs text-[#7d8b9a]">
                Only CNCs Halftone Generator · Step {stepIndex + 1} of {steps.length}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-[190px] flex-1 overflow-y-auto px-5 py-5 sm:min-h-[210px] sm:px-6">
          <div className="space-y-4 text-[12.5px] leading-relaxed text-[#c4ced7]">
            {step.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {step.reminder && (
              <p className="border border-[#f0b04a]/35 bg-[#f0b04a]/[0.06] px-3 py-2.5 text-xs text-[#f0c27a]">{step.reminder}</p>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col gap-3 border-t border-[#262c35] bg-[#0d1216] px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:space-x-0 sm:px-6">
          <button type="button" onClick={close} className="order-3 text-left text-xs text-[#7d8b9a] transition-colors hover:text-[#e3e9ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] sm:order-1" data-testid="button-halftone-guide-skip">
            Skip guide
          </button>
          <div className="order-1 flex w-full gap-2 sm:order-2 sm:w-auto">
            <button type="button" onClick={() => setStepIndex((current) => Math.max(0, current - 1))} disabled={stepIndex === 0} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-[#262c35] px-3 text-sm text-[#e3e9ee] transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none" data-testid="button-halftone-guide-back">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
            </button>
            {stepIndex < steps.length - 1 ? (
              <button type="button" onClick={() => setStepIndex((current) => Math.min(steps.length - 1, current + 1))} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-4 text-sm font-medium text-[#04201f] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] sm:flex-none" data-testid="button-halftone-guide-next">
                Next <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button type="button" onClick={close} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-4 text-sm font-medium text-[#04201f] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] sm:flex-none" data-testid="button-halftone-guide-done">
                <Check className="h-4 w-4" aria-hidden="true" /> Done
              </button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
