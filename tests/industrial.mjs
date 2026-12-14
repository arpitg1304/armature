import { controlStudioFrames } from "./studio-frames.mjs";
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const project = JSON.parse(await readFile("examples/industrial-packing.json"));
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    offline: true,
    deviceScaleFactor: process.env.CI ? 0.5 : 1,
    viewport: { width: 1440, height: 920 },
  });
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.log(error.message);
  });
  await mkdir("reports", { recursive: true });
  const shot = async (name) => {
    await page.evaluate(() => paintFrame(performance.now()));
    await page.screenshot({ path: "reports/" + name + ".png" });
  };
  const current = () => page.evaluate(() => armature.builder.project);
  await controlStudioFrames(page);
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  await page.evaluate((p) => armature.builder.loadProject(p), project);
  await page.evaluate(() => armature.builder.setMode("scene"));
  await shot("industrial-bench");
  await page.click('[data-entity="tray"]');
  await page.click("#entityGrid");
  const tray = async () =>
    (await current()).entities.find((e) => e.id === "tray");
  assert.deepEqual((await tray()).position, [0.2, 0.015, 0]);
  await page.click("#buildUndo");
  assert.deepEqual((await tray()).position, [0.19, 0.015, 0]);
  await page.evaluate(() => armature.builder.setMode("presets"));
  await page.evaluate(
    () => (document.querySelector("#scene").closest("details").open = true),
  );
  await page.click("#fastenerLab");
  await shot("industrial-bolt");
  const view = await page.locator(".turnView").boundingBox();
  await page.mouse.move(view.x + 30, view.y + 100);
  await page.mouse.down();
  await page.mouse.move(view.x + 150, view.y + 100, { steps: 6 });
  await page.mouse.up();
  assert.match(await page.innerText("#turnLab output"), /7.500 mm/);
  await page.click('[data-turn="0"]');
  assert.match(await page.innerText("#turnLab output"), /9.000 mm/);
  await page.selectOption("#turnLab select", "screw");
  for (let i = 0; i < 15; i++) await page.click('[data-turn="90"]');
  assert.match(await page.innerText("#turnLab output"), /0.250 mm/);
  await page.click('[data-turn="90"]');
  assert.match(await page.innerText("#turnLab output"), /Seated/);
  await page.click('[data-turn="-90"]');
  assert.match(await page.innerText("#turnLab output"), /0.250 mm/);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("industrial-screw");
  await page.keyboard.press("Escape");
  await page.locator("#turnLab").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.selectOption("#scene", "kitting");
  assert.equal(await page.isVisible("#industrialNote"), false);
  await page.selectOption("#scene", "industrial");
  assert.equal(await page.isVisible("#industrialNote"), true);
  assert.deepEqual(errors, []);
  console.log("PASS industrial grid, undo and fastening preview");
} finally {
  await browser.close();
}
