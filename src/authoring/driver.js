import { LIBRARY } from "./library.js";
import { slotFrames } from "./machining.js";
import { evaluateFastening, fasteners } from "./fastening.js";

// Interchangeable captive driver cartridges. Tool frame is centred in the jaws,
// local -Y points along TCP +Z. All frame and envelope lengths are metres.
export const tools = {
  bolt: {
    bit: "M10 external hex",
    length: 0.093,
    width: 0.036,
    radius: 0.021,
    head: 0.008,
  },
  screw: {
    bit: "M6 internal hex",
    length: 0.086,
    width: 0.032,
    radius: 0.019,
    head: 0.006,
  },
};
export const order = [0, 3, 1, 2];
export const driveStages = [
  "takeDriver",
  ...order.flatMap(() => ["alignBit", "spinBit"]),
  "parkDriver",
  "retreat",
];
export const driveLabels = {
  takeDriver: "Collect powered driver",
  alignBit: "Align driver",
  spinBit: "Tighten to seat",
  parkDriver: "Return driver",
};
const hardware = (e) => LIBRARY[e?.type]?.hardware;
export function driverChoices(project) {
  const select = (kind) =>
    project.entities.filter((e) => hardware(e)?.kind === kind);
  return { objects: select("driver"), targets: select("plate"), zones: [] };
}
export function validateDriver(project, object, target) {
  const { objects, targets } = driverChoices(project),
    dock = objects.find((e) => e.id === object),
    plate = targets.find((e) => e.id === target);
  if (project.robotId !== "panda" || project.physicsMode !== "kinematic")
    return "Fastening requires the kinematic Panda.";
  if (!dock || !plate)
    return "Add a powered driver dock and captive plate from Workholding.";
  if (hardware(dock).type !== hardware(plate).type)
    return "Driver bit does not match the captive fasteners.";
  if (
    [dock, plate].some(
      (e) =>
        e.scale !== 1 || e.rotation[0] || e.rotation[2] || e.role !== "fixture",
    )
  )
    return "Keep the driver and plate upright at unit scale.";
  if (
    project.task.blocks?.filter(
      (b) => b.kind === "fasten" && b.target === target,
    ).length > 1
  )
    return "Use each captive plate only once.";
  return "";
}
function context(runner, stage) {
  const { project } = runner,
    block = project.task.blocks.find((b) => b.id === stage.blockId);
  const dock = project.entities.find((e) => e.id === block.object),
    plate = project.entities.find((e) => e.id === block.target);
  const type = hardware(dock).type,
    tool = tools[type];
  const state = runner.drives?.get(block.id);
  const offset = project.task.stages
    .filter((s) => s.blockId === block.id)
    .findIndex((s) => s.id === stage.id);
  const index = order[Math.floor((offset - 1) / 2)];
  const point = slotFrames({ entity: dock, spec: LIBRARY[dock.type] })[0];
  point[1] += tool.length;
  const seat = slotFrames({ entity: plate, spec: LIBRARY[plate.type] })[index];
  if (seat)
    seat[1] +=
      plate.dimensions[1] +
      tool.head +
      tool.length +
      (state?.holes[index].gap ?? fasteners[type].travel) / 1000;
  return { state, tool, point, seat, index, type };
}
export function beginDrive(runner, stage) {
  runner.drives ??= new Map();
  if (!runner.drives.has(stage.blockId)) {
    const { type } = context(runner, stage);
    const env = runner.env,
      T = env.T;
    const localTip = new T.Vector3(0, 0, tools[type].length);
    const flangeTip = env.hand
      .worldToLocal(env.links[env.model.tcp].localToWorld(localTip))
      .toArray();
    runner.drives.set(stage.blockId, {
      type,
      flange: env.model.hand,
      flangeTip,
      dock: stage.object,
      plate: stage.target,
      latched: false,
      parked: false,
      spindle: 0,
      holes: order.map(() => evaluateFastening(type, [])),
    });
  }
}
export function driverPlan(runner, stage) {
  if (validateDriver(runner.project, stage.object, stage.target)) return [];
  const { point, seat, tool } = context(runner, stage),
    env = runner.env,
    open = env.model.open;
  let from = env.tcp().toArray();
  const motion = [];
  function move(p, width, seconds) {
    motion.push({ from, p, width, seconds });
    from = p;
  }
  function approach(p, width) {
    const high = Math.max(0.245, p[1] + 0.08, point[1] + 0.08);
    move([from[0], high, from[2]], width, 0.8);
    move([p[0], high, p[2]], width, 1.25);
    move(p, width, 1.35);
  }
  switch (stage.kind) {
    case "takeDriver":
      approach(point, open);
      move(point, tool.width, 1.2);
      break;
    case "alignBit":
      approach(seat, tool.width);
      break;
    case "spinBit":
      move(seat, tool.width, 0.1);
      break;
    case "parkDriver":
      approach(point, tool.width);
      move(point, open, 1.2);
      break;
    case "retreat":
      move([point[0], 0.245, point[2]], open, 0.9);
      move(env.model.homePoint.slice(), open, 1.4);
      break;
  }
  return motion;
}
export function feedTarget(runner, stage) {
  return context(runner, stage).seat;
}

