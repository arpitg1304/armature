// Offline native / browser comparison. A local MJB is never published in the report.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const python =
  process.env.RAH_MUJOCO_PYTHON ||
  path.join(
    process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"),
    "robot-harness",
    "mujoco-venv",
    "bin",
    "python",
  );
const limits = {
  stampS: 1e-10,
  ctrl: 1e-10,
  jointRad: 1e-5,
  velocityRadS: 1e-3,
  torqueNm: 0.01,
  gripper: 1e-5,
  tcpM: 0.00001,
  objectM: 0.0001,
  rotationRad: 0.001,
  contacts: 0,
  pairCounts: 0,
  sceneM: 1e-5,
  sceneRad: 0.001,
  normalN: 0.1,
};
const traceDir = "reports/mujoco-parity";
function sample(frame, ncon) {
  const pairs = {},
    counts = {};
  for (const { a, b, normalN } of frame.contacts) {
    const pair = [a, b].sort().join("/");
    counts[pair] = (counts[pair] ?? 0) + 1;
    pairs[pair] = (pairs[pair] ?? 0) + normalN;
  }
  const { step, stamp, ctrl, q, velocity, torques, gripper, tcp } = frame;
  const { position, quaternion } = frame.objects[0];
  return {
    step,
    stamp,
    ctrl,
    q,
    velocity,
    torques,
    gripper,
    tcp,
    position,
    quaternion,
    ncon,
    pairs,
    counts,
  };
}
function delta(a, b) {
  assert.equal(a.length, b.length);
  assert(a.length);
  return a.map((x, i) => x - b[i]);
}
function maxAbs(a, b) {
  return Math.max(...delta(a, b).map(Math.abs));
}
// Use chord length for numerical stability near zero. q and -q encode the same rotation.
function angle(a, b) {
  for (const q of [a, b])
    assert(Math.abs(Math.hypot(...q) - 1) < 1e-8, "invalid quaternion");
  const distance = Math.min(
    Math.hypot(...delta(a, b)),
    Math.hypot(
      ...delta(
        a,
        b.map((x) => -x),
      ),
    ),
  );
  return 4 * Math.asin(distance / 2);
}
function sceneErrors(native, browser) {
  let sceneM = 0,
    sceneRad = 0;
  for (const field of ["links", "cameras", "fixtures"]) {
    assert.equal(browser[field].length, native[field].length);
    for (const pose of native[field]) {
      const other = browser[field].find((o) => o.name === pose.name);
      assert(other, pose.name + " missing from " + field);
      sceneM = Math.max(
        sceneM,
        Math.hypot(...delta(pose.position, other.position)),
      );
      sceneRad = Math.max(sceneRad, angle(pose.quaternion, other.quaternion));
    }
  }
  return { sceneM, sceneRad };
}
function compare(a, b) {
  const pairs = new Set([...Object.keys(a.pairs), ...Object.keys(b.pairs)]);

  return {
    stampS: Math.abs(a.stamp - b.stamp),
    ctrl: maxAbs(a.ctrl, b.ctrl),
    jointRad: maxAbs(a.q, b.q),
    velocityRadS: maxAbs(a.velocity, b.velocity),
    torqueNm: maxAbs(a.torques, b.torques),
    gripper: Math.abs(a.gripper - b.gripper),
    tcpM: Math.hypot(...delta(a.tcp, b.tcp)),
    objectM: Math.hypot(...delta(a.position, b.position)),
    rotationRad: angle(a.quaternion, b.quaternion),
    pairCounts: Math.max(
      0,
      ...Array.from(pairs, (p) =>
        Math.abs((a.counts[p] ?? 0) - (b.counts[p] ?? 0)),
      ),
    ),
    contacts: Math.abs(a.ncon - b.ncon),
    normalN: Math.max(
      0,
      ...Array.from(pairs, (p) =>
        Math.abs((a.pairs[p] ?? 0) - (b.pairs[p] ?? 0)),
      ),
    ),
  };
}
async function run(page, modelPath, robot, kg) {
  const id = robot + "-" + kg * 1000 + "g";
  const native = JSON.parse(
    execFileSync(
      python,
      ["scripts/mujoco-reference.py", robot, String(kg), "--model", modelPath],
      { maxBuffer: 8 * 1024 ** 2 },
    ),
  );
  assert.equal(native.massKg, kg);
  assert(native.success, id + " native transfer failed");
  await page.locator("input").setInputFiles(modelPath);
  const targets = native.rows.map((row) => row.target);
  const browser = await page.evaluate(async (targets) => {
    const client = window.ArmatureMuJoCo.create();
    try {
      const loaded = await client.load(
        document.querySelector("input").files[0],
      );
      const rows = [];
      const start = performance.now();
      for (const target of targets) {
        const { frame, ncon } = await client.step({ target });
        rows.push({ frame, ncon });
      }
      return {
        rows,
        elapsed: (performance.now() - start) / 1000,
        modelHash: loaded.frame.modelHash,
      };
    } finally {
      client.dispose();
    }
  }, targets);
  assert.equal(browser.rows.length, native.rows.length);
  const peaks = {},
    failures = {};
  const trace = native.rows.map(({ phase, target, frame, ncon }, i) => {
    const current = browser.rows[i];
    assert.match(frame.modelHash, /^[a-f0-9]{64}$/);
    assert.equal(frame.modelHash, browser.modelHash);
    assert.equal(current.frame.modelHash, frame.modelHash);
    assert.equal(current.frame.step, i + 1);
    assert.equal(frame.step, i + 1);
    const a = sample(frame, ncon),
      b = sample(current.frame, current.ncon);
    const errors = { ...compare(a, b), ...sceneErrors(frame, current.frame) };
    for (const [key, value] of Object.entries(errors)) {
      assert(Number.isFinite(value), key + " missing or nonfinite");
      if (!peaks[key] || value > peaks[key].value)
        peaks[key] = { value, step: a.step, phase };
      if (value > limits[key]) failures[key] = (failures[key] ?? 0) + 1;
    }
    return { phase, target, native: a, browser: b, errors };
  });
  const summary = {
    id,
    massKg: kg,
    version: native.version,
    controlHz: native.controlHz,
    substeps: native.substeps,
    actionHash: createHash("sha256")
      .update(JSON.stringify(targets))
      .digest("hex"),
    modelHash: browser.modelHash,
    ticks: trace.length,
    peaks,
    failures,
  };
  for (const [name, elapsed] of [
    ["native", native.elapsed],
    ["browser", browser.elapsed],
  ]) {
    const start = trace[0][name],
      end = trace.at(-1)[name];
    const carried = trace
      .filter((row) => row.phase === "carry")
      .map((row) => row[name]);
    const liftM = Math.min(
      ...carried.map((row) => row.position[1] - start.position[1]),
    );
    const transportM = carried.at(-1).position[0] - start.position[0];
    const goalErrorM = Math.hypot(...delta(end.position, native.goal));
    const fingers =
      robot === "panda"
        ? ["left_finger", "right_finger"]
        : ["gripper", "moving_jaw_so101_v1"];
    const supported = carried.every((row) =>
      fingers.every(
        (finger) => row.pairs[[finger, "object_0"].sort().join("/")] > 0,
      ),
    );
    const valid =
      supported &&
      liftM > 0.025 &&
      transportM > 0.02 &&
      goalErrorM < 0.01 &&
      end.gripper > (robot === "panda" ? 0.06 : 0.9);
    summary[name] = {
      liftM,
      transportM,
      goalErrorM,
      supported,
      valid,
      ticksPerSecond: trace.length / elapsed,
    };
  }
  summary.pass =
    !Object.keys(failures).length &&
    summary.native.valid &&
    summary.browser.valid;
  await fs.writeFile(
    path.join(traceDir, id + ".json"),
    JSON.stringify({ summary, limits, trace }),
  );
  console.log(
    id,
    summary.pass ? "PASS" : "FAIL",
    trace.length + " ticks",
    summary.failures,
  );
  return summary;
}
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "armature-parity-"));
let browser;
try {
  await fs.mkdir(traceDir, { recursive: true });
  const html = path.join(dir, "index.html");
  await fs.writeFile(html, '<!doctype html><input type="file">');
  browser = await chromium.launch(process.env.CI ? {} : { channel: "chrome" });
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url());
  });
  await page.goto(pathToFileURL(html).href);
  await page.addScriptTag({ path: "dist/armature-mujoco.js" });
  const runs = [];
  for (const robot of ["panda", "so101"])
    for (const kg of [0.06, 0.12]) {
      runs.push(
        await run(page, path.join(dir, robot + "-" + kg + ".json"), robot, kg),
      );
    }
  assert.deepEqual(errors, []);
  const report = {
    browser: browser.version(),
    platform: process.platform,
    arch: process.arch,
    cpu: os.cpus()[0]?.model,
    limits,
    runs,
  };
  await fs.writeFile(
    path.join(traceDir, "summary.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  await import("./mujoco-report.mjs");
  console.log("See " + traceDir + "/summary.json");
  if (!runs.every((r) => r.pass)) process.exitCode = 1;
} finally {
  await browser?.close();
  await fs.rm(dir, { recursive: true, force: true });
}
