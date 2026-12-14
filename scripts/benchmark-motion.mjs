// Run after npm run build with other heavy workloads idle.
// node scripts/benchmark-motion.mjs [--baseline]
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const build = new URL("../dist/robotics-arm-studio.html", import.meta.url);
const bundle = await readFile(build);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const viewport = { width: 1920, height: 1080 };
const round = (n) => Number(n.toFixed(2));
const frames = 366;

async function measure(browser, profile) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    offline: true,
  });
  try {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      // Keep real browser scheduling. Supply a fixed simulation delta with
      // sub-microsecond slack to avoid losing a tick to floating point rounding.
      const raf = window.requestAnimationFrame.bind(window);
      let last,
        clock = performance.now();
      window.requestAnimationFrame = (cb) =>
        raf((now) => {
          if (now !== last) {
            clock += 1000 / 30 + 0.0001;
            last = now;
          }
          cb(clock);
        });
    });
    await page.goto(build.href);
    const result = await page.evaluate(
      async ({ profile, frames }) => {
        const field = (id) => document.getElementById(id);
        Object.assign(document.querySelector("main").style, {
          position: "fixed",
          inset: "0",
        });
        field("displayQuality").value = profile;
        field("displayQuality").dispatchEvent(new Event("change"));
        field("seed").value = "1";
        field("variation").checked = false;
        field("reset").click();
        const frame = () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => resolve(performance.now())),
          );
        for (let i = 0; i < 12; i++) await frame();
        const canvas = document.querySelector("#canvas canvas");
        const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        const debug = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = gl.getParameter(
          debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER,
        );
        if (
          canvas.clientWidth !== 1920 ||
          canvas.clientHeight !== 1080 ||
          field("displayQuality").value !== profile ||
          field("scene").value !== "kitting" ||
          field("task").value !== "kit" ||
          field("robot").value !== "panda" ||
          armature.info().seed !== 1
        )
          throw Error(
            "Expected full-size seeded Panda kitting cell in " + profile,
          );
        const intervals = [],
          trace = [];
        field("run").click();
        let previous = performance.now();
        for (let i = 1; i <= frames; i++) {
          const now = await frame();
          intervals.push(now - previous);
          previous = now;
          if (armature.info().step !== i)
            throw Error("Expected one control tick per frame at " + i);
          trace.push(armature.observe());
        }
        if (gl.isContextLost() || document.hidden)
          throw Error("Invalid rendering context");
        return {
          renderer,
          bufferPx: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          intervals,
          trace,
        };
      },
      { profile, frames },
    );
    assert.deepEqual(errors, []);
    const { intervals, trace } = result;
    const firstHold = trace.findIndex((s) => s.grasped);
    const release = trace.findIndex((s, i) => i > firstHold && !s.grasped);
    const lift =
      Math.max(...trace.map((s) => s.objectPositions[1])) -
      trace[0].objectPositions[1];
    assert(
      firstHold >= 0 &&
        release > firstHold &&
        lift > 0.05 &&
        !trace.at(-1).grasped,
      "Expected grasp, lift and release",
    );
    const sorted = [...intervals].sort((a, b) => a - b);
    const percentile = (q) => round(sorted[Math.ceil(q * frames) - 1]);
    return {
      profile,
      renderer: result.renderer,
      bufferPx: result.bufferPx,
      fps: round((1000 * frames) / intervals.reduce((a, b) => a + b, 0)),
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      firstHoldStep: firstHold + 1,
      releaseStep: release + 1,
      liftMm: round(1000 * lift),
      traceHash: hash(JSON.stringify(trace)),
      intervalsMs: intervals.map(round),
    };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({
  channel: process.env.ARMATURE_BROWSER_CHANNEL || "chrome",
});
try {
  const profiles = [];
  for (const profile of ["performance", "studio", "cinema"]) {
    const measurement = await measure(browser, profile);
    profiles.push(measurement);
    assert.equal(
      measurement.traceHash,
      profiles[0].traceHash,
      "Different simulation state across display profiles",
    );
    const { intervalsMs, ...summary } = measurement;
    console.log(summary);
  }
  assert(bundle.equals(await readFile(build)), "Build changed during run");
  const report = {
    date: new Date().toISOString(),
    chrome: browser.version(),
    bundleBytes: bundle.length,
    sha256: hash(bundle),
    viewport,
    frames,
    method:
      "Offline headless Chrome, DPR 1. Panda kitting task, seed 1, no randomization. 12 warmup frames. Scripted expert executes one 30 Hz control tick per native animation callback. Real callback cadence includes physics, sensors and drawing and is refresh-limited. This is an accelerated workload at 60 FPS, not a real-time playback measurement.",
    profiles,
  };
  const directory = new URL("../reports/", import.meta.url);
  await mkdir(directory, { recursive: true });
  const file = process.argv.includes("--baseline")
    ? "motion-baseline.json"
    : "motion.json";
  await writeFile(
    new URL(file, directory),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log("Saved reports/" + file);
} finally {
  await browser.close();
}
