import { fasteners, evaluateFastening } from "../authoring/fastening.js";

// Close-up dimensions are in mm. The visible thread is a helical guide.
function model(T, type) {
  const { diameter, pitch, travel } = fasteners[type],
    r = diameter / 2;
  const group = new T.Group(),
    shaft = new T.Group();
  group.add(shaft);
  const steel = 0xaab9ca;
  function mesh(parent, geometry, color, y) {
    const item = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, metalness: 0.32, roughness: 0.37 }),
    );
    parent.add(item);
    item.position.y = y;
    return item;
  }
  function disk(parent, radius, height, y, color, n = 64) {
    return mesh(
      parent,
      new T.CylinderGeometry(radius, radius, height, n),
      color,
      y,
    );
  }
  // Sectioned driver socket with a recessed floor.
  const hex = type === "bolt",
    h = r * (hex ? 1.25 : 2);
  if (hex) disk(shaft, 1.9 * r, h, h / 2, steel, 6);
  else {
    disk(shaft, 1.65 * r, h * 0.48, h * 0.24, steel);
    disk(shaft, r, h * 0.015, h * 0.48, 0x14202c);
    const sh = new T.Shape(),
      cut = new T.Path();
    sh.absarc(0, 0, 1.65 * r, 0, Math.PI * 2, false);
    for (let i = 0; i <= 6; i++) {
      const a = (i * Math.PI) / 3;
      cut[i ? "lineTo" : "moveTo"](
        0.94 * r * Math.cos(a),
        0.94 * r * Math.sin(a),
      );
    }
    sh.holes.push(cut);
    mesh(
      shaft,
      new T.ExtrudeGeometry(sh, { depth: h * 0.52, bevelEnabled: false }),
      steel,
      h * 0.48,
    ).rotation.x = -Math.PI / 2;
  }
  const stripe = mesh(
    shaft,
    new T.BoxGeometry(r * 0.55, 0.055, r * 0.19),
    0xff9a20,
    h + 0.03,
  );
  stripe.position.x = r * 1.28;
  const length = travel + 3 * pitch;
  disk(shaft, 0.86 * r, length, -length / 2, 0x46556a);
  const points = [];
  for (let j = 0; j <= (32 * length) / pitch; j++) {
    const a = (j * Math.PI) / 16;
    points.push(
      new T.Vector3(
        0.92 * r * Math.cos(a),
        (-j * pitch) / 32,
        0.92 * r * Math.sin(a),
      ),
    );
  }
  mesh(
    shaft,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(points),
      points.length,
      0.2 * pitch,
      8,
      false,
    ),
    steel,
    0,
  );
  disk(group, 2.18 * r, 0.3 * r, -0.15 * r, 0x60778a);
  const plate = mesh(
    group,
    new T.BoxGeometry(8 * r, 2.5 * r, 6 * r),
    0x216ba1,
    -1.55 * r,
  );
  plate.add(
    new T.LineSegments(
      new T.EdgesGeometry(plate.geometry),
      new T.LineBasicMaterial({ color: 0x599fc7 }),
    ),
  );
  for (const x of [-3 * r, 3 * r])
    for (const z of [-2 * r, 2 * r]) {
      disk(group, 0.48 * r, 0.02, -0.3 * r, 0x10263c).position.set(
        x,
        -0.3 * r,
        z,
      );
    }
  group.scale.setScalar(1 / r);
  return { group, shaft };
}

export function installFastenerLab(T) {
  const dialog = document.createElement("dialog");
  dialog.id = "turnLab";
  dialog.setAttribute("aria-labelledby", "turnTitle");
  dialog.innerHTML = `<header><div><small>FASTENING  /  KINEMATIC</small><h2 id="turnTitle">Seat the fastener</h2></div><button aria-label="Close">×</button></header>
 <select aria-label="Fastener">${Object.entries(fasteners)
   .map(([id, s]) => `<option value="${id}">${s.label}</option>`)
   .join("")}</select>
 <div class="turnView"></div>
 <div class="turnStats"><strong></strong><output></output></div>
 <progress aria-label="Seating depth"></progress>
 <div class="turnActions"><button data-turn="-90">↶ Loosen ¼</button><button data-turn="90" class="primary">Tighten ¼ ↷</button><button data-turn="0">Reset</button></div>
 <p>Drag right to tighten or left to loosen. <span></span> Ideal thread travel only. No robot contact or torque model.</p>`;
  document.body.append(dialog);
  const find = (s) => dialog.querySelector(s);
  const select = find("select"),
    view = find(".turnView");
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-7, 7, 5.6, -5.6, 0.1, 100);
  camera.position.set(6, 9, 13);
  camera.lookAt(0, 0.28, 0);
  scene.add(new T.HemisphereLight(0xf4faff, 0x7896bc, 1.8));
  const key = new T.DirectionalLight(0xfff6e9, 2);
  key.position.set(4, 8, 1);
  scene.add(key);
  let renderer,
    active,
    angle = 0,
    drag = null;
  const models = new Map();
  function draw() {
    const { pitch, travel } = fasteners[select.value];
    const state = evaluateFastening(select.value, [angle]);
    const width = view.clientWidth,
      height = view.clientHeight;
    camera.right = (camera.top * width) / Math.max(1, height);
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    active.shaft.position.y = state.gap;
    active.shaft.rotation.y = (-state.angle * Math.PI) / 180;
    renderer.render(scene, camera);
    find("strong").textContent =
      state.turns.toFixed(2) + " / " + travel / pitch + " turns";
    find("output").textContent = state.seated
      ? "✓ Seated"
      : state.gap.toFixed(3) + " mm gap";
    find("progress").value = state.depth / travel;
    find("span").textContent = pitch + " mm per turn.";
    find('[data-turn="90"]').disabled = state.seated;
    find('[data-turn="-90"]').disabled = !state.angle;
  }
  function change() {
    if (active) scene.remove(active.group);
    if (!models.has(select.value))
      models.set(select.value, model(T, select.value));
    active = models.get(select.value);
    scene.add(active.group);
    angle = 0;
    draw();
  }
  function turn(delta) {
    angle = evaluateFastening(select.value, [angle, delta]).angle;
    draw();
  }
  view.onpointerdown = (e) => {
    view.setPointerCapture(e.pointerId);
    drag = e.clientX;
  };
  view.onpointermove = (e) => {
    if (drag === null || !view.hasPointerCapture(e.pointerId)) return;
    turn((e.clientX - drag) * 3);
    drag = e.clientX;
  };
  view.onlostpointercapture = () => {
    drag = null;
  };
  dialog
    .querySelectorAll("[data-turn]")
    .forEach(
      (button) =>
        (button.onclick = () => turn(Number(button.dataset.turn) || -angle)),
    );
  select.onchange = change;
  find("header button").onclick = () => dialog.close();
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  new ResizeObserver(() => {
    if (dialog.open && active) draw();
  }).observe(view);
  document.getElementById("fastenerLab").onclick = () => {
    renderer ??= new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    view.append(renderer.domElement);
    dialog.showModal();
    change();
  };
}
