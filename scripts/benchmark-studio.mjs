// Run after npm run build, with other heavy workloads idle.
// node scripts/benchmark-studio.mjs [--baseline]
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";

const build = new URL("../dist/robotics-arm-studio.html", import.meta.url);
const bundle = await readFile(build);
const reports = new URL("../reports/", import.meta.url);
const name = process.argv.includes("--baseline")
  ? "studio-benchmark-baseline.json"
  : "studio-benchmark.json";
const viewport = { width: 1920, height: 1080 };
const warmup = 12;
const samples = 90;
const round = (n) => Number(n.toFixed(2));

async function measure(browser, profile) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    offline: true,
  });
  try {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((profile) => {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          const quality = document.getElementById("displayQuality");
          quality.value = profile;
          quality.dispatchEvent(new Event("change"));
          // The normal sidebar and recorder would shrink the canvas below 1080p.
          Object.assign(document.querySelector("main").style, {
            position: "fixed",
            inset: "0",
          });
          const canvas = document.querySelector("#canvas canvas");
          const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
          window.benchmarkReady = new Promise((resolve) => {
            // Allow ResizeObserver to apply full size, then synchronize one draw.
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                gl.readPixels(
                  0,
                  0,
                  1,
                  1,
                  gl.RGBA,
                  gl.UNSIGNED_BYTE,
                  new Uint8Array(4),
                );
                resolve(performance.now());
              }),
            );
          });
        },
        { once: true },
      );
    }, profile);
    await page.goto(build.href, { timeout: 60000 });
    const result = await page.evaluate(
      async ({ profile, warmup, samples }) => {
        const canvas = document.querySelector("#canvas canvas");
        const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        const startupMs = await window.benchmarkReady;
        if (
          !startupMs ||
          document.getElementById("displayQuality").value !== profile ||
          canvas.clientWidth !== 1920 ||
          canvas.clientHeight !== 1080 ||
          document.getElementById("scene").value !== "kitting" ||
          document.getElementById("robot").value !== "panda"
        )
          throw Error("Expected full-size Panda kitting cell in " + profile);
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = gl.getParameter(
          info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER,
        );
        const frame = () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => resolve(performance.now())),
          );
        for (let i = 0; i < warmup; ++i) await frame();
        const intervals = [];
        let previous = await frame();
        for (let i = 0; i < samples; ++i) {
          const now = await frame();
          intervals.push(now - previous);
          previous = now;
        }
        if (gl.isContextLost() || document.hidden)
          throw Error("Invalid render context");
        return {
          renderer,
          startupMs,
          bufferPx: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          intervals,
        };
      },
      { profile, warmup, samples },
    );
    if (errors.length) throw Error(errors.join("\n"));
    const sorted = [...result.intervals].sort((a, b) => a - b);
    const percentile = (q) => round(sorted[Math.ceil(samples * q) - 1]);
    return {
      profile,
      renderer: result.renderer,
      softwareRendererDetected:
        /swiftshader|llvmpipe|software rasterizer/i.test(result.renderer),
      bufferPx: result.bufferPx,
      startupMs: round(result.startupMs),
      fps: round((1000 * samples) / sorted.reduce((a, b) => a + b, 0)),
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      intervalsMs: result.intervals.map(round),
    };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({
  channel: process.env.ARMATURE_BROWSER_CHANNEL || "chrome",
});
try {
  const report = {
    date: new Date().toISOString(),
    hardware: {
      os: os.version(),
      model:
        process.platform === "darwin"
          ? execFileSync("/usr/sbin/sysctl", ["-n", "hw.model"], {
              encoding: "utf8",
            }).trim()
          : null,
      cpu: os.cpus()[0]?.model,
      ramGiB: round(os.totalmem() / 2 ** 30),
    },
    chrome: browser.version(),
    bundleBytes: bundle.length,
    sha256: createHash("sha256").update(bundle).digest("hex"),
    viewport,
    warmup,
    samples,
    method:
      "Offline headless Chrome, fresh pages in one browser. Full viewport at DPR 1, idle Panda kitting cell with live camera refresh. Startup from navigation through synchronized pixel read after two animation callbacks. Frame intervals measure callback cadence including app rendering, subject to refresh limits. Percentiles use nearest rank.",
    gpuMemoryBytes: null,
    limitation:
      "WebGL exposes no reliable per-page GPU memory usage. Frame times are browser cadence, not GPU execution times.",
    profiles: [],
  };
  for (const profile of ["performance", "studio", "cinema", "photoreal"]) {
    const result = await measure(browser, profile);
    report.profiles.push(result);
    const { intervalsMs, ...summary } = result;
    console.log(summary);
  }
  if (!bundle.equals(await readFile(build)))
    throw Error("Build changed during benchmark");
  await mkdir(reports, { recursive: true });
  await writeFile(
    new URL(name, reports),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log("Saved reports/" + name);
} finally {
  await browser.close();
}
