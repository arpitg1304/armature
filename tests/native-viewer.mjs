// Exercise the real RAH driver with an interrupted stream, including a page reload.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = process.env.RAH_CHECKOUT || "../robotics-agent-skills";
const fixtures = JSON.parse(
  execFileSync(
    "python3",
    [
      "-c",
      `
import json
from robot_env_protocol.client import Backend
with Backend({"type":"mujoco"}) as b:
    b.request("configure",rig={"robot":"panda","peripherals":{"cameras":{"names":["overhead","wrist"]}}})
    b.request("reset",seed=4)
    initial=b.request("frame")
    b.request("write",device="arm",command={"position":[0.25,*initial["q"][1:]]})
    print(json.dumps([initial,*b.request("step",n=6,frames=True)["frames"]]))
`,
    ],
    { cwd: path.join(root, "robot-env-protocol"), encoding: "utf8" },
  ),
);
const browser = await chromium.launch({
  channel: process.env.CI ? undefined : "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
  const native = (...steps) => ({
    id: steps.at(-1) + 2,
    op: "native",
    states: steps.map((n) => fixtures[n]),
    speed: 0,
    stream: 1,
  });
  const queue = [{ id: 1, op: "ready" }, native(0), native(1, 4)];
  let last,
    resumes = 0;
  await page.route("http://studio.test/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.pathname === "/")
      return route.fulfill({
        path: path.join(root, "harness/rah/viewer/live.html"),
      });
    if (url.pathname === "/studio.html")
      return route.fulfill({ path: "dist/robotics-arm-studio.html" });
    if (url.pathname === "/api/events")
      return route.fulfill({ json: { events: [] } });
    if (url.pathname.startsWith("/api/browser/"))
      assert.equal(request.headers()["x-rah-viewer"], "test");
    if (url.pathname.endsWith("/next")) {
      if (url.searchParams.get("resume") === "1" && last) {
        resumes++;
        return route.fulfill({ json: { ...native(last), resume: true } });
      }
      if (!queue.length) await new Promise((r) => setTimeout(r, 50));
      return route.fulfill({ json: queue.shift() || {} });
    }
    if (url.pathname.endsWith("/result")) {
      const result = request.postDataJSON();
      if (!result.ok) errors.push(result.error);
      if (result.id >= 2) last = result.id - 2;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto("http://studio.test/#test");
  const at = async (n) => {
    await page.waitForFunction(
      (n) =>
        document.getElementById("timecode").textContent.endsWith("tick " + n),
      n,
    );
    const actual = await page.evaluate(() =>
      document
        .getElementById("studio")
        .contentWindow.armature.spectator.inspect(),
    );
    assert.equal(actual.step, n);
    assert.equal(actual.modelHash, fixtures[n].modelHash);
    for (const group of ["links", "objects", "fixtures", "cameras"]) {
      assert.equal(actual[group].length, fixtures[n][group].length);
      for (const [i, p] of actual[group].entries()) {
        const expected = fixtures[n][group][i];
        assert.equal(p.name, expected.name);
        assert(p.position.every((value, i) => value === expected.position[i]));
        assert(
          p.quaternion.every(
            (v, k) => Math.abs(v - expected.quaternion[k]) < 1e-10,
          ),
        );
      }
    }
  };
  await at(4);
  assert.equal(await page.innerText("#gaps"), "2 skipped");
  await page.locator("#history").press("ArrowLeft");
  await at(1);
  await page.selectOption("#perspective", "wrist");
  await page.waitForTimeout(150);
  await page.click("#latest");
  await at(4);
  await page.reload();
  await at(4);
  assert.equal(resumes, 1);
  queue.push(native(5, 6));
  await at(6);
  const check = await page.evaluate((frame) => {
    const api = document.getElementById("studio").contentWindow.armature;
    const status = [];
    for (const patch of [
      { modelHash: "f".repeat(64) },
      { up: "+Z" },
      { units: { position: "cm" } },
    ]) {
      try {
        api.spectator.show({ ...frame, ...patch });
        status.push(false);
      } catch {
        status.push(true);
      }
    }
    try {
      api.step([]);
      status.push(false);
    } catch (e) {
      status.push(e.message.includes("Reset"));
    }
    return status;
  }, fixtures[2]);
  assert.deepEqual(check, [true, true, true, true]);
  await at(6);
  await fs.mkdir("reports", { recursive: true });
  await page.screenshot({ path: "reports/dy02-viewer.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS native state alignment, skipped ticks, seek, camera, reload and model/unit checks",
  );
} finally {
  await browser.close();
}
