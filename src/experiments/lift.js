import { createSimulation } from "../simulation/backend.js";
import { CONTROL_HZ } from "../simulation/runtime.js";
import {
  checkpointFor,
  checkCompatibility,
  verifyTrace,
} from "./checkpoint.js";

const rig = "panda-transfer-v1";
const baseline = { liftSeconds: 2, fingerForceN: 20, offsetMm: 0 };
const grid = {
  liftSeconds: [1, 2, 3],
  fingerForceN: [0.1, 1, 20],
  offsetMm: [0, 15, 30],
};

function fields(obj, allowed) {
  if (
    !obj ||
    typeof obj !== "object" ||
    Array.isArray(obj) ||
    Object.keys(obj).some((k) => !allowed.includes(k))
  )
    throw Error(
      "Unexpected fields. Only development replay on dynamic Panda transfer is supported.",
    );
}
function seedValue(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw Error("Expected an unsigned 32-bit seed.");
  return seed;
}
function setup(seed) {
  return {
    robotId: "panda",
    task: "transfer",
    object: "blocks",
    objectCount: 1,
    physicsMode: "dynamic",
    contactModel: "legacy",
    physicsHz: 240,
    solverIterations: 100,
    randomize: true,
    seed: seedValue(seed),
    maxSteps: 540,
  };
}

function execute(env, stages, record) {
  const trace = [];
  for (const stage of stages) {
    const ticks = Math.round(stage.seconds * CONTROL_HZ);
    for (let i = 1; i <= ticks; i++) {
      const t = i / ticks,
        blend = t * t * (3 - 2 * t);
      const point = stage.from.map((x, j) => x + (stage.p[j] - x) * blend);
      const action = env.ik(new env.T.Vector3(...point), env.q, 18).q;
      action[env.n] = stage.width;
      const result = env.step(action);
      if (record)
        trace.push({
          action,
          result,
          stable: env.stable,
          bodies: env.objects.map((body) => [
            body.velocity.toArray(),
            body.angularVelocity.toArray(),
          ]),
        });
      if (env.terminated || env.truncated) return trace;
    }
  }
  return trace;
}

async function preLift(T, config, checkpoint, record = true) {
  const env = createSimulation(T, config.robotId);
  env.reset(config);
  const plan = env.expertPlan();
  const index = plan.findIndex((stage) => stage.name === "Lift");
  if (index < 1) throw Error("Missing lift phase.");
  const prefix = execute(env, plan.slice(0, index), record);
  if (checkpoint) await verifyTrace(checkpoint, prefix);
  return { env, prefix, stages: plan.slice(index), grasped: env.grasped };
}

function finish({ env, stages, grasped }, policy, record = false) {
  env.dynamics.setFingerForceLimit(policy.fingerForceN);
  stages[0].seconds = policy.liftSeconds;
  // Shift the destination along world X, maintaining continuous waypoints.
  for (const [i, stage] of stages.entries()) {
    if (i) stage.from = stages[i - 1].p.slice();
    if (["Transfer", "Lower", "Release", "Withdraw"].includes(stage.name))
      stage.p[0] += policy.offsetMm / 1000;
  }
  const trace = execute(env, stages, record);
  const errorMm = env.distance() * 1000;
  if (!Number.isFinite(errorMm)) throw Error("Non-finite trajectory.");
  return {
    trace,
    outcome: {
      seed: env.config.seed,
      policy,
      grasped,
      success: env.terminated,
      truncated: env.truncated,
      ticks: env.steps,
      errorMm,
    },
  };
}

export async function liftExperiment(T, request, progress) {
  const { op, checkpoint } = request;
  fields(request, [
    "op",
    "mode",
    ...(op === "checkpoint"
      ? ["seed"]
      : ["checkpoint", op === "resume" ? "policy" : "freshSeeds"]),
  ]);
  if (request.mode !== "development")
    throw Error("Checkpoints require development mode.");
  if (op === "checkpoint") {
    const config = setup(request.seed ?? 42);
    const run = await preLift(T, config);
    if (!run.grasped) throw Error("No bilateral grasp before lift.");
    const original = finish(run, baseline, true);
    const saved = await checkpointFor(rig, config, run.prefix, original.trace);
    const replay = finish(await preLift(T, config, saved), baseline, true);
    await verifyTrace(saved, replay.trace, true);
    return { checkpoint: saved, verified: true, baseline: original.outcome };
  }
  const config = setup(checkpoint?.config?.seed);
  await checkCompatibility(checkpoint, rig, config);
  const seeds =
    request.freshSeeds ?? [1, 2, 3].map((n) => (config.seed + n) >>> 0);
  if (
    !Array.isArray(seeds) ||
    seeds.length < 2 ||
    seeds.length > 10 ||
    new Set(seeds).size !== seeds.length ||
    seeds.includes(config.seed)
  )
    throw Error(
      "Supply 2–10 distinct fresh seeds excluding the checkpoint seed.",
    );
  seeds.forEach(seedValue);
  const replay = finish(await preLift(T, config, checkpoint), baseline, true);
  await verifyTrace(checkpoint, replay.trace, true);
  const common = {
    checkpointId: checkpoint.id,
    verified: true,
    baseline: replay.outcome,
  };
  if (op === "resume") {
    const policy = request.policy ?? baseline;
    fields(policy, Object.keys(grid));
    for (const [key, choices] of Object.entries(grid))
      if (!choices.includes(policy[key]))
        throw Error("Invalid policy value for " + key);
    return {
      ...common,
      outcome: request.policy
        ? finish(await preLift(T, config, checkpoint), policy).outcome
        : replay.outcome,
    };
  }
  const outcomes = [];
  for (const liftSeconds of grid.liftSeconds)
    for (const fingerForceN of grid.fingerForceN)
      for (const offsetMm of grid.offsetMm) {
        const policy = { liftSeconds, fingerForceN, offsetMm };
        outcomes.push(
          finish(await preLift(T, config, checkpoint), policy).outcome,
        );
        progress?.({ phase: "branch", completed: outcomes.length, total: 27 });
      }
  outcomes.sort(
    (a, b) =>
      Number(b.success) - Number(a.success) ||
      a.errorMm - b.errorMm ||
      a.ticks - b.ticks,
  );
  const selected = outcomes[0].policy;
  const validation = [];
  for (const seed of seeds) {
    validation.push(
      finish(await preLift(T, setup(seed), null, false), selected).outcome,
    );
    progress?.({
      phase: "validation",
      completed: validation.length,
      total: seeds.length,
    });
  }
  return { ...common, grid, outcomes, selected, validation };
}
