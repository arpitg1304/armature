import { RobotKinematics } from "../simulation/environment.js";

export const pandaPair = [
  { id: "left", base: [-0.58, 0, 0], yaw: 0 },
  { id: "right", base: [0.58, 0, 0], yaw: Math.PI },
];

// Kinematic only. All requests use the same world frame, in metres.
// Validate an entire batch before moving any arm.
export function createWorkcell(T, mounts = pandaPair) {
  const arms = new Map();
  const up = new T.Vector3(0, 1, 0);
  const finite3 = (v) =>
    Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  for (const { id, base, yaw } of mounts) {
    if (
      typeof id !== "string" ||
      !id ||
      arms.has(id) ||
      !finite3(base) ||
      !Number.isFinite(yaw)
    )
      throw Error("Invalid arm mount");
    const robot = new RobotKinematics(T, "panda");
    robot.root.position.fromArray(base);
    robot.root.rotateOnWorldAxis(up, yaw);
    robot.root.name = id;
    const orientation = new T.Quaternion()
      .setFromAxisAngle(up, yaw)
      .multiply(
        new T.Quaternion().setFromAxisAngle(
          new T.Vector3(1, 0, 0),
          Math.PI / 2,
        ),
      );
    const home = new T.Vector3(...robot.model.homePoint);
    home.x -= robot.model.baseX;
    home.applyAxisAngle(up, yaw).add(robot.root.position);
    const solution = robot.ik(home, robot.q, 100, orientation);
    if (solution.residual > 0.001) throw Error("Unreachable home for " + id);
    robot.q = solution.q.slice();
    robot.fk();
    arms.set(id, {
      robot,
      orientation,
      home: home.toArray(),
      rest: solution.q.slice(),
    });
  }
  if (!arms.size) throw Error("Missing mounts");
  let segment = null;
  function read(id) {
    const { robot } = arms.get(id);
    return {
      id,
      position: robot.tcp().toArray(),
      width: robot.q[robot.n],
      joints: robot.q.slice(0, robot.n),
    };
  }
  function move(commands) {
    if (segment) throw Error("Stop the current motion first.");
    const goals = new Map();
    let duration = 0.32;
    for (const { id, position, width, home = false } of commands) {
      if (!arms.has(id) || goals.has(id))
        throw Error("Unknown or repeated arm.");
      const { robot, orientation, rest } = arms.get(id);
      const from = robot.q.slice();
      let to = home ? rest.slice() : from.slice();
      if (position !== undefined) {
        if (!finite3(position) || position[1] < 0.035)
          throw Error("Keep tool height at least 35 mm.");
        const target = new T.Vector3(...position);
        const solution = robot.ik(target, from, 100, orientation);
        const actual = robot.fk(solution.q);
        const rotation = robot.links[robot.model.tcp].getWorldQuaternion(
          new T.Quaternion(),
        );
        robot.fk();
        if (!(
          actual.distanceTo(target) < 0.001 &&
          rotation.angleTo(orientation) < 0.01
        ))
          throw Error(id + " target outside IK reach.");
        to = solution.q;
      }
      if (width !== undefined) {
        if (!Number.isFinite(width) || width < 0 || width > robot.model.open)
          throw Error("Use a jaw width from 0 to 80 mm.");
        to[robot.n] = width;
      }
      for (let i = 0; i < to.length; i++)
        duration = Math.max(
          duration,
          Math.abs(to[i] - from[i]) / (i === robot.n ? 0.1 : 1.15),
        );
      goals.set(id, { from, to });
    }
    if (!goals.size) throw Error("Empty motion.");
    const pose = ({ from, to }, t) => from.map((x, i) => x + (to[i] - x) * t);
    // Sample the full joint-space move, including stationary neighbours.
    // This TCP guard does not check robot links or object contacts.
    try {
      for (let i = 0; i <= 32; i++) {
        const points = [];
        for (const [id, { robot }] of arms) {
          const goal = goals.get(id);
          const point = goal ? robot.fk(pose(goal, i / 32)) : robot.tcp();
          if (point.y < 0.034) throw Error("Path too close to the bench.");
          if (points.some((p) => p.distanceTo(point) < 0.15))
            throw Error("Keep tool centers at least 150 mm apart.");
          points.push(point);
        }
      }
    } finally {
      for (const { robot } of arms.values()) robot.fk();
    }
    segment = { goals, pose, duration, elapsed: 0 };
  }
  function advance(seconds) {
    if (!segment) return;
    if (!Number.isFinite(seconds) || seconds < 0)
      throw Error("Invalid time step");
    const t = Math.min(1, (segment.elapsed += seconds) / segment.duration);
    for (const [id, goal] of segment.goals) {
      const { robot } = arms.get(id);
      robot.q =
        t === 1 ? goal.to.slice() : segment.pose(goal, t * t * (3 - 2 * t));
      robot.fk();
    }
    if (t === 1) segment = null;
  }
  return {
    arms,
    read,
    move,
    advance,
    stop() {
      segment = null;
    },
    get moving() {
      return !!segment;
    },
  };
}

export function pairSequence() {
  const both = (x, y, z, width) => [
    { id: "left", position: [-x, y, z], width },
    { id: "right", position: [x, y, -z], width },
  ];
  return [
    ["Approach", both(0.22, 0.18, 0.16, 0.08)],
    ["Descend", both(0.22, 0.07, 0.16, 0.08)],
    ["Close grippers", both(0.22, 0.07, 0.16, 0.024)],
    ["Lift", both(0.22, 0.29, 0.16, 0.024)],
    ["Rendezvous", both(0.105, 0.26, 0, 0.024)],
    ["Separate", both(0.18, 0.25, -0.16, 0.024)],
    ["Release", both(0.18, 0.14, -0.16, 0.08)],
    [
      "Return home",
      [
        { id: "left", home: true },
        { id: "right", home: true },
      ],
    ],
  ];
}
