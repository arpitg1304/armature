// Run npm run build, then node scripts/readme-motion.mjs from the project root.
// Requires ffmpeg on PATH and Chrome (or set CI=1 for Playwright Chromium).
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const samples = [
  { name: "fastening", project: "fasten-bolt", speed: 5, ticks: 1306 },
  { name: "packing", project: "precision-packing", speed: 3, ticks: 533 },
];
const scratch = await mkdtemp(join(tmpdir(), "armature-motion-"));
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const build = await readFile("dist/robotics-arm-studio.html", "utf8");
  // Use a temporary copy to expose the display camera and control clock to
  // Playwright. Leave all simulation, lighting and project code unchanged.
  const marker = "function animate(u) {";
  assert.equal(build.split(marker).length, 2);
  const file = join(scratch, "capture.html");
  await writeFile(
    file,
    build.replace(
      marker,
      `window.captureStage={renderer,camera:viewCamera,advance:advanceControl,draw:renderWorkspace};${marker}`,
    ),
  );
  await mkdir("docs/media", { recursive: true });
  for (const sample of samples) {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (fn) =>
        fn.name === "animate" ? 0 : request(fn);
    });
    await page.goto(pathToFileURL(file).href);
    const project = JSON.parse(
      await readFile("examples/" + sample.project + ".json"),
    );
    await page.evaluate(async (project) => {
      await armature.builder.loadProject(project);
      armature.builder.run();
      const canvas = document.createElement("canvas");
      canvas.width = 864;
      canvas.height = 440;
      captureStage.output = canvas;
      captureStage.renderer.setPixelRatio(1);
    }, project);
    const dir = join(scratch, sample.name);
    await mkdir(dir);
    let done = false;
    for (let i = 0; i < 200; i++) {
      const { png, status, tick } = await page.evaluate(paint, {
        ...sample,
        steps: i ? sample.speed * 2 : 0,
      });
      await writeFile(
        join(dir, String(i).padStart(3, "0") + ".png"),
        Buffer.from(png.split(",")[1], "base64"),
      );
      if (status === "succeeded") {
        assert.equal(
          tick,
          sample.ticks,
          "Task duration changed. Review and retime the camera cuts.",
        );
        done = true;
        break;
      }
      assert.notEqual(status, "failed");
    }
    assert(done);
    assert.deepEqual(errors, []);
    await page.close();
    const path = "docs/media/" + sample.name + ".gif";
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "15",
      "-i",
      join(dir, "%03d.png"),
      "-filter_complex",
      "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
      "-loop",
      "0",
      "-final_delay",
      "78",
      path,
    ]);
    console.log(path);
  }
} finally {
  await browser.close();
  await rm(scratch, { recursive: true, force: true });
}

