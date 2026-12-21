# Branch a Panda transfer before lift

When the gripper catches a block but misses the goal, try changing the motion after the grasp. The checkpoint keeps the approach and finger closure identical across trials.

## In Studio

1. Open **Skill Stress Lab → Branch from checkpoint**. This opens a separate dynamic Panda experiment on seed 42. Your Studio scene stays untouched.
2. Click **Verify checkpoint**. The experiment runs the baseline uninterrupted, resets the simulator and reproduces the grasp at tick 144. It checks every remaining control tick against the original run before enabling branching.
3. Click **Run 27 branches**. The worker replays the verified approach for each candidate, selects a policy and runs it on three new seeds. Cancel stops the worker.
4. Expand **All 27 branches** to compare outcomes. **Export JSON** saves the checkpoint and any completed comparison. You can also export immediately after verification.

## From an agent or script

Run `npm run build` first. These commands use the same experiment interface as Studio. Each invocation starts a new process.

```sh
echo '{"op":"checkpoint","mode":"development","seed":42}' \
  | node dist/armature-experiment.mjs > dist/grasp.json

node -p 'JSON.stringify({op:"branch",mode:"development",checkpoint:require("./dist/grasp.json").checkpoint,freshSeeds:[43,44,45]})' \
  | node dist/armature-experiment.mjs > dist/branches.json

node -p 'require("./dist/branches.json").validation'

node -p 'JSON.stringify({op:"resume",mode:"development",checkpoint:require("./dist/grasp.json").checkpoint,policy:require("./dist/branches.json").selected})' \
  | node dist/armature-experiment.mjs
```

Omit `policy` to replay the unchanged baseline. To use a Studio export, read its `checkpoint` and `report.selected` fields. Browser callers can pass the same requests to `await window.armature.evaluateProject(request, {signal, onProgress})`.

## What changes after the checkpoint

| Policy field | Values | Meaning |
| --- | --- | --- |
| `liftSeconds` | 1, 2, 3 | Duration of the same smooth lift path |
| `fingerForceN` | 0.1, 1, 20 | Per-finger actuator limit from lift onward, independent of arm effort |
| `offsetMm` | 0, 15, 30 | World +X correction to the commanded placement, leaving the measured goal fixed |

The standard transfer check requires an open gripper and a block within 18 mm of its goal moving below 35 mm/s for 15 consecutive control ticks. Candidates rank by success, then smaller final error, then fewer ticks. If every candidate fails, the best failure is still evaluated. Read `success` for each result. The top-level `ok` indicates that the experiment completed.

Fresh runs start from reset with randomized mass and initial block position. Supply 2–10 distinct unsigned 32-bit seeds excluding the checkpoint seed. By default the next three seeds are used. These are visible development trials. They provide a small robustness check and carry no hardware guarantees.

## Replay boundary

Version 1 supports the built-in, deterministic Panda block transfer only. Cannon uses the experimental dynamic controller, legacy contacts, 240 Hz physics, 100 solver iterations and a 30 Hz controller. The task budget starts at reset and includes the prefix. A plan can finish unsuccessfully before the budget expires.

The checkpoint stores the seed, rig, configuration, simulator fingerprint, tick counts and SHA-256 digests. Reset and replay rebuild the controller, physics and solver history. The trace covers actions, observations, object velocities, reward, contacts, dynamics telemetry, stability and termination. Every branch checks the prefix. Each resume or sweep also verifies the unmodified continuation. A build change or a divergent trace invalidates the checkpoint. Digests detect mismatches and provide no authentication.

Replay costs scale with prefix length. Live solver snapshots, arbitrary external policy memory, queued sensors and MuJoCo restoration remain unsupported. Only `mode: "development"` is accepted. The zero-reset benchmark has no checkpoint operation.
