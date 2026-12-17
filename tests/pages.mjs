import { pathToFileURL } from "node:url";
import { controlStudioFrames } from "./studio-frames.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";

// Serve under a project path, as GitHub Pages does.
const html = await readFile("_site/index.html");
const server = createServer((req, res) => {
  if (req.url.split("?")[0] !== "/armature/") {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(html);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.CI ? {} : { channel: "chrome" }),
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const context = await browser.newContext({ deviceScaleFactor: 0.5 });
  const page = await context.newPage();
  const errors = [],
    requests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (req) => requests.push(req.url()));
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 1;
  });
  await page.goto(origin + "/armature/");
  await page.waitForFunction(() => window.armature?.builder);
  assert.equal(await page.locator('#task option[value^="memory_"]').count(), 0);
  assert.equal(await page.evaluate(() => !!armature.memory), false);
  assert.equal(await page.locator("#memorySettingsHost").isVisible(), false);
  const result = await page.evaluate(() => {
    armature.reset({ robotId: "so101", task: "kit", seed: 42 });
    const action = armature.observe().state;
    for (let i = 0; i < 30; i++) armature.step(action);
    return armature.observe();
  });
  assert.ok(result);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, [origin + "/armature/"]);
  await page.goto(origin + "/armature/?memory=1");
  await page.waitForFunction(() => !!window.armature?.memory);
  assert.equal(await page.locator('#task option[value^="memory_"]').count(), 4);
  assert.deepEqual(errors, []);
  await page.goto(origin + "/armature/?example=unknown");
  assert.equal(await page.locator("#graspChallenge").count(), 0);
  const saved = await readFile("examples/camera-transfer.json", "utf8");
  await page.evaluate(
    (value) => localStorage.setItem("armature.authoring.v1", value),
    saved,
  );
  await testChallenge(
    await page.context().newPage(),
    origin + "/armature/",
    saved,
  );
  await testChallenge(
    await browser.newPage({ offline: true, deviceScaleFactor: 0.5 }),
    pathToFileURL("dist/robotics-arm-studio.html").href,
    null,
  );
  console.log(
    "Pages smoke passed: project-path boot, hidden memory, simulation steps, no dependencies, research opt-in, guided repair, undo and draft isolation online and offline.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

async function testChallenge(page, url, saved) {
  await controlStudioFrames(page);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(45000);
  await page.goto(url + "?example=missed-grasp");
  const card = page.locator("#graspChallenge");
  const action = card.locator(".primary");
  const paint = async (frames = 1) =>
    page.evaluate((frames) => {
      window.now ??= performance.now();
      for (let i = 0; i < frames; i++) {
        paintFrame((window.now += 100));
        if (
          ["failed", "succeeded"].includes(armature.info().authoredTask?.status)
        )
          break;
      }
    }, frames);
  await paint();

  assert.deepEqual(errors, []);
  assert.equal(
    await action.innerText(),
    "Run challenge",
    await card.innerText(),
  );
  const original = await page.evaluate(() => armature.builder.project);
  await page.evaluate(() => {
    document.getElementById("speed").value = "2";
    // After the first real frame, skip rasterizing intermediate frames during
    // fast-forward. The authored controller and contact checks run every tick.
    const gl = WebGL2RenderingContext.prototype;
    gl.drawElements = gl.drawArrays = () => {};
  });
  await action.click();
  await paint(50);
  assert.match(await card.innerText(), /Grasp failed · tick 31/);
  await action.click();
  await paint();
  assert.equal(await action.innerText(), "Run again", await card.innerText());
  const repaired = structuredClone(original);
  repaired.task.stages[0].timeout = 10;
  assert.deepEqual(
    await page.evaluate(() => armature.builder.project),
    repaired,
  );
  await card.getByText("Undo", { exact: true }).click();
  await paint();
  assert.deepEqual(
    await page.evaluate(() => armature.builder.project),
    original,
  );
  await action.click();
  await paint(50);
  await action.click();
  await paint();
  await action.click();
  await paint(210);
  assert.match(await card.innerText(), /All six stages passed · tick 533/);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("armature.authoring.v1")),
    saved,
  );
  assert.deepEqual(errors, []);
  await card.getByText("Exit practice").click();
  await page.waitForURL(url);
  assert.equal(await page.locator("#graspChallenge").count(), 0);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("armature.authoring.v1")),
    saved,
  );
  await page.close();
}
