// This adapter accepts only trusted v1 exports of the two RAH bench robots.
// Native state and raw arrays are Z-up. Only the spectator frame is Y-up.
function check(ok, field) {
  if (!ok) throw Error("Invalid MuJoCo " + field);
}
function vector(a, n) {
  return Array.isArray(a) && a.length === n && a.every(Number.isFinite);
}
function index(i, length) {
  return Number.isInteger(i) && i >= 0 && i < length;
}

async function readModel(mj, meta, mjb) {
  check(
    meta.version === 1 && meta.mujocoVersion === mj.mj_versionString(),
    "version",
  );
  check(
    ["panda", "so101"].includes(meta.robot) && meta.robot === meta.frame?.robot,
    "robot",
  );
  check(
    typeof mjb === "string" &&
      mjb.length > 0 &&
      mjb.length <= 128 * 1024 * 1024,
    "MJB",
  );
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(mjb)
    : Uint8Array.from(atob(mjb), (c) => c.charCodeAt(0));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
  check(hex === meta.modelHash && hex === meta.frame.modelHash, "model hash");

  // Bulk MEMFS write avoids per-byte embind calls on large textured models.
  const fs = mj.FS;
  const vfs = new mj.MjVFS();
  try {
    fs.writeFile("/bench.mjb", bytes);
    try {
      return mj.MjModel.mj_loadModel("/bench.mjb", vfs);
    } finally {
      fs.unlink("/bench.mjb");
    }
  } finally {
    vfs.delete();
  }
}
function validate(mj, m, s) {
  const n = s.robot === "panda" ? 8 : 6;
  check(m.nu === n && s.jawCount === (n === 8 ? 2 : 1), "robot dimensions");
  check(
    Number.isSafeInteger(s.step) &&
      s.step >= 0 &&
      s.substeps === 16 &&
      s.controlHz === 30,
    "clock",
  );
  check(
    s.stateSpec === mj.mjtState.mjSTATE_INTEGRATION.value &&
      vector(s.state, mj.mj_stateSize(m, s.stateSpec)),
    "state",
  );
  for (const key of ["target", "setpoint", "speedLimits", "actuatorIds"])
    check(vector(s[key], n), key);
  check(
    s.speedLimits.every((v) => v > 0) &&
      s.actuatorIds.every((i) => index(i, n)) &&
      new Set(s.actuatorIds).size === n,
    "servo",
  );
  check(
    s.limits.length === n &&
      s.limits.every((pair) => vector(pair, 2) && pair[0] <= pair[1]),
    "limits",
  );
  check(
    vector(s.qposIds, n - 1 + s.jawCount) &&
      s.qposIds.every((i) => index(i, m.nq)),
    "joint IDs",
  );
  check(
    index(s.tcpSiteId, m.nsite) &&
      s.objectBodyIds.length === s.frame.objects.length &&
      s.objectBodyIds.every((i) => index(i, m.nbody)),
    "object IDs",
  );
  check(
    s.frame.links.every(({ name }) => index(s.linkBodyIds[name], m.nbody)) &&
      s.frame.cameras.every(({ name }) => index(s.cameraIds[name], m.ncam)),
    "pose IDs",
  );
}

function world(v, i) {
  const j = 3 * i;
  return [v[j], v[j + 2], -v[j + 1]];
}

