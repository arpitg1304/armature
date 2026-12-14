import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1550, height: 940 },
    offline: true,
  });
  const errors = [];
  page.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  await mkdir("reports", { recursive: true });
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
      fn.name === "animate" ? ((window.paintFrame = fn), 0) : raf(fn);
  });
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  await page.evaluate(
    () => (document.querySelector("#scene").closest("details").open = true),
  );
  await page.selectOption("#scene", "industrial");
  await page.click("#openDrive");
  await page.waitForFunction(
    () => armature.builder.project?.task.blocks[0]?.kind === "fasten",
  );
  await page.evaluate(() => {
    window.t = performance.now();
    paintFrame(t);
    document.querySelector("#speed").value = "2";
    armature.builder.run();
  });
  for (const tick of [0, 310, 1400]) {
    const state = await page.evaluate((tick) => {
      for (
        let i = 0;
        i < 260 && armature.frame().tick < tick && !armature.frame().terminated;
        i++
      )
        paintFrame((t += 100));
      paintFrame((t += 1));
      return armature.info().authoredTask;
    }, tick);
    await page.screenshot({ path: "reports/driver-" + tick + ".png" });
    console.log(tick, state.status, state.stageName);
    if (tick === 310) {
      assert(state.fastening.tighten.latched);
      assert(state.fastening.tighten.holes[0].turns > 0);
    }
    if (tick === 1400) assert.equal(state.status, "succeeded");
  }
  const replay = await page.evaluate(() => {
    document.getElementById("rgb").checked = false;
    document.getElementById("record").click();
    for (let i = 0; i < 240 && !armature.frame().terminated; i++)
      paintFrame((t += 100));
    document.querySelector("[data-replay]").click();
    const scrub = document.getElementById("scrub");
    return [310, Number(scrub.max), 310].map((frame) => {
      scrub.value = String(frame);
      scrub.oninput();
      return document.getElementById("subphase").textContent;
    });
  });
  assert.match(replay[0], /Tool held/);
  assert.match(replay[1], /Tool docked.*6.00 \/ 6.00 \/ 6.00 \/ 6.00/);
  assert.equal(replay[0], replay[2]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
