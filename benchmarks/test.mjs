import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { authoring } from "../dist/armature-authoring.mjs";
import { placementObjective } from "../src/authoring/policy-objective.js";

const spec = JSON.parse(
  readFileSync(new URL("mixed-width-v1.json", import.meta.url)),
);
const cli = fileURLToPath(new URL("generate.mjs", import.meta.url));
const invoke = (...args) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
function generate(seed, ...args) {
  const r = invoke(spec.id, "--seed", String(seed), ...args);
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(r.stdout);
  assert.equal(p.seed, seed);
  assert.equal(p.robotId, spec.robotId);
  assert.equal(p.physicsMode, spec.physicsMode);
  assert.deepEqual(authoring.read(p, { executable: true }).project, p);
  return p;
}

function verify(project, count) {
  const goal = placementObjective(project);
  assert.equal(goal.kind, spec.objective);
  assert.equal(goal.holdTicks, spec.scoring.holdTicks);
  assert.equal(goal.goals.length, count);
  assert.equal(project.entities.length, count * 2);
  const widths = [];
  const byId = new Map(project.entities.map((e) => [e.id, e]));
  for (const { object, target, tolerance } of goal.goals) {
    const part = byId.get(object),
      zone = byId.get(target);
    const width = part.dimensions[0];
    widths.push(width);
    assert.equal(part.type, "box");
    assert.equal(part.role, "part");
    assert.deepEqual(part.dimensions, [width, width, width]);
    assert(width >= 0.025 && width <= 0.065);
    assert.equal(part.position[1], width / 2);
    assert(
      part.mass >= 650 * width ** 3 - 1e-6 &&
        part.mass <= 950 * width ** 3 + 1e-6,
    );
    assert(part.friction >= 0.7 && part.friction <= 1);
    assert.equal(zone.role, "zone");
    assert.equal(zone.color, part.color);
    assert.equal(zone.position[1], 0);
    assert.equal(zone.dimensions[0], spec.generator.zoneMm / 1000);
    assert.equal(zone.dimensions[2], zone.dimensions[0]);
    assert.equal(tolerance, spec.scoring.toleranceMm / 1000);
  }
  assert(Math.min(...widths) <= 0.034 && Math.max(...widths) >= 0.046);
  // Include target zones in this test. They aren't physics solids.
  for (const [i, a] of project.entities.entries()) {
    for (const b of project.entities.slice(i + 1)) {
      assert(
        [0, 2].some(
          (axis) =>
            Math.abs(a.position[axis] - b.position[axis]) >
            (a.dimensions[axis] + b.dimensions[axis]) / 2,
        ),
      );
    }
  }
}

for (const args of [
  [],
  ["other", "--seed", "42"],
  [spec.id],
  ...["-1", "4294967296", "NaN", "2.5", ""].map((s) => [spec.id, "--seed", s]),
  ...["1", "6", "4.1"].map((n) => [spec.id, "--seed", "1", "--count", n]),
]) {
  const r = invoke(...args);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
  assert(r.stderr.length > 0);
}
const projects = spec.publicSeeds.map((seed) => generate(seed));
assert.deepEqual(spec.publicSeeds, [42, 43, 44, 45]);
projects.forEach((project, i) => verify(project, i + 2));
assert.deepEqual(generate(42), projects[0]);
assert.deepEqual(
  projects[0].entities
    .filter((e) => e.role === "part")
    .map((p) => p.dimensions[0]),
  [0.032, 0.048],
);
assert.notDeepEqual(
  generate(43, "--count", "2").entities,
  projects[0].entities,
);
verify(generate(0, "--count", "5"), 5);
verify(generate(4294967295, "--count", "2"), 2);
console.log(
  "PASS mixed-width-v1 generation, project round-trip, placement objective, bounds and CLI validation",
);
