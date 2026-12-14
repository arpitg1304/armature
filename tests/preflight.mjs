import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { build } from "esbuild";
import { sortingExample } from "../scripts/sorting-example.js";

const bundle = await build({
  stdin: {
    contents: `import {RobotEnvironment} from './src/simulation/environment.js';import {authoring} from './src/authoring/contract.js';import {preflight} from './src/authoring/preflight.js';globalThis.sim={RobotEnvironment,authoring,preflight};`,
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
  structuredClone,
});
vm.runInContext(
  (await readFile("vendor/three.min.js", "utf8")) + bundle.outputFiles[0].text,
  context,
);
const { RobotEnvironment, authoring, preflight } = context.sim;
const initial = JSON.parse(
  await readFile("tests/fixtures/authoring-v1.json", "utf8"),
);
const patch = (project, operations) => {
  const result = authoring.patch(project, {
    revision: authoring.revision(project),
    operations,
  });
  assert(result.ok, JSON.stringify(result.errors));
  return result.project;
};
const run = (project) => {
  const env = new RobotEnvironment(context.THREE, project.robotId);
  env.reset({
    robotId: project.robotId,
    composition: project,
    physicsMode: project.physicsMode,
    seed: project.seed,
    maxSteps: 3000,
  });
  const before = () =>
    JSON.stringify([
      project,
      env.observe(),
      env.frame(),
      env.taskRunner.snapshot(),
    ]);
  const snapshot = before();
  const result = preflight(context.THREE, env, project);
  assert.equal(before(), snapshot);
  return { env, ...result };
};
const demo = patch(initial, sortingExample(initial));
const good = run(demo);
assert.equal(good.diagnostics.length, 0, JSON.stringify(good.diagnostics));
const bad = patch(initial, [
  {
    op: "clone",
    id: "part-1",
    newId: "collision",
    changes: { name: "Duplicate" },
  },
  { op: "update", id: "target-1", changes: { position: [1.2, 0, 0.4] } },
]);
const broken = run(bad);
const find = (result, code) => result.diagnostics.find((d) => d.code === code);
const overlap = find(broken, "spawn_overlap");
assert.equal(
  overlap?.entityId,
  "collision",
  JSON.stringify(broken.diagnostics),
);
assert.equal(overlap.otherId, "part-1");
assert.equal(overlap.tick, 0);
const reach = find(broken, "unreachable_target");
assert.equal(reach?.entityId, "target-1");
assert(reach.stageId && reach.distanceM > reach.maxReachM);
assert.equal(find(broken, "camera_coverage").severity, "warning");
assert.equal(broken.repairs.length, 1);
const fixed = run(patch(bad, broken.repairs[0].operations));
assert.equal(fixed.diagnostics.length, 0, JSON.stringify(fixed.diagnostics));
let output;
for (let i = 0; i < 3000; i++) {
  output = fixed.env.step(fixed.env.taskRunner.action());
  if (output.terminated || output.truncated) break;
}
assert.equal(
  output.info.authoredTask.status,
  "succeeded",
  output.info.authoredTask.reason,
);
const obstacle = run(
  patch(initial, [
    {
      op: "add",
      entity: {
        id: "divider",
        type: "box",
        role: "fixture",
        position: [0.065, 0.02, 0],
      },
    },
  ]),
);
assert.equal(find(obstacle, "fixture_clearance")?.otherId, "divider");
const wall = run(
  patch(initial, [
    {
      op: "add",
      entity: {
        id: "wall",
        type: "box",
        role: "fixture",
        position: [0.11, 0.155, 0],
        dimensions: [0.01, 0.31, 0.1],
      },
    },
  ]),
);
assert.equal(find(wall, "fixture_clearance")?.stageId, "stage-2");
const wide = run(
  patch(initial, [
    {
      op: "update",
      id: "part-1",
      changes: { scale: 2.5, position: [0.02, 0.05, 0] },
    },
  ]),
);
assert.equal(find(wide, "gripper_limit")?.severity, "error");
const buried = run(
  patch(initial, [
    { op: "update", id: "part-1", changes: { position: [0, 0.01, 0] } },
  ]),
);
assert.equal(find(buried, "below_table")?.depthM, 0.01);
const socket = run(
  patch(initial, [
    {
      op: "add",
      entity: {
        id: "hole",
        role: "fixture",
        type: "socket",
        position: [-0.1, 0.025, 0.15],
        hole: 0.034,
        dimensions: [0.09, 0.05, 0.09],
      },
    },
    {
      op: "add",
      entity: {
        id: "peg",
        type: "insertion_peg",
        position: [-0.1, 0.07, 0.15],
      },
    },
  ]),
);
assert(
  !find(socket, "spawn_overlap"),
  "Seated peg must not collide with the opening of a socket",
);
const stale = structuredClone(initial);
stale.entities.shift();
assert.equal(find(run(stale), "missing_skill_input")?.stageId, "stage-0");
const custom = run(
  patch(initial, [
    {
      op: "update",
      id: "part-1",
      changes: { dimensions: [0.065, 0.04, 0.04] },
    },
  ]),
);
assert(find(custom, "builtin_dimensions"));
const calibrated = JSON.parse(
  await readFile("examples/camera-transfer.json", "utf8"),
);
assert.equal(find(run(calibrated), "camera_coverage"), undefined);
const away = structuredClone(calibrated.cameras);
away.cameras[0].rotation = [90, 0, 0];
away.cameras[1].enabled = false;
const changed = patch(calibrated, [
  { op: "configure", changes: { cameras: away } },
]);
assert.equal(find(run(changed), "camera_coverage")?.camera, "overhead");
assert.notEqual(authoring.revision(changed), authoring.revision(calibrated));
for (const invalid of [
  { near: 1, far: 0.5 },
  { height: 240 },
  { rotation: [181, 0, 0] },
  { enabled: false },
  { id: "custom" },
  { mount: "body" },
  { unknown: true },
]) {
  const bad = structuredClone(away);
  Object.assign(bad.cameras[0], invalid);
  assert.equal(authoring.read({ ...calibrated, cameras: bad }).ok, false);
}
const outside = preflight(context.THREE, good.env, {
  ...demo,
  backend: "mujoco",
});
assert.equal(find(outside, "unsupported_backend")?.severity, "error");
console.log(
  "PASS preflight, deterministic repair, gripper and fixture checks, unchanged policy data, repaired task in",
  fixed.env.steps,
  "ticks",
);
