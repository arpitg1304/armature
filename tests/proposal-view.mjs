import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const browser = await chromium.launch({
  ...(process.env.CI ? {} : { channel: "chrome" }),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Control frames so every comparison includes a fresh sensor capture.
  await page.addInitScript(() => {
    const queue = [];
    window.requestAnimationFrame = (fn) => queue.push(fn);
    window.drawFrame = (time) => queue.splice(0).forEach((fn) => fn(time));
  });
  await page.goto(pathToFileURL("dist/armature-agent.html").href);
  const result = await page.evaluate(() => {
    const { builder, authoring } = armature;
    const root = document.getElementById("agentReview").shadowRoot;
    const click = (selector) => root.querySelector(selector).click();
    const canvas = document.querySelector("#canvas canvas");
    const feeds = ["overheadFeed", "wristFeed"].map((id) =>
      document.getElementById(id),
    );
    const off = document.createElement("canvas");
    off.width = 540;
    off.height = 340;
    let time = performance.now();
    function sample() {
      armature.render();
      drawFrame((time += 220));
      off.getContext("2d").drawImage(canvas, 0, 0, off.width, off.height);
      return {
        view: off.toDataURL(),
        rgb: feeds.map((c) => c.toDataURL()),
        state: JSON.stringify([
          armature.observe(),
          builder.project,
          localStorage.getItem("armature.authoring.v1"),
        ]),
      };
    }
    sample();
    const base = sample();
    click("#example");
    const changes = sample();
    click('[data-mode="after"]');
    const after = sample();
    const proposedParts = builder.drawReview(({ objects, specs }) =>
      objects.map((node, index) => [node.position.z, specs[index].id]),
    );
    click('[data-mode="before"]');
    const before = sample();
    click('[data-mode="changes"]');
    const again = sample();
    click("#discard");
    const discarded = sample();
    const project = builder.project;
    const part = project.entities.find((e) => e.role === "part");
    const request = {
      revision: authoring.revision(project),
      operations: [
        { op: "clone", id: part.id, newId: "overlap" },
        { op: "update", id: part.id, changes: { mass: 0.12 } },
      ],
    };
    const review = builder.reviewPatch(request);
    let restoredOnError = false;
    try {
      builder.drawReview(() => {
        throw Error("Injected render failure");
      });
    } catch (e) {
      restoredOnError = e.message === "Injected render failure";
    }
    builder.endReview();
    const restored = sample();
    const samples = [changes, after, before, again, discarded, restored];
    return {
      proposedParts,
      different: new Set([base.view, changes.view, after.view]).size,
      before: base.view === before.view,
      repeat: changes.view === again.view,
      discard: base.view === discarded.view,
      state: samples.every((s) => s.state === base.state),
      sensors: base.rgb.map((image, i) =>
        samples.every((s) => s.rgb[i] === image),
      ),
      counts: review.counts,
      overlap: review.warnings.some((w) =>
        w.message.includes("Possible overlap"),
      ),
      restoredOnError: restoredOnError && base.view === restored.view,
    };
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(result, {
    proposedParts: [
      [-0.09, "blocks"],
      [0.09, "blocks"],
    ],
    different: 3,
    before: true,
    repeat: true,
    discard: true,
    state: true,
    sensors: [true, true],
    counts: { added: 1, changed: 1, removed: 0 },
    overlap: true,
    restoredOnError: true,
  });
  console.log(
    "PASS 3D comparison, stable-ID counts, overlap warnings, discarded edits, draw failure cleanup and unchanged observations, draft and RGB feeds.",
  );
} finally {
  await browser.close();
}
