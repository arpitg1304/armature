import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { authoring as api } from "../dist/armature-authoring.mjs";
import vm from "node:vm";
import { build } from "esbuild";

const seed = JSON.parse(
  await readFile("tests/fixtures/authoring-v1.json", "utf8"),
);
const original = JSON.stringify(seed);
const patch = (operations, project = seed) =>
  api.patch(project, { revision: api.revision(project), operations });
assert.equal(api.revision(seed), api.revision(original));
assert.equal(
  api.revision(seed),
  api.revision(Object.fromEntries(Object.entries(seed).reverse())),
);
const pick = {
  op: "pickPlace",
  id: "transfer",
  object: "part-1",
  target: "target-1",
};
const ops = [
  { op: "clearTask" },
  { op: "remove", id: "part-1" },
  { op: "remove", id: "target-1" },
  { op: "configure", changes: { seed: 7, name: "Test bench" } },
  { op: "add", entity: { id: "part-1", position: [0.02, 0.02, 0] } },
  {
    op: "add",
    entity: { id: "target-1", role: "zone", position: [0.19, 0, 0] },
  },
  {
    op: "clone",
    id: "part-1",
    newId: "obstacle",
    changes: { role: "fixture", position: [0, 0.02, 0.5] },
  },
  {
    op: "update",
    id: "obstacle",
    changes: { friction: 1.1, color: "#9366ab" },
  },
  { op: "configureTask", changes: { name: "Place the block" } },
  pick,
  {
    op: "updateStage",
    id: "transfer-1",
    changes: { retries: 2, recovery: "transfer-0" },
  },
];
const result = patch(ops);
assert.equal(result.ok, true, JSON.stringify(result.errors));
assert.deepEqual(result, patch(ops));
assert.equal(result.project.entities[2].friction, 1.1);
assert.equal(result.project.task.stages.length, 6);
assert.equal(result.revision, api.revision(result.project));
assert.notEqual(result.revision, api.revision(seed));
assert(
  result.changes.some((c) => c.path === "/entities/2" && c.before === null),
);
assert.equal(
  api.patch(result.project, { revision: api.revision(seed), operations: ops })
    .errors[0].code,
  "stale_revision",
);
assert.deepEqual(
  patch([{ op: "removeSkill", id: "pick-1" }]).project.task.stages,
  [],
);
assert.equal(
  patch([
    { op: "addStage", stage: { id: "pause", kind: "wait" }, before: "stage-0" },
  ]).project.task.stages[0].id,
  "pause",
);
assert.equal(
  patch([
    {
      op: "skill",
      kind: "push",
      id: "slide",
      object: "part-1",
      target: "target-1",
    },
  ]).project.task.stages.at(-2).kind,
  "settlePush",
);
for (const [op, code] of [
  [{ op: "remove", id: "part-1" }, "task_incomplete"],
  [
    { op: "update", id: "part-1", changes: { id: "renamed" } },
    "invalid_operation",
  ],
  [{ op: "add", entity: { id: "part-1" } }, "duplicate_id"],
  [{ op: "removeStage", id: "stage-4" }, "invalid_skill_order"],
  [
    { op: "updateStage", id: "stage-2", changes: { retries: 9 } },
    "out_of_range",
  ],
  [
    { op: "updateStage", id: "stage-1", changes: { recovery: "stage-5" } },
    "invalid_recovery",
  ],
  [
    {
      op: "addStage",
      stage: { id: "invalid", kind: "lift", object: "part-1" },
    },
    "missing_grasp",
  ],
  [
    { op: "configure", changes: JSON.parse('{"__proto__":null}') },
    "invalid_operation",
  ],
  [{ op: ["clearTask"] }, "invalid_operation"],
  [null, "invalid_operation"],
]) {
  const invalid = patch([{ op: "configure", changes: { seed: 123 } }, op]);
  assert(!invalid.ok && !invalid.project && !invalid.changes.length);
  assert(
    invalid.errors.some((e) => e.code === code),
    JSON.stringify(invalid.errors),
  );
}
assert.equal(JSON.stringify(seed), original);

