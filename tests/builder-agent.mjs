import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { authoring } from "../dist/armature-authoring.mjs";

const draft = {
  format: "armature-project",
  version: 1,
  name: "A fresh bench",
  seed: 42,
  robotId: "panda",
  physicsMode: "kinematic",
  sceneTheme: "kitting",
  entities: [],
  assets: {},
  task: { name: "Transfer", blocks: [], stages: [], protectDistractors: true },
};
const request = {
  revision: authoring.revision(draft),
  operations: [
    { op: "configure", changes: { robotId: "ur5e", seed: 71 } },
    {
      op: "add",
      entity: {
        id: "brick",
        position: [0.02, 0.02, -0.07],
        dimensions: [0.04, 0.04, 0.04],
        rotation: [0, 45, 0],
        mass: 0.072,
        friction: 0.66,
      },
    },
    {
      op: "add",
      entity: { id: "goal", role: "zone", position: [0.18, 0, 0.13] },
    },
    { op: "pickPlace", id: "place", object: "brick", target: "goal" },
  ],
};
const expected = authoring.patch(draft, request);
assert.equal(expected.ok, true, JSON.stringify(expected.errors));
assert.equal(expected.project.task.stages.length, 6);
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL("dist/robotics-arm-studio.html").href);

  const snapshot = () =>
    page.evaluate(() => ({
      project: window.armature.builder.project,
      robot: window.armature.spec.robotId,
      draft: JSON.parse(localStorage.getItem("armature.authoring.v1")),
    }));
  const apply = (edit) =>
    page.evaluate((edit) => window.armature.builder.applyPatch(edit), edit);
  const undo = (redo = false) =>
    page.evaluate((redo) => window.armature.builder.undo(redo), redo);

  assert.equal((await apply(request)).errors[0].code, "composer_closed");
  await page.evaluate(
    (draft) => window.armature.builder.loadProject(draft),
    draft,
  );
  const initial = await snapshot();
  assert.deepEqual(initial.project, draft);

  const preview = await page.evaluate(
    (request) => window.armature.builder.previewPatch(request),
    request,
  );
  assert.deepEqual(preview, expected);
  assert.deepEqual(await snapshot(), initial);

  const broken = structuredClone(request);
  broken.operations.at(-1).target = "absent";
  assert.equal((await apply(broken)).ok, false);
  assert.deepEqual(await snapshot(), initial);
  assert.deepEqual(await apply(request), expected);
  const accepted = await snapshot();
  assert.deepEqual(accepted.project, expected.project);
  assert.deepEqual(accepted.draft, expected.project);
  assert.equal(accepted.robot, "ur5e");

  const exported = page.waitForEvent("download");
  await page.evaluate(() => document.getElementById("buildExport").click());
  const file = await (await exported).path();
  assert.deepEqual(
    JSON.parse(await fs.readFile(file, "utf8")),
    expected.project,
  );
  assert.equal((await apply(request)).errors[0].code, "stale_revision");
  assert.deepEqual(await snapshot(), accepted);
  await undo();
  assert.deepEqual(await snapshot(), initial);
  // A renderer failure after the robot switch must also preserve redo.
  const failed = await page.evaluate((request) => {
    const panel = document.getElementById("builderPanel");
    Object.defineProperty(panel, "innerHTML", {
      configurable: true,
      set() {
        delete panel.innerHTML;
        throw Error("Injected inspector failure");
      },
    });
    return window.armature.builder.applyPatch(request);
  }, request);
  assert.equal(failed.errors[0].code, "apply_failed");
  assert.equal(failed.errors[0].message, "Injected inspector failure");
  assert.deepEqual(await snapshot(), initial);
  await undo(true);
  assert.deepEqual(await snapshot(), accepted);

  await page.evaluate(() => window.armature.builder.setMode("task"));
  const tune = {
    revision: expected.revision,
    operations: [
      {
        op: "updateStage",
        id: expected.project.task.stages[0].id,
        changes: { retries: 2 },
      },
      { op: "update", id: "brick", changes: { mass: 0.08 } },
    ],
  };
  assert.equal((await apply(tune)).ok, true);
  const revised = await snapshot();
  assert.equal(revised.project.task.stages[0].retries, 2);
  assert.equal(revised.project.entities[0].mass, 0.08);
  await undo();
  assert.deepEqual(await snapshot(), accepted);
  await page.evaluate(() => window.armature.builder.setMode("scene"));
  const cameras = JSON.parse(
    await fs.readFile("examples/camera-transfer.json", "utf8"),
  ).cameras;
  const cameraEdit = {
    revision: expected.revision,
    operations: [{ op: "configure", changes: { cameras } }],
  };
  const liveCameras = () => page.evaluate(() => window.armature.cameras.config);
  const preset = await liveCameras();
  assert((await apply(cameraEdit)).ok);
  assert.deepEqual(await liveCameras(), cameras);
  const saved = page.waitForEvent("download");
  await page.evaluate(() => document.getElementById("buildExport").click());
  const exportedProject = JSON.parse(
    await fs.readFile(await (await saved).path(), "utf8"),
  );
  assert.deepEqual(exportedProject.cameras, cameras);
  const narrower = structuredClone(cameras);
  narrower.cameras[0].fov = 33;
  const diff = authoring.patch(exportedProject, {
    revision: authoring.revision(exportedProject),
    operations: [{ op: "configure", changes: { cameras: narrower } }],
  });
  assert.deepEqual(diff.changes, [
    { path: "/cameras/cameras/0/fov", before: 37, after: 33 },
  ]);
  await undo();
  assert.deepEqual(await liveCameras(), preset);
  assert.deepEqual(await snapshot(), accepted);
  await page.evaluate((config) => {
    window.armature.cameras.setConfig(config);
    document.getElementById("buildCameras").click();
  }, cameras);
  assert.deepEqual((await snapshot()).draft.cameras, cameras);
  await undo();
  assert.deepEqual(await snapshot(), accepted);
  await page.evaluate(() => window.armature.builder.setMode("task"));
  await page.evaluate(() => window.armature.builder.run());
  assert.equal((await apply(tune)).errors[0].code, "composer_busy");
  assert.deepEqual(await snapshot(), accepted);
  assert.deepEqual(errors, []);
  console.log(
    "PASS Studio agent preview, atomic edits, export, stale and busy guards, undo and redo",
  );
} finally {
  await browser.close();
}
