// A spectator owns its meshes and never writes to the Cannon world or advances it.
import { getRobotModel } from "../robots/models.js";
import { attachRobotVisuals } from "../robots/visuals.js";
import { createObjectVisual } from "./objects.js";

const vector = (v, n) =>
  Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const groups = ["links", "objects", "fixtures", "cameras"];
function signature(frame) {
  if (
    frame.version !== 1 ||
    frame.backend !== "mujoco" ||
    !["panda", "so101"].includes(frame.robot) ||
    !/^[a-f0-9]{64}$/.test(frame.modelHash) ||
    frame.frame !== "world" ||
    frame.up !== "+Y" ||
    frame.units?.position !== "m" ||
    frame.units.angle !== "rad" ||
    frame.units.time !== "s" ||
    !Number.isSafeInteger(frame.step) ||
    frame.step < 0 ||
    !Number.isFinite(frame.stamp) ||
    frame.stamp < 0 ||
    !vector(frame.tcp, 3) ||
    !vector(frame.q, frame.robot === "panda" ? 7 : 5) ||
    !Number.isFinite(frame.gripper)
  )
    throw Error("Invalid MuJoCo state frame or world convention");
  return JSON.stringify([
    frame.robot,
    frame.modelHash,
    ...groups.map((key) => {
      const names = new Set();
      return frame[key].map((p) => {
        if (
          typeof p.name !== "string" ||
          !p.name ||
          names.has(p.name) ||
          !vector(p.position, 3) ||
          !vector(p.quaternion, 4) ||
          Math.abs(Math.hypot(...p.quaternion) - 1) > 1e-5
        )
          throw Error("Invalid or duplicate pose in " + key);
        names.add(p.name);
        if (
          (key === "objects" || key === "fixtures") &&
          (!vector(p.size, 3) ||
            p.size.some((x) => x <= 0) ||
            !/^#[0-9a-f]{6}$/i.test(p.color))
        )
          throw Error("Invalid size or color");
        if (
          key === "cameras" &&
          !(
            p.fovy > 0 &&
            p.fovy < 180 &&
            Number.isSafeInteger(p.width) &&
            p.width > 0 &&
            Number.isSafeInteger(p.height) &&
            p.height > 0
          )
        )
          throw Error("Invalid camera angle");
        return [p.name, p.shape, p.size, p.color, p.fovy, p.width, p.height];
      });
    }),
  ]);
}

function assetName(robot, name) {
  return robot === "panda"
    ? "panda_" + name.replace("_finger", "finger")
    : name + "_link";
}

function build(T, frame, cache) {
  const group = new T.Group(),
    model = getRobotModel(frame.robot);
  const links = Object.create(null);
  const nodes = { links: [], objects: [], fixtures: [], cameras: [] };
  const point = new T.Vector3();
  for (const link of frame.links) {
    const node = new T.Group();
    links[assetName(frame.robot, link.name)] = node;
    nodes.links.push(node);
    group.add(node);
  }
  for (const link of model.asset.links)
    if ((link.visual || link.visuals?.length) && !links[link.name])
      throw Error("Missing robot link " + link.name);
  const robot = {
    links,
    model,
    root: links[model.base],
    tcp: () => point.clone(),
    objectSpecs: [],
  };
  attachRobotVisuals(T, robot, cache);
  // Menagerie rotates this body by pi. The URDF already rotates its visual.
  if (frame.robot === "panda")
    for (const mesh of links.panda_rightfinger.children) mesh.rotateZ(Math.PI);
  for (const part of frame.objects) {
    const spec = { kind: "box", dims: part.size, height: part.size[1] };
    robot.objectSpecs.push(spec);
    const mesh = createObjectVisual(T, spec, part.color);
    nodes.objects.push(mesh);
    group.add(mesh);
  }
  for (const fixture of frame.fixtures) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(...fixture.size),
      new T.MeshStandardMaterial({ color: fixture.color, roughness: 0.65 }),
    );
    // A plane pose denotes the top surface. Keep the decorative Studio cell as its backing.
    if (fixture.shape === "plane")
      mesh.geometry.translate(0, -fixture.size[1] / 2 - 0.0002, 0);
    mesh.receiveShadow = true;
    nodes.fixtures.push(mesh);
    group.add(mesh);
  }
  for (const cam of frame.cameras) {
    const camera = new T.PerspectiveCamera(
      cam.fovy,
      cam.width / cam.height,
      0.003,
      100,
    );
    nodes.cameras.push(camera);
    group.add(camera);
  }
  const annotations = new T.Group();
  group.add(annotations);
  return { group, nodes, robot, point, annotations };
}

