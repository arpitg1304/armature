import fs from "node:fs/promises";
import vm from "node:vm";
import assert from "node:assert/strict";
import { build } from "esbuild";
const bundle = await build({
  stdin: {
    contents: `import {RobotEnvironment} from './src/simulation/environment.js';import {projectFromEnvironment,createStage,validateTask} from './src/authoring/project.js';globalThis.testAPI={RobotEnvironment,projectFromEnvironment,createStage,validateTask};`,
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
 const {RobotEnvironment,projectFromEnvironment,createStage,validateTask}=testAPI;
 const env=new RobotEnvironment(THREE,'ur5e');env.reset({robotId:'ur5e',task:'kit',object:'blocks',objectCount:1,seed:1,physicsMode:'kinematic'});
 const project=projectFromEnvironment(env,'Authored pick/place');project.task.stages=['grasp','lift','move','place','release','retreat'].map(kind=>createStage(kind,'part-1','target-1'));
 const validation=validateTask(project);env.reset({composition:project,physicsMode:'kinematic',maxSteps:3000});let output;
 for(let i=0;i<3000;i++){output=env.step(env.taskRunner.action());if(output.terminated||output.truncated)break;}
 return {validation,steps:env.steps,terminated:output.terminated,truncated:output.truncated,report:output.info.authoredTask};
})()`,
  context,
);
assert.equal(result.validation.errors.length, 0);
assert(result.steps > 100);
assert(result.terminated && !result.truncated);
assert.equal(result.report.status, "succeeded");
assert(result.report.results.some((r) => r.status !== "pending"));
await fs.mkdir("test-results/integration", { recursive: true });
await fs.writeFile(
  "test-results/integration/authored.json",
  JSON.stringify(result, null, 2),
);
console.log(
  "PASS: authored six-stage pick/place succeeds in",
  result.steps,
  "steps, including final measured placement/release checks.",
);

// The same unmodified scene must permit an external policy past the scripted timeout.
const missed = JSON.parse(
  await fs.readFile("examples/missed-grasp.json", "utf8"),
);
const policyEnv = new context.testAPI.RobotEnvironment(context.THREE, "panda");
const config = {
  composition: missed,
  controller: "external",
  seed: 42,
  maxSteps: 60,
};
policyEnv.reset(config);
assert.equal(policyEnv.taskRunner, null);
const goal = policyEnv.policyEvaluator.objective;
assert(Object.isFrozen(goal.goals[0]));
for (let tick = 1; tick <= 60; tick++) {
  const idle = policyEnv.step(policyEnv.q.slice());
  assert.equal(idle.terminated, false);
  assert.equal(idle.truncated, tick === 60);
}
const changed = structuredClone(missed);
changed.task.stages[0].timeout = 10;
policyEnv.reset({ ...config, composition: changed });
assert.deepEqual(policyEnv.policyEvaluator.objective, goal);
const body = policyEnv.objects[0];
const evaluator = policyEnv.policyEvaluator;
body.position.set(...policyEnv.goals[0]);
for (let tick = 1; tick < goal.holdTicks; tick++) assert(!evaluator.update());
body.angularVelocity.x = 2;
assert(!evaluator.update());
assert.equal(evaluator.stable, 0);
body.angularVelocity.x = 0;
for (let tick = 1; tick <= goal.holdTicks; tick++)
  assert.equal(evaluator.update(), tick === goal.holdTicks);
const protectedScene = structuredClone(missed);
protectedScene.entities.push({
  ...protectedScene.entities[0],
  id: "extra",
  role: "distractor",
  position: [0.03, 0.02, 0.15],
});
policyEnv.reset({ ...config, composition: protectedScene });
policyEnv.objects[1].position.x += 0.03;
assert(policyEnv.step(policyEnv.q.slice()).truncated);
assert.match(policyEnv.policyEvaluator.failure, /15 mm/);
assert.throws(
  () =>
    policyEnv.reset({
      ...config,
      composition: {
        ...missed,
        task: { ...missed.task, blocks: [], stages: [] },
      },
    }),
  /pickPlace/,
);
policyEnv.reset({ composition: missed });
assert.equal(policyEnv.policyEvaluator, null);
while (!policyEnv.truncated && !policyEnv.terminated)
  policyEnv.step(policyEnv.taskRunner.action());
assert.equal(policyEnv.steps, 31);
assert.equal(policyEnv.taskRunner.status, "failed");
console.log(
  "PASS: independent placement, settling, budget and protected distractor checks.",
);
