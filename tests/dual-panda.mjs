import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch({
  channel: process.env.ARMATURE_BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message.slice(0, 250));
  });
  const url = pathToFileURL("dist/dual-panda.html").href;
  await page.goto(url);
  await page.waitForURL("**/robotics-arm-studio.html?example=dual-panda");
  await page.locator("#run").waitFor();
  await page.waitForTimeout(1300);
  await page.screenshot({ path: "reports/dual-panda.png" });
  await page.locator("select").selectOption("performance");
  const click = (s) => page.locator(s).click();
  const y = page.getByLabel("Y millimeters");
  await click("#right");
  await click('[aria-label="Decrease Y"]');
  await click("#close");
  await click("#left");
  assert.equal(await y.inputValue(), "320");
  assert.equal(await page.locator("#width").textContent(), "80 mm");
  await click("#right");
  assert.equal(await y.inputValue(), "295");
  assert.equal(await page.locator("#width").textContent(), "0 mm");
  await y.fill("240");
  await click("form .primary");
  await page.getByText("Motion complete").waitFor();
  assert.equal(await y.inputValue(), "240");
  await click("#reset");
  await click("#run");
  await page.keyboard.press("Escape");
  await page.getByText("Stopped at current pose").waitFor();
  await click("#run");
  await page.getByText("Motion complete").waitFor({ timeout: 45000 });
  assert.equal(await y.inputValue(), "320");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "reports/dual-mobile.png" });
  assert.deepEqual(errors, []);
  console.log("Dual Panda offline browser checks passed");
} finally {
  await browser.close();
}
