import {installHardware} from "../scenes/driver-visual.js";
import { createObjectVisual } from "../simulation/objects.js";
import { revision } from "./operations.js";

const palette = { added: 0xa6f27c, changed: 0x66dbff, removed: 0xff827d };

function shape(T, env, entity) {
  const zone = entity.role === "zone";
  const model = zone
    ? new T.Mesh(
        new T.BoxGeometry(entity.dimensions[0], 0.002, entity.dimensions[2]),
        new T.MeshBasicMaterial({
          color: entity.color,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        }),
      )
    : createObjectVisual(T, env.composerSpec(entity), entity.color);
  if(entity.role==="fixture")installHardware(T,model,env.composerSpec(entity));
  model.position.fromArray(entity.position);
  if (zone) model.position.y += 0.003;
  model.rotation.set(
    ...entity.rotation.map((angle) => (angle * Math.PI) / 180),
    "XYZ",
  );
  model.scale.setScalar(entity.scale);
  return model;
}

function outline(T, root, color, opacity) {
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  for (const mesh of meshes) {
    const line = new T.LineSegments(
      new T.EdgesGeometry(mesh.geometry, 24),
      new T.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    line.renderOrder = 5;
    mesh.add(line);
  }
}

function ghost(T, root, kind, previous = false) {
  const color = palette[kind];
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = obj.receiveShadow = false;
    Object.assign(obj.material, {
      transparent: true,
      opacity: previous ? 0.1 : 0.58,
      depthWrite: false,
    });
    obj.material.color.set(color);
    if (obj.material.emissive)
      obj.material.emissive.set(color).multiplyScalar(0.4);
    obj.renderOrder = 3;
  });
  outline(T, root, color, previous ? 0.65 : 1);
}

// Conservative spawn check. AABB overlap is not proof of contact, especially
// for rotated shapes, holes and imported colliders.
function overlapWarnings(T, bodies) {
  const overlaps = [];
  for (const [index, a] of bodies.entries()) {
    for (const b of bodies.slice(0, index)) {
      if (!a.changed && !b.changed) continue;
      const intersection = a.box.clone().intersect(b.box);
      const size = intersection.getSize(new T.Vector3());
      if (Math.min(size.x, size.y, size.z) > 0.001)
        overlaps.push(a.name + " / " + b.name);
    }
  }
  if (!overlaps.length) return [];
  return [
    "Possible overlap at spawn · " +
      overlaps.slice(0, 3).join(", ") +
      (overlaps.length > 3 ? " and " + (overlaps.length - 3) + " more" : "") +
      ". Check the bounding boxes before running.",
  ];
}

export function createProposalView(T, env, base, project) {
  const layers = { changes: new T.Group(), after: new T.Group() };
  // Contact shadows need a spec aligned with each proposed object, including
  // when the agent reordered entities or replaced the whole scene.
  const specs = [];
  const contacts = {
    changes: { objects: [], specs },
    after: { objects: [], specs },
  };
  const old = new Map(base.entities.map((item) => [item.id, item]));
  const counts = { added: 0, changed: 0, removed: 0 };
  const bodies = [],
    warnings = [];
  const addPrevious = (item, kind) => {
    const visual = shape(T, env, item);
    ghost(T, visual, kind, true);
    layers.changes.add(visual);
  };
  for (const item of project.entities) {
    const prior = old.get(item.id);
    old.delete(item.id);
    const kind = !prior
      ? "added"
      : revision(item) !== revision(prior)
        ? "changed"
        : null;
    const solid = shape(T, env, item);
    layers.after.add(solid);
    if (item.role === "zone") outline(T, solid, item.color, 0.9);
    else
      bodies.push({
        box: new T.Box3().setFromObject(solid),
        name: item.name,
        changed: !!kind,
      });
    const visual = shape(T, env, item);
    layers.changes.add(visual);
    if (item.role === "part" || item.role === "distractor") {
      specs.push(env.composerSpec(item));
      contacts.changes.objects.push(visual);
      contacts.after.objects.push(solid);
    }
    if (!kind) {
      if (item.role === "zone") outline(T, visual, item.color, 0.9);
      continue;
    }
    counts[kind]++;
    ghost(T, visual, kind);
    if (prior && prior.position.some((n, i) => n !== item.position[i])) {
      addPrevious(prior, "changed");
      const path = new T.Line(
        new T.BufferGeometry().setFromPoints([
          new T.Vector3(...prior.position),
          new T.Vector3(...item.position),
        ]),
        new T.LineDashedMaterial({
          color: palette.changed,
          dashSize: 0.009,
          gapSize: 0.005,
          transparent: true,
          depthWrite: false,
        }),
      );
      path.computeLineDistances();
      layers.changes.add(path);
    }
  }
  for (const prior of old.values()) {
    counts.removed++;
    addPrevious(prior, "removed");
  }
  warnings.push(...overlapWarnings(T, bodies));
  if (project.entities.some((item) => item.type === "glb"))
    warnings.push("Imported parts use their collider shapes in preview.");
  if (
    project.robotId !== base.robotId ||
    project.sceneTheme !== base.sceneTheme ||
    project.physicsMode !== base.physicsMode
  )
    warnings.push(
      "Robot, scenery and physics settings change only after Apply.",
    );
  if (env.steps > 0)
    warnings.push(
      "The proposal shows the initial layout. Applying resets the task.",
    );
  let mode = "changes";
  return {
    counts,
    warnings,
    setMode(value) {
      if (!["before", "changes", "after"].includes(value))
        throw Error("Unknown preview mode");
      mode = value;
    },
    get mode() {
      return mode;
    },
    render(scene, hidden, draw) {
      const layer = layers[mode];
      if (!layer) return draw();
      // This tree is never registered with the simulator, pickers or sensors.
      const visible = hidden.filter((node) => node?.visible);
      try {
        for (const node of visible) node.visible = false;
        scene.add(layer);
        return draw(contacts[mode]);
      } finally {
        scene.remove(layer);
        for (const node of visible) node.visible = true;
      }
    },
    dispose() {
      const resources = new Set();
      for (const layer of Object.values(layers))
        layer.traverse((node) => {
          if (node.geometry) resources.add(node.geometry);
          if (node.material) resources.add(node.material);
        });
      for (const resource of resources) resource.dispose();
    },
  };
}
