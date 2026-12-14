import { Bo, z3 } from "./project.js";
import { H3 } from "./skills.js";

// A frozen goal has no waypoints, stage timers, retries or policy callbacks.
export function placementObjective(project) {
  const blocks = project.task.blocks ?? [];
  const stages = project.task.stages;
  const allowed = new Set([
    "grasp",
    "lift",
    "move",
    "place",
    "release",
    "retreat",
  ]);
  if (
    !blocks.length ||
    blocks.some((b) => b.kind !== "pickPlace") ||
    stages.some(
      (s) =>
        !allowed.has(s.kind) ||
        !blocks.some(
          (b) =>
            b.id === s.blockId &&
            b.object === s.object &&
            b.target === s.target,
        ),
    )
  )
    throw Error(
      "Policy placement-v1 requires pickPlace blocks with matching stages.",
    );
  const seen = new Set();
  const goals = blocks.map((block) => {
    const { object, target } = block;
    const releases = stages.filter(
      (s) => s.blockId === block.id && s.kind === "release",
    );
    if (
      seen.has(object) ||
      releases.length !== 1 ||
      !project.entities.some(
        (e) =>
          e.id === object && e.role === "part" && e.type !== "insertion_peg",
      ) ||
      !project.entities.some((e) => e.id === target && e.role === "zone")
    )
      throw Error(
        "Each placement requires a unique part, a zone and one release.",
      );
    seen.add(object);
    const { tolerance, angle } = releases[0];
    return Object.freeze({
      object,
      target,
      tolerance,
      angle,
      blockId: block.id,
    });
  });
  return Object.freeze({
    kind: "placement-v1",
    goals: Object.freeze(goals),
    protectDistractors: !!project.task.protectDistractors,
    holdTicks: 15,
  });
}

export function sceneFailure(env, project) {
  if (project.task.protectDistractors) {
    for (const item of project.entities.filter(
      (e) => e.role === "distractor",
    )) {
      const body = env.objects.find((o) => o.composerId === item.id);
      if (
        body &&
        body.position.distanceTo(new env.T.Vector3(...item.position)) > 0.015
      )
        return item.name + " moved more than 15 mm.";
    }
  }
  if (env.objects.some((o) => o.position.y < -0.3))
    return "An object fell off the table.";
  return null;
}

export class PlacementEvaluator {
  constructor(env, project) {
    this.env = env;
    this.project = project;
    this.objective = placementObjective(project);
    this.stable = 0;
    this.checks = [];
    this.failure = null;
  }
  update() {
    this.failure ||= sceneFailure(this.env, this.project);
    this.checks = this.objective.goals.map((goal) => ({
      object: goal.object,
      target: goal.target,
      checks: placementChecks(this.env, this.project, goal),
    }));
    const passed =
      !this.failure && this.checks.every((g) => g.checks.every((c) => c.pass));
    this.stable = passed ? this.stable + 1 : 0;
    return this.stable >= this.objective.holdTicks;
  }
}

export function placementChecks(env, project, stage, settled = true, history) {
  let body = env.objects.find((body) => body.composerId === stage.object),
    point = Bo(project, stage, env),
    block = project.task.blocks?.find((item) => item.id === stage.blockId),
    target = project.entities.find(
      (item) =>
        item.id ===
        (block?.kind === "extract" ? stage.destination : stage.target),
    );
  if (!body || !point || !target)
    return [
      {
        label: "Object and target exist",
        pass: false,
        value: "Missing reference",
      },
    ];
  let distance = Math.hypot(
      body.position.x - point[0],
      body.position.y - point[1],
      body.position.z - point[2],
    ),
    rotation = new env.T.Quaternion().setFromEuler(
      new env.T.Euler(
        ...target.rotation.map((item) => (item * Math.PI) / 180),
        "XYZ",
      ),
    ),
    angle =
      (2 *
        Math.acos(
          Math.min(
            1,
            Math.abs(
              body.quaternion.x * rotation.x +
                body.quaternion.y * rotation.y +
                body.quaternion.z * rotation.z +
                body.quaternion.w * rotation.w,
            ),
          ),
        ) *
        180) /
      Math.PI,
    checks = [
      {
        label: "Position error",
        pass: distance <= stage.tolerance,
        value: `${(distance * 1e3).toFixed(1)} / ${(stage.tolerance * 1e3).toFixed(0)} mm`,
      },
      {
        label: "Orientation error",
        pass: angle <= stage.angle,
        value:
          stage.angle === 180
            ? "Any orientation"
            : `${angle.toFixed(1)} / ${stage.angle}\xB0`,
      },
    ],
    part = project.entities.find((item) => item.id === stage.object),
    inverse = rotation.clone().invert(),
    orientation = new env.T.Quaternion(
      body.quaternion.x,
      body.quaternion.y,
      body.quaternion.z,
      body.quaternion.w,
    ),
    support = env.objects.find((item) => item.composerId === target.id),
    origin = support?.position || {
      x: target.position[0],
      y: target.position[1],
      z: target.position[2],
    },
    overhang = 0;
  for (let sx of [-1, 1])
    for (let sy of [-1, 1])
      for (let sz of [-1, 1]) {
        let corner = new env.T.Vector3(
          sx * part.dimensions[0],
          sy * part.dimensions[1],
          sz * part.dimensions[2],
        )
          .multiplyScalar(part.scale / 2)
          .applyQuaternion(orientation)
          .add(
            new env.T.Vector3(
              body.position.x - origin.x,
              body.position.y - origin.y,
              body.position.z - origin.z,
            ),
          )
          .applyQuaternion(inverse);
        overhang = Math.max(
          overhang,
          Math.abs(corner.x) - (target.dimensions[0] * target.scale) / 2,
          Math.abs(corner.z) - (target.dimensions[2] * target.scale) / 2,
        );
      }
  if (block?.kind === "stack") {
    const center = new env.T.Vector3(
      body.position.x - origin.x,
      body.position.y - origin.y,
      body.position.z - origin.z,
    ).applyQuaternion(inverse);
    checks.push({
      label: "Object centered over support",
      pass:
        Math.abs(center.x) < target.dimensions[0] * target.scale * 0.35 &&
        Math.abs(center.z) < target.dimensions[2] * target.scale * 0.35,
      value: "Center within support footprint",
    });
  } else
    checks.push({
      label: "Object inside target footprint",
      pass: overhang <= 0.002,
      value:
        overhang <= 0.002
          ? "Inside"
          : `${(overhang * 1e3).toFixed(1)} mm outside`,
    });
  if (!settled) return checks;
  if (block?.kind === "stack") {
    checks.push({
      label: "Supported by selected object",
      pass: env.world.contacts.some(
        (contact) =>
          (contact.bi === body && contact.bj === support) ||
          (contact.bi === support && contact.bj === body),
      ),
      value: "Measured body contact",
    });
  }
  if (part.type === "insertion_peg") {
    checks.push(...H3(history, body));
  } else {
    checks.push(
      {
        label: "Linear speed",
        pass: body.velocity.length() < 0.035,
        value: `${(body.velocity.length() * 1e3).toFixed(1)} / 35 mm/s`,
      },
      {
        label: "Angular speed",
        pass: body.angularVelocity.length() < 0.3,
        value: `${body.angularVelocity.length().toFixed(2)} / 0.30 rad/s`,
      },
    );
  }
  checks.push({
    label: "Gripper released",
    pass: env.isOpen && !z3(env, body),
    value: env.isOpen ? "Open" : "Closed",
  });
  return checks;
}