export function createStateView(T, scene, cache, onStart, onStop) {
  let active = null,
    layout = null,
    last = null,
    selected = null;
  function stop() {
    if (!active) return;
    active.annotations.traverse((n) => n.geometry?.dispose());
    scene.remove(active.group);
    // Robot geometries belong to the shared asset cache.
    for (const mesh of [...active.nodes.objects, ...active.nodes.fixtures])
      mesh.traverse((n) => n.geometry?.dispose());
    active.group.traverse((n) => n.material?.dispose());
    active = last = layout = selected = null;
    onStop();
  }
  function show(frame, start = false) {
    const id = signature(frame);
    if (start || !active) {
      const next = build(T, frame, cache);
      stop();
      active = next;
      layout = id;
      scene.add(active.group);
      onStart(frame.robot);
    } else if (id !== layout)
      throw Error("Model changed during stream. Start a new episode.");
    for (const key of groups)
      frame[key].forEach((pose, i) => {
        const node = active.nodes[key][i];
        node.name = pose.name;
        node.position.fromArray(pose.position);
        node.quaternion.fromArray(pose.quaternion).normalize();
      });
    active.point.fromArray(frame.tcp);
    last = frame;
  }
  return {
    show,
    stop,
    get active() {
      return !!active;
    },
    get robot() {
      return active?.robot;
    },
    get objects() {
      return active?.nodes.objects;
    },
    render(renderer, draw, view) {
      if (!selected) return draw(view);
      // Fit the original camera's entire frustum without stretching its projection.
      const size = renderer.getSize(new T.Vector2());
      const w = Math.min(size.x, size.y * selected.aspect);
      const h = w / selected.aspect;
      renderer.setViewport((size.x - w) / 2, (size.y - h) / 2, w, h);
      try {
        draw(selected);
      } finally {
        renderer.setViewport(0, 0, size.x, size.y);
      }
    },
    select(name) {
      if (!name) {
        selected = null;
        return;
      }
      const cam = active?.nodes.cameras.find((c) => c.name === name);
      if (!cam) throw Error("Camera unavailable");
      selected = cam;
    },
    previews(renderer, canvases) {
      if (!active) return;
      const { annotations, nodes } = active;
      const size = renderer.getSize(new T.Vector2());
      annotations.visible = false;
      try {
        for (const camera of nodes.cameras) {
          const canvas = canvases[camera.name];
          if (!canvas) continue;
          if (
            renderer.domElement.width !== canvas.width ||
            renderer.domElement.height !== canvas.height
          )
            renderer.setSize(canvas.width, canvas.height, false);
          renderer.render(scene, camera);
          canvas
            .getContext("2d")
            .drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
        }
      } finally {
        annotations.visible = true;
        if (
          renderer.domElement.width !== size.x ||
          renderer.domElement.height !== size.y
        )
          renderer.setSize(size.x, size.y, false);
      }
    },
    inspectOverlays({ ghost, object, normals, forces }) {
      const group = active.annotations;
      // Reuse pooled geometry while scrubbing. Force arrows show the load ON the selected part.
      for (const child of group.children) child.visible = false;
      if (!object) return;
      const outline =
        group.children[0] ??
        new T.LineSegments(
          new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)),
          new T.LineBasicMaterial({
            color: 0xc3ef74,
            depthTest: false,
            transparent: true,
            opacity: 0.9,
          }),
        );
      if (!outline.parent) group.add(outline);
      if (ghost) {
        outline.visible = true;
        outline.position.fromArray(ghost.position);
        outline.quaternion.fromArray(ghost.quaternion);
        outline.scale.fromArray(ghost.size);
        outline.renderOrder = 30;
      }
      let count = 1;
      function arrow(contact, v, color, length) {
        if (!v || Math.hypot(...v) < 1e-8) return;
        const direction = new T.Vector3().fromArray(v).normalize();
        if (contact.a === object) direction.negate();
        let node = group.children[count++];
        if (!node) {
          node = new T.ArrowHelper();
          for (const part of node.children) {
            part.material.transparent = true;
            part.material.depthTest = false;
            part.renderOrder = 31;
          }
          group.add(node);
        }
        node.visible = true;
        node.position.fromArray(contact.point);
        node.setDirection(direction);
        node.setLength(
          length,
          Math.min(0.009, length * 0.3),
          Math.min(0.006, length * 0.2),
        );
        node.setColor(new T.Color(color));
      }
      for (const c of last.contacts) {
        if (!c.point || (c.a !== object && c.b !== object)) continue;
        if (normals) arrow(c, c.normal, 0x65ddff, 0.036);
        if (forces && c.forceN)
          arrow(
            c,
            c.forceN,
            0xff974f,
            Math.min(0.12, 0.04 * Math.hypot(...c.forceN)),
          );
      }
    },
    inspect() {
      if (!active) return null;
      const output = {
        step: last.step,
        stamp: last.stamp,
        modelHash: last.modelHash,
        robot: last.robot,
      };
      for (const key of groups)
        output[key] = active.nodes[key].map((n) => ({
          name: n.name,
          position: n.position.toArray(),
          quaternion: n.quaternion.toArray(),
        }));
      return output;
    },
  };
}
