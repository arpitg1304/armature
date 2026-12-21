import { daylight, workshop } from "./workshop.js";
import { createBenchReflections } from "./bench-reflections.js";
import { createPartFinishes } from "./studio-parts.js";
import { createCollisionView } from "./collision-view.js";
import { createContactShadows } from "./contact-shadows.js";
import { createCinema } from "./cinema.js";
import { createPandaFinishes } from "./panda-finishes.js";

// Linear HDR emitters reflected by curved links and brushed metal. Bake once
// locally, without adding geometry or lights to the sensor scene.
function studioReflections(T, generator) {
  const room = new T.Scene();
  room.background = new T.Color("#17202a");
  const geometry = new T.BoxGeometry(1, 1, 1);
  const panels = [
    [
      [-1, 3, 1],
      [4, 0.1, 2],
      [1.05, 1, 0.95],
    ],
    [
      [-3, 1, -1],
      [0.1, 3, 1],
      [2.6, 3.9, 5.4],
    ],
    [
      [2, 1, -3],
      [2.6, 0.35, 0.1],
      [7, 6, 5],
    ],
    [
      [3, 0, 2],
      [0.1, 4, 2],
      [1.1, 1, 0.9],
    ],
  ];
  // Skylights and window mullions break up the broad reflections on
  // the wrist and the brushed deck. The probe is baked once, offline.
  for (let column = -4; column <= 4; column++) {
    for (let row = 0; row < 4; row++) {
      panels.push([
        [column * 0.61, 0.93 * row - 0.46, -3.45],
        [0.555, 0.865, 0.04],
        daylight(T, row, column).toArray(),
      ]);
    }
  }
  for (const z of [-1.65, -0.85, 0.85, 1.65]) {
    panels.push([
      [-1.8, 2.54, z],
      [2.2, 0.04, 0.115],
      [6.5, 7.4, 9],
    ]);
  }
  panels.push(
    [
      [0.7, 3, -1.3],
      [4.1, 0.04, 0.22],
      [11, 10, 9],
    ],
    [
      [-1.2, 0.3, 2.5],
      [0.44, 2.2, 0.05],
      [2.8, 3.1, 3.7],
    ],
    [
      [0, -2, 0],
      [6, 0.05, 6],
      [0.41, 0.46, 0.51],
    ],
    [
      [0.3, -1.9, 0],
      [3.8, 0.05, 2.2],
      [0.12, 0.21, 0.23],
    ],
    [
      [0, -0.88, 2.9],
      [4.8, 0.16, 0.05],
      [1.1, 1.26, 1.42],
    ],
  );
  for (const [position, scale, color] of panels) {
    const panel = new T.Mesh(geometry, new T.MeshBasicMaterial());
    panel.material.color.setRGB(...color);
    panel.position.fromArray(position);
    panel.scale.fromArray(scale);
    room.add(panel);
  }
  const reflections = generator.fromScene(room, 0.018);
  for (const panel of room.children) panel.material.dispose();
  geometry.dispose();
  return reflections;
}

