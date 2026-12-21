import { positionCamera } from "../sensors/calibration.js";
// Evaluator-only. The caller owns the freshly reset disposable environment.
// All distances are in metres. No physics step, draft edit or policy action.
function overhead(T, model) {
  // Studio's default world-mounted preset in sensors/cameras.js.
  const camera = new T.PerspectiveCamera(42, 4 / 3, 0.006, 8);
  camera.position.set(0.02, model.id === "so101" ? 0.6 : 1.3, 0.025);
  camera.up.set(0, 0, -1);
  camera.lookAt(0.02, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

// The sum of link lengths from the first arm axis to the tool is an upper
// bound regardless of orientation or joint limits. A failed IK solve alone
// is only a warning.
function reachBound(T, env) {
  const first = env.arm[0];
  let radius = 0,
    link = env.model.tcp;
  const chain = new Map(env.joints.map((j) => [j.child, j]));
  while (link !== first.child) {
    const joint = chain.get(link);
    if (!joint || joint.type === "prismatic") return null;
    radius += Math.hypot(...joint.xyz);
    link = joint.parent;
  }
  return { origin: first.origin.getWorldPosition(new T.Vector3()), radius };
}

function box(T, body, entity) {
  if (!body)
    return new T.Box3().setFromCenterAndSize(
      new T.Vector3(...entity.position),
      new T.Vector3(...entity.dimensions).multiplyScalar(entity.scale),
    );
  body.updateAABB();
  return new T.Box3(
    new T.Vector3().copy(body.aabb.lowerBound),
    new T.Vector3().copy(body.aabb.upperBound),
  );
}

function penetration(narrow, a, b) {
  // Use the actual Cannon shapes. Overlapping world-aligned bounds alone
  // trigger false positives with tilted parts, holes and compound fixtures.
  // Coincident spheres have no unique normal for a contact projection.
  if (
    a.shapes.length === 1 &&
    b.shapes.length === 1 &&
    a.shapes[0].radius &&
    b.shapes[0].radius
  )
    return (
      a.shapes[0].radius +
      b.shapes[0].radius -
      a.position.distanceTo(b.position)
    );
  const contacts = [];
  narrow.getContacts([a], [b], narrow.world, contacts, [], [], []);
  let depth = 0;
  for (const { bi, bj, ri, rj, ni } of contacts) {
    const delta = bi.position.vadd(ri).vsub(bj.position.vadd(rj));
    depth = Math.max(depth, delta.dot(ni));
  }
  return depth;
}

// A point inside the envelope of an open fixture can be far from its walls.
// Transform each sampled tool centre into local space once per fixture.
function fixtureDistance(T, env, { entity, body, bounds }) {
  const spec = env.composerSpec(entity);
  if (spec.kind !== "compound") return (point) => bounds.distanceToPoint(point);
  const inverse = new T.Quaternion().copy(body.quaternion).invert();
  const local = new T.Vector3();
  const probe = new T.Vector3();
  const boxes = spec.parts.map(({ offset, size, yaw = 0 }) => {
    const center = new T.Vector3(...offset).multiplyScalar(entity.scale);
    const box = new T.Box3().setFromCenterAndSize(
      new T.Vector3(),
      new T.Vector3(...size).multiplyScalar(entity.scale),
    );
    const undoYaw = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(0, 1, 0),
      -yaw,
    );
    return (point) =>
      box.distanceToPoint(
        probe.copy(point).sub(center).applyQuaternion(undoYaw),
      );
  });
  return (point) => {
    const lower = bounds.distanceToPoint(point);
    if (lower >= 0.025) return lower;
    local.copy(point).sub(body.position).applyQuaternion(inverse);
    let gap = Infinity;
    for (const distance of boxes) gap = Math.min(gap, distance(local));
    return gap;
  };
}

function cameraContains(T, camera, point) {
  const ndc = new T.Vector3(...point).project(camera);
  return Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) <= 1;
}

const round = (n) => Number(n.toFixed(6));
const mm = (n) => (n * 1000).toFixed(1) + " mm";

