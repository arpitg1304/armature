// Exercise the same DOM-free pipeline used in RAH's hidden Studio frame.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const project = JSON.parse(
  execFileSync(process.execPath, [
    "benchmarks/generate.mjs",
    "mixed-width-v1",
    "--seed",
    "45",
  ]),
);
const browser = await chromium.launch({
  ...(process.env.CI ? {} : { channel: "chrome" }),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 840, height: 530 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() => {
    window.ARMATURE_TEST = true;
    window.requestAnimationFrame = () => 1;
  });
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);
  const result = await page.evaluate((project) => {
    const before = JSON.stringify(armature.observe());
    const frame = {
      q: armature.frame().joints,
      tcp: [0, 0.32, 0],
      objects: project.entities
        .filter((e) => e.role === "part")
        .map((e) => [...e.position, 0, 0, 0, 1]),
    };
    const original = JSON.stringify(frame);
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "width:640px;height:360px;position:fixed;inset:0;z-index:100";
    document.body.append(canvas);
    const view = armature.createPolicyView(canvas, project);
    function draw(lens) {
      view.draw([frame], 0, lens);
      return canvas.toDataURL();
    }
    const photo = draw("cell");
    const sensor = draw("overhead");
    const top = draw("top");
    const tool = draw("tool");
    const quality = view.quality;
    const cinema = view.setQuality("cinema");
    const film = draw("cell");
    const sensor2 = draw("overhead");
    view.setQuality("studio");
    const studio = draw("cell");
    view.setQuality("performance");
    const base = draw("cell");
    view.setQuality("photoreal");
    const restored = draw("cell");
    view.dispose();
    view.dispose();
    const themes = new Set([base]);
    for (const sceneTheme of ["industrial", "lab", "factory", "kitchen", "mars"]) {
      const surface = canvas.cloneNode();
      document.body.append(surface);
      const other = armature.createPolicyView(
        surface,
        { ...project, sceneTheme },
        { quality: "performance" },
      );
      other.draw([frame], 0, "cell");
      themes.add(surface.toDataURL());
      other.dispose();
      surface.remove();
    }
    return {
      themes: themes.size,
      quality,
      cinema,
      count: frame.objects.length,
      distinct: new Set([photo, top, tool, film, studio, base]).size,
      fixed:
        before === JSON.stringify(armature.observe()) &&
        original === JSON.stringify(frame),
      restored: photo === restored,
      sensor: sensor === sensor2,
    };
  }, project);
  assert.deepEqual(errors, []);
  assert.deepEqual(result, {
    quality: "photoreal",
    cinema: "cinema",
    count: 5,
    themes: 6,
    distinct: 6,
    fixed: true,
    restored: true,
    sensor: true,
  });
  console.log(
    "PASS: shared mixed-width playback, calibrated lenses, profile switching and simulation isolation.",
  );
} finally {
  await browser.close();
}
