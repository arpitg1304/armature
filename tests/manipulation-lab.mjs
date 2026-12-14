const coupled = process.argv.includes("--coupled");
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import { build } from "esbuild";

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
const ctx = vm.createContext({
  console,
  atob,
  TextEncoder,
  TextDecoder,
  performance,
});
vm.runInContext(
  (await fs.readFile("vendor/three.min.js", "utf8")) +
    "\n" +
    bundle.outputFiles[0].text,
  ctx,
);
const env = new ctx.Environment(ctx.THREE, "panda");
const mm = (value) => Math.round(value * 1e5) / 100;

function run(
  name,
  {
    mass = 0.06,
    offset = 0,
    speed = 1,
    insert = false,
    iterations = 45,
    stiffness = 2000,
    padScale = 1,
    capN = Infinity,
  } = {},
) {
  env.reset({
    contactModel: coupled ? "coupled" : "legacy",
    seed: 42,
    task: insert ? "insert" : "transfer",
    objectCount: 1,
    mass,
    randomize: false,
  });
  if (coupled) {
    env.world.solver.iterations = iterations;
    env.world.getContactMaterial(
      env.objectMat,
      env.padMat,
    ).contactEquationStiffness = stiffness;
    if (padScale !== 1)
      for (const { kind, body } of env.proxies) {
        if (!kind.startsWith("finger")) continue;
        const box = body.shapes[0];
        box.halfExtents.x *= padScale;
        box.updateConvexPolyhedronRepresentation();
        box.updateBoundingSphereRadius();
        body.updateBoundingRadius();
        body.aabbNeedsUpdate = true;
      }
    if (Number.isFinite(capN)) {
      const solver = env.world.solver;
      const solve = solver.solve.bind(solver);
      solver.solve = (dt, world) => {
        // Cannon recycles contact equations, including across resets.
        const saved = [];
        try {
          for (const c of world.contacts)
            if (c.bi.material === env.padMat || c.bj.material === env.padMat) {
              saved.push([c, c.maxForce]);
              c.maxForce = capN;
            }
          return solve(dt, world);
        } finally {
          for (const [c, limit] of saved) c.maxForce = limit;
        }
      };
    }
  }
  const part = env.objects[0];
  const trace = [];
  // Solver multipliers approximate normal force. Sum contact magnitudes at
  // each 240 Hz substep, keeping the maximum in each control interval.
  let force = 0;
  if (insert)
    env.world.addEventListener("postStep", () => {
      let sum = 0;
      for (const c of env.world.contacts) {
        const fixture = env.insertionFixture.body;
        if (
          (c.bi === fixture && c.bj === part) ||
          (c.bj === fixture && c.bi === part)
        )
          sum += Math.abs(c.multiplier);
      }
      force = Math.max(force, sum);
    });
  const plan = env.expertPlan();
  // Shift the pick relative to the original centre without shifting the target.
  if (offset) for (const phase of plan.slice(0, 4)) phase.p[0] += offset;
  let maxTracking = 0,
    peakLift = 0,
    peakSlip = 0,
    peakRotation = 0,
    reference,
    grasp = false;
  const y0 = part.position.y;
  outer: for (const [index, phase] of plan.entries()) {
    const ticks = Math.round(
      (phase.seconds * 30) / (phase.name === "Transfer" ? speed : 1),
    );
    const from = index ? plan[index - 1].p : phase.from;
    for (let tick = 1; tick <= ticks; tick++) {
      const t = tick / ticks,
        s = t * t * (3 - 2 * t);
      const target = new ctx.THREE.Vector3(
        ...from.map((p, k) => p + (phase.p[k] - p) * s),
      );
      const action = env.ik(target, env.q, 18).q;
      action[env.n] = phase.width;
      force = 0;
      env.step(action);
      const tcp = env.tcp();
      const error = target.distanceTo(tcp);
      const lift = part.position.y - y0;
      maxTracking = Math.max(maxTracking, error);
      peakLift = Math.max(peakLift, lift);
      if (env.grasped) grasp = true;
      const relative = part.position.y - tcp.y;
      if (phase.name.startsWith("Lift") && tick === 1) reference = relative;
      if (
        reference !== undefined &&
        (phase.name.startsWith("Lift") || phase.name === "Transfer")
      ) {
        peakSlip = Math.max(peakSlip, reference - relative);
        peakRotation = Math.max(
          peakRotation,
          (2 * Math.acos(Math.min(1, Math.abs(part.quaternion.w))) * 180) /
            Math.PI,
        );
      }
      const peg = insert ? env.insertionMetrics() : null;
      trace.push([
        env.steps,
        phase.name,
        mm(lift),
        mm(error),
        env.grasped,
        mm(relative),
        peg ? mm(peg.lateral) : null,
        insert ? +force.toFixed(3) : null,
      ]);
      if (env.terminated || env.truncated) break outer;
    }
  }
  return {
    name,
    massKg: mass,
    offsetMm: mm(offset),
    speed,
    grasp,
    success: env.terminated,
    peakLiftMm: mm(peakLift),
    peakTrackingMm: mm(maxTracking),
    peakSlipMm: mm(peakSlip),
    peakRotationDeg: +peakRotation.toFixed(2),
    finalErrorMm: mm(env.distance()),
    peakFixtureN: insert ? Math.max(...trace.map((t) => t[7])) : null,
    insertion: insert ? env.insertionMetrics() : null,
    trace,
  };
}
const cases = [
  run("Nominal"),
  run("Heavy", { mass: 0.18 }),
  run("Fast carry", { speed: 3 }),
  run("Off-centre", { offset: 0.008 }),
  run("Insertion", { insert: true }),
];
const sensitivity = coupled
  ? [
      run("Half pad width", { padScale: 0.5 }),
      run("Stiff pads", { stiffness: 1e6 }),
      run("Limited contact 0.01 N", { capN: 0.01 }),
      run("12 iterations", { iterations: 12 }),
      run("90 iterations", { iterations: 90 }),
    ]
  : [];
