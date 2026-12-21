import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { authoring as api } from "../dist/armature-authoring.mjs";
import { LIBRARY } from "../src/authoring/library.js";
import {
  getObjectSpec,
  createObjectVisual,
  addObjectCollisionShapes,
} from "../src/simulation/objects.js";
import { K1 as World, re as Body } from "../vendor/cannon-es.js";

const context = vm.createContext({ console: { warn() {}, log() {} } });
vm.runInContext(await readFile("vendor/three.min.js", "utf8"), context);
const T = context.THREE;
const library = api.discover().assets.library;
assert.equal(library.count, 207);
assert.equal(library.categories.length, 11);
assert.deepEqual(
  api.searchLibrary({ query: "cube 40mm" }).items.map((x) => x.type),
  ["lib_cube_40"],
);
assert.equal(api.searchLibrary({ role: "fixture" }).total, 68);
assert(
  api
    .searchLibrary({ maxGrip: 0.03 })
    .items.every((x) => x.role === "part" && x.grip <= 0.03),
);
assert.throws(() => api.searchLibrary({ offset: -1 }));
assert.deepEqual(
  api.searchLibrary({ query: "lib_tray_large" }).items[0].parts,
  LIBRARY.lib_tray_large.parts,
);
const all = [];
for (let offset = 0; offset < library.count; offset += 16)
  all.push(...api.searchLibrary({ offset }).items);
assert.deepEqual(all, library.items);
const scale = 1.2;
const project = JSON.parse(await readFile("examples/precision-packing.json"));
const base = {
  ...project,
  entities: [],
  task: { name: "Bench", blocks: [], stages: [] },
};
const add = (entity) =>
  api.patch(base, {
    revision: api.revision(base),
    operations: [{ op: "add", entity: { id: "test", ...entity } }],
  });
for (const { type, role, dimensions, shapes } of all) {
  const item = LIBRARY[type];
  const spec = getObjectSpec(type);
  const result = add({ type, scale });
  assert(result.ok, type + " " + JSON.stringify(result.errors));
  const entity = result.project.entities[0];
  assert.equal(entity.role, role);
  assert.equal(entity.position[1], (dimensions[1] * scale) / 2);
  assert.deepEqual(
    api.read(JSON.stringify(result.project)).project,
    result.project,
  );
  const body = new Body({ mass: role === "fixture" ? 0 : item.mass });
  addObjectCollisionShapes(body, spec, scale);
  body.updateAABB();
  assert.equal(body.shapes.length, shapes, type);
  const mesh = createObjectVisual(T, spec, item.color);
  mesh.scale.setScalar(scale);
  // The pinned CAD tessellation permits 20 microns of visual deviation.
  const visualTolerance = item.workcell ? 20e-6 * scale : 1e-6;
  const visual = new T.Box3().setFromObject(mesh);
  for (const [axis, index] of [
    ["x", 0],
    ["y", 1],
    ["z", 2],
  ]) {
    const extent = (dimensions[index] * scale) / 2;
    for (const [bound, tolerance] of [
      [body.aabb.upperBound[axis], 1e-6],
      [-body.aabb.lowerBound[axis], 1e-6],
      [visual.max[axis], visualTolerance],
      [-visual.min[axis], visualTolerance],
    ])
      assert(
        Math.abs(bound - extent) < tolerance,
        type + " " + axis + " " + bound + " vs " + extent,
      );
    assert(
      role === "fixture" ? body.invMass === 0 : body.inertia[axis] > 0,
      type,
    );
  }
  // A quarter-turn about Y exchanges X and Z bounds for all shapes.
  body.quaternion.setFromEuler(0, Math.PI / 2, 0);
  body.updateAABB();
  mesh.rotation.y = Math.PI / 2;
  const rotated = new T.Box3().setFromObject(mesh);
  for (const [axis, index] of [
    ["x", 2],
    ["z", 0],
  ]) {
    const half = (dimensions[index] * scale) / 2;
    assert(Math.abs(body.aabb.upperBound[axis] - half) < 1e-6, type);
    assert(Math.abs(rotated.max[axis] - half) < visualTolerance, type);
  }
  if (item.workcell) {
    const exact = api.searchLibrary({ query: type }).items[0];
    assert.deepEqual(exact.workcell, item.workcell);
    assert.deepEqual(exact.workcell.grasp.closing, [0, 0, 1]);
    assert.equal(exact.workcell.grasp.span, dimensions[2]);
    assert.equal(
      mesh.children.reduce((n, m) => n + m.geometry.index.count / 3, 0) > 100,
      true,
    );
    for (const [i, axis] of ["x", "y", "z"].entries())
      assert(
        Math.abs(
          body.inertia[axis] - item.moments[i] * item.mass * scale ** 2,
        ) < 1e-12,
      );
    continue;
  }
  if (!item.parts) continue;
  for (const [i, a] of item.parts.entries()) {
    assert(a.size.every((n) => n > 0));
    for (const b of item.parts.slice(i + 1))
      assert(
        a.offset.some(
          (v, k) =>
            Math.abs(v - b.offset[k]) + 1e-10 >= (a.size[k] + b.size[k]) / 2,
        ),
        type + " overlaps",
      );
  }
  if (role === "fixture") continue;
  const volumes = item.parts.map((p) => p.size.reduce((v, n) => v * n, 1));
  const volume = volumes.reduce((a, b) => a + b);
  for (let axis = 0; axis < 3; axis++) {
    const mean =
      item.parts.reduce((sum, p, i) => sum + p.offset[axis] * volumes[i], 0) /
      volume;
    assert(Math.abs(mean) < 1e-9, type + " unbalanced");
    const cross =
      item.parts.reduce(
        (sum, p, i) =>
          sum + p.offset[axis] * p.offset[(axis + 1) % 3] * volumes[i],
        0,
      ) / volume;
    assert(Math.abs(cross) < 1e-10, type + " off-diagonal inertia");
  }
}
assert(!add({ type: "lib_tote_small", role: "part" }).ok);
assert(!add({ type: "lib_cube_40", dimensions: [0.05, 0.04, 0.04] }).ok);
const swapped = api.patch(project, {
  revision: api.revision(project),
  operations: [
    {
      op: "update",
      id: "tray",
      changes: { type: "lib_tray_medium", position: [0.19, 0.012, 0] },
    },
    { op: "update", id: "seat", changes: { position: [0.19, 0.006, 0] } },
  ],
});
assert(swapped.ok, JSON.stringify(swapped.errors));
assert.deepEqual(
  swapped.project.entities.find((e) => e.id === "tray").dimensions,
  LIBRARY.lib_tray_medium.dims,
);
const evaluate = (request) =>
  JSON.parse(
    execFileSync(process.execPath, ["dist/armature-experiment.mjs"], {
      input: JSON.stringify(request),
      stdio: ["pipe", "pipe", "pipe"],
    }),
  );