function repairPositions(T, env, entries, moves, views) {
  // Search a bounded set of conservative tabletop slots, keeping unrelated
  // entities and the object's vertical pose unchanged. Always require review.
  const operations = [];
  const occupied = new Map(entries.map((e) => [e.entity.id, e.bounds]));
  for (const { entity, bounds } of moves) {
    const zone = entity.role === "zone";
    const y = entity.position[1] - Math.min(0, bounds.min.y);
    const x = zone ? env.model.goalX : env.model.spawnX;
    const step = env.model.rowSpacing;
    for (const z of [0, -step, step, -2 * step, 2 * step]) {
      const position = [x, zone ? entity.position[1] : round(y), round(z)];
      if (!views.some((view) => cameraContains(T, view.camera, position)))
        continue;
      const candidate = bounds
        .clone()
        .translate(
          new T.Vector3(...position).sub(new T.Vector3(...entity.position)),
        );
      const padded = candidate.clone().expandByScalar(0.02);
      if (
        entries.some(
          ({ entity: other }) =>
            other !== entity && padded.intersectsBox(occupied.get(other.id)),
        )
      )
        continue;
      if (position.every((v, i) => v === entity.position[i])) continue;
      occupied.set(entity.id, candidate);
      operations.push({ op: "update", id: entity.id, changes: { position } });
      break;
    }
  }
  return operations.length
    ? [
        {
          description:
            "Move flagged parts or targets to free tabletop slots. Review these new positions and rerun preflight.",
          operations,
        },
      ]
    : [];
}