// Executes inside the offline Studio page, always advancing whole 30 Hz ticks.
function paint({ name, speed, steps, ticks }) {
  const { advance, draw, renderer, camera, output } = captureStage;
  for (let n = 0; n < steps && !armature.frame().terminated; n++) advance();
  const state = armature.info().authoredTask,
    frame = armature.frame(),
    i = frame.tick;
  const driver = name === "fastening";
  const ctx = output.getContext("2d");
  const width = output.width,
    height = 364;
  renderer.setSize(width * 1.5, height * 1.5, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  // Each shot specifies its first tick, target XYZ, orbit distance, tilt and yaw.
  const views = driver
    ? [
        [0, 0.045, 0.094, 0.01, 0.693, 1.0, 1.22],
        [190, 0.092, 0.06, 0, 0.42, 1.08, 1.96],
        [400, 0.096, 0.07, 0, 0.44, 1.26, 0.28],
        [625, 0.13, 0.06, 0, 0.305, 1.14, 1.68],
        [845, 0.082, 0.064, 0, 0.43, 1.03, 1.09],
        [1050, 0.045, 0.094, 0.01, 0.693, 1.0, 1.22],
      ]
    : [
        [0, -0.12, 0.27, 0, 1.52, 1.14, 1.19],
        [53, 0.042, 0.08, 0, 0.435, 1.16, 1.03],
        [173, 0.115, 0.15, 0, 0.91, 1.36, 1.47],
        [279, 0.179, 0.076, 0, 0.51, 0.95, 1.19],
        [440, -0.12, 0.27, 0, 1.52, 1.14, 1.19],
      ];
  const [, x, y, z, dist, tilt, yaw] = views.filter((v) => i >= v[0]).at(-1);
  camera.position.set(
    x + dist * Math.sin(tilt) * Math.cos(yaw),
    y + dist * Math.cos(tilt),
    z + dist * Math.sin(tilt) * Math.sin(yaw),
  );
  camera.lookAt(x, y, z);
  draw(camera);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(renderer.domElement, 0, 0, width, height);
  const bar = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const white = "#f4f7fb",
    accent = "#c3ef74",
    muted = "#a0b5c1",
    base = "#101a22";
  const text = (str, x, y, font, color = white) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  };
  const mono = "bold 13px Menlo, monospace";
  bar(0, height, width, 76, base);
  const drive = state.fastening?.tighten;
  const passed = state.status === "succeeded";
  const stage = state.stageIndex;
  const title = passed
    ? "Verified"
    : driver
      ? ([
          "Collect driver",
          "Align bit",
          "Tighten",
          "Align bit",
          "Tighten",
          "Align bit",
          "Tighten",
          "Align bit",
          "Tighten",
          "Park driver",
          "Return home",
        ][stage] ?? "Verify seats")
      : state.stageName;
  text(
    driver ? "M10   /   DIAGONAL FASTENING" : "40 MM   /   PRECISION PACKING",
    24,
    388,
    mono,
    muted,
  );
  text(title, 23, 421, "bold 24px Arial", passed ? accent : white);
  bar(0, 437, width * (passed ? 1 : Math.min(1, i / ticks)), 3, accent);
  if (driver) {
    for (const [n, slot] of [0, 3, 1, 2].entries()) {
      const hole = drive?.holes[slot];
      const pos = 312 + n * 134;
      const t = hole?.turns ?? 0;
      const active = stage === 1 + 2 * n || stage === 2 + 2 * n;
      const ring = (value, color) => {
        ctx.beginPath();
        ctx.arc(
          pos + 18,
          399,
          17,
          -Math.PI / 2,
          -Math.PI / 2 + 2 * Math.PI * value,
        );
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();
      };
      ring(1, "#354450");
      ring(t / 6, accent);
      text(
        "0" + (slot + 1),
        pos + 10,
        404,
        mono,
        active || hole?.seated ? accent : muted,
      );
      text(
        t.toFixed(1) + " rev",
        pos + 47,
        395,
        mono,
        active || hole?.seated ? accent : white,
      );
      text(
        hole?.seated
          ? "Seated"
          : active
            ? stage % 2
              ? "Aligning"
              : "Driving"
            : "Ready",
        pos + 47,
        413,
        "13px Arial",
        muted,
      );
    }
  } else {
    const cube = frame.objects.find((o) => o.id === "cube");
    const mm = Math.round(cube.position[1] * 1000);
    const trace = (captureStage.trace ??= []);
    trace.push(mm);
    const last = Math.ceil(ticks / (speed * 2));
    text("CUBE HEIGHT", 318, 388, mono, muted);
    text(mm + " mm", 318, 419, "bold 22px Menlo, monospace", accent);
    for (let n = 0; n <= 3; n++) bar(462, 378 + n * 14, 375, 1, "#243744");
    for (let n = 0; n <= 15; n++) bar(462 + n * 25, 378, 1, 43, "#243744");
    ctx.beginPath();
    ctx.lineWidth = 2;
    const h = (v) => 420 - (42 * v) / 300;
    trace.forEach((v, n) => ctx.lineTo(462 + (n * 375) / last, h(v)));
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(462 + ((trace.length - 1) * 375) / last, h(mm), 4, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  bar(15, 15, 136, 28, base);
  text("PANDA   /   " + speed + "×", 28, 34, mono);
  return { status: state.status, tick: i, png: output.toDataURL() };
}