export async function loadScene(mj, { mjb, ...s }) {
  const model = await readModel(mj, s, mjb);
  const handles = [model];
  function own(handle) {
    handles.push(handle);
    return handle;
  }
  function dispose() {
    while (handles.length) handles.pop().delete();
  }
  try {
    validate(mj, model, s);
    const data = own(new mj.MjData(model));
    const poses = own(new mj.MjData(model));
    const rotation = own(new mj.DoubleBuffer(4));
    const wrench = own(new mj.DoubleBuffer(6));
    const arm = s.qposIds.slice(0, -s.jawCount);
    const bodyNames = Array.from({ length: model.nbody }, (_, id) =>
      mj
        .mj_id2name(model, mj.mjtObj.mjOBJ_BODY.value, id)
        .replace(/^robot\//, ""),
    );
    let target, setpoint, tick;

    function pose(position, matrix, id, localY = false) {
      const i = 9 * id;
      // C R for native link and camera axes. C R C^T for Y-up boxes.
      const rows = [
        ...matrix.subarray(i, i + 3),
        ...matrix.subarray(i + 6, i + 9),
        -matrix[i + 3],
        -matrix[i + 4],
        -matrix[i + 5],
      ];
      if (localY)
        for (let j = 0; j < 9; j += 3)
          [rows[j + 1], rows[j + 2]] = [rows[j + 2], -rows[j + 1]];
      mj.mju_mat2Quat(rotation, rows);
      const [w, x, y, z] = rotation.GetView();
      return { position: world(position, id), quaternion: [x, y, z, w] };
    }
    function contacts() {
      const out = [];
      const touches = new Map();
      const list = data.contact;
      try {
        for (let i = 0; i < data.ncon; i++) {
          const c = list.get(i);
          try {
            const a = model.geom_bodyid[c.geom1],
              b = model.geom_bodyid[c.geom2];
            for (const [finger, body] of [
              [a, b],
              [b, a],
            ]) {
              if (
                s.fingerBodyIds?.includes(finger) &&
                s.objectBodyIds.includes(body)
              ) {
                if (!touches.has(body)) touches.set(body, new Set());
                touches.get(body).add(finger);
              }
            }
            if (c.efc_address < 0) continue;
            mj.mj_contactForce(model, data, i, wrench);
            const local = wrench.GetView(),
              axes = c.frame;
            const force = [0, 1, 2].map(
              (i) =>
                axes[i] * local[0] +
                axes[i + 3] * local[1] +
                axes[i + 6] * local[2],
            );
            out.push({
              a: bodyNames[a],
              b: bodyNames[b],
              normalN: local[0],
              normal: world(axes, 0),
              point: world(c.pos, 0),
              forceN: world(force, 0),
            });
          } finally {
            c.delete();
          }
        }
      } finally {
        list.delete();
      }
      const held = [...touches]
        .filter(([, jaws]) => jaws.size === 2)
        .map(([id]) => id);
      const tcp = world(data.site_xpos, s.tcpSiteId);
      const distance = (id) =>
        Math.hypot(...world(data.xpos, id).map((v, i) => v - tcp[i]));
      held.sort((a, b) => distance(a) - distance(b));
      return { contacts: out, heldObject: bodyNames[held[0]] ?? null };
    }
    function snapshot() {
      // Post-integration transforms belong to the control boundary. Recompute
      // only on scratch data, preserving the solver forces of the last substep.
      poses.qpos.set(data.qpos);
      mj.mj_fwdPosition(model, poses);
      const ctrl = Array.from(data.ctrl);
      const bodies = (id, localY = false) =>
        pose(poses.xpos, poses.xmat, id, localY);
      const frame = {
        ...s.frame,
        step: tick,
        stamp: tick / s.controlHz,
        ctrl,
        q: arm.map((i) => data.qpos[i]),
        gripper: s.qposIds
          .slice(-s.jawCount)
          .reduce((sum, i) => sum + data.qpos[i], 0),
        tcp: world(poses.site_xpos, s.tcpSiteId),
        links: s.frame.links.map(({ name }) => ({
          name,
          ...bodies(s.linkBodyIds[name]),
        })),
        objects: s.frame.objects.map((box, i) => ({
          ...box,
          ...bodies(s.objectBodyIds[i], true),
        })),
        cameras: s.frame.cameras.map((cam) => ({
          ...cam,
          ...pose(poses.cam_xpos, poses.cam_xmat, s.cameraIds[cam.name]),
        })),
        ...contacts(),
        target: target.slice(),
        contactStamp:
          tick / s.controlHz -
          (tick === s.step ? 0 : 1 / (s.controlHz * s.substeps)),
        // Both bench models put single-axis arm joints before free bodies.
        torques: arm.map((i) => data.qfrc_actuator[i]),
        velocity: arm.map((i) => data.qvel[i]),
      };
      if (Number.isFinite(s.openThreshold))
        frame.gripperOpen =
          frame.gripper >= s.openThreshold ||
          (target.at(-1) >= s.openThreshold && !frame.heldObject);
      return {
        frame,
        step: tick,
        time: data.time,
        ctrl,
        qpos: Array.from(data.qpos),
        qvel: Array.from(data.qvel),
        qfrc_actuator: Array.from(data.qfrc_actuator),
        site_xpos: Array.from(data.site_xpos),
        ncon: data.ncon,
        normalN: frame.contacts.reduce((sum, c) => sum + c.normalN, 0),
      };
    }
    function reset() {
      tick = s.step;
      target = s.target.slice();
      setpoint = s.setpoint.slice();
      mj.mj_resetData(model, data);
      mj.mj_setState(model, data, s.state, s.stateSpec);
      mj.mj_forward(model, data);
      // mj_forward populates derived quantities and may update the solver warm start.
      mj.mj_setState(model, data, s.state, s.stateSpec);
      return snapshot();
    }
    function step({ target: next = target, steps = 1 }) {
      check(Number.isInteger(steps) && steps > 0 && steps <= 300, "step count");
      check(vector(next, model.nu), "target");
      target = next.map((v, i) =>
        Math.max(s.limits[i][0], Math.min(v, s.limits[i][1])),
      );
      for (let t = 0; t < steps; t++) {
        for (const [i, act] of s.actuatorIds.entries()) {
          const limit = s.speedLimits[i] * (1 / s.controlHz);
          setpoint[i] += Math.max(
            -limit,
            Math.min(limit, target[i] - setpoint[i]),
          );
          data.ctrl[act] = setpoint[i];
        }
        for (let j = 0; j < s.substeps; j++) mj.mj_step(model, data);
        tick++;
      }
      return snapshot();
    }
    return { scene: { step, reset, dispose }, initial: reset() };
  } catch (error) {
    dispose();
    throw error;
  }
}