// Match the seeded physical trial from tests/authored.mjs, using only JSON
// operations to construct the task. The runner must verify the release.
const bundle = await build({
  stdin: {
    contents: `import {RobotEnvironment} from './src/simulation/environment.js'; import {projectFromEnvironment} from './src/authoring/project.js';globalThis.sim={RobotEnvironment,projectFromEnvironment};`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "iife",
  loader: { ".b64": "text" },
});
const context = vm.createContext({
  console: { log() {}, warn() {} },
  atob,
  TextDecoder,
  TextEncoder,
  performance,
});
vm.runInContext(
  (await readFile("vendor/three.min.js", "utf8")) + bundle.outputFiles[0].text,
  context,
);
const env = new context.sim.RobotEnvironment(context.THREE, "ur5e");
env.reset({
  robotId: "ur5e",
  task: "kit",
  object: "blocks",
  objectCount: 1,
  seed: 1,
  physicsMode: "kinematic",
});
const trial = patch([pick], context.sim.projectFromEnvironment(env));
assert(trial.ok, JSON.stringify(trial.errors));
env.reset({
  composition: trial.project,
  physicsMode: "kinematic",
  maxSteps: 3000,
});
let output;
for (let i = 0; i < 3000; i++) {
  output = env.step(env.taskRunner.action());
  if (output.terminated || output.truncated) break;
}
assert.equal(output.info.authoredTask.status, "succeeded");
assert.equal(output.info.authoredTask.results.length, 6);
assert(output.terminated && !output.truncated);
const release = trial.project.task.stages[4];
const passes = (label) =>
  env.taskRunner.evaluate(release).find((c) => c.label === label).pass;
assert(passes("Position error") && passes("Gripper released"));
env.objects[0].position.x += 0.1;
assert(!passes("Position error"));
env.objects[0].position.x -= 0.1;
Object.defineProperty(env, "isOpen", { value: false });
assert(!passes("Gripper released"));
console.log(
  "PASS deterministic scene and task patches, stale revisions, atomic validation, and six-stage UR5e pick and place in",
  env.steps,
  "ticks",
);

import { sortingExample } from "../scripts/sorting-example.js";
const demo = patch(sortingExample(seed));
assert(demo.ok, JSON.stringify(demo.errors));
const panda = new context.sim.RobotEnvironment(context.THREE, "panda");
panda.reset({
  composition: demo.project,
  robotId: "panda",
  physicsMode: "kinematic",
  maxSteps: 3600,
});
for (let i = 0; i < 3600; i++) {
  output = panda.step(panda.taskRunner.action());
  if (output.terminated || output.truncated) break;
}
console.log("Panda sorting", panda.steps, output.info.authoredTask.status);
if (output.info.authoredTask.status !== "succeeded")
  console.log(JSON.stringify(output.info.authoredTask).slice(0, 520));
assert.equal(output.info.authoredTask.status, "succeeded");

// One second is shorter than the approach. Both retries must be exhausted.
const missed = patch(
  [{ op: "updateStage", id: "move-coral-0", changes: { timeout: 1 } }],
  demo.project,
);
assert(missed.ok, JSON.stringify(missed.errors));
panda.reset({
  composition: missed.project,
  robotId: "panda",
  physicsMode: "kinematic",
  maxSteps: 3600,
});
for (let i = 0; i < 200; i++) {
  output = panda.step(panda.taskRunner.action());
  if (output.terminated || output.truncated) break;
}
const failure = output.info.authoredTask;
assert.equal(failure.stageId, "move-coral-0");
assert.equal(failure.status, "failed");
assert.match(failure.reason, /both fingers contact selected object/i);
assert.equal(failure.results[0].attempts, 3);
assert.equal(failure.events.filter((e) => e.type === "retry").length, 2);
console.log("PASS missed grasp exhausted exactly two retries", failure.reason);

// Scripted predicates constrain real rollouts and are independent of placement-v1.
const object = "part-1",
  target = "target-1";
const condition = (kind, extra = {}) => ({ kind, object, ...extra });
const update = (id, changes) => ({ op: "updateStage", id, changes });
const guarded = patch([
  update("stage-0", {
    preconditions: [condition("settled")],
    success: [condition("holding")],
  }),
  update("stage-1", {
    preconditions: [condition("holding")],
    success: [condition("minHeight", { metres: 0.08 })],
  }),
  update("stage-4", {
    success: [condition("released"), condition("atTarget", { target })],
  }),
  update("stage-5", {
    failure: [condition("maxDisplacement", { metres: 0.3, not: true })],
  }),
]);
assert(guarded.ok, JSON.stringify(guarded.errors));
const exercise = (project, maxSteps = 1200) => {
  panda.reset({
    composition: project,
    robotId: "panda",
    physicsMode: "kinematic",
    maxSteps,
  });
  for (let tick = 0; tick < maxSteps; tick++) {
    const result = panda.step(panda.taskRunner.action());
    if (result.terminated || result.truncated) return result.info.authoredTask;
  }
  assert.fail("Runner did not stop");
};
const guardedRun = exercise(guarded.project);
assert.equal(guardedRun.status, "succeeded", JSON.stringify(guardedRun));
assert.equal(guardedRun.results[0].predicates[0].phase, "preconditions");
assert.equal(guardedRun.results[0].predicates[1].phase, "success");
assert(guardedRun.results[4].predicates.every((check) => check.pass));
assert.equal(guardedRun.results[5].predicates[0].phase, "failure");
const graspBlocked = patch(
  [update("stage-0", { preconditions: [condition("holding")], retries: 2 })],
  guarded.project,
);
const rejected = exercise(graspBlocked.project);
assert.equal(rejected.stageId, "stage-0");
assert.equal(rejected.status, "failed");
assert.equal(rejected.events.at(-1).step, 0);
assert.equal(rejected.results[0].predicate.phase, "preconditions");
assert.equal(rejected.results[0].retriesUsed, 2);
assert.equal(rejected.results[0].attempts, 3);
panda.reset({ composition: graspBlocked.project, controller: "external" });
const independentGoal = panda.policyEvaluator.objective;
panda.reset({ composition: seed, controller: "external" });
assert.deepEqual(panda.policyEvaluator.objective, independentGoal);

const waitStage = (id, extra = {}) => ({
  op: "addStage",
  stage: { id, kind: "wait", hold: 0, ...extra },
});
const reset = { op: "clearTask" };
const interrupted = patch([
  reset,
  waitStage("entry"),
  waitStage("watch", {
    failure: [condition("settled")],
    retries: 2,
    recovery: "entry",
  }),
]);
const stopped = exercise(interrupted.project);
assert.equal(stopped.stageId, "watch");
assert.equal(stopped.status, "failed");
assert.match(stopped.reason, /Failure condition.*settled/);
assert.equal(stopped.results[0].attempts, 3);
assert.equal(stopped.results[0].retriesUsed, 0);
assert.equal(stopped.results[1].attempts, 3);
assert.equal(stopped.results[1].retryLimit, 2);
assert.equal(stopped.events.at(-1).predicate.phase, "failure");
assert.equal(stopped.events.at(-1).step, 6);
const unmet = patch([
  reset,
  waitStage("watch", {
    success: [condition("atTarget", { target })],
    timeout: 1,
  }),
]);
const expired = exercise(unmet.project);
assert.equal(expired.status, "failed");
assert.equal(expired.results[0].predicate.phase, "success");
assert.match(expired.reason, /Success condition unmet/);

const changedSkill = patch([
  { op: "clone", id: target, newId: "second" },
  { op: "updateSkill", id: "pick-1", changes: { target: "second" } },
  waitStage("initial"),
  { op: "moveStage", id: "initial", before: "pick-1" },
]);
assert(changedSkill.ok, JSON.stringify(changedSkill.errors));
assert.equal(changedSkill.project.task.stages[0].id, "initial");
assert(
  changedSkill.project.task.stages.slice(1).every((s) => s.target === "second"),
);
const restored = patch(
  [{ op: "moveStage", id: "pick-1", before: "initial" }],
  changedSkill.project,
);
assert.equal(restored.project.task.stages.at(-1).id, "initial");

for (const [predicate, key] of [
  [condition("holding", { metres: 0.2 }), ""],
  [condition("atTarget"), "/target"],
  [condition("contact", { target }), "/target"],
  [condition("contact", { target: object }), "/target"],
  [condition("minHeight", { metres: -1 }), "/metres"],
  [condition("maxDisplacement", { metres: "0.1" }), "/metres"],
  [condition("released", { not: 1 }), "/not"],
  [condition("settled", { object: "missing" }), "/object"],
  [condition("arbitrary"), "/kind"],
]) {
  const invalid = patch([update("stage-2", { failure: [predicate] })]);
  assert(!invalid.ok && !invalid.project);
  assert(
    invalid.errors.some(
      (e) =>
        e.stageId === "stage-2" && e.path === "/task/stages/2/failure/0" + key,
    ),
    JSON.stringify(invalid.errors),
  );
}
assert(
  !patch([update("stage-1", { success: Array(9).fill(condition("holding")) })])
    .ok,
);
const unordered = structuredClone(seed);
unordered.task.stages.reverse();
assert(
  api
    .read(unordered, { executable: true })
    .errors.some(
      (e) => e.code === "invalid_skill_order" && e.stageId === "stage-5",
    ),
);
const infinite = patch([
  update("stage-0", { retries: -1, recovery: "stage-0" }),
]);
assert(
  infinite.errors.some(
    (e) => e.code === "out_of_range" && e.stageId === "stage-0",
  ),
);
console.log(
  "PASS typed predicates, stage diagnostics, shared skill edits, recovery bounds and placement-v1 isolation.",
);

const stackOnLibraryBox = patch([
  reset,
  {
    op: "add",
    entity: { id: "support", type: "lib_cube_75", position: [0.19, 0.0375, 0] },
  },
  { op: "skill", kind: "stack", object, target: "support", id: "stack" },
  update("stack-4", { success: [condition("contact", { target: "support" })] }),
]);
assert(stackOnLibraryBox.ok, JSON.stringify(stackOnLibraryBox.errors));
const stacked = exercise(stackOnLibraryBox.project);
assert.equal(stacked.status, "succeeded", stacked.reason);
const confirmed = panda.taskRunner
  .evaluate(stackOnLibraryBox.project.task.stages[4])
  .find((c) => c.phase === "success");
assert(confirmed.pass);
assert.equal(confirmed.value, "In contact");
console.log(
  "PASS Panda stacked a part on a library cube with measured contact in",
  panda.steps,
  "ticks.",
);

const sharedInput = patch([update("stage-2", { target: "wrong-zone" })]);
assert(
  sharedInput.errors.some(
    (e) => e.code === "shared_skill_input" && e.stageId === "stage-2",
  ),
);
const split = patch([
  {
    op: "addStage",
    stage: { id: "interrupted", kind: "wait" },
    before: "stage-1",
  },
]);
assert(
  split.errors.some(
    (e) => e.code === "invalid_skill_order" && e.stageId === "stage-1",
  ),
);