// Sample actual TCP after the physics step. Integrate only engaged spindle
// displacement, never elapsed stage time or the wrist's modulo orientation.
export function advanceSpindle(
  type,
  hole,
  degrees,
  { latched, closed, lateral, axial, cosine },
) {
  if (
    !latched ||
    !closed ||
    lateral > 0.0015 ||
    Math.abs(axial) > 0.0015 ||
    cosine < Math.cos(Math.PI / 90) ||
    ![lateral, axial, cosine].every(Number.isFinite)
  )
    return hole;
  return evaluateFastening(type, [hole.angle, degrees]);
}
export function updateDrive(runner, stage, dt) {
  if (stage.kind === "retreat") return;
  const { state, tool, point, seat, index, type } = context(runner, stage),
    env = runner.env,
    T = env.T;
  const tcp = env.tcp(),
    q = env.links[env.model.tcp].getWorldQuaternion(new T.Quaternion());
  const axis = new T.Vector3(0, 0, 1).applyQuaternion(q),
    tip = tcp.clone().addScaledVector(axis, tool.length);
  const target = seat ?? point;
  const lateral = Math.hypot(tip.x - target[0], tip.z - target[2]),
    axial = tip.y + tool.length - target[1];
  const closed = Math.abs(env.q[env.n] - tool.width) < 0.0015;
  const aligned =
    lateral <= 0.0015 &&
    Math.abs(axial) <= 0.0015 &&
    -axis.y >= Math.cos(Math.PI / 90);
  state.errorMM = [lateral * 1000, axial * 1000];
  state.aligned = aligned;
  if (stage.kind === "takeDriver" && closed && aligned) {
    state.latched = true;
    state.parked = false;
  }
  if (stage.kind === "parkDriver" && aligned && state.latched && env.isOpen) {
    state.latched = false;
    state.parked = true;
  }
  if (state.latched && !closed && stage.kind !== "parkDriver")
    return runner.fail("Driver lost · jaw width outside latch tolerance.");
  if (state.latched) {
    const blocked = obstruction(env, state, tool, tcp, tip);
    if (blocked)
      return runner.fail("Driver envelope intersects " + blocked + ".");
  }
  if (stage.kind === "spinBit") {
    const hole = state.holes[index];
    if (hole.seated) return;
    // A velocity-controlled ideal motor. Measure the change in unwrapped
    // output angle independently from the driven thread (which can slip).
    const previous = state.spindle;
    state.spindle += 540 * dt;
    const delta = state.spindle - previous;
    state.holes[index] = advanceSpindle(type, hole, delta, {
      latched: state.latched,
      closed,
      lateral,
      axial,
      cosine: -axis.y,
    });
    if (state.holes[index].seated) {
      runner.events.push({
        type: "fastener-seated",
        step: env.steps,
        stage: stage.id,
        plate: state.plate,
        slot: index + 1,
        turns: state.holes[index].turns,
        depthMM: state.holes[index].depth,
      });
    }
  }
}
const check = (label, pass, value) => ({ label, pass, value });
export function driveChecks(runner, stage) {
  const { state, seat, index } = context(runner, stage);
  if (seat) {
    const hole = state.holes[index];
    const checks = [
      check(
        "Bit engaged · lateral / axial",
        state.latched && state.aligned,
        state.errorMM.map((v) => v.toFixed(2)).join(" / ") + " mm",
      ),
    ];
    if (stage.kind === "spinBit")
      checks.push(
        check(
          "Seat " + (index + 1) + " · " + hole.turns.toFixed(2) + " turns",
          hole.seated,
          hole.gap.toFixed(2) + " mm remaining",
        ),
      );
    return checks;
  }
  if (stage.kind === "takeDriver")
    return [
      check(
        "Driver latched at dock",
        state.latched,
        state.errorMM.map((v) => v.toFixed(2)).join(" / ") + " mm",
      ),
    ];
  if (stage.kind === "parkDriver")
    return [
      check(
        "Driver released into dock",
        state.parked && !state.latched && state.aligned,
        "Dock",
      ),
    ];
  return null;
}
export function finalDriveChecks(runner) {
  return [...(runner.drives?.values() ?? [])].flatMap((s) => [
    check("Driver parked", s.parked && !s.latched, s.dock),
    ...s.holes.map((hole, i) =>
      check(
        s.plate + " · seat " + (i + 1),
        hole.seated && hole.gap === 0,
        hole.turns + " turns",
      ),
    ),
  ]);
}

// Sample the carried cartridge against the current world AABBs. The dock
// and plate have dedicated engagement checks. This is a conservative guard,
// not a contact solver or a guarantee of clearance between ticks.
function obstruction(env, state, tool, tcp, tip) {
  const bodyEnd = tcp.clone().lerp(tip, 0.05 / tool.length);
  const overlaps = (body, a, b, r) => {
    body.updateAABB();
    const { lowerBound: lo, upperBound: hi } = body.aabb;
    return ["x", "y", "z"].every(
      (k) =>
        Math.min(a[k], b[k]) - r < hi[k] && Math.max(a[k], b[k]) + r > lo[k],
    );
  };
  for (const body of [
    ...env.objects,
    ...env.composerFixtures.map((f) => f.body),
  ]) {
    if (body.composerId === state.dock || body.composerId === state.plate)
      continue;
    if (
      overlaps(body, tcp, bodyEnd, tool.radius) ||
      overlaps(body, bodyEnd, tip, 0.012)
    )
      return body.composerId;
  }
  return null;
}
