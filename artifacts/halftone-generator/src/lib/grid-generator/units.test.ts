import assert from "node:assert/strict";
import test from "node:test";
import { generateGcodeProgram } from "./gcodeEngine.ts";
import { buildVisualizerData } from "./toolpathVisualizer.ts";
import { convertFeedRate, convertMm, formatDistance, formatFeedRate } from "./units.ts";
import type { GcodeParams } from "./gcodeEngine.ts";

const params: GcodeParams = {
  gridCols: 2, gridRows: 2, shape: "square", shapeSize: 15, spacing: 5,
  feedRateMin: 400, feedRateMax: 2000, depthMin: 0.2, depthMax: 1,
  passes: 2, bitDiameter: 3.175, stepover: 40, spindleSpeed: 14000,
  strategy: "raster", offsetDirection: "center-out", entry: "ramp",
  zSafety: 5, zStart: 0,
};

test("converts preview dimensions, depths and feeds while retaining millimeter geometry", () => {
  assert.equal(convertMm(25.4, "in"), 1);
  assert.equal(convertMm(25.4, "mm"), 25.4);
  assert.equal(formatDistance(25.4, "in"), "1");
  assert.equal(formatDistance(0.2, "in"), "0.0079");
  assert.equal(convertFeedRate(254, "in"), 10);
  assert.equal(formatFeedRate(400, "in"), "15.75");

  const metric = buildVisualizerData(params, [], "mm");
  const imperial = buildVisualizerData(params, [], "in");
  assert.equal(metric.gridWidth, imperial.gridWidth);
  assert.equal(metric.gridHeight, imperial.gridHeight);
  assert.equal(metric.labels.find(label => label.type === "depth")?.text, "0.2 mm");
  assert.equal(imperial.labels.find(label => label.type === "depth")?.text, "0.0079 in");
  assert.equal(imperial.labels.find(label => label.type === "feedRate")?.text, "15.75");
});

test("display-unit changes never alter the generated millimeter G-code", () => {
  const program = generateGcodeProgram(params);
  const metric = buildVisualizerData(params, program.moves, "mm");
  const imperial = buildVisualizerData(params, program.moves, "in");
  assert.equal(metric.toolpathSegments.length, imperial.toolpathSegments.length);
  assert.deepEqual(metric.toolpathSegments, imperial.toolpathSegments);
  assert.equal(program.gcode, generateGcodeProgram(params).gcode);
});