if (coupled) {
  assert(
    cases.every((row) => row.success),
    "Coupled baseline trials must pass",
  );
  assert(!sensitivity[2].success, "Low pad force should not carry the part");
}
const report = {
  sensitivity,
  contactModel: coupled ? "coupled" : "legacy",
  robot: "panda",
  seed: 42,
  physicsHz: 240,
  controlHz: 30,
  mode: "kinematic",
  columns: [
    "tick",
    "phase",
    "liftMm",
    "trackingErrorMm",
    "bilateral",
    "relativeHeightMm",
    "pegLateralMm",
    "fixtureNormalN",
  ],
  cases,
};
await fs.mkdir("reports", { recursive: true });
await fs.writeFile(
  coupled
    ? "reports/manipulation-lab-coupled.json"
    : "reports/manipulation-lab.json",
  JSON.stringify(report),
);
console.table(
  [...cases, ...sensitivity].map(({ trace, insertion, ...rest }) => rest),
);
// Independently verify the bore evaluator, even if the autonomous grasp fails.
env.reset({ task: "insert" });
const peg = env.objects[0],
  bore = env.insertionFixture;
peg.position.set(bore.x, 0.07, bore.z);
peg.quaternion.set(0, 0, 0, 1);
peg.velocity.setZero();
peg.angularVelocity.setZero();
assert(env.insertionMetrics().seated);
peg.position.x += 0.006;
assert(!env.insertionMetrics().aligned);
assert(cases[1].peakLiftMm > 100 && cases[1].success);
assert(cases[2].peakTrackingMm > cases[0].peakTrackingMm);
assert(cases[3].peakLiftMm > 100);
assert(Math.abs(cases[4].insertion.clearance - 0.004) < 1e-10);
for (const row of cases)
  assert(
    row.trace.every((t) =>
      t.slice(2).every((v) => typeof v !== "number" || Number.isFinite(v)),
    ),
  );
assert(
  cases[0].success && cases[0].peakLiftMm > 50,
  "Nominal Panda failed to lift and place",
);
