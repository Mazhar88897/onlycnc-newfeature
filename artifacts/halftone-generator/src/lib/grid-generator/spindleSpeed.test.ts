import assert from "node:assert/strict";
import test from "node:test";
import { spindleSpeedWarning } from "./spindleSpeed.ts";

test("spindle speed warnings use the requested messages and exclusive boundaries", () => {
  for (const rpm of [0, 1, 4999, 4999.9]) {
    assert.equal(spindleSpeedWarning(rpm), "This is a low RPM speed, do you want to continue?");
  }
  for (const rpm of [5000, 14000, 26000]) assert.equal(spindleSpeedWarning(rpm), null);
  for (const rpm of [26000.1, 26001, 30000]) {
    assert.equal(spindleSpeedWarning(rpm), "This is a high RPM range, do you want to continue?");
  }
});

test("empty or non-finite spindle inputs are left to numeric validation", () => {
  for (const rpm of [Number.NaN, Infinity, -Infinity]) assert.equal(spindleSpeedWarning(rpm), null);
});