export function createStudioDisplay(options) {
  const { T, scene, isReplay, getRobot } = options;
  const pipeline = createStudioPipeline(options);
  const { hasDepth } = pipeline;
  function toggle(id, text, checked) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = checked;
    input.id = id;
    label.append(input, " " + text);
    return label;
  }
  const inspect = toggle("collisionView", "Inspect live collisions", false);
  const legend = document.createElement("p");
  legend.className = "note";
  legend.hidden = true;
  legend.textContent =
    "Green parts · orange fingers · blue fixtures · pink mass centres. Hidden in replay and memory tasks.";
  inspect.firstChild.onchange = () => {
    legend.hidden = !inspect.firstChild.checked;
  };
  const collisionView = createCollisionView(T);
  const contact = toggle("contactShading", "Contact shadows", true);
  const ambient = toggle("ambientShading", "Ambient occlusion", true);
  const focus = toggle("focusTool", "Focus on gripper", false);
  const fallback = document.createElement("p");
  fallback.className = "note";
  fallback.textContent =
    "Photoreal and Cinema effects need WebGL 2 and floating-point color buffers. Using Studio lighting.";
  const quality = document.createElement("select");
  quality.id = "displayQuality";
  for (const [id, name] of Object.entries({
    performance: "Performance",
    studio: "Studio",
    photoreal: "Photoreal",
    cinema: "Cinema",
  }))
    quality.add(new Option(name, id));
  quality.value = "studio";
  const label = document.createElement("label");
  label.htmlFor = quality.id;
  label.textContent = "Workspace quality";
  const note = document.createElement("p");
  note.className = "note";
  document
    .getElementById("panel-lights")
    .querySelector("h2")
    .after(
      label,
      quality,
      contact,
      ambient,
      focus,
      fallback,
      note,
      inspect,
      legend,
    );

  function resize() {
    const still = quality.value === "photoreal" && hasDepth;
    document.getElementById("snapshot").title = still
      ? "Download a Photoreal PNG from eight samples of this pose"
      : "Download workspace PNG";
    note.textContent = still
      ? "Snapshot combines eight samples of the current pose. Recorded cameras stay unchanged."
      : "Affects the viewport and snapshots only. Recorded cameras stay unchanged.";
    const performanceMode = quality.value === "performance";
    const cinema = ["cinema", "photoreal"].includes(quality.value);
    contact.hidden = performanceMode;
    ambient.hidden = focus.hidden = !cinema || !hasDepth;
    fallback.hidden = !cinema || hasDepth;
    const applied = pipeline.setQuality(quality.value);
    if (quality.closest("#dynamics")) quality.value = applied;
  }
  quality.onchange = resize;
  resize();

  function draw(camera, proposal, still) {
    pipeline.draw(
      camera,
      proposal,
      still,
      contact.firstChild.checked,
      ambient.firstChild.checked,
      focus.firstChild.checked,
    );
  }
  return function render(camera, proposal, still) {
    const env = getRobot();
    if (
      proposal ||
      !inspect.firstChild.checked ||
      isReplay() ||
      env.config.task === "memory"
    )
      return draw(camera, proposal, still);
    const layer = collisionView(env);
    scene.add(layer);
    try {
      draw(camera, undefined, still);
    } finally {
      scene.remove(layer);
    }
  };
}

