import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: process.env.CI ? undefined : "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    offline: true,
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 300));
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  page.setDefaultTimeout(15000);
  await fs.mkdir("reports", { recursive: true });
  await page.goto(pathToFileURL("dist/armature-dynamics.html").href);
  const state = () => page.evaluate(() => window.armature.spectator.inspect());
  const ready = () =>
    page.waitForFunction(
      () => document.querySelector("#dynStatus").textContent === "Ready",
    );
  for (const robot of ["panda", "so101"]) {
    if (robot !== "panda") await page.selectOption("#dynRobot", robot);
    await ready();
    if (robot === "panda") {
      assert.equal(
        await page.locator("#displayQuality").inputValue(),
        "photoreal",
      );
      // Physics tests advance one tick per draw, including in software WebGL.
      await page.selectOption("#displayQuality", "performance");
    }
    const start = await state();
    assert.equal(start.robot, robot);
    assert.equal(start.step, 0);
    assert.equal(start.cameras.length, 2);
    await page.selectOption("#dynSpeed", "2");
    await page.click("#dynRun");
    await page.waitForFunction(
      () => window.armature.spectator.inspect().step >= 130,
    );
    await page.click("#dynRun");
    await page.waitForTimeout(120);
    const paused = await state();
    await page.screenshot({ path: "reports/dynamics-" + robot + ".png" });
    assert.equal((await state()).step, paused.step);
    await page.click("#dynStep");
    await page.waitForFunction(
      (n) => window.armature.spectator.inspect().step === n,
      paused.step + 1,
    );
    for (const lens of ["wrist", "overhead", ""])
      await page.click('[data-lens="' + lens + '"]');
    await page.click("#dynRun");
    await page.waitForFunction(
      () =>
        document.querySelector("#dynStatus").textContent === "Demo complete",
    );
    const final = await state();
    console.log(robot, final.step, await page.innerText("#dynError"));
    assert(parseFloat(await page.innerText("#dynError")) < 18);
    const download = page.waitForEvent("download");
    await page.click("#dynExport");
    const trace = JSON.parse(
      await fs.readFile(await (await download).path(), "utf8"),
    );
    assert.equal(trace.states.length, final.step + 1);
    assert.equal(trace.states.at(-1).frame.modelHash, start.modelHash);
    await page.click("#dynReset");
    await ready();
    assert.deepEqual(await state(), start);
    await page.selectOption("#dynMode", "manual");
    await ready();
    await page.locator("#dynJoint0").press("ArrowRight");
    await page.click("#dynStep");
    await page.waitForFunction(
      () => window.armature.spectator.inspect().step === 1,
    );
    await page.selectOption("#dynMode", "demo");
    await ready();
  }
  const policy = await page.evaluate(async () => {
    const api = window.armature.dynamics;
    await api.ready;
    const initial = await api.reset("panda");
    const action = api.limits.map(([lo, hi]) => (hi + lo) / 2);
    const first = await api.step(action);
    first.q[0] = 12345;
    let invalid = false;
    try {
      await api.step([NaN]);
    } catch {
      invalid = true;
    }
    return { initial, after: api.observe(), invalid };
  });
  assert.equal(policy.initial.robot, "panda");
  assert.equal(policy.after.step, 1);
  assert.equal(policy.invalid, true);
  assert.notEqual(policy.after.q[0], 12345);
  assert(!("objects" in policy.after || "contacts" in policy.after));
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline Dynamics Studio, both robots, demo, step, pause, camera, trace, reset and manual targets",
  );
} finally {
  await browser.close();
}
