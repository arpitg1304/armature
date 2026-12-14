import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(process.env.RAH_ROOT || "../robotics-agent-skills");
await fs.mkdir("test-results", { recursive: true });
const dir = await fs.mkdtemp(path.resolve("test-results", "mujoco-"));
let browser;
try {
  // Generate local, licensed Menagerie scenes without embedding robot assets
  // in source control or in the standalone worker. Close Python before Chrome.
  execFileSync(
    process.env.PYTHON || "python3",
    [
      "-c",
      `
from pathlib import Path
import json, sys
from robot_env_protocol.client import Backend
for robot in ("panda","so101"):
    rig = json.loads(Path(f"../harness/rah/rigs/mujoco-{robot}-cameras.json").read_text())
    with Backend({"type":"mujoco"}) as backend:
        backend.request("configure", rig=rig)
        backend.request("reset", seed=42)
        # Check continuation while the arm is still slewing toward a setpoint.
        q=backend.request("frame")["q"]
        q[1]+=0.2
        backend.request("write",device="arm",command={"position":q})
        backend.request("step",n=1)
        model=backend.request("model")
        root=Path(sys.argv[1])
        (root / f"{robot}.json").write_text(json.dumps(model))
        target=model["target"].copy()
        target[0]+=0.15
        target[-1]-=0.03
        backend.request("write",device="arm",command={"position":target[:-1]})
        backend.request("write",device="gripper",command={"position":target[-1]})
        backend.request("step",n=6)
        (root / f"{robot}.reference").write_text(json.dumps([target,model["frame"],backend.request("frame")]))
`,
      dir,
    ],
    { cwd: path.join(root, "robot-env-protocol"), stdio: "inherit" },
  );
  const html = path.join(dir, "test.html");
  await fs.writeFile(
    html,
    '<!doctype html><input type=file><script src="../../dist/armature-mujoco.js"></script>',
  );
  browser = await chromium.launch(process.env.CI ? {} : { channel: "chrome" });
  const page = await browser.newPage({ offline: true });
  const errors = [],
    network = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url());
  });
  await page.goto(pathToFileURL(html).href);
  await page.evaluate(() => {
    window.engine = ArmatureMuJoCo.create();
  });
  await assert.rejects(
    page.evaluate(() => engine.step()),
    /Load a MuJoCo model/,
  );
  for (const robot of ["panda", "so101"]) {
    const [target, initial, reference] = JSON.parse(
      await fs.readFile(path.join(dir, robot + ".reference"), "utf8"),
    );
    await page.locator("input").setInputFiles(path.join(dir, robot + ".json"));
    const result = await page.evaluate(async (target) => {
      let renders = 0;
      let raf;
      function render() {
        renders++;
        raf = requestAnimationFrame(render);
      }
      raf = requestAnimationFrame(render);
      const start = performance.now();
      const first = await engine.load(document.querySelector("input").files[0]);
      const load = performance.now() - start;
      const p = engine.step({ target, steps: 6 });
      const reset = engine.reset();
      const moved = await p;
      const restored = await reset;
      const repeated = await engine.step({ target, steps: 6 });
      const before = renders;
      const stamp = performance.now();
      const last = await engine.step({ steps: 180 });
      const elapsed = performance.now() - stamp;
      cancelAnimationFrame(raf);
      return {
        first,
        moved,
        restored,
        repeated,
        step: last.step,
        load,
        elapsed,
        renders,
        stepRenders: renders - before,
      };
    }, target);
    assert.deepEqual(result.first, result.restored);
    assert.deepEqual(result.moved, result.repeated);
    assert.equal(result.step, initial.step + 186);
    assert(result.renders > 0);
    assert(result.stepRenders > 0 || result.elapsed < 50);
    for (const [actual, expected] of [
      [result.first.frame, initial],
      [result.moved.frame, reference],
    ]) {
      assert.equal(actual.modelHash, expected.modelHash);
      assert.equal(actual.step, expected.step);
      assert.deepEqual(actual.fixtures, expected.fixtures);
      assert.equal(actual.heldObject, expected.heldObject);
      assert.equal(actual.gripperOpen, expected.gripperOpen);
      close(actual.target, expected.target);
      if (expected === reference) {
        assert(actual.contacts.length > 0);
        assert.equal(actual.contacts.length, expected.contacts.length);
        actual.contacts.forEach((c, i) => {
          for (const key of ["normal", "point", "forceN"])
            close(c[key], expected.contacts[i][key]);
        });
      }
      for (const [i, camera] of actual.cameras.entries()) {
        for (const key of ["width", "height", "fovy"]) {
          assert(camera[key] > 0);
          assert.equal(camera[key], expected.cameras[i][key]);
        }
      }
      for (const key of ["q", "tcp", "ctrl"]) close(actual[key], expected[key]);
      for (const key of ["objects", "links", "cameras"]) {
        assert.deepEqual(
          actual[key].map((b) => b.name),
          expected[key].map((b) => b.name),
        );
        for (const [i, body] of actual[key].entries()) {
          const native = expected[key][i];
          close(body.position, native.position);
          const sign =
            body.quaternion.reduce(
              (s, v, j) => s + v * native.quaternion[j],
              0,
            ) < 0
              ? -1
              : 1;
          close(
            body.quaternion,
            native.quaternion.map((v) => v * sign),
          );
        }
      }
    }
    await assert.rejects(
      page.evaluate(() => engine.step({ target: [NaN] })),
      /Invalid MuJoCo target/,
    );
    await assert.rejects(
      page.evaluate(() => engine.step({ steps: Infinity })),
      /step count/,
    );
    await assert.rejects(
      page.evaluate(() => engine.load({ version: 0 })),
      /version/,
    );
    await assert.rejects(
      page.evaluate(() =>
        engine.load({
          version: 1,
          mujocoVersion: "4.1.0",
          robot: "panda",
          frame: { robot: "panda" },
          mjb: "AA==",
        }),
      ),
      /hash/,
    );
    assert.equal(
      await page.evaluate(async () => (await engine.step()).step),
      initial.step + 187,
    );
    console.log(
      robot +
        " loaded in " +
        result.load.toFixed(0) +
        " ms, 180 ticks in " +
        result.elapsed.toFixed(0) +
        " ms, " +
        result.stepRenders +
        " UI frames while stepping",
    );
  }
  await assert.rejects(
    page.evaluate(() => {
      const pending = engine.step({ steps: 300 });
      engine.dispose();
      engine.dispose();
      return pending;
    }),
    /disposed/,
  );
  await assert.rejects(
    page.evaluate(() => engine.step()),
    /disposed/,
  );
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: both offline MuJoCo scenes, native pose agreement, repeatable reset, input rejection, worker responsiveness and cancellation.",
  );
} finally {
  await browser?.close();
  await fs.rm(dir, { recursive: true, force: true });
}
function close(a, b) {
  assert.equal(a.length, b.length);
  for (const [i, v] of a.entries())
    assert(Math.abs(v - b[i]) < 1e-8, v + " differs from " + b[i]);
}
