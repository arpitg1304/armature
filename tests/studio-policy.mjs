import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { policyRuntime } from "../scripts/studio-runtime.mjs";
import { serve } from "../scripts/studio.mjs";
const project = JSON.parse(
  await readFile("examples/missed-grasp.json", "utf8"),
);
const source = await readFile("scripts/studio-starter.py", "utf8");
const runtime = policyRuntime();
const ticket = runtime.prepare({ source, project });
await assert.rejects(runtime.run({ ...ticket, policyHash: "changed" }));
await assert.rejects(runtime.run(ticket));
for (const snippet of [
  "import sys",
  "open('policy.py')",
  "p.__dict__",
  "while True:\n    p.wait(1)",
  "p.read('not-a-device')",
  "for i in range(65):\n    p.wait(1)",
]) {
  const request = runtime.prepare({
    source: "from rah import policy as p\n" + snippet,
    project,
  });
  const result = await runtime.run(request);
  assert(!result.ok && result.error, JSON.stringify(result));
  await assert.rejects(runtime.run(request));
}
const cancelled = runtime.prepare({ source, project });
const running = runtime.run(cancelled);
runtime.cancel(cancelled.id);
assert.equal((await running).error, "Cancelled");
const browser = await chromium.launch({ channel: "chrome" });
const session = await serve();
try {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  await page.goto(session.url);
  await page.evaluate(
    (project) => armature.builder.loadProject(project),
    project,
  );
  const el = (id) => page.locator("#agentReview #policy" + id);
  const call = async (name, args = {}) => {
    const response = await fetch(new URL("/call", session.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + session.env.ARMATURE_KEY,
      },
      body: JSON.stringify({ name, arguments: args }),
    });
    return response.json();
  };
  const denied = await fetch(new URL("/policy", session.url), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + session.env.ARMATURE_KEY,
      origin: new URL(session.url).origin,
    },
    body: JSON.stringify({
      client: "agent",
      action: "prepare",
      source,
      project,
    }),
  });
  assert.equal(denied.status, 403);
  const { revision } = await call("studio_inspect");
  const inspect = () => call("studio_policy", { action: "inspect", revision });
  const initial = await inspect();
  assert.equal(initial.source, source);
  const args = { revision, policyHash: initial.policyHash };
  const next = source.replace("speed=0.25", "speed=0.23");
  const proposal = await call("studio_policy", {
    ...args,
    action: "propose",
    source: next,
  });
  assert.equal(proposal.status, "awaiting_user_approval");
  assert.equal(await el("Code").inputValue(), source);
  await el("Accept").click();
  assert.equal(await el("Code").inputValue(), next);
  assert(!(await call("studio_policy", { ...args, action: "run" })).ok);
  await el("Undo").click();
  const declined = call("studio_policy", { ...args, action: "run" });
  await el("Allow").waitFor();
  await el("Stop").click();
  assert(!(await declined).ok);
  const approved = call("studio_policy", { ...args, action: "run" });
  await el("Allow").click();
  const result = await approved;
  assert(result.ok, JSON.stringify(result));
  assert.equal(result.policyHash, initial.policyHash);
  assert.equal(result.steps.length, 5);
  assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  await mkdir("reports", { recursive: true });
  const play = (id) => page.locator("#agentReview #play" + id);
  await play("Canvas").locator("canvas").waitFor();
  const seek = async (tick) =>
    play("Seek").evaluate((e, tick) => {
      e.value = tick;
      e.dispatchEvent(new Event("input"));
    }, tick);
  await seek(205);
  assert.equal(await play("Step").textContent(), "Transfer");
  await page.screenshot({ path: "reports/cp06-replay.png" });
  await play("Prev").click();
  assert.equal(await play("Seek").inputValue(), "204");
  await play("Next").click();
  await play("Angle").selectOption("wrist");
  await page.screenshot({ path: "reports/cp06-wrist.png" });
  await play("Angle").selectOption("cell");
  await el("Steps").getByText("Grasp").click();
  assert.equal(await play("Step").textContent(), "Grasp");
  await play("Source").click();
  assert(await el("Code").isVisible());
  assert.match(
    await el("Code").evaluate((e) =>
      e.value.slice(e.selectionStart, e.selectionEnd),
    ),
    /close_until_contact/,
  );
  await page.screenshot({ path: "reports/cp05-editor.png" });
  await play("Switch").click();
  await play("Instruments").locator("summary").click();
  await play("Sensors").filter({ hasText: "Tracker read at tick 0" }).waitFor();
  assert.match(await play("Sensors").textContent(), /Tracker read at tick 0/);
  const evidence = await call("studio_policy", {
    ...args,
    action: "evidence",
    trialId: result.id,
    tick: 123,
  });
  assert(evidence.ok, JSON.stringify(evidence));
  assert.equal(evidence.q.length, 8);
  assert(!("objects" in evidence));
  assert.equal(evidence.tracker.tick, 0);
  const traceSaved = page.waitForEvent("download");
  await play("Save").click();
  const trace = JSON.parse(
    await readFile(await (await traceSaved).path(), "utf8"),
  );
  assert.equal(trace.frames.length, result.ticks + 1);
  assert(trace.frames.every((f, i) => f.tick === i && f.objects.length === 1));
  assert.deepEqual(trace.frames[123].q, evidence.q);
  assert(trace.frames.some((f) => f.holding));
  assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await el("").evaluate((d) => d.scrollWidth <= d.clientWidth));
  await page.screenshot({ path: "reports/cp06-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await page.evaluate((p) => armature.builder.loadProject(p), project);
  await el("Open").click();
  await el("Message").filter({ hasText: "Previous trial restored" }).waitFor();
  await seek(205);
  assert.equal(await play("Step").textContent(), "Transfer");
  const saved = page.waitForEvent("download");
  await el("Report").click();
  assert.deepEqual(
    JSON.parse(await readFile(await (await saved).path(), "utf8")),
    result,
  );
  await el("Mode").selectOption("baseline");
  await el("Run").click();
  await el("Result").filter({ hasText: "31 ticks" }).waitFor();
  await el("Mode").selectOption("python");
  await el("Code").fill(
    source.replace(
      's.require("Holding", jaw["state"]["holding"])',
      's.require("Forced failure", False)',
    ),
  );
  await el("Run").click();
  await el("Allow").click();
  await play("Status").filter({ hasText: "FAILED" }).waitFor();
  assert.match(await el("Result").textContent(), /Forced failure/);
  await page.screenshot({ path: "reports/cp06-failure.png" });
  await play("Source").click();
  assert.match(
    await el("Code").evaluate((e) =>
      e.value.slice(e.selectionStart, e.selectionEnd),
    ),
    /Forced failure/,
  );
  await el("Starter").click();
  await el("Run").click();
  await el("Allow").waitFor();
  await page.evaluate(
    (project) => armature.builder.loadProject({ ...project, name: "Edited" }),
    project,
  );
  assert(await el("Allow").isHidden());
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await el("").evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
  );
  const offline = await browser.newPage({ offline: true });
  await offline.goto(
    new URL("../dist/armature-agent.html", import.meta.url).href,
  );
  await offline.locator("#agentReview #policyOpen").click();
  assert(await offline.locator("#agentReview #policyRun").isDisabled());
  assert.equal(
    await offline.locator("#agentReview #policyCode").inputValue(),
    source,
  );
  await offline.close();
  assert.deepEqual(errors, []);
  console.log(
    "PASS restricted runner, ticket binding, cancellation, agent diff, approval, stale edit, baseline and mobile",
    result.ticks,
  );
} finally {
  session.close();
  await browser.close();
}