export function createStudioPipeline({
  T,
  renderer,
  scene,
  keyLight,
  floorGrid,
  floorMaterial,
  generator,
  getCell,
  getRobot,
  getObjects,
  getFixtures,
  getSpecs,
}) {
  const setParts = createPartFinishes(T);
  const setPanda = createPandaFinishes(T);
  const shadows = createContactShadows(T, scene);
  const hasDepth =
    renderer.capabilities.isWebGL2 &&
    renderer.extensions.has("EXT_color_buffer_float");
  let reflections, post, mirror, room;
  // Keep the shadow and occlusion kernels in step during a still.
  const samplePhase = { value: 0 };
  const hemisphere = scene.children.find((light) => light.isHemisphereLight);
  const taskLights = [-0.58, -0.24, 0.1].map((x) => {
    const light = new T.PointLight(0xffebd8, 1, 1.35, 1.5);
    light.position.set(x, 0.645, -0.53);
    return light;
  });
  const sideLight = new T.PointLight(0xc2deff, 1, 1.6, 2);
  sideLight.position.set(-0.98, 0.58, -0.19);
  const studioFloor = new T.Color("#090e12");
  let quality;
  function setQuality(requested) {
    if (requested === "balanced") requested = "studio";
    if (!["performance", "studio", "cinema", "photoreal"].includes(requested))
      throw Error("Unknown viewport quality: " + requested);
    const cinema = hasDepth && ["cinema", "photoreal"].includes(requested);
    quality =
      !hasDepth && ["cinema", "photoreal"].includes(requested)
        ? "studio"
        : requested;
    const performanceMode = quality === "performance";
    if (quality !== "photoreal" && mirror) {
      mirror.dispose();
      mirror = null;
    }
    if (!cinema && post) {
      post.dispose();
      post = null;
    }
    const ratio = cinema ? Math.max(1.5, devicePixelRatio) : devicePixelRatio;
    renderer.setPixelRatio(
      Math.min(ratio, performanceMode ? 1 : cinema ? 2 : 1.5),
    );
    const shadow = keyLight.shadow;
    const size = Math.min(
      renderer.capabilities.maxTextureSize,
      performanceMode ? 1024 : cinema ? 3072 : 2048,
    );
    if (size !== shadow.mapSize.x) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(size, size);
    }
    return quality;
  }
  return {
    hasDepth,
    get quality() {
      return quality;
    },
    setQuality,
    draw,
    dispose() {
      mirror?.dispose();
      post?.dispose();
      reflections?.dispose();
      if (room) scene.add(room); // The independent spectator disposes all owned scene resources together.
    },
  };
  // Restore sensor materials and lighting after each spectator pass.
  function draw(
    camera,
    proposal,
    still = false,
    contact = true,
    ambient = true,
    focus = false,
  ) {
    const cell = getCell();
    if (!cell?.visible || quality === "performance")
      return renderer.render(scene, camera);
    reflections ??= studioReflections(T, generator);
    const environment = scene.environment;
    const gridVisible = floorGrid.visible;
    const floorColor = floorMaterial.color;
    const keyIntensity = keyLight.intensity;
    const fillIntensity = hemisphere.intensity;
    const kitting = Boolean(cell.userData.setStudioMaterials);
    const exposure = renderer.toneMappingExposure;
    try {
      scene.environment = reflections.texture;
      floorGrid.visible = false;
      floorMaterial.color = studioFloor;
      if (kitting) {
        hemisphere.intensity *= 0.37;
        keyLight.intensity *= 0.37;
        renderer.toneMappingExposure *= 0.79;
        for (const light of taskLights) light.intensity = keyIntensity * 0.024;
        sideLight.intensity = keyIntensity * 0.036;
        room ??= workshop(T);
        room.userData.strip.material.color
          .setRGB(1, 0.89, 0.75)
          .multiplyScalar(keyIntensity * 1.5 + 0.08);
        scene.add(...taskLights, sideLight, room);
      } else keyLight.intensity *= 0.75;
      setPanda(getRobot(), true);
      setParts(
        proposal?.objects ?? getObjects(),
        true,
        proposal ? [] : getFixtures(),
      );
      cell.userData.setStudioMaterials?.(true);
      const cinema = ["cinema", "photoreal"].includes(quality);
      const photo = quality === "photoreal";
      if (photo && hasDepth && kitting) {
        mirror ??= createBenchReflections(T, cell, samplePhase);
        mirror.draw(renderer, scene, camera);
      }
      shadows(
        getRobot(),
        proposal?.objects ?? getObjects(),
        contact,
        cinema,
        proposal?.specs ?? getSpecs?.(),
        Boolean(cell.userData.setStudioMaterials),
      );
      if (cinema && hasDepth && (photo || ambient || focus)) {
        post ??= createCinema(T, renderer, samplePhase);
        camera.updateMatrixWorld();
        const distance = focus
          ? -getRobot().tcp().applyMatrix4(camera.matrixWorldInverse).z
          : 0;
        post.draw(scene, camera, distance, ambient, photo, still === true);
      } else renderer.render(scene, camera);
    } finally {
      shadows(getRobot(), getObjects(), false, false);
      setParts(null, false);
      setPanda(getRobot(), false);
      cell.userData.setStudioMaterials?.(false);
      if (kitting) scene.remove(...taskLights, sideLight, room);
      hemisphere.intensity = fillIntensity;
      renderer.toneMappingExposure = exposure;
      keyLight.intensity = keyIntensity;
      floorMaterial.color = floorColor;
      floorGrid.visible = gridVisible;
      scene.environment = environment;
    }
  }
}
