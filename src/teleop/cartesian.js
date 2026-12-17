// Pilot programs are data only. Resolve every line before accepting the first.
const number = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
export function parseProgram(text, initial, budget = 120) {
  let point = initial.slice();
  const program = [];
  for (const line of text.split(/[;\n]/)) {
    const raw = line.trim().toUpperCase();
    if (!raw) continue;
    const step = program.length + 1;
    const reject = (reason) => {
      throw new Error("Step " + step + " · " + reason);
    };
    if (step > Math.min(budget, 120)) reject("Command limit exceeded.");
    if (["OPEN", "CLOSE", "O", "C"].includes(raw)) {
      program.push({ jaw: raw.startsWith("O") ? "open" : "close" });
      continue;
    }
    const axis = raw.match(/^([XYZ])\s*(\S+)$/);
    const parts = raw.split(/\s*,\s*|\s+/);
    const op = axis ? "AXIS" : number.test(parts[0]) ? "MOVE" : parts.shift();
    const fields = axis ? [axis[2]] : parts;
    const size = axis ? 1 : { MOVE: 3, POSE: 6, RETRACT: 1 }[op];
    if (
      fields.length !== size ||
      !fields.every((v) => number.test(v) && Number.isFinite(Number(v)))
    )
      reject("Use MOVE x y z, POSE x y z rx ry rz, OPEN, CLOSE or RETRACT mm.");
    const values = fields.map(Number);
    const target = point.slice();
    if (axis) target["XYZ".indexOf(axis[1])] = values[0];
    else if (op === "RETRACT") {
      if (values[0] <= 0) reject("Retract needs a positive distance.");
      target[1] += values[0];
    } else target.splice(0, 3, ...values.slice(0, 3));
    if (Math.hypot(...target.map((v, i) => v - point[i])) > 400)
      reject("Move exceeds 400 mm.");
    const angles = op === "POSE" ? values.slice(3) : undefined;
    if (angles?.some((v) => Math.abs(v) > 360))
      reject("Use angles from −360 to 360 degrees.");
    program.push({ target, angles });
    point = target;
  }
  if (!program.length) throw new Error("Enter a command first.");
  return program;
}

export function orientation(robot) {
  return robot.links[robot.model.tcp].getWorldQuaternion(
    new robot.T.Quaternion(),
  );
}

function targetRotation(robot, angles) {
  return new robot.T.Quaternion().setFromEuler(
    new robot.T.Euler(...angles.map((v) => (v * Math.PI) / 180), "XYZ"),
  );
}
export function poseRotation(robot, angles) {
  const from = orientation(robot);
  const to = targetRotation(robot, angles);
  return { from, to, ticks: Math.ceil(from.angleTo(to) / 0.025) };
}

// Sample the planned path with the same constrained IK solver as Teach.
// This checks kinematics only. Contacts are observed during execution.
export function checkProgram(robot, program) {
  let point = robot.tcp().clone(),
    rotation = orientation(robot),
    seed = robot.q;
  const { sizeScale, baseX } = robot.model;
  try {
    for (const [index, { target, angles }] of program.entries()) {
      if (!target) continue;
      const end = new robot.T.Vector3(...target).multiplyScalar(0.001);
      if (
        end.y < 0.006 * sizeScale ||
        end.y > 1.8 * sizeScale ||
        Math.hypot(end.x - baseX, end.z) >= 1.8 * sizeScale
      )
        throw Error(
          "Step " + (index + 1) + " · Outside workspace. Check XYZ in mm.",
        );
      const finalRotation = angles ? targetRotation(robot, angles) : rotation;
      const count = Math.max(
        1,
        Math.ceil(point.distanceTo(end) / 0.05),
        Math.ceil(rotation.angleTo(finalRotation) / 0.15),
      );
      for (let j = 1; j <= count; j++) {
        const position = point.clone().lerp(end, j / count);
        const attitude = rotation.clone().slerp(finalRotation, j / count);
        seed = robot.ik(position, seed, 32, attitude).q;
        const actual = robot.fk(seed);
        const distance = actual.distanceTo(position);
        const angle = orientation(robot).angleTo(attitude);
        if (!(distance <= 0.003 && angle <= 0.05))
          throw Error(
            "Step " +
              (index + 1) +
              " · IK could not reach this pose. Adjust XYZ or rotation.",
          );
      }
      point = end;
      rotation = finalRotation;
    }
  } finally {
    robot.fk();
  }
}
