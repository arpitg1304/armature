import { createStage } from "../scenes/stage.js";
import { applyStageLighting } from "../scenes/lighting.js";
import { createStudioPipeline } from "../scenes/studio-display.js";
import { createKittingCell } from "../scenes/kitting-cell.js";
import { createIndustrialBench } from "../scenes/industrial.js";
import { installHardware } from "../scenes/driver-visual.js";
import { defaultCameraConfig, positionCamera } from "../sensors/calibration.js";
// Independent spectator. FK transforms the recorded joint state, never the live robot.
import { createSimulation } from "../simulation/backend.js";
import { attachRobotVisuals } from "../robots/visuals.js";
import { createObjectVisual } from "../simulation/objects.js";

export function policyView(
  T,
  cache,
  canvas,
  project,
  { quality = "photoreal" } = {},
) {
  const world = new T.Scene();
  const robot = createSimulation(T, project.robotId);
  attachRobotVisuals(T, robot, cache);
  world.add(robot.root);
  const mounts = project.cameras ?? defaultCameraConfig(T, robot);
  const sensor = new T.PerspectiveCamera();
  const camera = new T.PerspectiveCamera(35, 1, 0.01, 20);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const stage = createStage(T, renderer, world);
  const theme = project.sceneTheme ?? "kitting";
  stage.setTheme(theme);
  const cell =
    theme === "industrial"
      ? createIndustrialBench(T)
      : theme === "kitting"
        ? createKittingCell(T)
        : stage.table;
  if (cell !== stage.table) world.add(cell);
  const specs = [],
    fixtures = [];
  const bodies = [];
  for (const item of project.entities) {
    if (item.role === "zone") {
      const group = new T.Group();
      const [x, , z] = item.dimensions.map((v) => v * item.scale);
      group.position.fromArray(item.position);
      group.position.y += 0.002;
      group.rotation.set(...item.rotation.map(T.MathUtils.degToRad));
      const plate = new T.Mesh(
        new T.PlaneGeometry(x, z),
        new T.MeshBasicMaterial({
          color: item.color,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      plate.rotation.x = -Math.PI / 2;
      group.add(plate);
      const edge = new T.LineSegments(
        new T.EdgesGeometry(plate.geometry),
        new T.LineBasicMaterial({ color: item.color }),
      );
      edge.rotation.x = plate.rotation.x;
      group.add(edge);
      world.add(group);
      continue;
    }
    const spec = robot.composerSpec(item);
    const mesh = createObjectVisual(T, spec, item.color);
    mesh.position.fromArray(item.position);
    mesh.rotation.set(...item.rotation.map(T.MathUtils.degToRad));
    mesh.scale.setScalar(item.scale);
    if (item.role === "fixture") {
      installHardware(T, mesh, spec);
      fixtures.push({ root: mesh, id: item.id });
    } else {
      bodies.push(mesh);
      specs.push(spec);
    }
    world.add(mesh);
  }
  applyStageLighting(T, world, stage.keyLight, cell);
  const pipeline = createStudioPipeline({
    T,
    renderer,
    scene: world,
    ...stage,
    getCell: () => cell,
    getRobot: () => robot,
    getObjects: () => bodies,
    getFixtures: () => fixtures,
    getSpecs: () => specs,
  });
  pipeline.setQuality(quality);
  const trail = new T.Line(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0x78e7ff,
      transparent: true,
      opacity: 0.75,
    }),
  );
  trail.geometry.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array(3 * 46), 3),
  );
  trail.frustumCulled = false;
  world.add(trail);
  let w,
    h,
    disposed = false;
  function draw(frames, tick, view) {
    const frame = frames[tick];
    if (disposed || !frame || !canvas.clientWidth || !canvas.clientHeight)
      return;
    if (w !== canvas.clientWidth || h !== canvas.clientHeight) {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov =
        (2 *
          Math.atan(
            Math.tan((35 * Math.PI) / 360) * Math.max(1, 1.23 / camera.aspect),
          ) *
          180) /
        Math.PI;
      camera.updateProjectionMatrix();
    }
    robot.fk(frame.q);
    bodies.forEach((mesh, i) => {
      mesh.position.fromArray(frame.objects[i]);
      mesh.quaternion.fromArray(frame.objects[i], 3);
    });
    const start = Math.max(0, tick - 45);
    for (let i = start; i <= tick; i++)
      trail.geometry.attributes.position.setXYZ(i - start, ...frames[i].tcp);
    trail.geometry.attributes.position.needsUpdate = true;
    trail.geometry.setDrawRange(0, tick - start + 1);
    camera.up.set(0, 1, 0);
    if (view === "top") {
      camera.position.set(-0.04, 1.42, 0);
      camera.up.set(0, 0, -1);
      camera.lookAt(-0.04, 0, 0);
    } else if (view === "tool") {
      const point = new T.Vector3(...frame.tcp);
      camera.position.copy(point).add(new T.Vector3(0.24, 0.135, 0.37));
      camera.lookAt(point);
    } else {
      camera.position.set(0.44, 0.93, 1.43);
      camera.lookAt(-0.065, 0.224, -0.06);
    }
    const spec = mounts.cameras.find((c) => c.enabled && c.id === view);
    trail.visible = !spec;
    if (spec) {
      positionCamera(T, robot, spec, sensor);
      const width = Math.min(w, h * sensor.aspect),
        height = width / sensor.aspect;
      renderer.setClearColor(0x0c141b);
      renderer.clear();
      renderer.setViewport((w - width) / 2, (h - height) / 2, width, height);
      renderer.setScissor((w - width) / 2, (h - height) / 2, width, height);
      renderer.setScissorTest(true);
      renderer.toneMappingExposure = 1.12 * 2 ** spec.exposureEV;
      try {
        // Reconstructed camera frusta are independent of spectator effects.
        renderer.render(world, sensor);
      } finally {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, w, h);
        renderer.toneMappingExposure = 1.12;
      }
    } else pipeline.draw(camera);
  }
  return {
    draw,
    get quality() {
      return pipeline.quality;
    },
    setQuality: pipeline.setQuality,
    dispose() {
      if (disposed) return;
      disposed = true;
      pipeline.dispose();
      const shared = new Set(Object.values(cache));
      world.traverse((node) => {
        if (node.geometry && !shared.has(node.geometry))
          node.geometry.dispose();
        for (const mat of [node.material].flat()) {
          mat?.map?.dispose();
          mat?.dispose();
        }
        if (node.isInstancedMesh) node.dispose();
      });
      stage.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
