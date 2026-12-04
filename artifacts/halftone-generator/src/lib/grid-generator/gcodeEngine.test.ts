import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateToolpathComplexity,
  generateGcodeProgram,
  MAX_PREVIEW_SEGMENTS,
  sampleToolpathMove,
  validateGcodeParams,
  type GcodeParams,
  type ToolpathMove,
} from "./gcodeEngine.ts";
import { buildVisualizerData } from "./toolpathVisualizer.ts";

const defaults: GcodeParams = {
  gridCols: 2, gridRows: 2, shape: "square", shapeSize: 15, spacing: 5,
  feedRateMin: 400, feedRateMax: 2000, depthMin: 0.2, depthMax: 1,
  passes: 2, bitDiameter: 3.175, stepover: 40, spindleSpeed: 14000,
  strategy: "raster", offsetDirection: "center-out", entry: "ramp",
  zSafety: 5, zStart: 0,
};

function xyTravel(move: ToolpathMove): number {
  if (move.kind !== "G2" && move.kind !== "G3") {
    return Math.hypot(move.to[0] - move.from[0], move.to[1] - move.from[1]);
  }
  const centerX = move.from[0] + move.i;
  const centerY = move.from[1] + move.j;
  const radius = Math.hypot(move.i, move.j);
  const startAngle = Math.atan2(move.from[1] - centerY, move.from[0] - centerX);
  const endAngle = Math.atan2(move.to[1] - centerY, move.to[0] - centerX);
  let sweep = endAngle - startAngle;
  if (move.kind === "G3") while (sweep <= 0) sweep += 2 * Math.PI;
  else while (sweep >= 0) sweep -= 2 * Math.PI;
  return radius * Math.abs(sweep);
}

function verifyRampPolicy(moves: ToolpathMove[], depthPerPass?: number, previousFloor = 0): void {
  assert.ok(moves.length > 0);
  if (depthPerPass !== undefined) {
    assert.ok(Math.abs(moves[0].from[2] - (previousFloor + depthPerPass * 0.4)) < 0.00011);
    assert.ok(Math.abs(moves.at(-1)!.to[2] - (previousFloor - depthPerPass)) < 0.00011);
  }
  let travel = 0;
  for (const move of moves) {
    const horizontal = xyTravel(move);
    const drop = move.from[2] - move.to[2];
    const angle = Math.atan2(drop, horizontal) * (180 / Math.PI);
    assert.ok(drop > 0, "each ramp block must descend");
    assert.ok(Math.abs(angle - 10) < 0.1, `ramp angle was ${angle}°`);
    travel += Math.hypot(horizontal, drop);
  }
  if (depthPerPass !== undefined) {
    const expectedTravel = depthPerPass * 1.4 / Math.sin(10 * Math.PI / 180);
    assert.ok(Math.abs(travel - expectedTravel) < 0.005, `ramp traveled ${travel} mm, expected ${expectedTravel}`);
  }
}

test("rejects unsupported nonzero stock surface rather than silently ignoring it", () => {
  for (const zStart of [1, -1, Number.NaN]) {
    assert.match(validateGcodeParams({ ...defaults, zStart }) ?? "", /Stock surface/);
    assert.throws(() => generateGcodeProgram({ ...defaults, zStart }), /Stock surface/);
  }
});

test("invalid numeric inputs are rejected before any path loops run", () => {
  for (const override of [
    { bitDiameter: 0 }, { bitDiameter: -1 }, { bitDiameter: Number.NaN },
    { spacing: -1 }, { zSafety: 0 }, { spindleSpeed: 0 }, { gridCols: 21 },
    { passes: 0 }, { depthMin: 0 }, { stepover: 0 }, { feedRateMax: Infinity },
  ]) {
    const params = { ...defaults, ...override };
    assert.ok(validateGcodeParams(params));
    assert.throws(() => generateGcodeProgram(params), RangeError);
  }
});

test("oversized paths and sub-resolution stepovers are rejected", () => {
  const oversized = { ...defaults, gridCols: 20, gridRows: 20, passes: 20 };
  assert.match(validateGcodeParams(oversized) ?? "", /motion limit/);
  assert.throws(() => generateGcodeProgram(oversized), RangeError);
  assert.match(validateGcodeParams({ ...defaults, bitDiameter: 0.001, stepover: 1 }) ?? "", /coordinate precision/);
  assert.match(validateGcodeParams({ ...defaults, depthMax: 1e12 }) ?? "", /motion limit/);
});

test("ramp entry accepts deeper passes without a fixed travel or starting-height cap", () => {
  const params = { ...defaults, gridCols: 1, gridRows: 1, passes: 1, depthMin: 3, depthMax: 3 };
  assert.equal(validateGcodeParams(params), null);
  const ramps = generateGcodeProgram(params).moves.filter(move => move.segmentKind === "ramp");
  verifyRampPolicy(ramps, 3);
  assert.equal(ramps[0].from[2], 1.2);
  assert.ok(ramps.reduce((sum, move) =>
    sum + Math.hypot(xyTravel(move), move.from[2] - move.to[2]), 0) > 10);
});

