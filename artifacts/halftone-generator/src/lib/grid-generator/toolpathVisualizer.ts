import {
  computeGridLayout,
  sampleToolpathMove,
  type GcodeParams,
  type ToolpathMove,
} from "./gcodeEngine.ts";
import { formatDistance, formatFeedRate, type DisplayUnit } from "./units.ts";

export interface ToolpathSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  type: "rapid" | "cut" | "ramp" | "perimeter";
}

export interface VisualizerData {
  gridOutlines: Array<{ x: number; y: number; w: number; h: number; shape: "square" | "circle" }>;
  toolpathSegments: ToolpathSegment[];
  gridWidth: number;
  gridHeight: number;
  displayUnit: DisplayUnit;
  labels: Array<{ x: number; y: number; text: string; type: "feedRate" | "depth" }>;
}

function visualType(kind: ToolpathMove["segmentKind"]): ToolpathSegment["type"] {
  if (kind === "rapid" || kind === "retract") return "rapid";
  if (kind === "ramp" || kind === "plunge") return "ramp";
  if (kind === "perimeter") return "perimeter";
  return "cut";
}

export function buildVisualizerData(
  params: GcodeParams,
  moves: ToolpathMove[] = [],
  displayUnit: DisplayUnit = "mm",
): VisualizerData {
  const layout = computeGridLayout(params);
  const gridOutlines = layout.cells.map(({ centerX, centerY }) => ({
    x: centerX - params.shapeSize / 2,
    y: centerY - params.shapeSize / 2,
    w: params.shapeSize,
    h: params.shapeSize,
    shape: params.shape,
  }));

  const toolpathSegments: ToolpathSegment[] = [];
  for (const move of moves) {
    const points = sampleToolpathMove(move);
    for (let index = 1; index < points.length; index++) {
      const [x1, y1] = points[index - 1];
      const [x2, y2] = points[index];
      // The top-down view cannot show pure Z plunges or retracts.
      if (Math.abs(x2 - x1) < 1e-10 && Math.abs(y2 - y1) < 1e-10) continue;
      toolpathSegments.push({ x1, y1, x2, y2, type: visualType(move.segmentKind) });
    }
  }

  const labels: VisualizerData["labels"] = [];
  for (let col = 0; col < params.gridCols; col++) {
    const feedRate = Math.round(
      params.feedRateMin +
      col * (params.gridCols > 1 ? (params.feedRateMax - params.feedRateMin) / (params.gridCols - 1) : 0)
    );
    const centerX = 10 + params.shapeSize / 2 + col * (params.shapeSize + params.spacing);
    labels.push({ x: centerX, y: 6, text: formatFeedRate(feedRate, displayUnit), type: "feedRate" });
  }

  for (let row = 0; row < params.gridRows; row++) {
    const depth = params.depthMin +
      row * (params.gridRows > 1 ? (params.depthMax - params.depthMin) / (params.gridRows - 1) : 0);
    const centerY = 10 + params.shapeSize / 2 + row * (params.shapeSize + params.spacing);
    labels.push({
      x: 6,
      y: centerY,
      text: `${formatDistance(depth, displayUnit)} ${displayUnit}`,
      type: "depth",
    });
  }

  return {
    gridOutlines,
    toolpathSegments,
    gridWidth: layout.totalWidth,
    gridHeight: layout.totalHeight,
    displayUnit,
    labels,
  };
}
