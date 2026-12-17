import { parseProgram } from "../src/teleop/cartesian.js";
import { readPilotReport } from "../src/teleop/pilot-import.js";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { controlStudioFrames } from "./studio-frames.mjs";
const origin = [0, 320, 0];
assert.deepEqual(
  parseProgram("move 5,70,-20;close\nretract 42;open", origin).map(
    (c) => c.target || c.jaw,
  ),
  [[5, 70, -20], "close", [5, 112, -20], "open"],
);
for (const invalid of [
  "",
  "MOVE 1 2",
  "AXIS 5",
  "Y20;Y500",
  "RETRACT -5",
  "POSE 0 320 0 0 0 361",
  "MOVE NaN 3 4",
  "MOVE 1,,3",
  "open;alert(1)",
  "open;close;open",
])
  assert.throws(() => parseProgram(invalid, origin, 2));
const program = `MOVE 20 20 -80
CLOSE
RETRACT 80
MOVE 190 100 80
Y30
OPEN
Y100
MOVE 20 100 80
Y20
CLOSE
RETRACT 80
MOVE 190 100 -80
Y30
OPEN`;
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 800 },
  });
  const errors = [];
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(e.message));
  await controlStudioFrames(page);
  await page.goto(
    pathToFileURL("dist/robotics-arm-studio.html").href + "?example=pilot-sort",
  );
  await page.click("#pilotConsoleToggle");
  const input = page.locator("#pilotProgram");
  const pump = () =>
    page.evaluate(() => {
      const gl = WebGL2RenderingContext.prototype;
      gl.drawElements = gl.drawArrays = () => {};
      window.time ??= performance.now();
      for (let i = 0; i < 260; i++) {
        paintFrame((window.time += 100));
        if (
          !document.querySelector("#pilotExecute").disabled ||
          armature.frame().terminated
        )
          break;
      }
      return armature.frame().tick;
    });
  async function run(text) {
    await input.fill(text);
    await input.press("Control+Enter");
    return pump();
  }
  for (const [text, reason] of [
    ["OPEN;BAD", /Step 2/],
    ["Y650;Y990;OPEN", /IK/],
    ["Y-10", /workspace/],
  ]) {
    assert.equal(await run(text), 0);
    assert.match(await page.innerText("#demoMessage"), reason);
  }
  await input.fill(program);
  await page.click("#pilotExecute");
  await page.keyboard.press("Escape");
  assert.equal(await pump(), 0);
  await page.click("#reset");
  await run("POSE 10 300 0 95 0 0");
  const pose = (await page.innerText("#pilotPose"))
    .match(/-?\d+\.\d+/g)
    .map(Number);
  assert.ok(
    pose.length === 6 &&
      [10, 300, 0, 95, 0, 0].every((v, i) => Math.abs(v - pose[i]) <= 0.5),
  );
  await page.click("#reset");
  await run("CLOSE;Y100");
  assert.match(
    await page.innerText("#demoMessage"),
    /Step 1 stopped.*No two-finger/,
  );
  await page.click("#reset");
  await run(
    "MOVE 30 40 80; CLOSE; Y100; MOVE 200 100 80; MOVE 200 100 -80; OPEN",
  );
  assert.match(
    await page.innerText("#demoMessage"),
    /Step 5 stopped.*Grip lost/,
  );
  await page.click("#pilotChallenges");
  await page.selectOption("#pilotMode", "screen");
  await page.click("#pilotStart");
  assert.equal(await run("OPEN;".repeat(121)), 0);
  assert.match(await page.innerText("#demoMessage"), /limit exceeded/);
  const ticks = await run(program);
  await page.click("#pilotReport");
  const file = page.waitForEvent("download");
  await page.click("#pilotExport");
  const report = readPilotReport(
    await readFile(await (await file).path(), "utf8"),
  );
  assert.equal(report.mode, "screen");
  assert.equal(report.outcome, "passed");
  assert.equal(report.commands.length, 14);
  assert.ok(
    report.commands.every(
      (c, i) =>
        c.source === "console" &&
        c.batchStep === i + 1 &&
        c.batchSize === 14 &&
        c.batchId === 1,
    ),
  );
  assert.equal(report.analysis.drops, 0);
  assert.equal(report.analysis.submissions, 1);
  assert.ok(Math.max(...report.grade.errorsMm) < 6);
  assert.deepEqual(errors, []);
  console.log(
    "PASS Cartesian sort in one submission",
    ticks,
    "ticks",
    report.grade.errorsMm,
  );
} finally {
  await browser.close();
}
