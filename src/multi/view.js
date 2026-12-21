import { _l as OrbitControls } from "../../vendor/three-addons.js";
import { createStage } from "../scenes/stage.js";
import { applyStageLighting } from "../scenes/lighting.js";
import { createStudioPipeline } from "../scenes/studio-display.js";
import { createIndustrialBench } from "../scenes/industrial.js";
import { attachRobotVisuals } from "../robots/visuals.js";
import { createPandaFinishes } from "../scenes/panda-finishes.js";

export function createView(T, cell, canvas, requestDraw) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.01, 30);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const stage = createStage(T, renderer, scene);
  stage.setTheme("industrial");
  const bench = createIndustrialBench(T);
  scene.add(bench);
  applyStageLighting(T, scene, stage.keyLight, bench);
  const cache = {};
  for (const [id, { robot }] of cell.arms) {
    attachRobotVisuals(T, robot, cache);
    scene.add(robot.root);
    const side = id === "left" ? -1 : 1;
    const paint = new T.MeshBasicMaterial({
      color: side < 0 ? 0xb9ec62 : 0x6bcaff,
      toneMapped: false,
    });
    for (const [x, z, r] of [
      [robot.root.position.x, 0, 0.13],
      [side * 0.22, -side * 0.16, 0.054],
      [side * 0.18, side * 0.16, 0.035],
    ]) {
      const ring = new T.Mesh(new T.RingGeometry(r - 0.005, r, 80), paint);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.001, z);
      scene.add(ring);
    }
  }
  const rightFinish = createPandaFinishes(T);
  const pipeline = createStudioPipeline({
    T,
    renderer,
    scene,
    ...stage,
    getCell: () => bench,
    getRobot: () => cell.arms.get("left").robot,
    getObjects: () => [],
    getFixtures: () => [],
    getSpecs: () => [],
  });
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener("change", requestDraw);
  function fit() {
    controls.target.set(0, 0.295, 0);
    camera.position
      .set(0.16, 0.78, 1.98)
      .multiplyScalar(Math.max(0.8, 1.39 / camera.aspect))
      .add(controls.target);
    controls.update();
    requestDraw();
  }
  new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fit();
  }).observe(canvas);
  return {
    fit,
    quality(value) {
      const applied = pipeline.setQuality(value);
      rightFinish(cell.arms.get("right").robot, applied !== "performance");
      requestDraw();
      return applied;
    },
    draw() {
      pipeline.draw(camera, undefined, false, false);
    },
  };
}
