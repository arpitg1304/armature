import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

function run(op, options = {}, ok = true) {
  const result = spawnSync(process.execPath, ["dist/armature-experiment.mjs"], {
    input: JSON.stringify({ op, mode: "development", ...options }),
    encoding: "utf8",
    timeout: 300000,
  });
  assert.equal(
    result.status,
    ok ? 0 : 2,
    result.stderr + result.stdout.slice(-500),
  );
  const data = JSON.parse(result.stdout);
  assert.equal(data.ok, ok);
  return data;
}
const { checkpoint, verified, baseline } = run("checkpoint", { seed: 42 });
assert.equal(verified, true);
assert.equal(checkpoint.tick, 144);
assert.equal(checkpoint.tick + checkpoint.continuationTicks, baseline.ticks);
assert.equal(baseline.grasped, true);
assert.deepEqual(run("resume", { checkpoint }).outcome, baseline);
for (const change of [
  { version: 2 },
  { simulatorHash: "old" },
  { tick: 145 },
  { config: { ...checkpoint.config, seed: 43 } },
]) {
  assert.match(
    run("resume", { checkpoint: { ...checkpoint, ...change } }, false).errors[0]
      .message,
    /Incompatible/,
  );
}
for (const key of ["prefixHash", "continuationHash"]) {
  const { id, ...data } = checkpoint;
  data[key] = "0".repeat(64);
  const digest = createHash("sha256")
    .update(
      JSON.stringify(data, Object.keys({ ...data, ...data.config }).sort()),
    )
    .digest("hex");
  assert.match(
    run("resume", { checkpoint: { ...data, id: digest } }, false).errors[0]
      .message,
    /diverged/,
  );
}
run("branch", { checkpoint, mode: "zero-reset" }, false);
run("branch", { checkpoint, freshSeeds: [42, 44] }, false);
run("branch", { checkpoint, freshSeeds: [44, 44] }, false);
run("checkpoint", { robotId: "so101" }, false);
run(
  "resume",
  { checkpoint, policy: { ...baseline.policy, fingerForceN: 200 } },
  false,
);
console.log(
  "Replay verified across processes. Incompatible and divergent traces rejected.",
);
const report = run("branch", { checkpoint });
const { outcomes, selected, validation } = report;
assert.equal(outcomes.length, 27);
assert.equal(new Set(outcomes.map((x) => JSON.stringify(x.policy))).size, 27);
assert.deepEqual(
  outcomes.find(
    (x) => JSON.stringify(x.policy) === JSON.stringify(baseline.policy),
  ),
  baseline,
);
assert.deepEqual(outcomes[0].policy, selected);
assert.equal(outcomes[0].success, true);
assert.ok(outcomes[0].errorMm < baseline.errorMm);
assert.deepEqual(
  run("resume", { checkpoint, policy: selected }).outcome,
  outcomes[0],
);
assert.deepEqual(
  validation.map((x) => x.seed),
  [43, 44, 45],
);
for (const row of validation) {
  assert.deepEqual(row.policy, selected);
  assert.ok(Number.isFinite(row.errorMm));
}
console.log(
  JSON.stringify({
    baseline,
    passed: outcomes.filter((x) => x.success).length,
    best: outcomes[0],
    validation,
  }),
);
