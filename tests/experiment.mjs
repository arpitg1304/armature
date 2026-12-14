import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { serve } from "../scripts/studio.mjs";

function command(req, exit = 0) {
  const child = spawnSync(process.execPath, ["dist/armature-experiment.mjs"], {
    input: JSON.stringify(req),
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(
    child.status,
    exit,
    child.stderr.slice(-300) + child.stdout.slice(-450),
  );
  return JSON.parse(child.stdout);
}
const fixture = JSON.parse(
  await readFile("tests/fixtures/authoring-v1.json", "utf8"),
);
const blank = command({ op: "inspect" });
const ops = [
  ...fixture.entities.map((entity) => ({ op: "add", entity })),
  { op: "pickPlace", id: "transfer", object: "part-1", target: "target-1" },
  { op: "clone", id: "part-1", newId: "overlap" },
  { op: "update", id: "target-1", changes: { position: [1.2, 0, 0.4] } },
];
const bad = command({
  op: "patch",
  project: blank.project,
  revision: blank.revision,
  operations: ops,
});
const preview = command({ op: "preview", project: bad.project }, 1);
assert(
  preview.diagnostics.some((d) => d.code === "spawn_overlap" && d.tick === 0),
);
assert(preview.diagnostics.some((d) => d.code === "unreachable_target"));
const fixed = command({
  op: "patch",
  project: bad.project,
  revision: bad.revision,
  operations: preview.repairs[0].operations,
});
const run = command({ op: "run", project: fixed.project });
assert.equal(run.result.status, "succeeded");
for (const key of ["modelHash", "projectHash", "runHash"])
  assert.match(run.manifest[key], /^[a-f0-9]{64}$/);
const failed = command({
  op: "patch",
  project: fixed.project,
  revision: fixed.revision,
  operations: [
    { op: "updateStage", id: "transfer-0", changes: { timeout: 1 } },
  ],
});
assert.equal(
  command({ op: "run", project: failed.project }, 1).result.status,
  "failed",
);
assert.equal(
  command({ op: "run", project: fixed.project, maxSteps: 5 }, 1).result.steps,
  5,
);
assert.equal(
  command({ op: "run", project: fixed.project, backend: "mujoco" }, 2).errors[0]
    .code,
  "unsupported_backend",
);
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
const session = await serve("local");
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e.message.slice(0, 180));
    errors.push(e.message);
  });
  const load = (project) =>
    page.evaluate((project) => armature.builder.loadProject(project), project);
  const live = () =>
    page.evaluate(() => ({
      project: armature.builder.project,
      obs: armature.observe(),
      frame: armature.frame(),
      draft: localStorage.getItem("armature.authoring.v1"),
    }));
  // Prove parity from a local file with no backend running on the page.
  await page.goto(pathToFileURL("dist/armature-agent.html").href);
  await load(bad.project);
  const before = await live();
  const panel = page.locator("#agentReview");
  const el = (id) => panel.locator("#" + id);
  await panel.locator("#experiments > summary").click();
  await el("experimentCheck").click();
  await el("experimentRepairs").locator("button").first().waitFor();
  await mkdir("reports", { recursive: true });
  await page.screenshot({ path: "reports/ac04-preflight.png" });
  assert.deepEqual(await live(), before);
  await el("experimentRepairs").locator("button").first().click();
  await el("proposal").waitFor();
  assert.deepEqual(await live(), before);
  await el("apply").click();
  assert.deepEqual((await live()).project, fixed.project);
  const snapshot = await live();
  const trial = await page.evaluate(
    (project) => armature.evaluateProject({ op: "run", project }),
    fixed.project,
  );
  assert.deepEqual(trial.manifest, run.manifest);
  assert.deepEqual(trial.result.results, run.result.results);
  assert.deepEqual(await live(), snapshot);
  const human = await page.evaluate(() => {
    armature.builder.applyEdit((d) => {
      d.name = "Edited in Studio";
    });
    return armature.builder.project;
  });
  const replay = command({ op: "run", project: human });
  assert.notEqual(replay.manifest.projectHash, run.manifest.projectHash);
  assert.deepEqual(replay.result.results, run.result.results);
  await page.goto(session.url);
  await load(failed.project);
  const original = await live();
  async function tool(action, args = {}, decision) {
    const request = fetch(new URL("/call", session.url), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session.env.ARMATURE_KEY,
      },
      body: JSON.stringify({
        name: "studio_experiment",
        arguments: { revision: failed.revision, action, ...args },
      }),
    }).then((r) => r.json());
    if (decision)
      await el(
        decision === "allow" ? "experimentAllow" : "experimentDeny",
      ).click();
    return request;
  }
  assert.equal((await tool("observe")).frame.tick, 0);
  assert.equal((await tool("run", {}, "deny")).ok, false);
  const image = await tool("capture", { camera: "overhead" }, "allow");
  assert.match(image.image, /^data:image\/png;base64,/);
  const miss = await tool("run", {}, "allow");
  assert.equal(miss.result.status, "failed");
  assert.equal(miss.result.stageId, "transfer-0");
  assert(miss.repairs.length);
  assert(!miss.project);
  const operations = miss.repairs[0].operations;
  const recovered = await tool("run", { operations }, "allow");
  assert.equal(
    recovered.result.status,
    "succeeded",
    JSON.stringify(recovered.errors),
  );
  const comparison = await tool("compare", { operations, trials: 2 }, "allow");
  assert.equal(comparison.baseline.passed, 0);
  assert.equal(comparison.candidate.passed, 2);
  assert.equal(comparison.passDelta, 2);
  assert(
    !JSON.stringify(comparison).match(
      /"seeds?"|objects|events|diagnostics|revision/,
    ),
  );
  await page.screenshot({ path: "reports/ag07-compare.png" });
  assert.deepEqual(await live(), original);
  assert.equal((await tool("reset", {}, "allow")).tick, 0);
  assert.equal((await tool("compare", { operations, trials: 4 })).ok, false);
  assert.deepEqual(errors, []);
  console.log(
    "PASS authored CLI/browser parity",
    run.result.steps,
    "ticks; isolated missed grasp",
    miss.result.steps,
    "ticks; repaired",
    recovered.result.steps,
    "ticks; paired holdout",
    comparison.baseline.passed,
    "→",
    comparison.candidate.passed,
  );
} finally {
  session.close();
  await browser.close();
}
