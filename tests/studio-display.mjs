import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  ...(process.env.CI ? {} : { channel: "chrome" }),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url());
  });
  await page.addInitScript(() => {
    const frames = [];
    window.requestAnimationFrame = (callback) => frames.push(callback);
    window.drawFrame = (time) => frames.splice(0).forEach((cb) => cb(time));
  });
  await page.goto(
    pathToFileURL(path.resolve("dist/robotics-arm-studio.html")).href,
  );
  assert.equal(await page.locator("#displayQuality").inputValue(), "studio");
  const result = await page.evaluate(() => {
    const quality = document.getElementById("displayQuality");
    const viewport = document.querySelector("#canvas canvas");
    const feeds = ["overheadFeed", "wristFeed"].map((id) =>
      document.getElementById(id),
    );
    const preview = document.createElement("canvas");
    preview.width = 320;
    preview.height = 200;
    const context = preview.getContext("2d");
    let time = performance.now();
    function sample(profile) {
      quality.value = profile;
      if (quality.value !== profile) throw Error("Missing profile " + profile);
      quality.dispatchEvent(new Event("change", { bubbles: true }));
      // Draw first, then cross the 160 ms RGB refresh interval. Any leaked
      // spectator state will be present when the live sensors render.
      armature.render();
      window.drawFrame((time += 200));
      context.drawImage(viewport, 0, 0, preview.width, preview.height);
      return {
        view: preview.toDataURL(),
        rgb: feeds.map((feed) => feed.toDataURL()),
      };
    }
    const before = JSON.stringify(armature.observe());
    const base = sample("performance");
    const studio = sample("studio");
    document.getElementById("contactShading").checked = false;
    const noContact = sample("studio");
    const inspect = document.getElementById("collisionView");
    inspect.click();
    const overlay = sample("studio");
    inspect.click();
    document.getElementById("contactShading").checked = true;
    const photo = sample("photoreal");
    // Inspect the actual pixels handed to PNG export, then check that
    // the next live frame uses the original camera and shader state.
    let still;
    viewport.toBlob = () => {
      context.drawImage(viewport, 0, 0, preview.width, preview.height);
      still = preview.toDataURL();
    };
    try {
      document.getElementById("snapshot").click();
    } finally {
      delete viewport.toBlob;
    }
    const live = sample("photoreal");
    const cinema = sample("cinema");
    const focus = document.getElementById("focusTool");
    const depthAvailable = !focus.parentElement.hidden;
    focus.checked = true;
    const focused = sample("cinema");
    focus.checked = false;
    const refocused = sample("cinema");
    const restored = sample("performance");
    const fixed = before === JSON.stringify(armature.observe());
    // Positive control for a stale or blank camera feed.
    document.getElementById("workLights").click();
    const dark = sample("studio");
    return {
      fixed,
      snapshot: Boolean(still) && (!depthAvailable || still !== photo.view),
      liveRestored: live.view === photo.view,
      inspection: overlay.view !== noContact.view,
      changed: studio.view !== base.view,
      shadows: studio.view !== noContact.view,
      reflection: !depthAvailable || photo.view !== cinema.view,
      focus: !depthAvailable || cinema.view !== focused.view,
      noTrails: cinema.view === refocused.view,
      restored: restored.view === base.view,
      invariant: feeds.map((feed, i) =>
        [
          studio,
          noContact,
          overlay,
          photo,
          live,
          cinema,
          focused,
          refocused,
          restored,
        ].every((s) => s.rgb[i] === base.rgb[i]),
      ),
      responsive: feeds.map((feed, i) => dark.rgb[i] !== base.rgb[i]),
    };
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(result, {
    fixed: true,
    snapshot: true,
    liveRestored: true,
    inspection: true,
    changed: true,
    shadows: true,
    focus: true,
    reflection: true,
    noTrails: true,
    restored: true,
    invariant: [true, true],
    responsive: [true, true],
  });
  console.log(
    "PASS: display profiles change the viewport and preserve both live RGB feeds.",
  );
} finally {
  await browser.close();
}
