import { defaultCameraConfig, positionCamera } from "../sensors/calibration.js";
// Independent spectator. FK transforms the recorded joint state, never the live robot.
import { createSimulation } from "../simulation/backend.js";
import { attachRobotVisuals } from "../robots/visuals.js";
import { createObjectVisual } from "../simulation/objects.js";

export function policyView(T, cache, canvas, project) {
  const world = new T.Scene();
  const robot = createSimulation(T, project.robotId);
  attachRobotVisuals(T, robot, cache);
  world.add(robot.root);
  const mounts = project.cameras ?? defaultCameraConfig(T, robot);
  const sensor = new T.PerspectiveCamera();
  const camera = new T.PerspectiveCamera(35, 1, 0.01, 20);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  world.background = new T.Color("#14222e");
  world.fog = new T.FogExp2("#152633", 0.29);
  world.add(new T.HemisphereLight(0xf2faff, 0x677788, 1.75));
  const key = new T.DirectionalLight(0xfff6eb, 3.5);
  key.position.set(0.4, 2.6, 1.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -1,
    right: 1,
    bottom: -1,
    top: 1,
    near: 0.05,
    far: 6,
  });
  key.shadow.normalBias = 0.001;
  const rim = new T.DirectionalLight(0x98ceff, 3);
  rim.position.set(-1, 1, -2);
  world.add(key, rim);
  // Broad reflected strips keep the polished joint housings readable during motion.
  const studio = new T.Scene();
  studio.background = new T.Color("#46576a");
  for (const [x, y, z, width, height] of [
    [0, 3, 0, 4, 2],
    [-3, 1, -1, 1, 3],
    [2, 2, 2, 0.8, 3],
  ]) {
    const panel = new T.Mesh(
      new T.PlaneGeometry(width, height),
      new T.MeshBasicMaterial({ color: 0xe9f5ff }),
    );
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  }
  const generator = new T.PMREMGenerator(renderer);
  const reflections = generator.fromScene(studio, 0.08);
  world.environment = reflections.texture;
  for (const panel of studio.children) {
    panel.geometry.dispose();
    panel.material.dispose();
  }
  generator.dispose();
  robot.root.traverse((node) => {
    if (node.isMesh) node.material.envMapIntensity = 0.75;
  });

  function box(size, at, color) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(...size),
      new T.MeshStandardMaterial({ color, roughness: 0.65 }),
    );
    mesh.position.set(...at);
    mesh.receiveShadow = true;
    world.add(mesh);
    return mesh;
  }
  box([2.0, 0.09, 1.35], [-0.1, -0.058, 0], "#16232e");
  box([1.34, 0.025, 0.9], [-0.113, -0.0125, 0], "#354953");
  box([1.33, 0.004, 0.002], [-0.113, -0.008, 0.451], "#95b9cb");
  // Fifty millimetre pitch with an indexed edge on the work surface.
  const marks = [];
  for (let i = -40; i <= 40; i++) {
    const x = i / 100;
    marks.push(
      x,
      0.0004,
      0.428,
      x,
      0.0004,
      0.428 - (i % 10 === 0 ? 0.022 : i % 5 === 0 ? 0.014 : 0.006),
    );
  }
  const ruler = new T.BufferGeometry();
  ruler.setAttribute("position", new T.Float32BufferAttribute(marks, 3));
  world.add(
    new T.LineSegments(ruler, new T.LineBasicMaterial({ color: 0x93abb3 })),
  );
  const grid = new T.GridHelper(0.8, 16, 0x91aab2, 0x78909a);
  grid.position.set(0, 0.0002, 0);
  grid.material.transparent = true;
  grid.material.opacity = 0.34;
  world.add(grid);
  const bodies = [];
  for (const item of project.entities) {
    if (item.role === "zone") {
      const group = new T.Group();
      const [x, , z] = item.dimensions.map((v) => v * item.scale);
      group.position.fromArray(item.position);
      group.position.y += 0.001;
      group.rotation.set(...item.rotation.map(T.MathUtils.degToRad));
      const plate = box([x, 0.001, z], [0, 0, 0], "#88dcab");
      plate.material.transparent = true;
      plate.material.opacity = 0.24;
      group.add(plate);
      for (const sign of [-1, 1]) {
        group.add(
          box([x, 0.001, 0.002], [0, 0.001, (sign * z) / 2], "#c3ff64"),
        );
        group.add(
          box([0.002, 0.001, z], [(sign * x) / 2, 0.001, 0], "#c3ff64"),
        );
      }
      world.add(group);
      continue;
    }
    const mesh = createObjectVisual(T, robot.composerSpec(item), item.color);
    mesh.position.fromArray(item.position);
    mesh.rotation.set(...item.rotation.map(T.MathUtils.degToRad));
    mesh.scale.setScalar(item.scale);
    if (item.role !== "fixture") bodies.push(mesh);
    world.add(mesh);
  }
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
  let w, h;
  function draw(frames, tick, view) {
    const frame = frames[tick];
    if (!frame || !canvas.clientWidth || !canvas.clientHeight) return;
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
      camera.position.set(0.55, 0.87, 1.35);
      camera.lookAt(-0.145, 0.295, 0);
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
      renderer.render(world, sensor);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.toneMappingExposure = 1.15;
    } else renderer.render(world, camera);
  }
  return {
    draw,
    dispose() {
      const shared = new Set(Object.values(cache));
      world.traverse((node) => {
        if (node.geometry && !shared.has(node.geometry))
          node.geometry.dispose();
        for (const mat of [node.material].flat()) mat?.dispose();
      });
      key.shadow.dispose?.();
      reflections.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
