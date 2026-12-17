import { challengeConfig, challenges } from "./challenges.js";
import { analyzePilot } from "./pilot-analysis.js";

// Reconstruct a known scene and retain only pose data for playback.
// Imported outcomes remain operator-provided claims.
export function readPilotReport(text) {
  const run = JSON.parse(text);
  const item = challenges.find((c) => c.id === run.challenge);
  function check(ok) {
    if (!ok) throw Error("Invalid Pilot report");
  }
  check(
    item &&
      run.format === "armature-pilot-v1" &&
      run.config.robotId === "panda",
  );
  run.config = challengeConfig(item);
  const count = run.config.objectCount;
  const vector = (a, n) =>
    Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  for (const k of [
    "ticks",
    "elapsedMs",
    "resets",
    "interventions",
    "interruptions",
    "contactLosses",
    "graspAttempts",
    "missedGrasps",
    "travelMm",
  ])
    check(Number.isFinite(run[k]) && run[k] >= 0);
  check(
    ["practice", "screen"].includes(run.mode) &&
      typeof run.outcome === "string" &&
      typeof run.operator === "string",
  );
  check(
    vector(run.grade.errorsMm, count) &&
      Number.isInteger(run.grade.stableTicks) &&
      run.grade.checks &&
      typeof run.grade.checks === "object",
  );
  check(
    Array.isArray(run.frames) &&
      run.frames.length === run.ticks + 1 &&
      run.ticks <= 1800,
  );
  run.frames = run.frames.map((f, i) => {
    check(f._simulationStep === i);
    const pose = { _simulationStep: i };
    for (const [name, n] of Object.entries({
      state: 8,
      tcp: 3,
      object_positions: 3 * count,
      object_orientations: 4 * count,
    })) {
      const key = "observation." + name;
      check(vector(f[key], n));
      pose[key] = f[key];
    }
    const grasp = f["observation.grasped"]?.[0];
    check(typeof grasp === "boolean");
    pose["observation.grasped"] = [grasp];
    if (f.graspIndex !== undefined) {
      check(
        Number.isInteger(f.graspIndex) &&
          (grasp
            ? f.graspIndex >= 0 && f.graspIndex < count
            : f.graspIndex === -1),
      );
      pose.graspIndex = f.graspIndex;
    }
    if (vector(f.action, 8)) pose.action = f.action;
    return pose;
  });
  check(Array.isArray(run.commands));
  let end = 0,
    ms = 0;
  for (const c of run.commands) {
    check(c.simulationRate === undefined || [1, 4].includes(c.simulationRate));
    check(
      ["move", "open", "close"].includes(c.kind) &&
        c.tick === end &&
        Number.isInteger(c.endTick) &&
        c.endTick >= end,
    );
    check(
      Number.isFinite(c.elapsedMs) &&
        Number.isFinite(c.endMs) &&
        c.elapsedMs >= ms &&
        c.endMs >= c.elapsedMs,
    );
    end = c.endTick;
    ms = c.endMs;
  }
  check(end === run.ticks && ms <= run.elapsedMs);
  run.imported = true;
  run.analysis = analyzePilot(run);
  return run;
}
