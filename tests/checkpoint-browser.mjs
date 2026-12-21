import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.ARMATURE_BROWSER_CHANNEL || "chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  await page.click("#stressOpen");
  await page.click("#liftOpen");
  const panel = page.locator("#liftPanel");
  const run = panel.locator("[data-run]");
  await run.click();
  await run.click();
  await panel.getByText("Run cancelled.").waitFor();
  await run.click();
  await panel.getByText(/Replay verified/).waitFor({ timeout: 60000 });
  console.log(await panel.innerText());
  await run.click();
  await panel.getByText(/fresh seeds passed/).waitFor({ timeout: 305000 });
  await panel.locator("summary").click();
  assert.equal(await panel.locator("tbody tr").count(), 30);
  const download = page.waitForEvent("download");
  await panel.locator("[data-export]").click();
  const data = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  assert.equal(data.report.checkpointId, data.checkpoint.id);
  assert.equal(data.report.outcomes.length, 27);
  console.log(await panel.innerText());
  await panel.locator("[data-close]").click();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
