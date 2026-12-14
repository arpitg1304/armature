const coupled = process.argv.includes("--coupled");
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import { build } from "esbuild";

const started = performance.now();
const bundle = await build({
  stdin: {
    contents:
      "import { RobotEnvironment } from './src/simulation/environment.js'; globalThis.Environment = RobotEnvironment;",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "iife",
  loader: { ".b64": "text" },
});
const context = vm.createContext({
  console,
  atob,
  TextDecoder,
  TextEncoder,
  performance,
});
vm.runInContext(
  (await fs.readFile("vendor/three.min.js", "utf8")) +
    "\n" +
    bundle.outputFiles[0].text,
  context,
);
const env = new context.Environment(context.THREE, "panda");
const hz = 240,
  dt = 1 / hz,
  g = 9.81,
  side = 0.04;
const report = {
  contactModel: coupled ? "coupled" : "legacy",
  version: 1,
  engine: "ARMATURE / Cannon-es",
  node: process.version,
  platform: process.platform,
  robot: "panda",
  units: "SI unless marked",
  seed: 42,
  physicsHz: hz,
  controlHz: 30,
  checks: [],
  fixtures: {},
};
function check(name, value, limit) {
  report.checks.push({
    name,
    value,
    limit,
    pass: Number.isFinite(value) && value <= limit,
  });
}

function reset(config = {}) {
  env.reset({
    contactModel: coupled ? "coupled" : "legacy",
    objectCount: 1,
    task: "transfer",
    object: "blocks",
    seed: 42,
    randomize: false,
    mass: 0.06,
    maxSteps: 1000,
    ...config,
  });
  return env.objects[0];
}

// Isolate free flight and impact. Move an ordinary part away from the robot
// after reset, cancel settling velocities, and disable the usual air damping.
function place(body, x, y, z) {
  body.position.set(x, y, z);
  body.velocity.setZero();
  body.angularVelocity.setZero();
  body.quaternion.set(0, 0, 0, 1);
  body.aabbNeedsUpdate = true;
}
function drop(restitution) {
  const part = reset({ object: "fruit" });
  const radius = env.objectSpecs[0].radius;
  const height = 0.5;
  place(part, 0.48, height + radius, 0.35);
  part.linearDamping = 0;
  const contact = env.world.getContactMaterial(env.objectMat, env.objectMat);
  if (restitution !== undefined) contact.restitution = restitution;
  const trace = [];
  let incoming,
    outgoing,
    collisionStep,
    minGap = height;
  let peakVelocityError = 0,
    peakPositionError = 0;
  for (let i = 1; i <= 150; i++) {
    const before = part.velocity.y;
    env.world.step(dt);
    const t = i * dt,
      gap = part.position.y - radius,
      velocity = part.velocity.y;
    minGap = Math.min(minGap, gap);
    trace.push([i, gap, velocity]);
    if (
      !collisionStep &&
      env.world.contacts.some((c) => c.bi === part || c.bj === part)
    ) {
      collisionStep = i;
      incoming = -before;
      outgoing = velocity;
    }
    if (!collisionStep) {
      peakVelocityError = Math.max(
        peakVelocityError,
        Math.abs(velocity + g * t),
      );
      peakPositionError = Math.max(
        peakPositionError,
        Math.abs(gap - (height - 0.5 * g * t * t)),
      );
    }
  }
  return {
    height,
    radius,
    configuredRestitution: contact.restitution,
    expectedAcceleration: -g,
    measuredAcceleration: -incoming / ((collisionStep - 1) * dt),
    expectedImpactTime: Math.sqrt((2 * height) / g),
    expectedImpactSpeed: Math.sqrt(2 * g * height),
    incoming,
    outgoing,
    collisionStep,
    measuredRestitution: Math.max(0, outgoing) / incoming,
    peakVelocityError,
    peakPositionError,
    peakPenetration: Math.max(0, -minGap),
    columns: ["tick", "gap_m", "vy_m_s"],
    trace,
  };
}

// Rotate gravity instead of the whole bench. The block is initially settled.
// A 1 mm motion in half a second defines detectable slip here.
function incline(friction) {
  const threshold = 0.001;
  const theoreticalDeg = (Math.atan(friction) * 180) / Math.PI;
  const trace = [];
  for (let degrees = 0; degrees <= 40; degrees += 2) {
    const part = reset({ friction });
    const start = part.position.x;
    const angle = (degrees * Math.PI) / 180;
    env.world.gravity.set(g * Math.sin(angle), -g * Math.cos(angle), 0);
    for (let i = 0; i < hz / 2; i++) env.world.step(dt);
    trace.push([degrees, part.position.x - start, part.velocity.x]);
  }
  return {
    friction,
    threshold,
    seconds: 0.5,
    theoreticalDeg,
    firstSlipDeg: trace.find((r) => r[1] > threshold)?.[0] ?? null,
    columns: ["angle_deg", "displacement_m", "vx_m_s"],
    trace,
  };
}

function tower() {
  reset({ objectCount: 3 });
  env.objects.forEach((body, i) => place(body, 0.38, (i + 0.5) * side, 0.25));
  const trace = [];
  let drift = 0,
    overlap = 0;
  for (let tick = 1; tick <= hz * 5; tick++) {
    env.world.step(dt);
    let top = 0;
    for (const body of env.objects) {
      const { x, y, z } = body.position;
      drift = Math.max(drift, Math.hypot(x - 0.38, z - 0.25));
      // Centre spacing is a vertical overlap proxy for aligned boxes.
      overlap = Math.max(overlap, top + side / 2 - y);
      top = y + side / 2;
    }
    if (tick % 24 === 0)
      trace.push([
        tick,
        ...env.objects.flatMap((b) => [
          b.position.x,
          b.position.y,
          b.position.z,
        ]),
      ]);
  }
  return {
    seconds: 5,
    side,
    drift,
    overlap,
    columns: ["tick", "x0", "y0", "z0", "x1", "y1", "z1", "x2", "y2", "z2"],
    trace,
  };
}

function hold(padFriction) {
  const part = reset({ padFriction });
  let action;
  for (const phase of env.expertPlan()) {
    const ticks = Math.round(phase.seconds * 30);
    for (let i = 1; i <= ticks; i++) {
      const t = i / ticks,
        smooth = t * t * (3 - 2 * t);
      const xyz = phase.from.map((a, j) => a + (phase.p[j] - a) * smooth);
      action = env.ik(new context.THREE.Vector3(...xyz), env.q, 18).q;
      action[env.n] = phase.width;
      env.step(action);
    }
    if (phase.name === "Lift") break;
  }
  const trace = [];
  let initial,
    peakSlip = 0,
    minimumHeight = Infinity,
    gripTicks = 0;
  for (let tick = 0; tick <= 90; tick++) {
    if (tick) env.step(action);
    const tcp = env.tcp();
    const relative = part.position.y - tcp.y;
    if (!tick) initial = relative;
    peakSlip = Math.max(peakSlip, initial - relative);
    minimumHeight = Math.min(minimumHeight, part.position.y);
    if (env.grasped) gripTicks++;
    trace.push([tick, part.position.y, tcp.y, relative, env.grasped]);
  }
  return {
    padFriction,
    seconds: 3,
    minimumHeight,
    peakSlip,
    gripTicks,
    columns: [
      "control_tick",
      "object_y",
      "tcp_y",
      "relative_y",
      "bilateral_contact",
    ],
    trace,
  };
}

const f = report.fixtures;
f.drop = drop();
f.rebound = drop(0.5);
f.incline = incline(0.1);
f.frictionless = incline(0);
f.stack = tower();
f.hold = hold(2.8);
f.noGrip = hold(0);
const duplicate = hold(2.8);
report.solver = {
  iterations: env.world.solver.iterations,
  tolerance: env.world.solver.tolerance,
};
report.references = {
  drop: "Undamped 20 mm radius sphere, 0.5 m gap, v = -gt and gap = h - gt²/2. Semi-implicit Euler advances an extra gtΔt/2 before first contact.",
  rebound:
    "Only object/table restitution changed. Effective coefficient is upward velocity after the first contact step divided by downward speed before it. The discrete solver also corrects penetration.",
  incline:
    "Gravity tilted by 0–40 degrees in 2 degree increments. An ideal Coulomb block begins sliding above atan(μ). First detected slide uses 1 mm in 0.5 s. Null means no detection in the sweep.",
  stack:
    "Three initially aligned 40 mm cubes in static equilibrium. Drift is peak horizontal displacement. Overlap uses vertical centre spacing, not exact oriented shape penetration.",
  hold: "Kinematic Panda expert lift with 60 g block, final action repeated 3 s. Slip is peak downward motion relative to the TCP. Bilateral contact alone does not prove load-bearing grasp.",
  repeatability:
    "Exact equality of the 91 post-lift trace samples after reusing and resetting the same environment. Scoped to this runtime.",
};
report.limitations = [
  "Thresholds guard against numerical regressions. Agreement with physical references is tracked separately.",
  "The isolated part tests step the production world directly. Hold tests use normal servo and action stepping.",
  "No hardware calibration. Contact and friction responses depend on timestep, impact phase and shape.",
];

// Regression limits include known solver bias. Keep analytical discrepancies
// visible even on a green build, and allow improvements to pass these guards.
for (const name of ["drop", "rebound"]) {
  const d = f[name];
  check(name + " absolute velocity error (m/s)", d.peakVelocityError, 1e-9);
  check(
    name + " position error (m)",
    d.peakPositionError,
    (g * d.expectedImpactTime * dt) / 2 + g * dt * dt,
  );
  check(
    name + " contact time error (s)",
    Math.abs(d.collisionStep * dt - d.expectedImpactTime),
    2 * dt,
  );
  check(
    name + " impact speed error (m/s)",
    Math.abs(d.incoming - d.expectedImpactSpeed),
    g * dt,
  );
  check(
    name + " penetration (m)",
    d.peakPenetration,
    d.expectedImpactSpeed * dt,
  );
  check(
    name + " absolute restitution error",
    Math.abs(d.measuredRestitution - d.configuredRestitution),
    0.22,
  );
}
check(
  "frictionless slide by first nonzero angle (deg)",
  f.frictionless.firstSlipDeg,
  2,
);
check("stationary on level bench (m)", Math.abs(f.incline.trace[0][1]), 1e-5);
check(
  "stationary below theoretical threshold (m)",
  Math.abs(f.incline.trace[2][1]),
  f.incline.threshold,
);
check("stack peak drift (m)", f.stack.drift, 0.003);
check("stack vertical overlap proxy (m)", f.stack.overlap, 0.0003);
check(
  "stack top height error (m)",
  Math.abs(f.stack.trace.at(-1)[8] - 2.5 * side),
  0.001,
);
check(
  "hold height deficit below 0.2 m",
  Math.max(0, 0.2 - f.hold.minimumHeight),
  0,
);
check("hold peak slip (m)", f.hold.peakSlip, 0.007);
check("hold missed bilateral samples", 91 - f.hold.gripTicks, 0);
check(
  "zero pad friction lift above resting height (m)",
  Math.max(...f.noGrip.trace.map((r) => r[1])) - side / 2,
  0.001,
);
check(
  "post-reset hold sample mismatches",
  f.hold.trace.filter(
    (row, i) => JSON.stringify(row) !== JSON.stringify(duplicate.trace[i]),
  ).length,
  0,
);

report.discrepancies = [];
for (const d of [f.drop, f.rebound]) {
  if (Math.abs(d.measuredRestitution - d.configuredRestitution) > 0.05)
    report.discrepancies.push(
      `Configured restitution ${d.configuredRestitution} yielded ${d.measuredRestitution.toFixed(3)} at first contact.`,
    );
}
if (
  f.incline.firstSlipDeg === null ||
  Math.abs(f.incline.firstSlipDeg - f.incline.theoreticalDeg) > 2
)
  report.discrepancies.push(
    `Ideal slip angle ${f.incline.theoreticalDeg.toFixed(2)}°, measured ${f.incline.firstSlipDeg === null ? "no slip detected through 40°" : f.incline.firstSlipDeg + "°"}.`,
  );
check(
  "non-finite trace samples",
  Object.values(f)
    .flatMap((test) => test.trace.flat())
    .filter((x) => typeof x === "number" && !Number.isFinite(x)).length,
  0,
);
if (coupled) {
  check(
    "zero restitution peak rebound speed (m/s)",
    Math.max(...f.drop.trace.slice(f.drop.collisionStep - 1).map((t) => t[2])),
    0.01,
  );
  check(
    "absolute rebound error",
    Math.abs(f.rebound.measuredRestitution - 0.5),
    0.01,
  );
  check(
    "first slip angle error (deg)",
    Math.abs(f.incline.firstSlipDeg - f.incline.theoreticalDeg),
    2,
  );
  check("reference mismatches", report.discrepancies.length, 0);
}
report.elapsedMs = performance.now() - started;
const failures = report.checks.filter((c) => !c.pass);
report.regressionsPassed = !failures.length;
await fs.mkdir("reports", { recursive: true });
await fs.writeFile(
  coupled ? "reports/physics-lab-coupled.json" : "reports/physics-lab.json",
  JSON.stringify(report, null, 2) + "\n",
);
for (const message of report.discrepancies)
  console.warn("REFERENCE MISMATCH:", message);
assert.deepEqual(
  failures,
  [],
  "Physics regression failures: " + JSON.stringify(failures),
);
console.log(
  `PASS: ${report.checks.length} regression checks, ${report.discrepancies.length} reference mismatches. See reports/physics-lab${coupled ? "-coupled" : ""}.json`,
);
