import { createSimulation } from "../simulation/backend.js";
import { CONTROL_HZ } from "../simulation/runtime.js";
import { readPilotReport } from "./pilot-import.js";
import { snapshot, gradePilot } from "./pilot-run.js";

// Validate against fresh physics. Command annotations and reported pass flags
// are never evidence of motion. Older exports have no contact identity.
export function pilotSkill(T, report) {
  if (!["transfer", "sort"].includes(report?.challenge))
    throw Error("Expected a Panda transfer or colour sorting report.");
  const run = readPilotReport(JSON.stringify(report));
  const env = createSimulation(T);
  env.reset(run.config);
  const spans = [];
  let held = null;
  for (const frame of run.frames) {
    const tick = frame._simulationStep;
    if (!frame.action) throw Error("Missing action at tick " + tick);
    if (tick) env.step(frame.action);
    const observed = snapshot(env);
    for (const [key, values] of Object.entries(observed)) {
      if (key === "graspIndex" && frame[key] === undefined) continue;
      const matches = Array.isArray(values)
        ? values.every((x, i) =>
            typeof x === "number"
              ? Math.abs(x - frame[key][i]) <= 1e-8
              : x === frame[key][i],
          )
        : values === frame[key];
      if (!matches)
        throw Error("Replay mismatch at tick " + tick + " for " + key);
    }
    const index = env.graspIndex;
    const tcp = observed["observation.tcp"];
    if (held && held.index !== index) held = null;
    if (index < 0) continue;
    const body = env.objects[index].position;
    if (!held) {
      held = {
        index,
        start: tick,
        end: tick,
        initialY: body.y,
        lift: 0,
        speeds: [],
        jawOffsets: [],
      };
      spans.push(held);
    } else {
      held.jawOffsets.push(env.objectSpecs[index].grip - env.q[env.n]);
      const last = run.frames[tick - 1]["observation.tcp"];
      const speed = CONTROL_HZ * Math.hypot(tcp[0] - last[0], tcp[2] - last[2]);
      if (speed > 0.02) held.speeds.push(speed);
      held.end = tick;
      held.lift = Math.max(held.lift, body.y - held.initialY);
    }
  }
  if (!gradePilot(env).success)
    throw Error("Replay failed the Pilot placement checks.");
  const carries = spans.filter((s) => s.lift >= 0.01 && s.speeds.length >= 3);
  const order = [...new Set(carries.map((s) => s.index))];
  if (order.length !== env.objects.length)
    throw Error("Expected a lifted transfer for every cube.");
  function medianMm(key) {
    const values = carries.flatMap((s) => s[key]).sort((a, b) => a - b);
    return Math.round(1000 * values[Math.floor(values.length / 2)]);
  }
  return {
    format: "armature-transfer-skill-v1",
    challenge: run.challenge,
    ticks: env.steps,
    simulatorHash: globalThis.ARMATURE_SIMULATOR_HASH,
    order,
    carryMmPerSecond: medianMm("speeds"),
    jawOffsetMm: medianMm("jawOffsets"),
    contacts: spans.map(({ index, start, end, lift }) => ({
      index,
      start,
      end,
      liftMm: Math.round(lift * 1000),
    })),
  };
}