test("10-degree ramps scale with shallow and deep cuts on narrow entry geometry", () => {
  for (const setup of [
    { shape: "square", strategy: "raster", offsetDirection: "center-out" },
    { shape: "square", strategy: "offset", offsetDirection: "center-out" },
    { shape: "square", strategy: "offset", offsetDirection: "edge-in" },
    { shape: "circle", strategy: "offset", offsetDirection: "center-out" },
    { shape: "circle", strategy: "offset", offsetDirection: "edge-in" },
  ] as const) {
    for (const depth of [0.05, 0.2, 1, 3]) {
      const params = {
        ...defaults, ...setup, gridCols: 1, gridRows: 1, passes: 1,
        shapeSize: 3.5, depthMin: depth, depthMax: depth,
      };
      const program = generateGcodeProgram(params);
      verifyRampPolicy(program.moves.filter(move => move.segmentKind === "ramp"), depth);
      assert.ok(program.moves.length <= program.complexity.estimatedMotionBlocks);
      assert.ok(program.moves.reduce((sum, move) =>
        sum + sampleToolpathMove(move).length - 1, 0) <= program.complexity.estimatedPreviewSegments);
    }
  }
});

test("preview limits can be reached without preventing a manageable G-code file", () => {
  const params: GcodeParams = { ...defaults, shape: "circle", strategy: "offset", gridCols: 10, gridRows: 10 };
  assert.equal(validateGcodeParams(params), null);
  assert.ok(estimateToolpathComplexity(params).estimatedPreviewSegments > MAX_PREVIEW_SEGMENTS);
});

for (const setup of [
  { shape: "square", strategy: "raster", offsetDirection: "center-out" },
  { shape: "square", strategy: "offset", offsetDirection: "center-out" },
  { shape: "square", strategy: "offset", offsetDirection: "edge-in" },
  { shape: "circle", strategy: "offset", offsetDirection: "center-out" },
  { shape: "circle", strategy: "offset", offsetDirection: "edge-in" },
] as const) {
  for (const entry of ["ramp", "plunge"] as const) {
    test(`${setup.shape} ${setup.strategy} ${setup.offsetDirection} ${entry}: continuous modal path and compact output`, () => {
      const params = { ...defaults, ...setup, entry };
      const program = generateGcodeProgram(params);
      assert.ok(program.moves.length > 0);
      assert.ok(program.moves.length <= program.complexity.estimatedMotionBlocks);
      assert.ok(program.moves.reduce((total, move) => total + sampleToolpathMove(move).length - 1, 0) <= program.complexity.estimatedPreviewSegments);
      assert.match(program.gcode, /G17\nG21\nG90/);
      assert.ok(program.gcode.endsWith("M5\nM2"));
      assert.ok(!program.gcode.includes("J0.0000"));
      assert.ok(!program.gcode.includes("NaN") && !program.gcode.includes("Infinity"));
      for (let index = 1; index < program.moves.length; index++) {
        assert.deepEqual(program.moves[index].from, program.moves[index - 1].to);
      }
      let rampGroup: typeof program.moves = [];
      let rampIndex = 0;
      const verifyRampGroup = () => {
        if (!rampGroup.length) return;
        const row = Math.floor(rampIndex / (params.gridCols * params.passes));
        const pass = rampIndex % params.passes;
        const depthPerPass = params.depthMin + row * (params.depthMax - params.depthMin) / (params.gridRows - 1);
        verifyRampPolicy(rampGroup, depthPerPass, -pass * depthPerPass);
        rampIndex++;
        rampGroup = [];
      };
      for (const move of program.moves) {
        if (move.segmentKind === "ramp") rampGroup.push(move);
        else verifyRampGroup();
        const points = sampleToolpathMove(move);
        assert.deepEqual(points[0], move.from);
        assert.deepEqual(points.at(-1), move.to);
        if (move.kind === "G2" || move.kind === "G3") {
          const radiusAtStart = Math.hypot(move.i, move.j);
          const radiusAtEnd = Math.hypot(move.to[0] - move.from[0] - move.i, move.to[1] - move.from[1] - move.j);
          assert.ok(Math.abs(radiusAtStart - radiusAtEnd) < 0.0002);
        }
      }
      verifyRampGroup();
      assert.equal(rampIndex, entry === "ramp" ? params.gridCols * params.gridRows * params.passes : 0);
      const feedWords = [...program.gcode.matchAll(/F([\d.]+)/g)].map((match) => match[1]);
      for (let index = 1; index < feedWords.length; index++) assert.notEqual(feedWords[index], feedWords[index - 1]);
      assert.deepEqual(program.moves.at(-1)?.to, [0, 0, params.zSafety]);
      const expectedRapidMoves = program.moves.filter((move) =>
        move.kind === "G0" && (move.from[0] !== move.to[0] || move.from[1] !== move.to[1])
      );
      const rapidSegments = buildVisualizerData(params, program.moves).toolpathSegments.filter((segment) => segment.type === "rapid");
      assert.deepEqual(rapidSegments.map(({ x1, y1, x2, y2 }) => [x1, y1, x2, y2]),
        expectedRapidMoves.map((move) => [move.from[0], move.from[1], move.to[0], move.to[1]]));
    });
  }
}

test("square offset preview includes the generated 10-degree ramp moves", () => {
  const params: GcodeParams = { ...defaults, gridCols: 1, gridRows: 1, passes: 1, strategy: "offset" };
  const program = generateGcodeProgram(params);
  const ramps = program.moves.filter((move) => move.segmentKind === "ramp");
  assert.ok(ramps.length > 0);
  for (const ramp of ramps) assert.ok(ramp.to[2] < ramp.from[2]);
  assert.equal(buildVisualizerData(params, program.moves).toolpathSegments.filter((segment) => segment.type === "ramp").length, ramps.length);
  assert.equal(ramps[0].from[1], ramps[0].to[1]);
  assert.ok(ramps[0].to[0] > ramps[0].from[0]);
});
