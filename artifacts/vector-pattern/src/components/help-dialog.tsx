import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[28px_1fr] gap-3">
      <span className="font-mono text-[11px] text-[#00b9b3] pt-0.5">{n}</span>
      <div>
        <h3 className="text-[12.5px] font-semibold text-[#e3e9ee]">{title}</h3>
        <div className="mt-1 text-[12px] leading-relaxed text-[#a4b2bf] space-y-1.5">{children}</div>
      </div>
    </div>
  );
}

export function HelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88dvh] overflow-y-auto thin-scroll rounded-[3px] border-[#262c35] bg-[#101317] text-[#e3e9ee]" data-testid="dialog-help">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Vector Pattern Tool · workflow</DialogTitle>
          <DialogDescription className="text-[12px] text-[#7d8b9a]">Draw, repeat, expand, crop, export. Everything is stored in millimetres.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5 pt-1">
          <Step n="01" title="Draw">
            <p>Pick a shape (R rectangle, E ellipse, T triangle, G polygon, S star) and drag on the white work area. Shift keeps it square. Sides, star points, inner ratio and corner radius stay editable in the Object panel.</p>
            <p>Pen (P): click for corners, drag for smooth handles. Enter finishes an open path, clicking the first node closes it, Esc cancels. To edit anchors of a primitive, Convert to nodes first, then use the Node tool (A).</p>
          </Step>
          <Step n="02" title="Repeat">
            <p>Add a repeat effect to one object or group. Each copy is built from the previous copy, so transforms accumulate: copy n carries the matrix applied n times.</p>
            <p className="font-mono text-[11px] text-[#d6dee5] border-l-2 border-[#00b9b3] pl-2">per step: scale + reflection about the fixed source pivot → rotate about that pivot → translate</p>
            <p>The 9-point origin follows the source bounds when you edit the source. A custom pivot is fixed in document coordinates: moving or resizing the source never changes its entered X/Y. “Use circle guide centre” copies the current guide centre once. Max 200 copies.</p>
          </Step>
          <Step n="03" title="Expand">
            <p>Expand once turns a live repeat into independent paths inside a group. You lose the live link, so expand only when you need per-copy edits.</p>
          </Step>
          <Step n="04" title="Crop">
            <p>Position the circle guide numerically or by dragging its centre and edge handle. Open mode trims lines without adding chords or arcs, and retains an intact closed shape inside the guide. Closed mode intersects closed shapes with the disc and adds cutting arcs along the boundary; it refuses open or self-intersecting input rather than guess. Optionally add the boundary circle once.</p>
          </Step>
          <Step n="05" title="Export">
            <p>Download SVG writes the document at true size in your chosen unit (96 px per inch). Export never changes the document.</p>
          </Step>
          <Step n="CAM" title="Before machining">
            <p>This exports stroke geometry, not G-code or machine instructions. Import the SVG, confirm its size, and assign machining operations, tools, feeds and speeds in your CAM software. Overlapping copies can produce double cuts. Inspect feature sizes and preview every toolpath; this editor does not provide cutter compensation or guarantee machine safety.</p>
          </Step>
          <div className="border border-[#f0b04a]/40 bg-[#f0b04a]/[0.06] p-3 text-[12px] text-[#f0c27a] rounded-[2px]" data-testid="text-memory-warning">
            Your work lives only in this browser tab's memory. Nothing is saved or uploaded. Reloading or closing the tab loses it, so export SVG often.
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 font-mono text-[10.5px] text-[#7d8b9a]">
            <span>V select · A node</span><span>Ctrl+Z / Ctrl+Shift+Z</span><span>Ctrl+D duplicate</span>
            <span>Ctrl+G / Ctrl+Shift+G</span><span>Del delete</span><span>Arrows nudge (Shift ×10)</span>
            <span>Space / H pan</span><span>Wheel zoom</span><span>F fit</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
