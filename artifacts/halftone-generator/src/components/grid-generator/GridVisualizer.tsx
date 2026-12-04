import { useRef, useEffect, useMemo, useState } from "react";
import type { GcodeParams, ToolpathMove } from "@/lib/grid-generator/gcodeEngine";
import { buildVisualizerData } from "@/lib/grid-generator/toolpathVisualizer";
import type { DisplayUnit } from "@/lib/grid-generator/units";
import { formatDistance } from "@/lib/grid-generator/units";

interface GridVisualizerProps {
  params: GcodeParams;
  showToolpath: boolean;
  validationError: string | null;
  moves: ToolpathMove[];
  displayUnit: DisplayUnit;
}

export function GridVisualizer({ params, showToolpath, validationError, moves, displayUnit }: GridVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setViewport(previous => previous.width === width && previous.height === height
        ? previous : { width, height });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const vizData = useMemo(() => {
    if (validationError) return null;
    return buildVisualizerData(params, showToolpath ? moves : [], displayUnit);
  }, [params, showToolpath, validationError, moves, displayUnit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !vizData) return;

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w <= 0 || h <= 0) return;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#0d1117";
    ctx.fillRect(0, 0, w, h);

    if (validationError) {
      ctx.fillStyle = "#ef4444";
      ctx.font = "14px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(validationError, w / 2, h / 2);
      return;
    }

    const padding = w < 500 ? 40 : 60;
    const availW = w - padding * 2;
    const availH = h - padding * 2;
    const scaleX = availW / vizData.gridWidth;
    const scaleY = availH / vizData.gridHeight;
    const scale = Math.min(scaleX, scaleY);

    const offsetX = padding + (availW - vizData.gridWidth * scale) / 2;
    const offsetY = padding + (availH - vizData.gridHeight * scale) / 2;

    function toScreenX(x: number) { return offsetX + x * scale; }
    function toScreenY(y: number) { return h - (offsetY + y * scale); }

    ctx.strokeStyle = "#1e2a3a";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (let x = 0; x <= w; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.setLineDash([]);

    ctx.strokeStyle = "#03BFB533";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(toScreenX(0), toScreenY(0));
    ctx.lineTo(toScreenX(vizData.gridWidth), toScreenY(0));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toScreenX(0), toScreenY(0));
    ctx.lineTo(toScreenX(0), toScreenY(vizData.gridHeight));
    ctx.stroke();

    ctx.fillStyle = "#03BFB5";
    ctx.font = "11px JetBrains Mono, monospace";
    ctx.textAlign = "center";
    ctx.fillText("0,0", toScreenX(0), toScreenY(-3));

    if (showToolpath) {
      // Draw rapid travel first, then cuts, perimeter, and the entry ramp on top.
      for (const pass of ["rapid", "cut", "perimeter", "ramp"] as const) {
        for (const seg of vizData.toolpathSegments) {
          if (seg.type !== pass) continue;
          ctx.beginPath();
          ctx.moveTo(toScreenX(seg.x1), toScreenY(seg.y1));
          ctx.lineTo(toScreenX(seg.x2), toScreenY(seg.y2));
          if (seg.type === "rapid") {
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = "#f97316aa";
            ctx.lineWidth = 1;
          } else if (seg.type === "ramp") {
            ctx.setLineDash([3, 2]);
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 1.8;
          } else if (seg.type === "perimeter") {
            ctx.setLineDash([]);
            ctx.strokeStyle = "#03BFB5";
            ctx.lineWidth = 1.5;
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = "#22d3ee60";
            ctx.lineWidth = 0.8;
          }
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }

    for (const outline of vizData.gridOutlines) {
      const sx = toScreenX(outline.x);
      const sy = toScreenY(outline.y + outline.h);
      const sw = outline.w * scale;
      const sh = outline.h * scale;

      if (outline.shape === "square") {
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 1.5;
        ctx.fillStyle = showToolpath ? "#1e3a5f40" : "#1e3a5f80";
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeRect(sx, sy, sw, sh);
      } else {
        const cr = (outline.w * scale) / 2;
        const ccx = sx + sw / 2;
        const ccy = sy + sh / 2;
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 1.5;
        ctx.fillStyle = showToolpath ? "#1e3a5f40" : "#1e3a5f80";
        ctx.beginPath();
        ctx.arc(ccx, ccy, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.font = "bold 11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#03BFB5";

    for (const label of vizData.labels) {
      if (label.type === "feedRate") {
        ctx.textAlign = "center";
        ctx.fillText(label.text, toScreenX(label.x), toScreenY(label.y));
      } else {
        ctx.textAlign = "right";
        ctx.fillText(label.text, toScreenX(label.x), toScreenY(label.y));
      }
    }

    // ── Dimension annotations ──────────────────────────────────────────────
    const dimColor = "#64748b";
    const dimLabelColor = "#94a3b8";
    const dimOffset = 22; // px from grid edge to dimension line

    const gLeft   = toScreenX(0);
    const gRight  = toScreenX(vizData.gridWidth);
    const gTop    = toScreenY(vizData.gridHeight);
    const gBottom = toScreenY(0);

    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = dimColor;
    ctx.lineWidth = 1;

    // Width dimension (below grid)
    const dimY = gBottom + dimOffset;
    ctx.beginPath(); ctx.moveTo(gLeft, dimY); ctx.lineTo(gRight, dimY); ctx.stroke();
    ctx.setLineDash([]);
    // tick marks
    ctx.beginPath(); ctx.moveTo(gLeft, dimY - 4); ctx.lineTo(gLeft, dimY + 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gRight, dimY - 4); ctx.lineTo(gRight, dimY + 4); ctx.stroke();
    // label
    ctx.fillStyle = dimLabelColor;
    ctx.font = "bold 10px JetBrains Mono, monospace";
    ctx.textAlign = "center";
    const wLabel = `${formatDistance(vizData.gridWidth, displayUnit, 1)} ${displayUnit}`;
    const wLabelW = ctx.measureText(wLabel).width + 8;
    const wLabelX = (gLeft + gRight) / 2;
    ctx.fillStyle = "#0d1117";
    ctx.fillRect(wLabelX - wLabelW / 2, dimY - 7, wLabelW, 14);
    ctx.fillStyle = dimLabelColor;
    ctx.fillText(wLabel, wLabelX, dimY + 4);

    // Height dimension (right of grid)
    const dimX = gRight + dimOffset;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = dimColor;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(dimX, gTop); ctx.lineTo(dimX, gBottom); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(dimX - 4, gTop); ctx.lineTo(dimX + 4, gTop); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(dimX - 4, gBottom); ctx.lineTo(dimX + 4, gBottom); ctx.stroke();
    // label (rotated)
    const hLabel = `${formatDistance(vizData.gridHeight, displayUnit, 1)} ${displayUnit}`;
    const midY = (gTop + gBottom) / 2;
    ctx.save();
    ctx.translate(dimX + 10, midY);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "center";
    const hLabelW = ctx.measureText(hLabel).width + 8;
    ctx.fillStyle = "#0d1117";
    ctx.fillRect(-hLabelW / 2, -7, hLabelW, 14);
    ctx.fillStyle = dimLabelColor;
    ctx.fillText(hLabel, 0, 4);
    ctx.restore();

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Feed Rate (${displayUnit === "in" ? "in/min" : "mm/min"})`, w / 2, 14);

    ctx.save();
    ctx.translate(12, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(`Depth per Pass (${displayUnit})`, 0, 0);
    ctx.restore();

  }, [vizData, params, showToolpath, validationError, viewport, displayUnit]);

  return (
    <div ref={containerRef} className="w-full h-full" data-testid="grid-visualizer">
      {validationError ? (
        <div className="h-full flex items-center justify-center p-6 text-sm text-destructive text-center">{validationError}</div>
      ) : (
        <canvas ref={canvasRef} className="w-full h-full" />
      )}
    </div>
  );
}
