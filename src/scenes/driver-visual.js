import { tools } from "../authoring/driver.js";
import { fasteners } from "../authoring/fastening.js";

// Moving hardware is drawn separately from the fixed base collision solid.
export function installHardware(T, root, spec) {
  const { hardware, grid, dims } = spec;
  if (!hardware) return;
  const { type, kind } = hardware,
    tool = tools[type];
  const steel = 0xb0c3ce,
    black = 0x203041,
    brass = 0xf0a838,
    blue = 0x087994;
  function part(parent, geo, color, y) {
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color,
        roughness: 0.32,
        metalness: color === steel ? 0.65 : 0.33,
      }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  }
  const disk = (parent, r, h, y, color, n = 36) =>
    part(parent, new T.CylinderGeometry(r, r, h, n), color, y);
  if (kind === "plate") {
    root.userData.plate = { grid, dims, hardware };
    const { travel, diameter } = fasteners[type],
      r = diameter / 2000;
    const bolts = grid.slots.map(([x, , z]) => {
      const bolt = new T.Group();
      root.add(bolt);
      bolt.position.set(x, dims[1] / 2 + travel / 1000, z);
      disk(bolt, r, 0.021, -0.0105, steel);
      for (let j = 1; j <= travel; j++)
        disk(bolt, r + 0.0002, 0.00035, -j * 0.001, black);
      disk(bolt, r * 1.94, 0.001, 0.0005, black);
      disk(
        bolt,
        r * 1.75,
        tool.head - 0.001,
        (tool.head + 0.001) / 2,
        steel,
        type === "bolt" ? 6 : 32,
      );
      if (type === "screw") disk(bolt, 0.0028, 0.0002, tool.head, black, 6);
      part(
        bolt,
        new T.BoxGeometry(0.002, 0.0002, 0.0012),
        brass,
        tool.head,
      ).position.x = r * 1.28;
      return bolt;
    });
    root.userData.syncDrive = (state) => {
      bolts.forEach((bolt, i) => {
        const hole = state?.holes[i];
        bolt.position.y = dims[1] / 2 + (hole?.gap ?? travel) / 1000;
        bolt.rotation.y = (-(hole?.angle ?? 0) * Math.PI) / 180;
      });
    };
    return;
  }
  const handle = new T.Group(),
    spindle = new T.Group();
  root.add(handle);
  handle.add(spindle);
  const radius = tool.width / 2;
  disk(handle, radius, 0.057, 0, black).userData.finish = "grip";
  for (const sign of [-1, 1]) {
    disk(handle, radius + 0.001, 0.004, sign * 0.026, brass);
    disk(handle, radius + 0.0005, 0.003, sign * 0.022, steel);
  }
  disk(handle, radius, 0.018, 0.037, blue);
  disk(handle, radius - 0.002, 0.004, 0.048, black);
  disk(handle, radius, 0.016, -0.036, blue);
  disk(handle, radius - 0.002, 0.006, -0.047, steel);
  disk(spindle, 0.012, 0.012, -0.056, black);
  disk(
    spindle,
    0.005,
    tool.length - 0.062,
    -(tool.length + 0.062) / 2,
    steel,
    6,
  );
  disk(
    spindle,
    type === "bolt" ? 0.01 : 0.005,
    0.012,
    -tool.length + 0.006,
    steel,
    6,
  );
  part(
    spindle,
    new T.BoxGeometry(0.002, 0.012, 0.003),
    brass,
    -0.056,
  ).position.x = 0.0115;
  for (const sign of [-1, 1]) {
    part(
      root,
      new T.BoxGeometry(0.008, 0.039, 0.035),
      blue,
      0.0285,
    ).position.x = sign * 0.028;
    part(
      root,
      new T.BoxGeometry(0.012, 0.004, 0.035),
      brass,
      0.047,
    ).position.x = sign * 0.026;
  }
  for (const x of [-0.032, 0.032])
    for (const z of [-0.032, 0.032]) {
      disk(root, 0.004, 0.001, 0.009, steel).position.set(x, 0.009, z);
      disk(root, 0.002, 0.001, 0.0096, black, 6).position.set(x, 0.0096, z);
    }
  const localAxis = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(1, 0, 0),
    -Math.PI / 2,
  );
  const inverse = new T.Quaternion();
  root.userData.syncDrive = (state, env) => {
    if (state?.latched) {
      handle.position.copy(root.worldToLocal(env.tcp()));
      root.getWorldQuaternion(inverse).invert();
      env.links[env.model.tcp].getWorldQuaternion(handle.quaternion);
      handle.quaternion.premultiply(inverse).multiply(localAxis);
    } else {
      handle.position.set(...grid.slots[0]);
      handle.position.y += tool.length;
      handle.quaternion.identity();
    }
    spindle.rotation.y = (-(state?.spindle ?? 0) * Math.PI) / 180;
  };
  root.userData.syncDrive();
}
export function syncHardware(visuals, env, states) {
  for (const { root, id } of visuals) {
    if (!root.userData.syncDrive) continue;
    const state = states.find(
      (s) => s.plate === id || (s.dock === id && s.latched),
    );
    root.userData.syncDrive(state, env);
  }
}
