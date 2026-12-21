import { hash } from "../experiments/hash.js";
import { liftExperiment } from "../experiments/lift.js";
import { authoring } from "./contract.js";
import { authoredConfig } from "./config.js";
import { preflight } from "./preflight.js";
import { RobotEnvironment, seededRandom } from "../simulation/environment.js";
import { getRobotModel } from "../robots/models.js";

const empty = () => ({
  format: "armature-project",
  version: 1,
  name: "New workcell",
  robotId: "panda",
  physicsMode: "kinematic",
  seed: 1,
  sceneTheme: "kitting",
  entities: [],
  assets: {},
  task: { name: "New task", protectDistractors: true, blocks: [], stages: [] },
});
export function invalid(message, path = "", code = "invalid_request") {
  return {
    ok: false,
    errors: [
      { code, path, message, remedy: "Check the operation and input fields." },
    ],
    warnings: [],
  };
}
const modelHashes = new Map();
function modelHash(id) {
  if (!modelHashes.has(id)) modelHashes.set(id, hash(getRobotModel(id).asset));
  return modelHashes.get(id);
}
async function provenance(project, config, op) {
  const assets = await Promise.all(
    Object.entries(project.assets ?? {}).map(async ([id, asset]) => [
      id,
      await hash(Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0))),
    ]),
  );
  const { robotId, physicsMode, seed, maxSteps, contactModel } = config;
  const manifest = {
    version: 1,
    op,
    engine: "cannon",
    robotId,
    physicsMode,
    contactModel,
    seed,
    maxSteps,
    projectHash: await hash(project),
    assetHashes: Object.fromEntries(assets),
    modelHash: await modelHash(robotId),
    simulatorHash: globalThis.ARMATURE_SIMULATOR_HASH,
  };
  return { ...manifest, runHash: await hash(manifest) };
}
function failure(project, result) {
  const index = result.stageIndex,
    stage = project.task.stages[index];
  const issue = {
    severity: "error",
    code: "task_failed",
    stageId: stage?.id ?? null,
    entityId: stage?.object ?? null,
    path: stage ? "/task/stages/" + index : "/task",
    tick: result.steps,
    message: result.reason,
    remedy:
      "Inspect the failed checks and the measured pose. Check grasp clearance and target placement.",
  };
  const repairs = [];
  if (stage && stage.timeout < 10 && result.elapsed >= stage.timeout) {
    issue.remedy =
      "The stage timed out. Test a longer timeout and check whether the motion can finish.";
    repairs.push({
      description: "Allow 10 seconds for " + stage.name,
      operations: [
        { op: "updateStage", id: stage.id, changes: { timeout: 10 } },
      ],
    });
  }
  return { issue, repairs };
}

