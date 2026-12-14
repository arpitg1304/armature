import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import { build } from "esbuild";
const bundle = await build({
  stdin: {
    contents: `import { RobotEnvironment } from './src/simulation/environment.js';globalThis.Environment=RobotEnvironment; import {createSimulation} from './src/simulation/backend.js';globalThis.createSimulation=createSimulation;`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "iife",
  loader: { ".b64": "text" },
});
const context = vm.createContext({
  console: { warn() {}, log() {} },
  atob,
  TextDecoder,
  TextEncoder,
  performance,
});
vm.runInContext(
  (await fs.readFile("vendor/three.min.js", "utf8")) +
    bundle.outputFiles[0].text,
  context,
);
const result = vm.runInContext(
  `(()=>{
 const env=new Environment(THREE,'so101');env.reset({task:'kit',seed:1,object:'blocks',maxSteps:1800});
 let result;outer:for(const phase of env.expertPlan()){
  const steps=Math.round(phase.seconds*30);
  for(let i=1;i<=steps;i++){
   const t=Math.min(i/steps,1),s=t*t*(3-2*t),position=phase.from.map((v,j)=>v+(phase.p[j]-v)*s);
   const action=env.ik(new THREE.Vector3(...position),env.q,18).q;action[env.n]=phase.width;
   result=env.step(action);if(result.terminated||result.truncated)break outer;
  }
 }
 return {robotId:env.model.id,task:env.config.task,objects:env.objects.length,steps:env.steps,success:result.terminated,goalDistance:result.info.goalDistance,positions:result.observation.objectPositions};
})()`,
  context,
);
assert(result.positions.every(Number.isFinite));
await fs.writeFile(
  "test-results/kitting-physics.json",
  JSON.stringify(result, null, 2),
);
console.log("SO-101 nominal kitting rollout:", JSON.stringify(result));
// This check records the actual inherited expert outcome; no simulated success is fabricated.
assert.equal(
  result.success,
  true,
  "Nominal three-part kit must reach stable success",
);
assert.equal(result.objects, 3);
assert(result.steps > 500);

// Matched runs must use the resolved inputs, including in a browser mirror.
for (const robot of ["panda", "so101"]) {
  const env = new context.Environment(context.THREE, robot);
  const objectMasses = [0.041, 0.064, 0.093];
  const goalPositions = [
    [0.12, 0.02, 0],
    [0.12, 0.06, 0],
    [0.12, 0.1, 0],
  ];
  env.reset({ task: "stack", objectMasses, goalPositions });
  assert.deepEqual(
    Array.from(env.objects, (body) => body.mass),
    objectMasses,
  );
  assert.deepEqual(Array.from(env.goals), goalPositions);
  assert.notEqual(env.goals[0], goalPositions[0]);
  for (const invalid of [[1], [1, 0, 1], [1, NaN, 1]])
    assert.throws(() => env.reset({ objectMasses: invalid }), /objectMasses/);
  assert.throws(
    () =>
      env.reset({
        goalPositions: [
          [0, 1, 2],
          [1, 2],
          [1, 2, 3],
        ],
      }),
    /goalPositions/,
  );
  env.reset();
  assert.equal(env.objects[0].mass, 0.06);
}

// PH-03. Check the bodies used by the solver, not just catalogue values.
const near = (actual, expected) =>
  assert(Math.abs(actual - expected) < 1e-12, actual + " != " + expected);
for (const robot of ["panda", "so101"]) {
  const env = new context.Environment(context.THREE, robot);
  const mass = 0.06;
  env.reset({ objectCount: 1, mass });
  const scale = env.config.sizeScale;
  const cube = env.objects[0];
  const side = 0.04 * scale;
  for (const value of cube.shapes[0].halfExtents.toArray())
    near(value, side / 2);
  for (const value of cube.inertia.toArray())
    near(value, (mass * side ** 2) / 6);
  assert.equal(cube.shapeOffsets[0].length(), 0);
  const fingers = env.proxies.filter((p) => p.kind.startsWith("finger"));
  assert.equal(fingers.length, 2);
  for (const [index, { body }] of fingers.entries()) {
    const half = body.shapes[0].halfExtents;
    const expected =
      robot === "panda"
        ? [0.012, 0.004, 0.022]
        : index
          ? [0.0071, 0.01, 0.0072]
          : [0.006, 0.0072, 0.011];
    half.toArray().forEach((v, i) => near(v, expected[i]));
    assert.equal(body.shapeOffsets[0].length(), 0);
    assert.equal(body.material, env.padMat);
    assert.equal(body.mass, 0);
  }
  env.reset({ task: "insert", mass });
  const peg = env.objects[0],
    bore = env.insertionFixture;
  const r = 0.014 * scale,
    h = 0.14 * scale;
  near(peg.inertia.y, (mass * r * r) / 2);
  near(peg.inertia.x, (mass * (3 * r * r + h * h)) / 12);
  near(peg.inertia.z, peg.inertia.x);
  near(peg.invInertia.y * peg.inertia.y, 1);
  near(bore.hole / 2 - r, 0.004 * scale);
  assert.equal(bore.body.mass, 0);
  assert.equal(bore.body.shapes.length, 4);
  for (const [i, shape] of bore.body.shapes.entries()) {
    const axis = i < 2 ? "x" : "z";
    near(
      Math.abs(bore.body.shapeOffsets[i][axis]) - shape.halfExtents[axis],
      bore.hole / 2,
    );
    near(bore.body.shapeOffsets[i].y, shape.halfExtents.y);
  }
  env.reset({ object: "fruit", objectCount: 1, mass });
  const sphere = env.objects[0];
  sphere.mass *= 2;
  sphere.updateMassProperties();
  near(sphere.inertia.y, 0.4 * 2 * mass * (0.02 * scale) ** 2);
  for (const object of ["bottles", "spools", "cans", "tiles", "pegs"]) {
    env.reset({ object, objectCount: 1, mass });
    assert(
      env.objects[0].inertia
        .toArray()
        .every((v) => v > 0 && Number.isFinite(v)),
    );
  }
}
console.log(
  "PASS: Panda and SO-101 part inertia, pad geometry and fixture clearance.",
);

assert.throws(
  () => context.createSimulation(context.THREE, "panda", "missing"),
  /Unsupported simulation backend/,
);
for (const robotId of ["panda", "so101", "ur5e", "xarm6"]) {
  const sim = context.createSimulation(context.THREE, robotId);
  const caps = sim.capabilities;
  assert.equal(caps.controlHz, 30);
  assert.equal(caps.robotId, robotId);
  for (const contactModel of caps.contacts) {
    const run = () => {
      sim.reset({ robotId, contactModel, seed: 41, objectCount: 1 });
      const start = sim.frame();
      assert.equal(start.tick, 0);
      start.objects[0].position[0] += 1;
      assert.notEqual(
        start.objects[0].position[0],
        sim.frame().objects[0].position[0],
      );
      for (let i = 0; i < 6; i++) sim.step(sim.q.slice());
      const frame = sim.frame();
      assert.equal(frame.seconds, 6 / 30);
      assert.equal(frame.tick, 6);
      assert.equal(frame.objects[0].quaternion.length, 4);
      assert.equal(sim.info().contactModel, contactModel);
      return JSON.stringify(frame);
    };
    assert.equal(run(), run());
  }
  assert.throws(
    () => sim.reset({ contactModel: "coupled", physicsMode: "dynamic" }),
    /kinematic/,
  );
}
console.log(
  "PASS: detached, deterministic runtime frames on all four robots and both contact models.",
);