const result = evaluate({ op: "run", project });
assert.equal(result.result.status, "succeeded");
assert.equal(result.result.steps, 533);
assert(
  result.result.results[4].predicates.some(
    (p) => p.kind === "contact" && p.pass,
  ),
);
const warning = result.diagnostics.find((x) => x.code === "fixture_clearance");
assert.equal(warning.otherId, "tray");
assert.equal(warning.gapM, 0.018);
console.log(
  "PASS all library assets, bounds, mass properties, search, fixed roles, export and physical tray contact.",
);

const industrial = JSON.parse(
  await readFile("examples/industrial-packing.json"),
);
assert.equal(
  evaluate({ op: "run", project: industrial }).result.status,
  "succeeded",
);
for (const size of ["small", "medium", "large"]) {
  const plate = LIBRARY["lib_mount_" + size];
  for (const side of [-1, 1]) {
    const x = side * (plate.dims[0] / 2 - 0.02);
    assert(Math.abs(x / 0.05 - Math.round(x / 0.05)) < 1e-8);
    assert(
      !plate.parts.some(
        (p) =>
          Math.abs(p.offset[0] - x) < p.size[0] / 2 &&
          Math.abs(p.offset[2]) < p.size[2] / 2,
      ),
    );
  }
}
assert.deepEqual(api.evaluateFastening("bolt", [360, 360, -180]), {
  angle: 540,
  turns: 1.5,
  depth: 2.25,
  gap: 6.75,
  seated: false,
});
assert.equal(api.evaluateFastening("bolt", [360 * 5]).seated, false);
assert.equal(api.evaluateFastening("bolt", [360 * 6]).seated, true);
assert.equal(api.evaluateFastening("screw", [-90, 1440]).seated, true);
assert.equal(api.evaluateFastening("screw", [2000, -90]).gap, 0.25);
assert.throws(() => api.evaluateFastening("screw", [NaN]));
assert.throws(() => api.evaluateFastening("unknown", []));

// Probe the same centered, offset and oversized pin pairs as Workcell Parts.
for (const [id, spec] of Object.entries(LIBRARY)) {
  const bore = spec.workcell?.features.bore_m;
  if (!bore) continue;
  for (const delta of [-2, 2]) {
    const world = new World();
    const ring = new Body({ mass: 0 }),
      pin = new Body({ mass: 0.01 });
    addObjectCollisionShapes(ring, getObjectSpec(id), 1);
    addObjectCollisionShapes(
      pin,
      getObjectSpec("lib_wc_pin_" + (Math.round(bore * 10000) + delta) + "_32"),
      1,
    );
    world.addBody(ring);
    world.addBody(pin);
    function contact(offset, y) {
      pin.position.set(offset, y, 0);
      const hits = [];
      world.narrowphase.getContacts([ring], [pin], world, hits, [], [], []);
      return hits.length > 0;
    }
    if (delta < 0) {
      for (let k = 0; k <= 24; k++)
        assert(
          !contact(0, (0.017 + spec.height / 2) * (1 - k / 24)),
          id + " clear",
        );
      assert(contact(0.00035, 0), id + " lateral interference");
    } else assert(contact(0, 0), id + " oversized");
  }
}
