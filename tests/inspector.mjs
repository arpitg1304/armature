import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
const harness = path.resolve(
  process.env.RAH_ROOT || "../robotics-agent-skills",
  "harness",
);
await fs.mkdir("reports", { recursive: true });
const tmp = await fs.mkdtemp("reports/inspector-test-");
function run(name, robot, task, seed, expected) {
  const out = path.join(tmp, name);
  function rah(args, status) {
    const result = spawnSync(
      "python3",
      [path.join(harness, "bin/rah"), ...args],
      { encoding: "utf8" },
    );
    assert.equal(result.status, status, result.stderr + result.stdout);
  }
  rah(
    [
      "run",
      path.join(harness, "examples", name, "policy.py"),
      "--rig",
      robot,
      "--task",
      task,
      "--seeds",
      String(seed),
      "--inspect",
      "--out",
      out,
    ],
    expected,
  );
  rah(["inspect", out, "--seed", String(seed), "--armature", process.cwd()], 0);
  return path.join(
    tmp,
    ".sealed",
    name,
    "episode-" + seed + ".inspection.html",
  );
}
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1500, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    console.log(e.message, e.stack?.slice(0, 400));
    errors.push(e.message);
  });
  page.setDefaultTimeout(6000);
  await page.goto(
    pathToFileURL(
      process.argv[2] ||
        run(
          "tracker_pick_place",
          "mujoco-panda-bench",
          "stack-scattered",
          6,
          1,
        ),
    ).href,
  );
  await page.waitForTimeout(500);
  await page.screenshot({ path: "reports/in01-inspector.png" });
  const pose = () => page.evaluate(() => window.armature.spectator.inspect());
  const feeds = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#evFeeds canvas")].map((c) =>
        c.toDataURL(),
      ),
    );
  const initial = await feeds();
  assert.equal((await pose()).step, 374);
  assert.equal(initial.length, 2);
  assert.notEqual(initial[0], initial[1]);
  assert.match(await page.innerText("#evLoads"), /0.90 \/ 0.00/);
  await page.click("#evPrev");
  assert.equal((await pose()).step, 373);
  assert.match(await page.innerText("#evLoads"), /2.38 \/ 2.38/);
  await page.click("#evQuick button");
  assert.equal((await pose()).step, 354);
  const before = await feeds();
  assert(before.every((url, i) => url !== initial[i]));
  await page.click("#evQuick button:nth-child(2)");
  assert.deepEqual(await feeds(), initial);
  for (const id of ["evForces", "evNormals", "evGhost", "evZoom"])
    await page.click("#" + id);
  assert.deepEqual(await feeds(), initial);
  await page.selectOption("#evSignal", { index: 1 });
  await page.selectOption("#evJump", { index: 1 });
  assert.equal((await pose()).step, 825);
  await page.click("#evPlay");
  await page.waitForFunction(
    () => window.armature.spectator.inspect().step > 825,
  );
  await page.click("#evPlay");
  await page.selectOption("#evPolicy", { index: 1 });
  await page.click("#evNext");
  const camera =
    process.argv[3] ||
    run("camera_stack", "mujoco-panda-cameras", "stack-blocks", 1, 0);
  await page.goto(pathToFileURL(camera).href);
  await page.selectOption("#evSample", "0");
  const image = page.locator("#evFeeds img:visible").first();
  await image.evaluate((img) => img.decode());
  assert(await image.evaluate((img) => img.naturalWidth === 640));
  const captured = await page.evaluate(
    () =>
      JSON.parse(document.getElementById("inspectionData").textContent)
        .captures[0],
  );
  assert.equal((await pose()).step, captured.step);
  assert.equal(
    await image.getAttribute("src"),
    "data:image/png;base64," + captured.rgb_png,
  );
  await page.screenshot({ path: "reports/in01-cameras.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS evaluator viewer, 354 → 374, overlays, feeds, load evidence, playback and mark navigation",
  );
} finally {
  await browser.close();
  await fs.rm(tmp, { recursive: true, force: true });
}
