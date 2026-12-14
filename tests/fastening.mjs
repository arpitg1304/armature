import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { authoring as api } from "../dist/armature-authoring.mjs";
import { advanceSpindle } from "../src/authoring/driver.js";
import { createObjectVisual } from "../src/simulation/objects.js";
import vm from "node:vm";

const patch = (p, ...operations) =>
  api.patch(p, { revision: api.revision(p), operations });
const add = (id, type, position, extra = {}) => ({
  op: "add",
  entity: { id, type, position, ...extra },
});
function run(project) {
  const out = spawnSync(process.execPath, ["dist/armature-experiment.mjs"], {
    input: JSON.stringify({ op: "run", project }),
    encoding: "utf8",
  });
  return JSON.parse(out.stdout);
}
const bolt = JSON.parse(await readFile("examples/fasten-bolt.json"));
const empty = {
  ...bolt,
  entities: [],
  task: { ...bolt.task, blocks: [], stages: [] },
};
for (const [type, turns, depth] of [
  ["bolt", 6, 9],
  ["screw", 4, 4],
]) {
  const sample = JSON.parse(
    await readFile("examples/fasten-" + type + ".json"),
  );
  const project = patch(
    {
      ...empty,
      name: sample.name,
      task: { ...empty.task, name: sample.task.name },
    },
    add("driver", "lib_driver_" + type, [-0.04, 0.009, 0.17]),
    add("plate", "lib_plate_" + type, [0.095, 0.013, 0]),
    add("tray", "lib_tray_array", [0.09, 0.008, -0.17]),
    {
      op: "loadArray",
      fixture: "tray",
      type: "lib_cube_20",
      id: "stock",
      count: 4,
    },
    {
      op: "skill",
      kind: "fasten",
      id: "tighten",
      object: "driver",
      target: "plate",
    },
  );
  assert.deepEqual(project.project, sample);
  const report = run(sample);
  assert(report.ok, JSON.stringify(report.errors));
  assert.deepEqual(report.diagnostics, []);
  const state = report.result.fastening.tighten;
  assert(state.parked && !state.latched);
  assert.deepEqual(
    report.result.events
      .filter((e) => e.type === "fastener-seated")
      .map((e) => e.slot),
    [1, 4, 2, 3],
  );
  assert(
    state.holes.every(
      (h) => h.seated && h.turns === turns && h.depth === depth,
    ),
  );
  assert.equal(state.spindle, 4 * turns * 360);
  console.log(type, report.result.steps, "ticks", turns, "turns per hole");
}
const hole = api.evaluateFastening("bolt", []);
const engaged = {
  latched: true,
  closed: true,
  cosine: 1,
  axial: 0,
  lateral: 0,
};
for (const error of [
  { closed: false },
  { latched: false },
  { axial: 0.002 },
  { lateral: 0.002 },
  { cosine: 0.99 },
  { cosine: NaN },
]) {
  assert.deepEqual(
    advanceSpindle("bolt", hole, 2160, { ...engaged, ...error }),
    hole,
  );
}
assert(!advanceSpindle("bolt", hole, 0, engaged).seated);
assert(!advanceSpindle("bolt", hole, 2159, engaged).seated);
const mismatch = structuredClone(bolt);
mismatch.entities[0].type = "lib_driver_screw";
assert(!api.validate(mismatch, { executable: true }).ok);
const interrupted = structuredClone(bolt);
interrupted.task.stages[2].timeout = 1;
interrupted.task.stages[2].retries = 0;
const failed = run(interrupted);
assert(!failed.ok && failed.result.fastening.tighten.holes[0].gap > 0);
const blocked = patch(
  bolt,
  add("blocker", "box", [0.044, 0.07, -0.039], {
    role: "fixture",
    dimensions: [0.03, 0.04, 0.03],
  }),
);
assert(blocked.ok);
const obstruction = run(blocked.project);
assert.match(obstruction.result.reason, /envelope intersects blocker/);
const recipe = {
  rows: 2,
  columns: 3,
  pitchX: 0.04,
  pitchZ: 0.04,
  width: 0.026,
  depth: 0.026,
  height: 0.016,
  floor: 0.006,
};
const custom = patch(
  empty,
  add("nest", "machined", [0.12, 0.008, 0.1], { recipe, rotation: [0, 90, 0] }),
);
assert(custom.ok, JSON.stringify(custom.errors));
const fill = {
  op: "loadArray",
  fixture: "nest",
  type: "lib_cube_20",
  id: "fill",
};
const filled = patch(custom.project, fill);
assert(filled.ok);
assert.equal(filled.project.entities.length, 7);
assert(Math.abs(filled.project.entities[1].position[2] - 0.14) < 1e-8);
assert(!patch(filled.project, { ...fill, id: "again" }).ok);
assert(!patch(custom.project, { ...fill, count: 7 }).ok);
assert(!patch(custom.project, { ...fill, type: "lib_cube_40" }).ok);
for (const bad of [
  { rows: 0 },
  { width: 0.039 },
  { columns: 9 },
  { radius: 0.05 },
  { floor: 0.015 },
  { pitchX: NaN },
])
  assert.throws(() => api.machineGrid({ ...recipe, ...bad }));
