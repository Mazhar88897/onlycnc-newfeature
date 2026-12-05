import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleHelp, Shapes, Layers3, Move3D, Repeat2, Crop, Scan, Download } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const steps: { title: string; icon: LucideIcon; paragraphs: string[]; reminder?: string }[] = [
  {
    title: 'Draw and finish paths',
    icon: Shapes,
    paragraphs: [
      'Select / Node chooses objects or edits anchors and Bézier handles. Drag to draw rectangles, ellipses, triangles, polygons and stars. The Pen tool adds corners by clicking and smooth handles by dragging; Pan moves the view.',
      'Finish a pen path open with Enter or a double-click; click its first node to close it. Escape cancels the unfinished path.',
    ],
  },
  {
    title: 'Import vector artwork',
    icon: Scan,
    paragraphs: [
      'Use Import to add SVG or DXF paths to the current work area. Source scale is kept and artwork is centred; inspect the result and its units after import.',
      'EPS and AI are not supported directly. Save or export them as SVG or DXF first.',
    ],
  },
  {
    title: 'Edit shapes and layers',
    icon: Layers3,
    paragraphs: [
      'Select a shape to set its X/Y position, width, height and rotation. Primitive parameters such as polygon sides, star points and corner radius remain editable until node editing converts the shape to a path.',
      'In Layers, toggle visibility, move objects up or down, and double-click a name to rename it. Duplicate, group, ungroup or delete the selection. Alignment can arrange selected objects relative to each other or the work area.',
    ],
  },
  {
    title: 'Adjust nodes',
    icon: Move3D,
    paragraphs: [
      'Choose Node and select a path to move its anchors or Bézier handles. Editing a primitive anchor converts it to regular path geometry; Shift-drag a handle to mirror its partner.',
      'Use the Object panel for numeric dimensions and rotation when precise positioning matters.',
    ],
  },
  {
    title: 'Build a live repeat',
    icon: Repeat2,
    paragraphs: [
      'Add a repeat to one object or group, then set copies, incremental X/Y movement, rotation, X/Y scale, reflection and pivot. Each copy applies its transform to the preceding copy; the pivot can be a 9-point source origin or a fixed custom document point.',
      'Expand once creates independent paths and removes the live link. Expand only when you need per-copy edits; the document can become much larger.',
    ],
  },
  {
    title: 'Crop to a guide',
    icon: Crop,
    paragraphs: [
      'Choose a circle or rectangle guide, set its dimensions and position, then crop visible objects. Open mode trims linework without adding chords or arcs. Closed mode intersects closed shapes with the guide and adds boundary arcs or edges.',
      'Closed crop rejects open or self-intersecting shapes rather than guessing. Include boundary adds the guide outline to the result; hidden layers are left untouched.',
    ],
  },
  {
    title: 'Set up the work area',
    icon: Scan,
    paragraphs: [
      'Set document width, height and display units. Geometry is stored in millimetres; units change how values are displayed, not the design scale. Set grid spacing, toggle the grid and enable Snap to align edits to it.',
      'Zoom with the wheel or + / −, use Fit (F) to frame the work area, and use Undo / Redo to step through edits.',
    ],
  },
  {
    title: 'Export and machine safely',
    icon: Download,
    paragraphs: [
      'Export SVG at the document’s true size in the selected display unit. SVG contains vector geometry, not G-code or assigned machining operations.',
      'In CAM, confirm imported size, assign tools and operations, check feeds, speeds and feature sizes, and simulate every toolpath. Overlapping repeats can cause duplicate cuts; this editor does not provide cutter compensation or guarantee machine safety.',
    ],
    reminder: 'Vector work stays in this browser tab’s memory. Export before closing or reloading; it is not saved or uploaded.',
  },
];

export function HelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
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
        data-testid="dialog-help"
        aria-describedby="vector-guide-description"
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
              <DialogDescription id="vector-guide-description" className="mt-1 text-xs text-[#7d8b9a]">
                Only CNCs Vector Pattern Tool · Step {stepIndex + 1} of {steps.length}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-[190px] flex-1 overflow-y-auto px-5 py-5 sm:min-h-[210px] sm:px-6">
          <div className="space-y-4 text-[12.5px] leading-relaxed text-[#c4ced7]">
            {step.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {step.reminder && (
              <p className="border border-[#f0b04a]/35 bg-[#f0b04a]/[0.06] px-3 py-2.5 text-xs text-[#f0c27a]" data-testid="text-memory-warning">{step.reminder}</p>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col gap-3 border-t border-[#262c35] bg-[#0d1216] px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:space-x-0 sm:px-6">
          <button type="button" onClick={close} className="order-3 text-left text-xs text-[#7d8b9a] transition-colors hover:text-[#e3e9ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] sm:order-1" data-testid="button-guide-skip">
            Skip guide
          </button>
          <div className="order-1 flex w-full gap-2 sm:order-2 sm:w-auto">
            <button type="button" onClick={() => setStepIndex((current) => Math.max(0, current - 1))} disabled={stepIndex === 0} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-[#262c35] px-3 text-sm text-[#e3e9ee] transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none" data-testid="button-guide-back">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
            </button>
            {stepIndex < steps.length - 1 ? (
              <button type="button" onClick={() => setStepIndex((current) => Math.min(steps.length - 1, current + 1))} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-4 text-sm font-medium text-[#04201f] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] sm:flex-none" data-testid="button-guide-next">
                Next <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button type="button" onClick={close} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[2px] bg-[#00b9b3] px-4 text-sm font-medium text-[#04201f] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00b9b3] sm:flex-none" data-testid="button-guide-done">
                <Check className="h-4 w-4" aria-hidden="true" /> Done
              </button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