export function preflight(T, env, project) {
  const diagnostics = [],
    moves = new Set();
  const report = (severity, code, message, remedy, context = {}) =>
    diagnostics.push({
      severity,
      code,
      message,
      remedy,
      path: "",
      tick: 0,
      ...context,
    });
  if (project.backend && project.backend !== "cannon") {
    report(
      "error",
      "unsupported_backend",
      "Authored projects require Cannon.",
      "Choose Cannon or a dedicated MuJoCo bench.",
      { path: "/backend" },
    );
    return { diagnostics, repairs: [] };
  }
  const views = project.cameras
    ? project.cameras.cameras
        .filter((spec) => spec.enabled)
        .map((spec) => ({
          id: spec.id,
          camera: positionCamera(T, env, spec),
        }))
    : [{ id: "overhead", camera: overhead(T, env.model) }];
  const bodies = new Map(
    [...env.objects, ...env.composerFixtures.map((f) => f.body)].map((body) => [
      body.composerId,
      body,
    ]),
  );
  const entries = project.entities.map((entity, i) => {
    const body = bodies.get(entity.id);
    return {
      entity,
      body,
      bounds: box(T, body, entity),
      ref: { entityId: entity.id, path: "/entities/" + i + "/position" },
    };
  });
  const byId = new Map(entries.map((e) => [e.entity.id, e]));
  const narrow = new env.world.narrowphase.constructor(env.world);
  const solids = entries.filter((e) => e.body);
  const proxies = env.proxies.map(({ kind, body }) => ({
    kind,
    body,
    bounds: box(T, body),
  }));
  for (const entry of entries) {
    const { entity, body, bounds, ref } = entry;
    if (
      !views.some((view) => cameraContains(T, view.camera, entity.position))
    ) {
      report(
        "warning",
        "camera_coverage",
        entity.name + " starts outside all enabled camera views.",
        "Reframe the camera or move the entity closer to the centre.",
        {
          ...ref,
          camera: views[0].id,
          cameras: views.map((view) => view.id),
          position: entity.position.slice(),
        },
      );
    }
    if (!body) continue;
    if (entity.role !== "fixture") {
      // Kinematic arm proxies are deliberately coarser than the rendered links.
      const hit = proxies.find(
        (proxy) =>
          bounds.intersectsBox(proxy.bounds) &&
          penetration(narrow, body, proxy.body) > 0.001,
      );
      if (hit)
        report(
          "warning",
          "robot_clearance",
          entity.name +
            " intersects the " +
            hit.kind +
            " collision proxy at spawn.",
          "Leave room for the robot at its starting pose.",
          { ...ref, proxy: hit.kind },
        );
    }
    const spec = env.composerSpec(entity);
    if (
      spec.kind === "box" &&
      spec.dims.some((n, i) => Math.abs(entity.dimensions[i] - n) > 1e-6)
    )
      report(
        "warning",
        "builtin_dimensions",
        entity.name + " uses the built-in collider dimensions.",
        "Set scale, or use a box for custom dimensions.",
        {
          ...ref,
          path: ref.path.replace(/position$/, "dimensions"),
          dimensions: spec.dims.slice(),
        },
      );
    if (bounds.min.y < -0.001) {
      report(
        "error",
        "below_table",
        entity.name + " extends " + mm(-bounds.min.y) + " below the tabletop.",
        "Raise the collider to clear the table.",
        { ...ref, depthM: round(-bounds.min.y) },
      );
      if (entity.role !== "fixture") moves.add(entry);
    }
    if (
      entity.role !== "fixture" &&
      bounds.min.y > 0.005 &&
      !solids.some((other) => {
        if (other.entity.role !== "fixture") return false;
        const solid = env.composerSpec(other.entity);
        if (!solid.grid?.floor) return false;
        const local = new T.Vector3(
          entity.position[0],
          bounds.min.y,
          entity.position[2],
        )
          .sub(other.body.position)
          .applyQuaternion(
            new T.Quaternion().copy(other.body.quaternion).invert(),
          )
          .divideScalar(other.entity.scale);
        return solid.grid.slots.some(
          ([x, y, z]) =>
            Math.abs(local.x - x) < solid.grid.width / 2 &&
            Math.abs(local.z - z) < solid.grid.depth / 2 &&
            Math.abs(local.y - y) * other.entity.scale < 0.001,
        );
      }) &&
      !solids.some(
        (other) =>
          other !== entry &&
          Math.abs(bounds.min.y - other.bounds.max.y) < 0.005 &&
          other.bounds.distanceToPoint(
            new T.Vector3(entity.position[0], bounds.min.y, entity.position[2]),
          ) < 0.005,
      )
    ) {
      report(
        "warning",
        "unsupported_spawn",
        entity.name + " appears to start above its support.",
        "Check the starting height and allow the part to settle.",
        { ...ref, gapM: round(bounds.min.y) },
      );
    }
  }
  for (const [i, a] of solids.entries()) {
    for (const b of solids.slice(0, i)) {
      if (!a.bounds.intersectsBox(b.bounds)) continue;
      const depth = penetration(narrow, a.body, b.body);
      if (depth <= 0.001) continue;
      const [moving, other] = a.entity.role === "fixture" ? [b, a] : [a, b];
      report(
        "error",
        "spawn_overlap",
        moving.entity.name +
          " overlaps " +
          other.entity.name +
          " by " +
          mm(depth) +
          " at spawn.",
        "Separate these colliders and check their initial heights.",
        { ...moving.ref, otherId: other.entity.id, depthM: round(depth) },
      );
      if (moving.entity.role !== "fixture") moves.add(moving);
    }
  }

  const reach = reachBound(T, env);
  const fixtures = solids
    .filter((e) => e.entity.role === "fixture")
    .map((entry) => ({ ...entry, gap: fixtureDistance(T, env, entry) }));
  const limits = [...env.arm.map((j) => j.limit), env.model.jawLimit];
  for (const [j, { lower, upper }] of limits.entries()) {
    const value = env.q[j];
    if (!Number.isFinite(value) || value < lower - 1e-6 || value > upper + 1e-6)
      report(
        "error",
        "joint_limit",
        "Initial joint " + env.names[j] + " is outside its limits.",
        "Check the robot model and initial pose.",
        { path: "/robotId", joint: env.names[j], value, lower, upper },
      );
  }

  const seen = new Set();
  let previousPoint;
  const stages = project.task.stages;
  for (const [i, stage] of stages.entries()) {
    const destination = [
      "move",
      "place",
      "push",
      "alignPeg",
      "insertPeg",
    ].includes(stage.kind);
    const id = destination ? stage.destination || stage.target : stage.object;
    const entry = byId.get(id);
    const ref = {
      stageId: stage.id,
      path: "/task/stages/" + i,
      ...(entry ? { entityId: id } : {}),
    };
    // Scene-only previews can contain incomplete drafts. Never ask the
    // planner to dereference a missing skill input.
    const block = project.task.blocks?.find((b) => b.id === stage.blockId);
    if (
      block &&
      block.kind !== "press" &&
      (!byId.has(stage.object) ||
        !byId.has(stage.target) ||
        (block.kind === "extract" &&
          destination &&
          !byId.has(stage.destination)))
    ) {
      previousPoint = undefined;
      if (seen.has("missing:" + block.id)) continue;
      seen.add("missing:" + block.id);
      report(
        "error",
        "missing_skill_input",
        stage.name + " references an unavailable skill input.",
        "Recreate the skill with existing object and destination IDs.",
        ref,
      );
      continue;
    }
    const motion = env.taskRunner.plan(stage);
    const start = previousPoint;
    previousPoint = motion.at(-1)?.p;
    const jaw = env.model.jawLimit;
    for (const point of motion) {
      if (
        !Number.isFinite(point.width) ||
        point.width < jaw.lower ||
        point.width > jaw.upper
      ) {
        const key = "jaw:" + stage.object;
        if (!seen.has(key)) {
          report(
            "error",
            "gripper_limit",
            "Requested jaw opening exceeds the robot's range.",
            "Reduce the part width or change the gripper.",
            {
              ...ref,
              joint: env.names[env.n],
              value: point.width,
              lower: jaw.lower,
              upper: jaw.upper,
            },
          );
          seen.add(key);
        }
      }
    }
    if (
      ![
        "grasp",
        "graspPeg",
        "takeDriver",
        "alignBit",
        "parkDriver",
        "approachPush",
        "push",
        "lift",
        "move",
        "place",
        "alignPeg",
        "insertPeg",
        "pressButton",
        "extractPeg",
      ].includes(stage.kind)
    )
      continue;
    let from = start;
    for (const { p } of motion) {
      const position = new T.Vector3(...p);
      // Sample the expected transfer line, including between stage endpoints.
      // Motion may adapt at runtime. This is a warning, not a swept contact test.
      const origin = from ? new T.Vector3(...from) : position;
      from = p;
      const distance = reach?.origin.distanceTo(position);
      const details = { ...ref, position: p.slice() };
      const warnOnce = (severity, code, message, remedy, evidence) => {
        const key = code + ":" + (entry ? id : stage.id);
        if (seen.has(key)) return;
        seen.add(key);
        report(severity, code, message, remedy, { ...details, ...evidence });
      };
      if (reach && distance > reach.radius + 0.001) {
        warnOnce(
          "error",
          "unreachable_target",
          stage.name +
            " has a waypoint " +
            mm(distance - reach.radius) +
            " beyond the maximum arm length.",
          "Move the waypoint closer to the robot or choose a longer arm.",
          { distanceM: round(distance), maxReachM: round(reach.radius) },
        );
        if (entry?.entity.role === "zone" || entry?.entity.role === "part")
          moves.add(entry);
        continue;
      }
      const { q, residual } = env.ik(position);
      if (residual > 0.01)
        warnOnce(
          "warning",
          "ik_residual",
          stage.name +
            " has an estimated IK position error of " +
            mm(residual) +
            ".",
          "Move the target closer to the centre or lower the approach height.",
          { residualM: round(residual) },
        );
      const atLimit = env.arm.findIndex(
        ({ limit }, j) =>
          Math.min(q[j] - limit.lower, limit.upper - q[j]) <= 0.0201,
      );
      if (atLimit >= 0)
        warnOnce(
          "warning",
          "joint_limit",
          stage.name + " approaches a joint limit.",
          "Review the waypoint and joint motion in preview.",
          {
            joint: env.names[atLimit],
            value: round(q[atLimit]),
            ...limits[atLimit],
          },
        );
      const samples = Math.max(
        1,
        Math.ceil(position.distanceTo(origin) / 0.01),
      );
      for (const obstacle of fixtures) {
        if (obstacle.entity.id === stage.target) continue;
        const point = new T.Vector3();
        for (let k = 1; k <= samples; k++) {
          point.lerpVectors(origin, position, k / samples);
          const gap = obstacle.gap(point);
          if (gap >= 0.025) continue;
          warnOnce(
            "warning",
            "fixture_clearance",
            stage.name + " passes near " + obstacle.entity.name + ".",
            "Review gripper clearance along this segment.",
            {
              otherId: obstacle.entity.id,
              position: point.toArray(),
              gapM: round(gap),
            },
          );
          break;
        }
      }
    }
  }
  return {
    diagnostics,
    repairs: repairPositions(T, env, entries, moves, views),
  };
}
