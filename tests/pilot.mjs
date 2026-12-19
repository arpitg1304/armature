import { previewLegend } from "../src/teleop/pilot-feedback.js";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { controlStudioFrames } from "./studio-frames.mjs";

const sample = { tick: 10, orientation: [1, 0, 0, 0, 0, 0, -1] };
assert.equal(previewLegend(sample, 10, false).text, "→ +X  ↑ −Z");
assert.equal(previewLegend(sample, 11, false).stale, true);
assert.equal(previewLegend(sample, 17, true).stale, true);
assert.equal(previewLegend(undefined, 0, false).stale, true);

const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 800 },
    // Match the driver test on software-rendered CI browsers.
    deviceScaleFactor: process.env.CI ? 0.5 : 1,
    offline: true,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await controlStudioFrames(page);
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  page.setDefaultTimeout(process.env.CI ? 30000 : 6000);
  await page.click("#tab-demo");
  await page.click("#pilotView");
  const frames = async (count = 1) =>
    page.evaluate((count) => {
      window.now ??= performance.now();
      for (let i = 0; i < count; i++) paintFrame((window.now += 100));
      return {
        tick: armature.frame().tick,
        pose: [...document.querySelectorAll("#pilot output")].map((o) =>
          Number(o.value),
        ),
        state: document.querySelector("#pilotState").textContent,
        message: document.querySelector("#demoMessage").textContent,
        jaw: armature.observe().state.at(-1),
      };
    }, count);
  const initial = await frames(2);
  assert.match(await page.innerText("#pilotJaw"), /mm$/);
  const move = async (selector) => {
    await page.click(selector);
    const result = await frames(12);

    assert.match(result.state, /Paused$/);
    assert.equal((await frames(2)).tick, result.tick);
    return result;
  };

  const moved = await move('[data-axis="0"][data-sign="1"]');
  assert.ok(Math.abs(moved.pose[0] - initial.pose[0] - 10) < 1);
  await page.click('[data-mm="1"]');
  const back = await move('[data-axis="0"][data-sign="-1"]');
  assert.ok(Math.abs(moved.pose[0] - back.pose[0] - 1) < 0.6);
  await page.click('[data-mm="5"]');
  const down = await move('[data-axis="1"][data-sign="-1"]');
  assert.ok(Math.abs(back.pose[1] - down.pose[1] - 5) < 0.6);
  const across = await move('[data-axis="2"][data-sign="1"]');
  assert.ok(Math.abs(across.pose[2] - down.pose[2] - 5) < 0.6);
  await page.click('[data-mm="50"]');
  const lifted = await move('[data-axis="1"][data-sign="1"]');
  assert.ok(Math.abs(lifted.pose[1] - across.pose[1] - 50) < 1);
  await page.click('[data-mm="100"]');
  const lowered = await move('[data-axis="1"][data-sign="-1"]');
  assert.ok(Math.abs(lowered.pose[1] - lifted.pose[1] + 100) < 1);
  const closed = await move('[data-grip="close"]');
  assert.match(closed.message, /No two-finger contact/);
  const opened = await move('[data-grip="open"]');
  assert.notEqual(closed.jaw, opened.jaw);
  await page.click('[data-axis="1"][data-sign="-1"]');
  await page.keyboard.press("Escape");
  assert.equal((await frames(3)).tick, opened.tick);
  assert.equal(await page.locator("#run").isVisible(), false);
  assert.equal((await frames(3)).tick, opened.tick);
  await page.click('[data-axis="2"][data-sign="-1"]');
  await page.click("#tab-scene");
  assert.equal((await frames(3)).tick, opened.tick);
  await page.click("#tab-demo");
  assert.ok(await page.locator("#demoTakeover").isVisible());
  await page.goto(
    pathToFileURL("dist/robotics-arm-studio.html").href +
      "?example=pilot-transfer",
  );
  await frames(2);
  assert.equal(await page.locator("#pilot").isVisible(), true);
  assert.equal(await page.locator(".pilotLegend:visible").count(), 2);
  assert.match(await page.innerText("#phase"), /Pick up/);
  if (process.env.PILOT_SCREEN)
    await page.screenshot({
      path: process.env.PILOT_SCREEN,
      animations: "disabled",
    });
  // Fixed UI sequence for the default Panda. Skip intermediate rasterization
  // while running the same controller, physics and placement evaluator.
  const result = await page.evaluate(() => {
    const gl = WebGL2RenderingContext.prototype;
    gl.drawElements = gl.drawArrays = () => {};
    function click(selector) {
      const button = document.querySelector(selector);
      if (button.disabled) throw Error("Unexpectedly blocked " + selector);
      button.click();
      for (let i = 0; i < 18; i++) paintFrame((window.now += 100));
    }
    function step(axis, count) {
      for (let i = 0; i < Math.abs(count); i++)
        click(`[data-axis="${axis}"][data-sign="${Math.sign(count)}"]`);
    }
    step(0, 2);
    step(1, -30);
    click('[data-grip="close"]');
    step(1, 10);
    step(0, 17);
    const carrying = document.querySelector("#pilotContact").textContent;
    step(1, -9);
    click('[data-grip="open"]');
    return { carrying, success: armature.info().success };
  });
  assert.deepEqual(result, {
    carrying: "Both fingers in contact",
    success: true,
  });
  assert.match(await page.innerText("#demoMessage"), /Transfer complete/);
  assert.match(await page.innerText("#pilotState"), /^70 cmd .*Finished$/);
  await page.click("#reset");
  await frames(2);
  assert.equal(await page.evaluate(() => armature.frame().objects.length), 1);
  assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  const go = async (axis, mm) => {
    await page.fill("#pilot" + axis, String(mm));
    if (axis === "Y") await page.click('[aria-label="Go to Y destination"]');
    else await page.press("#pilot" + axis, "Enter");
    return frames(45);
  };
  const invalid = await go("X", 900);
  assert.equal(invalid.tick, 0);
  assert.match(invalid.message, /400 mm/);
  await go("X", 20);
  await go("Y", 20);
  await move('[data-grip="close"]');
  assert.match(await page.innerText("#phase"), /Lift/);
  await go("Y", 120);
  await go("X", 190);
  assert.match(await page.innerText("#pilotContact"), /Both fingers/);
  assert.match(await page.innerText("#phase"), /Lower/);
  await go("Y", 30);
  assert.match(await page.innerText("#phase"), /Release/);
  await page.click('[data-grip="open"]');
  const fast = await frames(20);
  assert.ok(fast.tick < 399);
  assert.match(fast.state, /^7 cmd .*Finished$/);
  assert.match(await page.innerText("#phase"), /Transfer complete/);
  for (const legend of await page.locator(".pilotLegend").allTextContents())
    assert.ok(legend.endsWith("t" + fast.tick));
  console.log("Seven-command transfer passed at tick", fast.tick);
  assert.equal(await page.evaluate(() => armature.info().success), true);
  await page.evaluate(() =>
    armature.reset({ robotId: "so101", task: "transfer" }),
  );
  await frames(3);
  assert.match(await page.innerText("#pilotJaw"), /rad$/);
  assert.deepEqual(errors, []);
  console.log(
    "PASS world X/Y/Z, 1/5/10/50/100 mm steps, auto-pause, gripper, Escape, tab interruption and measured transfer",
  );
} finally {
  await browser.close();
}
