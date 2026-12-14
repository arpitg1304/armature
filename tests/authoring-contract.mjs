import { authoring as api } from "../dist/armature-authoring.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const read = async (name) => JSON.parse(await fs.readFile(name, "utf8"));
const fixture = await read("tests/fixtures/authoring-v1.json");
const catalog = api.discover();
assert.deepEqual(catalog, await read("dist/armature-catalog.json"));
assert.deepEqual(api.schema(), await read("dist/armature-project.schema.json"));
for (const robot of catalog.robots) {
  for (const joint of robot.joints) assert(joint.lower < joint.upper);
}
assert.equal(catalog.robots.length, 4);
assert.equal(catalog.skills.pickPlace.stages.length, 6);
catalog.skills.pickPlace.stages.length = 0;
assert.equal(api.discover().skills.pickPlace.stages.length, 6);
const clone = () => structuredClone(fixture);
const imported = clone();
const obj =
  "v 0 0 0\nv 0.04 0 0\nv 0 0.04 0\nv 0 0 0.04\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n";
imported.assets.mesh = {
  id: "mesh",
  format: "obj",
  data: btoa(obj),
  importOptions: { unit: "m", up: "y" },
};
Object.assign(imported.entities[0], {
  type: "glb",
  assetId: "mesh",
  collision: { kind: "box" },
});
for (const project of [fixture, imported]) {
  const result = api.read(JSON.stringify(project), { executable: true });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.project, project);
  result.project.entities[0].id = "modified";
  assert.equal(project.entities[0].id, "part-1");
}
const cases = [];
function invalid(edit, code, path, options) {
  const p = clone();
  edit(p);
  const report = api.validate(p, options);
  assert.equal(report.ok, false, JSON.stringify(report));
  assert(
    report.errors.some((e) => e.code === code && e.path === path && e.remedy),
    JSON.stringify(report),
  );
  cases.push([p, options ?? {}]);
}
invalid((p) => (p.version = 2), "unsupported_version", "/version");
invalid(
  (p) => p.entities.push(p.entities[0]),
  "duplicate_id",
  "/entities/2/id",
);
invalid(
  (p) => (p.task.stages[1].id = "stage-0"),
  "duplicate_id",
  "/task/stages/1/id",
);
invalid(
  (p) => (p.units = { position: "cm" }),
  "invalid_unit",
  "/units/position",
);
invalid(
  (p) => (p.entities[0].position[2] = 7),
  "out_of_range",
  "/entities/0/position/2",
);
invalid((p) => (p.physicsMode = "dynamic"), "unsupported_backend", "/backend", {
  backend: "mujoco",
});
invalid(
  (p) => {
    p.robotId = "so101";
    p.physicsMode = "dynamic";
  },
  "unsupported_mode",
  "/physicsMode",
);
invalid((p) => p.entities.pop(), "task_incomplete", "/task", {
  executable: true,
});
assert.equal(api.read("{bad").errors[0].code, "invalid_json");
invalid(
  (p) => (p.task.stages[0].recovery = "stage-4"),
  "invalid_recovery",
  "/task/stages/0/recovery",
);
invalid(
  (p) => (p.task.stages[0].blockId = "absent"),
  "missing_block",
  "/task/stages/0/blockId",
);
const badAsset = structuredClone(imported);
badAsset.assets.mesh.importOptions.unit = "cm2";
assert.equal(
  api.read(badAsset).errors[0].path,
  "/assets/mesh/importOptions/unit",
);
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  const result = await page.evaluate(
    async ({ fixture, imported, cases }) => {
      const { authoring, builder } = window.armature;
      builder.setMode("scene");
      const preset = builder.project;
      const original = authoring.read(preset);
      const snapshots = [];
      for (const project of [fixture, imported]) {
        await builder.loadProject(authoring.read(project).project);
        snapshots.push(authoring.read(builder.project));
      }
      return {
        preset,
        original,
        snapshots,
        schema: authoring.schema(),
        catalog: authoring.discover(),
        checks: cases.map(([p, o]) => authoring.validate(p, o)),
      };
    },
    { fixture, imported, cases },
  );
  assert.equal(
    result.original.ok,
    true,
    JSON.stringify(result.original.errors),
  );
  assert.deepEqual(result.original.project, result.preset);
  assert.deepEqual(result.schema, api.schema());
  assert.deepEqual(result.catalog, api.discover());
  assert.deepEqual(
    result.checks,
    cases.map(([p, o]) => api.validate(p, o)),
  );
  for (const [i, snap] of result.snapshots.entries()) {
    assert(snap.ok, JSON.stringify(snap.errors));
    const expected = [fixture, imported][i];
    assert.deepEqual(snap.project.task, expected.task);
    assert.deepEqual(snap.project.entities, expected.entities);
    if (i)
      assert.equal(snap.project.assets.mesh.data, imported.assets.mesh.data);
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS AC-01 schema and catalog, browser and Node parity, v1 projects, embedded OBJ and validation diagnostics",
  );
} finally {
  await browser.close();
}
