import { spawnSync } from "node:child_process";
import { readPilotReport } from "../src/teleop/pilot-import.js";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { controlStudioFrames } from "./studio-frames.mjs";
function extract(report, ok = true) {
  const result = spawnSync(process.execPath, ["dist/armature-experiment.mjs"], {
    input: JSON.stringify({ op: "pilotSkill", report }),
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(result.status, ok ? 0 : 2, result.stdout + result.stderr);
  return JSON.parse(result.stdout);
}
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
const routes = {
  tray: "X20 Z-170 Y33 close Y150 X230 Y52 open Y150",
  divider: "X20 Z-170 Y20 close Y180 X230 Y30 open Y150",
  peg: "X20 Y100 close Y196 X230 Y100 open",
  sort: "X20 Z-80 Y20 close Y140 X190 Z80 Y30 open Y140 X20 Y20 close Y140 X190 Z-80 Y30 open",
  stack:
    "X20 Z-110 Y20 close Y180 X197 Z0 Y30 open Y180 X20 Y20 close Y180 X200 Y70 open Y180 X20 Z110 Y20 close Y180 X195 Z0 Y110 open",
};
try {
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(process.env.CI ? 30000 : 6500);
  const errors = [];
  async function report() {
    await page.click("#pilotReport");
    const pending = page.waitForEvent("download");
    await page.click("#pilotExport");
    return JSON.parse(await readFile(await (await pending).path(), "utf8"));
  }
  page.on("pageerror", (e) => errors.push(e.message));
  await controlStudioFrames(page);
  async function exercise(route) {
    assert.deepEqual(errors, []);
    return page.evaluate((route) => {
      const gl = WebGL2RenderingContext.prototype;
      // Skip rasterization of both regular meshes and instanced tooling.
      gl.drawElements = gl.drawArrays = () => {};
      gl.drawElementsInstanced = gl.drawArraysInstanced = () => {};
      let now = window.lastPaint ?? performance.now();

      for (const cmd of route.split(" ")) {
        if (cmd.startsWith("@")) {
          const el = document.getElementById("pilotXYZ");
          el.value = cmd.slice(1);
          el.form.requestSubmit();
        } else if (cmd === "close" || cmd === "open")
          document.querySelector('[data-grip="' + cmd + '"]').click();
        else {
          const el = document.getElementById("pilot" + cmd[0]);
          el.value = cmd.slice(1);
          el.form.requestSubmit();
        }
        for (let j = 0; j < 85; j++) {
          paintFrame((now += 100));
          if (
            !document.querySelector('[data-grip="open"]').disabled ||
            armature.frame().terminated
          )
            break;
        }
        const f = armature.frame();

        if (f.terminated) break;
      }
      window.lastPaint = now;
      const info = armature.info();
      return {
        success: info.success,
        trial: info.trial,
        insert: info.insertion,
      };
    }, route);
  }
  const sortURL =
    pathToFileURL("dist/robotics-arm-studio.html").href + "?example=pilot-sort";
  await page.goto(sortURL);
  const field = page.locator("#pilotXYZ");
  for (const invalid of [
    "X1000",
    "99,,30",
    "20 30",
    "Infinity 0 0",
    "300 320 300",
  ]) {
    await field.fill(invalid);
    await field.press("Enter");
    await page.evaluate(() => paintFrame(performance.now() + 100));
    assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  }
  await field.fill("20 100 -80");
  await field.press("Enter");
  assert.equal(await field.inputValue(), "");
  assert.equal(
    await field.evaluate((el) => document.activeElement === el),
    true,
  );
  await page.keyboard.press("Escape");
  await page.evaluate(() => paintFrame(performance.now() + 200));
  assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  const routeXYZ =
    "@20,20,-80 @c @y100 @190,100,80 @y30 @o @y100 @20,100,80 @y20 @c @y100 @190,100,-80 @y30 @o";
  const runs = [];
  for (const speed of ["1", "4"]) {
    await page.goto(sortURL);
    await page.selectOption("#pilotRate", speed);
    await exercise(routeXYZ);
    const fast = await report();
    console.log(
      "Quick sort",
      speed,
      fast.outcome,
      fast.commands.length,
      fast.ticks,
      fast.grade.errorsMm,
    );
    assert.equal(fast.outcome, "passed");
    assert.equal(fast.commands.length, 14);
    assert.equal(fast.analysis.drops, 0);
    assert.ok(fast.commands.every((c) => c.simulationRate === Number(speed)));
    assert.ok(Math.max(...fast.grade.errorsMm) < 6);
    assert.deepEqual(
      readPilotReport(JSON.stringify(fast)).analysis,
      fast.analysis,
    );
    runs.push(fast);
  }
  assert.deepEqual(runs[0].frames, runs[1].frames);
  const { skill } = extract(runs[0]);
  assert.deepEqual(skill.order, [0, 1]);
  assert.equal(skill.jawOffsetMm, 3);
  const edited = structuredClone(runs[0]);
  edited.frames[11]["observation.tcp"][1] += 0.001;
  assert.match(
    extract(edited, false).errors[0].message,
    /Replay mismatch at tick 11/,
  );
  delete edited.frames[11].action;
  assert.match(extract(edited, false).errors[0].message, /Missing action/);
  if (process.env.ARMATURE_TEST_POLICY) {
    const { serve } = await import("../scripts/studio.mjs");
    const session = await serve();
    try {
      const editor = await browser.newPage();
      await editor.goto(session.url);
      const el = (id) => editor.locator("#agentReview #policy" + id);
      await el("Open").click();
      const initial = await el("Code").inputValue();
      await el("PilotFile").setInputFiles({
        name: "sort.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(runs[0])),
      });
      await el("Accept").waitFor({ timeout: 15000 });
      assert.equal(await el("Code").inputValue(), initial);
      await el("Accept").click();
      assert.match(await el("Code").inputValue(), /grip_width_m/);
      await el("Undo").click();
      assert.equal(await el("Code").inputValue(), initial);
      await editor.close();
    } finally {
      session.close();
    }
  }
  await page.click("#pilotDismiss");
  await page.click("#pilotChallenges");
  const upload = (payload) =>
    page.setInputFiles("#pilotFile", {
      name: "sort.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(payload)),
    });
  await upload({});
  await page.waitForSelector("#pilotFileError:not(:empty)");
  await upload(runs[0]);
  await page.click("#pilotReplay");
  await page.locator('[data-event="grasp"]').first().click();
  assert.equal(
    Number(await page.inputValue("#scrub")),
    runs[0].analysis.events[0].tick,
  );
  await page.click("#pilotPlay");
  await page.evaluate(() => paintFrame((lastPaint += 100)));
  assert.ok(
    Number(await page.inputValue("#scrub")) > runs[0].analysis.events[0].tick,
  );
  await page.click("#exitReplay");
  for (const [id, route] of Object.entries(routes)) {
    await page.goto(
      pathToFileURL("dist/robotics-arm-studio.html").href +
        "?example=pilot-" +
        id,
    );
    const res = await exercise(route);
    assert.equal(res.success, true, id);
    if (["tray", "divider"].includes(id))
      assert.equal(res.trial.cleanSuccess, true);
    if (id === "peg") assert.equal(res.insert.seated, true);
    const run = await report();
    console.log(id, run.outcome, run.ticks, run.grade.checks);
    assert.equal(run.outcome, "passed");
    assert.equal(run.challenge, id);
    assert.deepEqual(
      readPilotReport(JSON.stringify(run)).analysis,
      run.analysis,
    );
    assert.equal(run.frames.length, run.ticks + 1);
    assert.equal(run.commands.length, route.split(" ").length);
    assert.ok(
      run.commands.every(
        (c) => c.endTick >= c.tick && c.endMs >= c.elapsedMs && c.source,
      ),
    );
    assert.deepEqual(errors, []);
  }
  await page.click("#pilotReplay");
  assert.deepEqual(errors, []);
  await page.evaluate(() => paintFrame((lastPaint += 100)));
  assert.ok(Number(await page.inputValue("#scrub")) > 0);
  await page.click("#exitReplay");
  await page.click("#pilotChallenges");
  await page.selectOption("#pilotMode", "screen");
  await page.selectOption("#pilotOperator", "Other agent");
  await page.click('[data-challenge="transfer"]');
  if (process.env.PILOT_SCREEN)
    await page.screenshot({ path: "reports/picker.png" });
  await page.click("#pilotStart");
  assert.equal(await page.isVisible("#reset"), false);
  await page.evaluate(() => {
    document.getElementById("run").click();
    // Keep the replay and restarted trial on the same synthetic clock.
    // Wall time can overtake it on software-rendered workcells.
    paintFrame((window.lastPaint += 100));
  });
  assert.equal(await page.evaluate(() => armature.frame().tick), 0);
  for (const method of ["step", "reset"])
    await assert.rejects(
      page.evaluate((key) => armature[key](), method),
      /screen trial/,
    );
  await page.click("#pilotHelp");
  const assisted = await report();
  assert.equal(assisted.interventions, 1);
  assert.equal(assisted.mode, "screen");
  assert.equal(assisted.operator, "Other agent");
  assert.equal(assisted.outcome, "assisted");
  assert.equal(assisted.commandLimit, 120);
  if (process.env.PILOT_SCREEN)
    await page.screenshot({ path: "reports/report.png" });
  async function restart() {
    await page.click("#pilotDismiss");
    await page.click("#pilotChallenges");
    await page.click("#pilotStart");
  }
  await restart();
  await exercise("X20 Y20 close Y120 X190 Y30 open");
  const completed = await report();
  assert.equal(completed.mode, "screen");
  assert.equal(completed.outcome, "passed");
  assert.equal(completed.commands.length, 7);
  assert.deepEqual(extract(completed).skill.order, [0]);
  assert.match(
    extract({ ...assisted, outcome: "passed", grade: completed.grade }, false)
      .errors[0].message,
    /placement checks/,
  );
  await restart();
  await exercise(Array(60).fill("X10 X0").join(" "));
  const exhausted = await report();
  assert.equal(exhausted.outcome, "command limit");
  assert.equal(exhausted.commands.length, 120);
  await page.click("#pilotDismiss");
  await page.click("#pilotChallenges");
  await page.selectOption("#pilotMode", "practice");
  await page.click("#pilotStart");
  await exercise("X20");
  await page.click("#reset");
  const reset = await report();
  assert.equal(reset.resets, 1);
  assert.equal(reset.outcome, "reset");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
