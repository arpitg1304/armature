// Studio and independent policy replays use the same light rig and exposure.
// All handles are local to a single WebGL context and scene.
export function createStage(T, renderer, scene) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  scene.background = new T.Color("#28333e");
  scene.fog = new T.FogExp2("#28333e", 0.035);
  const keyLight = new T.DirectionalLight(16773599, 4);
  keyLight.position.set(1, 5, 3);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, { near: 0.1, far: 15 });
  keyLight.shadow.radius = 4;
  configureShadows(keyLight, false);
  const rim = new T.DirectionalLight(10013439, 2.2);
  rim.position.set(-3, 2, -2);
  scene.add(new T.HemisphereLight(14544895, 3813413, 2), keyLight, rim);
  const lights = new T.Scene();
  lights.background = new T.Color("#71818d");
  const material = new T.MeshBasicMaterial({ color: "#eef5ff" });
  for (const [x, y, z, w, h, d] of [
    [0, 4, 0, 7, 0.1, 4],
    [-4, 1, 0, 0.1, 3, 5],
    [1, 1, -4, 3, 2, 0.1],
  ]) {
    const panel = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    panel.position.set(x, y, z);
    lights.add(panel);
  }
  const generator = new T.PMREMGenerator(renderer);
  const environment = generator.fromScene(lights, 0.08);
  scene.environment = environment.texture;
  for (const panel of lights.children) panel.geometry.dispose();
  material.dispose();
  const floorMaterial = new T.MeshStandardMaterial({
    color: "#303b42",
    metalness: 0.25,
    roughness: 0.6,
  });
  const floor = new T.Mesh(new T.BoxGeometry(30, 0.15, 30), floorMaterial);
  floor.position.y = -1.05;
  floor.castShadow = floor.receiveShadow = true;
  scene.add(floor);
  const floorGrid = new T.GridHelper(20, 40, 5662064, 4279380);
  floorGrid.position.y = -0.968;
  const backdrop = createBackdrop(T, scene);
  scene.add(floorGrid);
  return {
    setTheme(theme) {
      const [background, deck, floor, tint] = themes[theme];
      const cell = theme === "kitting" || theme === "industrial";
      configureShadows(keyLight, cell);
      scene.background.set(background);
      scene.fog.color.set(background);
      floorMaterial.color.set(floor);
      keyLight.color.set(tint);
      backdrop.background.color.set(background);
      backdrop.table.visible = !cell;
      backdrop.deck.color.set(deck);
    },
    table: backdrop.table,
    keyLight,
    generator,
    floorMaterial,
    floorGrid,
    dispose() {
      keyLight.shadow.dispose();
      environment.dispose();
      generator.dispose();
    },
  };
}

function configureShadows(keyLight, cell) {
  const radius = cell ? 1.6 : 4;
  keyLight.shadow.normalBias = cell ? 0.002 : 0.018;
  keyLight.shadow.bias = cell ? -3e-5 : -25e-5;
  Object.assign(keyLight.shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
  });
  keyLight.shadow.camera.updateProjectionMatrix();
}

const themes = {
  industrial: ["#192430", "#485766", "#202e38", 0xfff5eb],
  kitting: ["#253338", "#71818a", "#303b42", 16773599],
  lab: ["#273842", "#71818a", "#303b42", 16773599],
  factory: ["#343b3d", "#646e72", "#323638", 16768942],
  kitchen: ["#485352", "#c2c8c3", "#515754", 16774879],
  mars: ["#643e31", "#888077", "#754734", 16756864],
};

// Legacy workbench and the partition behind every Studio theme.
function createBackdrop(T, scene) {
  const table = new T.Group();
  scene.add(table);
  const metal = (color, metalness, roughness) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const deck = metal("#77868b", 0.65, 0.35);
  const trim = metal("#182126", 0.6, 0.28);
  const frame = metal("#a8b6be", 0.85, 0.23);
  const background = metal("#28333e", 0.3, 0.45);
  const strip = new T.MeshBasicMaterial({ color: 12837867 });
  function add(parent, geometry, material, x, y, z) {
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    parent.add(mesh);
  }
  add(table, new T.BoxGeometry(2.8, 0.13, 1.85), deck, 0, -0.065, 0);
  add(table, new T.BoxGeometry(2.86, 0.05, 1.9), trim, 0, -0.15, 0);
  const leg = new T.BoxGeometry(0.09, 0.85, 0.09);
  for (const x of [-1.2, 1.2])
    for (const z of [-0.7, 0.7]) add(table, leg, frame, x, -0.59, z);
  const bolt = new T.CylinderGeometry(0.009, 0.009, 0.002, 48);
  for (let x = -1.2; x <= 1.2; x += 0.2)
    for (let z = -0.75; z <= 0.75; z += 0.2)
      add(table, bolt, trim, x, 0.002, z);
  const beam = new T.BoxGeometry(0.055, 3, 0.08);
  const wall = new T.BoxGeometry(1.72, 2.8, 0.08);
  const lamp = new T.BoxGeometry(1.3, 0.045, 0.035);
  for (let bay = -2; bay <= 2; bay++) {
    const x = 1.8 * bay;
    add(scene, beam, frame, x, 0.5, -3.3);
    add(scene, wall, background, x + 0.9, 0.5, -3.38);
    add(scene, lamp, strip, x + 0.9, 1.8, -3.29);
  }
  return { table, deck, background };
}