const ctx = vm.createContext({ console: { warn() {} } });
vm.runInContext(await readFile("vendor/three.min.js", "utf8"), ctx);
const T = ctx.THREE;
for (const round of [false, true]) {
  const spec = api.machineGrid({ ...recipe, round, floor: 0 });
  const mesh = createObjectVisual(T, spec, "#eeeeee");
  mesh.updateMatrixWorld(true);
  const hit = (x, z) =>
    new T.Raycaster(
      new T.Vector3(x, 0.1, z),
      new T.Vector3(0, -1, 0),
    ).intersectObject(mesh, true).length;
  for (const [x, , z] of spec.grid.slots) {
    assert.equal(hit(x, z), 0);
    assert(hit(x + 0.017, z) > 0);
    assert.equal(hit(x + 0.011, z + 0.011) > 0, round);
    assert(
      !spec.parts.some(
        (p) =>
          Math.abs(p.offset[0] - x) < p.size[0] / 2 &&
          Math.abs(p.offset[2] - z) < p.size[2] / 2,
      ),
    );
  }
}
console.log(
  "PASS agent projects, engagement, obstruction, bounded array loads and machined cross sections",
);
const pads = { width: 0.028, thickness: 0.009, length: 0.046 };
const padded = patch(bolt, { op: "configure", changes: { fingerPads: pads } });
assert(padded.ok);
const withPads = run(padded.project);
assert(withPads.ok, JSON.stringify(withPads.errors));
assert.equal(withPads.result.fastening.tighten.flange, "panda_hand");
assert(
  !patch(bolt, {
    op: "configure",
    changes: { fingerPads: { ...pads, width: 0 } },
  }).ok,
);
const { build } = await import("esbuild");
const bundle = await build({
  stdin: {
    contents: `import {RobotEnvironment} from "./src/simulation/environment.js";import {syncPadMeshes} from "./src/robots/finger-pads.js";globalThis.runtime={RobotEnvironment,syncPadMeshes};`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "iife",
  loader: { ".b64": "text" },
});
Object.assign(ctx, { atob, TextDecoder, TextEncoder, performance });
vm.runInContext(bundle.outputFiles[0].text, ctx);
const env = new ctx.runtime.RobotEnvironment(T, "panda");
env.reset({
  composition: padded.project,
  physicsMode: "kinematic",
  maxSteps: 3000,
});
ctx.runtime.syncPadMeshes(T, env);
for (const proxy of env.proxies.filter((p) => p.kind.startsWith("finger"))) {
  const mesh = proxy.link.getObjectByName("custom-pad");
  const shape = proxy.body.shapes[0];
  assert.equal(mesh.geometry.parameters.width, pads.width);
  assert.equal(shape.halfExtents.x * 2, pads.width);
  assert.equal(shape.halfExtents.y * 2, pads.thickness);
  assert.equal(shape.halfExtents.z * 2, pads.length);
  assert(mesh.position.distanceTo(proxy.offset) < 1e-9);
}
for (let i = 0; i < 310; i++) env.step(env.taskRunner.action());
const before = env.frame();
assert(before.fastening.tighten.latched);
before.fastening.tighten.holes[0].angle = 0;
assert(env.frame().fastening.tighten.holes[0].angle > 0);
env.reset({ composition: bolt, physicsMode: "kinematic", maxSteps: 3000 });
ctx.runtime.syncPadMeshes(T, env);
assert.equal(env.frame().fastening, undefined);
assert(!env.fingers.some((j) => j.link.getObjectByName("custom-pad")));
console.log(
  "PASS Panda pad geometry, tool frame, detached telemetry and reset",
);
