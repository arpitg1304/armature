import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { serve } from "../scripts/studio.mjs";
import { comparisonQueue } from "../scripts/studio-comparison.mjs";
const project = JSON.parse(await readFile("examples/missed-grasp.json"));
const starter = await readFile("scripts/studio-starter.py", "utf8");
const source = starter.replace("speed=0.06", "speed=0.04");
let build = "first";
const queue = comparisonQueue({ fingerprint: () => ({ build }) });
const input = { source, project, count: 2, readBudget: 1 };
const plan = queue.prepare(input);
const approval = { id: plan.id, runHash: plan.manifest.runHash };
assert.throws(() => queue.start({ ...approval, blind: true }));
assert.throws(() => queue.start({ ...approval, runHash: "wrong" }));
build = "second";
assert.throws(() => queue.start(approval), /changed/);
assert.equal(queue.snapshot().status, "invalid");
assert.notEqual(queue.prepare(input).manifest.runHash, approval.runHash);
assert.throws(() => queue.prepare({ ...input, count: 100 }));
// A second tracker read exceeds the shared budget, even at the same tick.
const limited = queue.prepare({
  ...input,
  source: source.replace(
    'sample = p.read("tracker")',
    'p.read("tracker")\n        sample = p.read("tracker")',
  ),
});
queue.start({ id: limited.id, runHash: limited.manifest.runHash });
while (queue.busy()) await delay(60);
assert.deepEqual(
  queue.snapshot().rows.map((row) => row.outcome),
  ["success", "read-limit", "success", "read-limit"],
);
assert.equal(queue.snapshot().summary.losses, 2);
const seeds = [];
const privacy = comparisonQueue({
  fingerprint: () => ({ build }),
  runtime: () => ({
    prepare: ({ project }) => project.seed,
    cancel() {},
    async run(seed) {
      seeds.push(seed);
      return {
        ok: true,
        ticks: 2,
        reads: 1,
        goalErrorM: [0],
        outcome: "success",
        objects: ["private"],
      };
    },
  }),
});
const prepared = privacy.prepare(input);
const approve = { id: prepared.id, runHash: prepared.manifest.runHash };
privacy.start(approve);
while (privacy.busy()) await delay(5);
privacy.start({ ...approve, blind: true });
while (privacy.busy()) await delay(5);
const hidden = seeds.slice(4);
assert.equal(new Set(hidden).size, 2);
assert.equal(hidden[0], hidden[1]);
assert.equal(hidden[2], hidden[3]);
for (const seed of hidden) assert(!prepared.manifest.seeds.includes(seed));
const visible = privacy.snapshot();
const replacement = privacy.prepare({ ...input, count: 4 });
assert(replacement.replacesPrevious);
assert.throws(() => privacy.start({ id: replacement.id, runHash: "stale" }));
assert.deepEqual(privacy.snapshot(), visible);
assert(
  !visible.rows &&
    !visible.seeds &&
    !JSON.stringify(visible).includes("private"),
);
assert.throws(() => privacy.start({ ...approve, blind: true }));
const browser = await chromium.launch({ channel: "chrome" });
const session = await serve();
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  page.setDefaultTimeout(40000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const el = (id) => page.locator("#agentReview #" + id);
  const call = async (name, args = {}) =>
    (
      await fetch(new URL("/call", session.url), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + session.env.ARMATURE_KEY,
        },
        body: JSON.stringify({ name, arguments: args }),
      })
    ).json();
  await page.goto(session.url);
  const load = () =>
    page.evaluate((p) => armature.builder.loadProject(p), project);
  await load();
  await el("policyOpen").click();
  await el("policyCode").fill(source);
  await el("policyClose").click();
  const { revision } = await call("studio_inspect");
  const { policyHash } = await call("studio_policy", {
    action: "inspect",
    revision,
  });
  const policy = (action) =>
    call("studio_policy", { action, revision, policyHash });
  assert.equal((await policy("compare")).status, "review_comparison_in_studio");
  const action = el("matchAction");
  const wait = (text) => action.filter({ hasText: text }).waitFor();
  await wait("Approve 8");
  assert.equal((await policy("results")).comparison.completed, 0);
  await action.click();
  await el("matchTotal")
    .filter({ hasText: /^[1-7] \/ 8/ })
    .waitFor();
  let hold;
  const stalled = new Promise((resolve) => {
    hold = resolve;
  });
  let ready;
  const requested = new Promise((resolve) => {
    ready = resolve;
  });
  let intercepted = false;
  await page.route("**/policy", async (route) => {
    if (
      !intercepted &&
      route.request().postDataJSON().action === "comparison"
    ) {
      intercepted = true;
      const response = await route.fetch();
      ready();
      await stalled;
      await route.fulfill({ response });
    } else await route.continue();
  });
  await requested;
  assert(await action.isEnabled());
  await action.click();
  hold();
  await wait("Resume").catch(async (error) => {
    console.log(await el("matches").innerText());
    throw error;
  });
  const paused = (await policy("results")).comparison;
  assert(paused.completed >= 1 && paused.completed < 8);
  await page.reload();
  await load();
  await el("policyOpen").click();
  await el("policyCompare").click();
  await wait("Resume");
  await action.click();
  // The companion must finish the queue even when browser timers stop.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 500));
  await new Promise((r) => setTimeout(r, 2500));
  await page.clock.resume();
  await wait("Verify blind");
  const dev = (await policy("results")).comparison;
  assert.equal(dev.rows.length, 8);
  assert.deepEqual(
    dev.rows.map((r) => r.seed),
    [42, 42, 43, 43, 44, 44, 45, 45],
  );
  assert.equal(dev.rows[0].ticks, 362);
  assert(dev.rows.every((r) => r.reads === 1));
  assert.deepEqual(dev.rows.slice(0, paused.completed), paused.rows);
  await mkdir("reports", { recursive: true });
  await page.screenshot({ path: "reports/cp07-development.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await el("matches").evaluate((d) => d.scrollWidth <= d.clientWidth));
  await page.screenshot({ path: "reports/cp07-mobile.png" });
  await page.setViewportSize({ width: 1360, height: 860 });
  await action.click();
  await wait("Approve blind");
  await action.click();
  await wait("Pause");
  const blind = (await policy("results")).comparison;
  assert.equal(blind.phase, "blind");
  assert(!blind.rows && !blind.summary);
  await el("matchState").filter({ hasText: "Complete" }).waitFor();
  const final = (await policy("results")).comparison;
  assert.deepEqual(final.development.rows, dev.rows);
  assert.equal(final.summary.scores[0].total, 4);
  assert(!final.rows && !final.seeds && !final.source);
  assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  await page.screenshot({ path: "reports/cp07-blind.png" });
  await page.locator("#agentReview #matches summary").click();
  const recipeDownload = page.waitForEvent("download");
  await el("matchRecipe").click();
  const recipePath = "reports/cp07-recipe.json";
  await (await recipeDownload).saveAs(recipePath);
  const replay = JSON.parse(
    execFileSync(process.execPath, ["scripts/replay-recipe.mjs", recipePath], {
      timeout: 90000,
    }),
  );
  assert.deepEqual(replay.rows, dev.rows);
  await page.locator("#agentReview #matches summary").click();
  const download = page.waitForEvent("download");
  await el("matchSave").click();
  await (await download).saveAs("reports/cp07-report.json");
  assert.deepEqual(
    JSON.parse(await readFile("reports/cp07-report.json")),
    final,
  );
  await el("matchClose").click();
  await el("policyCode").fill(starter);
  const changed = await call("studio_policy", { action: "inspect", revision });
  assert.equal(
    (
      await call("studio_policy", {
        action: "results",
        revision,
        policyHash: changed.policyHash,
      })
    ).comparison,
    null,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS comparison, resume, blind, stale edits and mobile",
    dev.summary,
    final.summary,
  );
} finally {
  session.close();
  await browser.close();
}
