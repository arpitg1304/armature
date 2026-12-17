import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { controlStudioFrames } from "./studio-frames.mjs";

const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1440, height: 950 },
    deviceScaleFactor: 0.5,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await controlStudioFrames(page);
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  await page.click("#buildScene");
  for (const seed of [42, 45]) {
    const buffer = execFileSync(process.execPath, [
      "benchmarks/generate.mjs",
      "mixed-width-v1",
      "--seed",
      String(seed),
    ]);
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.click("#buildImport"),
    ]);
    await chooser.setFiles({
      name: "challenge.json",
      mimeType: "application/json",
      buffer,
    });
    await page.waitForFunction(
      (n) =>
        armature.builder.project?.seed === n &&
        armature.builder.project?.name === "Mixed-width sorting",
      seed,
    );
    const loaded = await page.evaluate(() => {
      paintFrame(performance.now());
      return armature.builder.project;
    });
    assert.deepEqual(loaded, JSON.parse(buffer));
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline Studio imported both two- and five-part benchmark projects unchanged.",
  );
} finally {
  await browser.close();
}