export async function experiment(T, request, progress) {
  if (!request || typeof request !== "object" || Array.isArray(request))
    return invalid("Expected a JSON object.");
  if (["checkpoint", "resume", "branch"].includes(request.op)) {
    try {
      return {
        ok: true,
        errors: [],
        warnings: [],
        ...(await liftExperiment(T, request, progress)),
      };
    } catch (error) {
      return invalid(error.message, "/checkpoint");
    }
  }
  const {
    op,
    backend = "cannon",
    contactModel = "legacy",
    maxSteps,
    seed,
  } = request;
  if (
    ![
      "library",
      "catalog",
      "inspect",
      "validate",
      "patch",
      "preview",
      "run",
      "export",
    ].includes(op)
  )
    return invalid("Unknown authoring operation.", "/op");
  if (backend !== "cannon")
    return invalid(
      "Authored projects require Cannon.",
      "/backend",
      "unsupported_backend",
    );
  if (op === "library") {
    try {
      return {
        ok: true,
        errors: [],
        warnings: [],
        library: authoring.searchLibrary(request),
      };
    } catch (error) {
      return invalid(error.message);
    }
  }
  if (op === "catalog")
    return {
      ok: true,
      errors: [],
      warnings: [],
      catalog: authoring.discover(),
    };
  if (!("project" in request) && op !== "inspect")
    return invalid("A project is required.", "/project");
  if (
    seed !== undefined &&
    (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295)
  )
    return invalid("Use an unsigned 32-bit seed.", "/seed");
  if (
    maxSteps !== undefined &&
    (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 24000)
  )
    return invalid("Use 1 to 24000 ticks.", "/maxSteps");
  const input = "project" in request ? request.project : empty();
  // Fuse a revision-checked proposal and evaluation into one CLI request.
  // A correction may make an incomplete base executable.
  if (request.operations !== undefined && op !== "patch") {
    if (!["preview", "run"].includes(op))
      return invalid(
        "Operations require patch, preview or run.",
        "/operations",
      );
    const patched = authoring.patch(input, request);
    if (!patched.ok) return patched;
    const result = await experiment(T, {
      op,
      project: patched.project,
      contactModel,
      backend,
      maxSteps,
      seed,
    });
    return { ...result, baseRevision: request.revision };
  }
  const base = authoring.read(input, {
    executable: op === "run" || op === "validate",
  });
  if (!base.ok) return base;
  if (op === "patch") return authoring.patch(base.project, request);
  const { project } = base;
  if (
    !["legacy", "coupled"].includes(contactModel) ||
    (contactModel === "coupled" && project.physicsMode === "dynamic")
  )
    return invalid(
      "Use legacy contacts for dynamic mode. Coupled contacts require kinematic mode.",
      "/contactModel",
      "unsupported_mode",
    );
  const revision = authoring.revision(project);
  if (request.revision !== undefined && request.revision !== revision)
    return invalid(
      "Inspect the current revision first.",
      "/revision",
      "stale_revision",
    );
  if (op === "validate")
    return { ok: true, errors: base.errors, warnings: base.warnings, revision };
  if (op === "inspect") return { ...base, revision };
  const config = { ...authoredConfig(project), contactModel };
  if (seed !== undefined) config.seed = seed;
  if (maxSteps !== undefined) config.maxSteps = maxSteps;
  const manifest = await provenance(project, config, op);
  if (op === "export") return { ...base, revision, manifest };
  const env = new RobotEnvironment(T, project.robotId);
  env.reset(config);
  const { diagnostics, repairs } = preflight(T, env, project);
  const report = { ...base, revision, manifest, diagnostics, repairs };
  const blocking = diagnostics.filter((d) => d.severity === "error");
  if (blocking.length) return { ...report, ok: false, errors: blocking };
  if (op === "preview") return report;
  // Preflight may solve IK and query contacts. Start the rollout from a clean reset.
  env.reset(config);
  for (let tick = 0; tick < config.maxSteps; tick++) {
    const step = env.step(env.taskRunner.action());
    if (step.terminated || step.truncated) break;
  }
  const result = {
    ...env.taskRunner.snapshot(),
    steps: env.steps,
    objects: env.objects.map((body) => ({
      id: body.composerId,
      position: body.position.toArray(),
    })),
  };
  report.result = result;
  if (result.status !== "succeeded") {
    const detail = failure(project, result);
    report.ok = false;
    report.errors.push(detail.issue);
    diagnostics.push(detail.issue);
    repairs.push(...detail.repairs);
  }
  return report;
}

// Held-out trials use the same mass multiplier per ID across both candidates.
// Never return raw held-out inputs, seeds, states or diagnostics to the agent.
export async function compare(
  T,
  { project, candidate, trials = 2, maxSteps = 2400, contactModel = "legacy" },
) {
  if (
    !Number.isInteger(trials) ||
    trials < 1 ||
    trials > 3 ||
    !Number.isInteger(maxSteps) ||
    maxSteps < 1 ||
    maxSteps > 3600
  )
    return invalid("Comparison budget exceeded.");
  const seeds = globalThis.crypto.getRandomValues(new Uint32Array(trials));
  const stats = [];
  for (const source of [project, candidate]) {
    const input = authoring.read(source, { executable: true });
    if (!input.ok) return input;
    if (
      !["legacy", "coupled"].includes(contactModel) ||
      (contactModel === "coupled" && input.project.physicsMode === "dynamic")
    )
      return invalid(
        "Unsupported contact model for comparison.",
        "/contactModel",
        "unsupported_mode",
      );
    let passed = 0,
      blocked = 0,
      totalSteps = 0;
    for (const seed of seeds) {
      const varied = structuredClone(input.project);
      for (const item of varied.entities) {
        if (item.role !== "part") continue;
        const random = seededRandom(
          seed ^ parseInt(authoring.revision({ id: item.id }).slice(0, 8), 16),
        );
        item.mass = Math.min(
          5,
          Math.max(0.005, item.mass * (0.95 + random() * 0.1)),
        );
      }
      const report = await experiment(T, {
        op: "run",
        project: varied,
        seed,
        maxSteps,
        contactModel,
      });
      if (!report.result) blocked++;
      if (report.ok) passed++;
      totalSteps += report.result?.steps ?? 0;
    }
    stats.push({
      projectHash: await hash(input.project),
      modelHash: await modelHash(input.project.robotId),
      robotId: input.project.robotId,
      physicsMode: input.project.physicsMode,
      passed,
      blocked,
      totalSteps,
    });
  }
  return {
    ok: true,
    errors: [],
    warnings: [],
    engine: "cannon",
    contactModel,
    trials,
    maxSteps,
    simulatorHash: globalThis.ARMATURE_SIMULATOR_HASH,
    variation: "paired part mass ±5%",
    batchHash: await hash([...seeds]),
    baseline: stats[0],
    candidate: stats[1],
    passDelta: stats[1].passed - stats[0].passed,
  };
}
