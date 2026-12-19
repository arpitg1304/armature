import { plateMarkings, driverSleeve } from "./fixture-finishes.js";
import {
  blockSkin,
  blockUV,
  microFinish,
  surface,
} from "./workcell-finishes.js";
// Warp only the outer edge strips of each box. The central faces stay
// planar and all six support planes remain at the original dimensions.
function mouldedBox(T, { width, height, depth }) {
  const half = new T.Vector3(width, height, depth).multiplyScalar(0.5);
  const radius = Math.min(0.0018, 0.09 * Math.min(half.x, half.y, half.z));
  const core = half.clone().addScalar(-radius);
  const box = new T.BoxGeometry(2, 2, 2, 5, 5, 5);
  const { position, normal } = box.attributes;
  const point = new T.Vector3(),
    centre = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    centre
      .set(Math.sign(point.x), Math.sign(point.y), Math.sign(point.z))
      .multiply(core);
    // The six samples per axis are ±1, ±0.6, ±0.2.
    for (const axis of ["x", "y", "z"])
      point[axis] =
        Math.sign(point[axis]) *
        Math.round((Math.abs(point[axis]) - 0.2) * 2.5);
    point.normalize();
    normal.setXYZ(i, point.x, point.y, point.z);
    point.multiplyScalar(radius).add(centre);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  return box;
}

export function createPartFinishes(T) {
  const cache = new WeakMap(),
    active = [];
  let skin, paint, steel, rubber;
  const fittings = new WeakMap(),
    attached = [];
  function attach(root, create) {
    let detail = fittings.get(root);
    if (!detail) {
      detail = create();
      fittings.set(root, detail);
      const source = root.isMesh
        ? root
        : root.children.find((child) => child.isMesh);
      source.geometry.addEventListener("dispose", () => {
        const resources = new Set();
        detail.traverse((node) => {
          if (!node.isMesh) return;
          resources.add(node.geometry);
          resources.add(node.material);
          if (node.material.map) resources.add(node.material.map);
        });
        for (const resource of resources) resource.dispose();
      });
    }
    attached.push({ root, detail });
  }
  function enhance(mesh, fixture, block) {
    if (!mesh.isMesh || !mesh.material?.isMeshStandardMaterial) return;
    const { geometry, material } = mesh;
    let part = cache.get(mesh);
    if (!part) {
      const shape = geometry.type;
      const isBox = shape === "BoxGeometry";
      const params = geometry.parameters;
      const rounded = isBox ? mouldedBox(T, params) : geometry;
      const finish = material.clone();
      if (block && isBox) {
        blockUV(rounded, params);
        finish.map = skin ??= blockSkin(T);
      }
      const grip = mesh.userData.finish === "grip";
      const metal = !grip && (fixture || material.metalness >= 0.5);
      const tile = grip
        ? (rubber ??= microFinish(T, "rubber"))
        : metal
          ? (steel ??= microFinish(T, "metal"))
          : (paint ??= microFinish(T, "paint"));
      if (geometry.attributes.uv)
        surface(finish, tile, grip ? 0.00024 : metal ? 0.00006 : 0.00004);
      finish.metalness = grip ? 0.06 : metal ? 0.72 : 0.025;
      finish.roughness = grip ? 0.85 : metal ? 0.41 : 0.42;
      geometry.addEventListener("dispose", () => {
        if (rounded !== geometry) rounded.dispose();
        finish.dispose();
      });
      part = { mesh, geometry, material, rounded, finish };
      cache.set(mesh, part);
    }
    const { finish } = part;
    finish.color.copy(material.color).multiplyScalar(fixture ? 0.8 : 0.75);
    finish.envMapIntensity = material.envMapIntensity;
    finish.opacity = material.opacity;
    finish.transparent = material.transparent;
    mesh.geometry = part.rounded;
    mesh.material = finish;
    active.push(part);
  }
  return (objects, enabled, fixtures = []) => {
    if (!enabled) {
      for (const { mesh, geometry, material } of active) {
        mesh.geometry = geometry;
        mesh.material = material;
      }
      active.length = 0;
      for (const { root, detail } of attached) root.remove(detail);
      attached.length = 0;
      return;
    }
    for (const object of objects) {
      for (const mesh of object.children)
        enhance(mesh, false, object.userData.partType === "blocks");
    }
    for (const { root } of fixtures) {
      if (root.userData.plate)
        attach(root, () => plateMarkings(T, root.userData.plate));
      root.traverse((mesh) => {
        if (mesh.userData.finish === "grip")
          attach(mesh, () =>
            driverSleeve(T, mesh.geometry.parameters.radiusTop),
          );
        enhance(mesh, true, false);
      });
    }
    for (const { root, detail } of attached) root.add(detail);
  };
}
