import { controlStudioFrames } from "./studio-frames.mjs";
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const project = JSON.parse(await readFile("examples/precision-packing.json"));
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
  const original = await current();
  await page.click("#buildLibrary");
  await page.locator("#libraryGrid [data-library-id]").first().waitFor();
  assert.equal(await page.locator("[data-library-id]").count(), 207);
  await shot("library-gallery");
  await page.fill("#librarySearch", "Workcell Parts");
  assert.equal(await page.locator("[data-library-id]").count(), 16);
  await page.click('[data-library-id="lib_wc_bearing_32_12_10"]');
  assert.match(await page.locator("#librarySpecs").innerText(), /12 mm/);
  await page.locator("#libraryPreview").press("ArrowRight");
  assert(
    await page
      .locator("#libraryAdd")
      .evaluate(
        (button) =>
          button.getBoundingClientRect().bottom <=
          document.querySelector("#sceneLibrary").getBoundingClientRect()
            .bottom,
      ),
  );
  await shot("library-industrial");
  await page.click("#libraryAdd");
  await page.locator("#sceneLibrary").waitFor({ state: "hidden" });
  assert.equal(
    (await current()).entities.at(-1).type,
    "lib_wc_bearing_32_12_10",
  );
  await page.evaluate(() => armature.builder.undo());
  await page.click("#buildLibrary");
  await page.click('[data-library-role="fixture"]');
  assert.equal(await page.locator("[data-library-id]").count(), 68);
  await page.fill("#librarySearch", "tote");
  await page.click('[data-library-id="lib_tote_small"]');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("library-mobile");
  assert(
    await page
      .locator("#sceneLibrary")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.click("#libraryAdd");
  await page.locator("#sceneLibrary").waitFor({ state: "hidden" });
  const added = (await current()).entities.at(-1);
  assert.equal(added.type, "lib_tote_small");
  assert.equal(added.role, "fixture");
  assert(await page.locator("#entityRole").isDisabled());
  await page.click("#buildLibrary");
  await page.fill("#librarySearch", "cube 40mm");
  await page.click('[data-library-id="lib_cube_40"]');
  await page.click("#libraryAdd");
  await page.locator("#sceneLibrary").waitFor({ state: "hidden" });
  const next = (await current()).entities.at(-1);
  assert.equal(next.type, "lib_cube_40");
  assert.notDeepEqual(
    [next.position[0], next.position[2]],
    [added.position[0], added.position[2]],
  );
  const download = page.waitForEvent("download");
  await page.click("#buildExport");
  const saved = JSON.parse(await readFile(await (await download).path()));
  assert.deepEqual(saved, await current());
  await page.evaluate(() => {
    armature.builder.undo();
    armature.builder.undo();
  });
  assert.deepEqual(await current(), original);
  await shot("library-workcell");
  await page.click("#buildTask");
  if (!(await page.locator('[data-stage="pack-4"]').isVisible()))
    await page.click('[data-toggle-block="pack"]');
  await page.click('[data-stage="pack-4"]');
  assert(await page.locator("#stageDelete").isHidden());
  assert(await page.locator('[data-delete-stage="pack-4"]').isHidden());
  await page.click("#stageConditions summary");
  assert.equal(await page.locator(".stageRule").count(), 2);
  await page.click('[data-add-condition="failure"]');
  const row = page.locator(".stageRule").last();
  await row.locator('[aria-label="Object"]').selectOption("protected");
  await row.locator('[aria-label="Condition"]').selectOption("maxDisplacement");
  await row.locator('[aria-label="Match"]').selectOption("no");
  await row.locator("input").fill("12");
  await row.scrollIntoViewIfNeeded();
  await shot("library-conditions");
  await page.click("#stageApply");
  const updated = (await current()).task.stages[4];
  assert.deepEqual(updated.failure, [
    { object: "protected", kind: "maxDisplacement", metres: 0.012, not: true },
  ]);
  assert.deepEqual(updated.success, original.task.stages[4].success);
  await page.evaluate(() => armature.builder.undo());
  assert.deepEqual(await current(), original);
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline library, mobile, sequential placement, undo, export and stage guards.",
  );
} finally {
  await browser.close();
}
