# ARMATURE architecture

[Documentation](README.md) · [Project and agent API](agent-authoring.md) · [Validation](validation.md)

A workcell has three distinct forms. The **project** is editable JSON. The **environment** owns the running robot, contacts and task state. A **frame** is a detached observation of one tick. You can send the same project to the viewport, a disposable worker or a Node process. Each run creates its own simulation state.

| I want to… | Start here |
| --- | --- |
| Understand a proposed edit or reproduce a failure | [From draft to trial](#from-draft-to-trial) |
| Trace what drives the arm | [Local simulation interface](#local-simulation-interface) |
| Connect an agent or a Python policy | [RAH and agent boundaries](#rah-and-agent-boundaries) |
| Interpret recorded evidence | [Frames, sensors and replay](#frames-sensors-and-replay) |
| Add a skill, fixture or backend | [Where to change the code](#where-to-change-the-code) |

## From draft to trial

```mermaid
flowchart TB
    ui["Scene Composer and Task Builder"] --> draft["Studio draft"]
    agent["Agent proposal"] --> review["Revision check and 3D review"]
    review -->|Apply| draft
    draft -->|Run task| live["Live robot environment"]
    draft -->|Copy| worker["Browser worker"]
    review -->|Test a copy| worker
    cli["rah author or JSON request"] --> node["Node evaluator"]
    worker --> experiment["Shared experiment.js logic"]
    node --> experiment
    experiment --> layout["Preflight"]
    layout -->|Run after checks| trial["Fresh robot environment"]
    layout -->|Preview| report["Diagnostics and provenance"]
    trial --> report
    live --> view["Viewport, sensors and recorder"]
```

The worker and Node share code. The browser can run a complete scripted trial offline without starting a server, Python or a model.

### Follow a project through the code

1. **Read the draft.** [contract.js](../src/authoring/contract.js) supplies the v1 schema, catalog and validation API. [project.js](../src/authoring/project.js) checks geometry, roles, references and skill structure. An empty scene is a valid draft. Execution requires a valid task.
2. **Edit a copy.** [operations.js](../src/authoring/operations.js) checks the revision, clones the project, applies ordered operations and validates the result. A failed batch returns no changes. Stable IDs connect parts, fixtures, blocks and stages. The revision detects stale edits and carries no authorization.
3. **Review the change.** [proposal-view.js](../src/authoring/proposal-view.js) draws proposed geometry and outlines in the viewport. [builder.js](../src/authoring/builder.js) rechecks the revision on apply and records one undo step. Live physics, sensor images and the saved draft stay unchanged during review.
4. **Check the layout.** [preflight.js](../src/authoring/preflight.js) examines spawn contacts, reach bounds, inverse kinematics, joint limits, sampled clearances and camera frustums. An overlap in the visual review can disappear when preflight tests individual collision shapes. A clear set of samples can still miss a collision between waypoints.
5. **Run and explain.** [experiment.js](../src/authoring/experiment.js) resets the environment after preflight, then steps the controller until success, failure or the budget limit. The report includes stage checks, events and a manifest that identifies the project, assets, robot model, simulator build and run settings. Keep the project with the report so a failed trial can be reconstructed.

### Reproduce one trial

Use Node 22 or newer from the repository root. After `npm ci` and `npm run build`, run the [four-bolt Panda project](../examples/fasten-bolt.json) without a browser.

```sh
node -e 'console.log(JSON.stringify({op:"run", project:require("./examples/fasten-bolt.json")}))' \
  | node dist/armature-experiment.mjs \
  | node -e '
    const report = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
    if (!report.ok) {
      console.error(report.errors, report.result?.checks)
      process.exit(1)
    }
    console.table(report.result.events.filter(e => e.type === "fastener-seated"))
  '
```

Look for slots **1 → 4 → 2 → 3**, each with six turns and 9 mm of travel. A seating event describes one hole. The complete task also checks tool return and retreat. For a negative case, substitute [missed-grasp.json](../examples/missed-grasp.json) and inspect `errors`, `result.stageId` and `result.checks`. The evaluator writes a JSON report even when the trial exits with status 1.

## Local simulation interface

[main.js](../src/main.js) owns the live workspace, rendering, playback controls, recording, the experimental Panda reach trainer and `window.armature`. Both Studio and the [stress worker](../src/stress/worker.js) call [createSimulation](../src/simulation/backend.js). This factory accepts `cannon` and rejects unknown backend names. Headless evaluation and the protocol bridge can instantiate the same [RobotEnvironment](../src/simulation/environment.js) directly.

**Reset.** [scene-config.js](../src/simulation/scene-config.js) resolves model compatibility, defaults and overrides. [world.js](../src/simulation/world.js) creates a fresh table, materials and solver. The environment installs the trial, lighting and authored-task hooks in that order. With a composition, [task-runner.js](../src/authoring/task-runner.js) replaces the preset objects with project bodies and associates them with authored IDs. Fixed fixtures have zero simulated mass. Target zones describe goals and add no solid bodies.

**One control tick.** The [runtime clock](../src/simulation/runtime.js) advances at 30 Hz. Rendering can draw several times per tick or process several ticks per draw.

```mermaid
sequenceDiagram
    participant Host as Studio or evaluator
    participant Runner as AuthoredTaskRunner
    participant Env as RobotEnvironment
    participant World as Cannon
    Host->>Runner: action()
    Runner->>Env: Solve IK for the active waypoint
    Env-->>Runner: Joint targets
    Runner-->>Host: Arm targets and jaw target
    Host->>Env: step(action)
    loop 8 substeps in default mode
        Env->>World: Move proxies and integrate 1/240 s
    end
    Env->>Runner: update() with measured state
    Runner-->>Env: Stage checks and task status
    Env-->>Host: Observation, reward, termination, info
```

[skills.js](../src/authoring/skills.js) defines each ordered sequence. The project builder expands the selected skill into stages. The runner evaluates preconditions on entry, plans motion and tests measured state after stepping. A stage must finish its motion and satisfy its checks for the hold interval. Failure conditions and timeouts can trigger bounded retries. Rewinding preserves consumed retry budgets. Final verification rechecks completed goals before declaring success.

| Execution path | Physics per control tick | Scope |
| --- | --- | --- |
| Standard Studio | 8 steps at 240 Hz | Velocity-limited kinematic arm, dynamic parts. Contact can move a part but cannot push the commanded arm back. |
| [Experimental Panda motors](../src/simulation/panda-dynamics.js) | 16 steps by default at 480 Hz, also 240 or 960 Hz | Constraint motors and [inertial data](../src/simulation/panda-inertias.js). Actions still specify absolute joint targets. |
| [Dynamics Studio](dynamics-studio.md) | 16 MuJoCo steps at 480 Hz | Separate WebAssembly worker and `armature.dynamics` API for Panda and SO-101 block transfer. |

The optional [coupled friction solver](../src/simulation/contact-solver.js) uses Cannon narrowphase pairs. It solves normal impulses before projecting the two tangents, treats closing speeds above 0.2 m/s separately and delegates mixed constraint systems to the original solver. The dynamic Panda path requires legacy contacts. These numerical settings have no hardware calibration.

**Geometry and process models.** Visuals, colliders and task state answer different questions. The [Blender cell](kitting-cell.md) is mostly scenery. Imported assets use fitted boxes or compound boxes. The built-in socket has explicit walls. [Machined grids](../src/authoring/machining.js) share local slot frames, with square collision openings for circular bores. The [fastening controller](../src/authoring/driver.js) checks the actual tool pose and jaw opening before crediting simulated spindle rotation. Its [thread model](../src/authoring/fastening.js) derives axial travel from pitch. A seated fastener demonstrates kinematic engagement only. Torque, preload and frictional retention remain unmeasured.

## RAH and agent boundaries

The [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills) (RAH) lives in a separate checkout. Choose the integration by who owns the control loop.

| Path | Owner and interface | What crosses the boundary |
| --- | --- | --- |
| `rah author` | The protocol adapter launches `dist/armature-experiment.mjs` once per request. Its source entry is [experiment.mjs](../scripts/experiment.mjs). | One JSON request on stdin and one JSON report on stdout. The scripted controller runs inside ARMATURE. |
| RAH ARMATURE device adapter | The sibling adapter bundles this checkout's environment source with esbuild at startup. Its Node process keeps the environment alive across calls. | Line-delimited protocol requests and replies. A policy can choose actions through the rig. |
| Studio Python policy | The [local runtime](../scripts/studio-runtime.mjs) starts the sibling `harness/rah/studio_policy.py` after approval. | A restricted Python draft and project snapshot go in. Trial frames, tracker reads and scores return. Studio currently supports Panda tracker placement projects. |
| Native MuJoCo viewer | RAH owns native physics. [state-view.js](../src/simulation/state-view.js) renders frames through `armature.spectator`. | Link, object and camera poses drive an independent view while local simulation is paused. |

Rebuild ARMATURE after a source change before comparing `rah author` with the source-based bridge. Restart any running bridge to pick up source changes. For the browser MuJoCo build, use the separate [worker API](../src/mujoco/README.md) and [native parity procedure](mujoco-parity.md).

**Approval is scoped to the operation.** The [companion](../scripts/studio.mjs) serves a private loopback session. Embedded [Codex chat](../scripts/studio-codex.mjs) and terminal [MCP tools](../scripts/studio-mcp.mjs) connect to the [Agent panel](../scripts/studio-panel.js). Sending a chat message shares it with the provider. Project access, applying a proposal and requesting a trial have separate controls. Keep the private session URL out of screenshots and logs. The Python runtime binds a single-use approval to the reviewed source and project hashes for 60 seconds. Its restricted interpreter assumes trusted local checkouts. See [supported Python](agent-authoring.md#supported-python) and [shared tools](agent-authoring.md#shared-studio-tools).

**Goals stay independent of the policy.** For external authored placement runs, [policy-objective.js](../src/authoring/policy-objective.js) freezes a `placement-v1` objective from supported pick-and-place blocks. It checks unique parts, release tolerances, orientation, settling and protected distractors. The policy controls motion. The evaluator owns success. Scripted fastening remains available through `rah author run`.

## Frames, sensors and replay

- **Simulation state.** `armature.capabilities` describes supported controls. `armature.frame()` returns a detached, privileged frame at the last tick with joints, velocities, body transforms and optional fastening state. Coordinates are right-handed, Y up, in metres with `xyzw` quaternions. Time excludes initial settling. A frame lacks solver history, so it cannot restore a checkpoint. [Development checkpoints](checkpoints.md) reconstruct the dynamic Panda transfer by deterministic reset and verified replay in a disposable worker.
- **Recording.** `stepAndRecord` samples state, optional RGB and tool state before applying the action. The frame pairs those inputs with the applied target, next reward, termination flags and task evidence. Replay restores recorded poses and images. [Curation](../src/export/demonstrations.js) copies selected frames, retains source indices and keeps human labels separate from evaluator outcomes.
- **Policy inputs.** `armature.observe()` exposes privileged simulator data. Trial and memory observations expose narrower channels within the same process. Keep seeds, object poses, evaluator traces, synthetic labels and complete sidecar histories out of policy inputs unless explicitly part of the task. Filter histories to the current tick.
- **Cameras.** Sensor capture hides debug overlays and proposal geometry. Synthetic passes preserve hidden helper materials. Memory language cues travel through a separate public channel. A covered bay intentionally changes the visible scene.

## Where to change the code

[build.mjs](../scripts/build.mjs) bundles Three.js, styles, notices, robot assets and the stress worker into `dist/robotics-arm-studio.html`. It adds the panel to `dist/armature-agent.html`, emits a DOM-free authoring module, schema and catalog, and builds the Node evaluator. The simulator fingerprint hashes Three.js and the worker bundle. Both standalone pages run offline with WebGL and enough memory for decoded assets and recordings. Edit source files and rebuild before testing.

| Change | Source entry points | Focused check after `npm run build` |
| --- | --- | --- |
| Add an entity or pocket array | [Library](../src/authoring/library.js), [catalog](../src/authoring/library-catalog.js), [collision and visual geometry](../src/simulation/objects.js), [imports](../src/authoring/import-assets.js) | `npm run test:library` |
| Add a skill or a condition | [Skills](../src/authoring/skills.js), [predicates](../src/authoring/predicates.js), [task runner](../src/authoring/task-runner.js), [condition editor](../src/authoring/condition-editor.js) | `npm run test:fastening` and `npm run test:agent` |
| Change project fields or operations | [Contract](../src/authoring/contract.js), [patches](../src/authoring/operations.js), [preflight](../src/authoring/preflight.js), [worker client](../src/authoring/evaluator.js) | `npm run test:contract` and `npm run test:experiment` |
| Change a robot or its contacts | [Models](../src/robots/models.js), [visuals](../src/robots/visuals.js), [URDF](../src/robots/urdf.js), [finger pads](../src/robots/finger-pads.js), [assets](../assets/) | `npm test` and `npm run test:contacts` |
| Change workspace controls or display | [Tabs](../src/ui/studio-tabs.js), [panels](../src/ui/tabs.js), [lighting](../src/scenes/lighting.js), [display](../src/scenes/studio-display.js) | `npm run test:ui` and `npm run test:display` |
| Change sensing or demonstrations | [Calibration](../src/sensors/calibration.js), [RGB](../src/sensors/cameras.js), [depth and labels](../src/sensors/depth.js), [teleoperation](../src/teleop/demonstrations.js), [LeRobot export](../src/export/lerobot.js) | `npm run test:browser` and `npm run test:dataset` |
| Change task families or stress trials | [Experiments](../src/experiments/), [memory protocol](../src/memory/protocol.js), [memory sidecars](../src/memory/export.js), [stress lab](../src/stress/lab.js) | `npm test` and `npm run test:stress-ui` |

For a new skill, add one successful example and one failure that reaches the right pose but violates the intended condition. Exercise both through the headless evaluator, then verify reset and replay in the browser. For a new backend, expose capabilities and reject unsupported configurations before stepping. Keep [phone pairing](../src/teleop/phone.js) optional because its service is external. See [validation](validation.md) for browser and dataset prerequisites.
