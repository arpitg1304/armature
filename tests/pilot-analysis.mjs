import assert from "node:assert/strict";
import { analyzePilot } from "../src/teleop/pilot-analysis.js";
function sample({ release = false, other = false, fall = true } = {}) {
  const frames = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const attached = [1, 2, 5, 6].includes(i);
    const part = other && i >= 5 ? 1 : 0;
    const y = [0.02, 0.02, 0.08, 0.075, 0.02, 0.02, 0.04][i];
    return {
      "observation.tcp": [part, y, 0],
      "observation.object_positions": [0, fall ? y : 0.02, 0, 1, y, 0],
      "observation.grasped": [attached],
    };
  });
  const commands = [
    "close",
    "move",
    release ? "open" : "move",
    "move",
    "close",
    "move",
  ].map((kind, i) => ({
    kind,
    tick: i,
    endTick: i + 1,
    elapsedMs: i * 20,
    endMs: i * 20 + 10,
  }));
  return analyzePilot({
    frames,
    commands,
    elapsedMs: 110,
    grade: { errorsMm: [2, 4] },
    outcome: "passed",
    interventions: 1,
  });
}
const a = sample();
assert.deepEqual(
  a.events.map((e) => e.type),
  ["grasp", "drop", "regrasp", "recovery"],
);
assert.equal(a.recoveryRate, 1);
assert.equal(a.betweenMs, 50);
assert.equal(a.activeMs, 60);
assert.equal(a.commandsPerPart, 3);
assert.equal(a.meanErrorMm, 3);
assert.equal(sample({ other: true }).recoveryRate, 0);
assert.equal(sample({ release: true }).recoveryRate, null);
assert.equal(sample({ fall: false }).drops, 0);
