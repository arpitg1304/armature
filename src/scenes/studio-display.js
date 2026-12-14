import { createCollisionView } from "./collision-view.js";
import { createContactShadows } from "./contact-shadows.js";
import { createCinema } from "./cinema.js";
import { createPandaFinishes } from "./panda-finishes.js";

// Linear HDR emitters reflected by curved links and brushed metal. Bake once
// locally, without adding geometry or lights to the sensor scene.
function studioReflections(T, generator) {
  const room = new T.Scene();
  room.background = new T.Color("#38434e");
  const geometry = new T.BoxGeometry(1, 1, 1);
  const panels = [
    [
      [-1, 3, 1],
      [4, 0.1, 2],
      [4.5, 4.3, 4],
    ],
    [
      [-3, 1, -1],
      [0.1, 3, 1],
      [2.1, 3, 4],
    ],
    [
      [2, 1, -3],
      [2.6, 0.35, 0.1],
      [5, 6, 7],
    ],
    [
      [3, 0, 2],
      [0.1, 4, 2],
      [1.1, 1, 0.9],
    ],
  ];
  for (const [position, scale, color] of panels) {
    const panel = new T.Mesh(geometry, new T.MeshBasicMaterial());
    panel.material.color.setRGB(...color);
    panel.position.fromArray(position);
    panel.scale.fromArray(scale);
    room.add(panel);
  }
  const reflections = generator.fromScene(room, 0.04);
  for (const panel of room.children) panel.material.dispose();
  geometry.dispose();
  return reflections;
}

export function createStudioDisplay({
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
  isReplay,
}) {
  const setHand = createPandaFinishes(T);
  const shadows = createContactShadows(T, scene);
  const hasDepth =
    renderer.capabilities.isWebGL2 &&
    renderer.extensions.has("EXT_color_buffer_float");
  let reflections, post;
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
    "Cinema depth effects need WebGL 2 and floating-point color buffers. Using Studio lighting.";
  const studioFloor = new T.Color("#18242d");
  const quality = document.createElement("select");
  quality.id = "displayQuality";
  for (const [id, name] of Object.entries({
    performance: "Performance",
    studio: "Studio",
    cinema: "Cinema",
  }))
    quality.add(new Option(name, id));
  quality.value = "studio";
  const label = document.createElement("label");
  label.htmlFor = quality.id;
  label.textContent = "Workspace quality";
  const note = document.createElement("p");
  note.className = "note";
  note.textContent =
    "Affects the viewport and snapshots only. Recorded cameras stay unchanged.";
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
    const performanceMode = quality.value === "performance";
    const cinema = quality.value === "cinema";
    contact.hidden = performanceMode;
    ambient.hidden = focus.hidden = !cinema || !hasDepth;
    fallback.hidden = !cinema || hasDepth;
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
  }
  quality.onchange = resize;
  resize();

  // All capture paths share the scene. Keep the override synchronous and
  // restore the exact sensor materials even when a WebGL draw fails.
  return function render(camera, proposal) {
    const env = getRobot();
    if (
      proposal ||
      !inspect.firstChild.checked ||
      isReplay() ||
      env.config.task === "memory"
    )
      return draw(camera, proposal);
    const layer = collisionView(env);
    scene.add(layer);
    try {
      draw(camera);
    } finally {
      scene.remove(layer);
    }
  };
  function draw(camera, proposal) {
    const cell = getCell();
    if (!cell?.visible || quality.value === "performance")
      return renderer.render(scene, camera);
    reflections ??= studioReflections(T, generator);
    const environment = scene.environment;
    const gridVisible = floorGrid.visible;
    const floorColor = floorMaterial.color;
    const keyIntensity = keyLight.intensity;
    try {
      scene.environment = reflections.texture;
      floorGrid.visible = false;
      floorMaterial.color = studioFloor;
      keyLight.intensity *= 0.75;
      setHand(getRobot(), true);
      cell.userData.setStudioMaterials?.(true);
      const cinema = quality.value === "cinema";
      shadows(
        getRobot(),
        proposal?.objects ?? getObjects(),
        contact.firstChild.checked,
        cinema,
        proposal?.specs,
        Boolean(cell.userData.setStudioMaterials),
      );
      if (
        cinema &&
        hasDepth &&
        (ambient.firstChild.checked || focus.firstChild.checked)
      ) {
        post ??= createCinema(T, renderer);
        camera.updateMatrixWorld();
        const distance = focus.firstChild.checked
          ? -getRobot().tcp().applyMatrix4(camera.matrixWorldInverse).z
          : 0;
        post.draw(scene, camera, distance, ambient.firstChild.checked);
      } else renderer.render(scene, camera);
    } finally {
      shadows(getRobot(), getObjects(), false, false);
      setHand(getRobot(), false);
      cell.userData.setStudioMaterials?.(false);
      keyLight.intensity = keyIntensity;
      floorMaterial.color = floorColor;
      floorGrid.visible = gridVisible;
      scene.environment = environment;
    }
  }
}
