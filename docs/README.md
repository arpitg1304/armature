# Armature · Agent-native robotics

[Project home](../README.md) · [Open Studio](https://arpitg1304.github.io/armature/) · [Example prompts](examples.md) · [Architecture](architecture.md)

## From a chat request to a robot trial

Follow the [two-cube walkthrough](demos.md#build-a-workcell-in-chat) from chat to a Python policy, or [start with a failed grasp](demos.md#fix-a-missed-grasp). Open the [Agent workspace](agent-authoring.md#try-the-agent-workspace), inspect a proposed layout and its task sequence, then test a copy. Connect the [Robotics Agent Harness](agent-authoring.md#run-a-python-policy-in-studio) to replace the scripted sequence with a restricted Python controller and inspect its decisions in replay.

## Choose a first run

| Goal | Start here | What to look for |
| --- | --- | --- |
| Replay a policy repair | [Watch the film](media/policy-repair.mp4) or [run the saved edits](../benchmarks/repair/README.md) | A missed grasp, two Python edits and scores on four public layouts |
| Coordinate two Panda arms | [Dual Panda preview](dual-panda.md) | Independent controls and a synchronized motion sequence |
| Use a local coding agent | [Chat with Codex](agent-authoring.md#chat-with-codex-inside-studio) or [terminal alternatives](agent-authoring.md#terminal-alternatives) | Inspect, preview, approve, run and diagnose |
| Review an agent's changes offline | [Try the Agent workspace](agent-authoring.md#try-the-agent-workspace) | A reversible proposal, a 3D comparison and a stage sequence |
| Evaluate a Python controller | [Run a Python policy](agent-authoring.md#run-a-python-policy-in-studio) | Which observations the policy received and which checks the evaluator applied |
| Run without the UI | [Headless interface](agent-authoring.md#headless-interface) | A project revision, diagnostics, manifest and measured outcome |
| Watch a robot complete a task | [Fasten a four-hole plate](examples.md#fasten-a-four-hole-plate) | Engagement, signed turns, remaining gap and tool return |
| Build a scene by hand | [Studio controls](reference.md) and [object library](agent-authoring.md#search-and-place-library-objects) | Fixed fixtures, moving parts, targets and collision shapes |

## Run offline

For a standalone copy, choose **Tools → About this simulation → Download standalone HTML** in Studio. To build from source, use **Node.js 22+** from the repository root.

```sh
npm ci
npm run build
```

Open `dist/robotics-arm-studio.html` for the simulator or `dist/armature-agent.html` for the offline proposal editor. In the editor, choose **Preview example** to review a two-block sorting task in 3D before applying it. Both files work offline.

To load an [example project](../examples/), choose **Setup → Composer → Open project** in Studio. For live chat, [start a local session](demos.md#work-with-an-agent).

## Explore Studio

| To explore | Start here |
| --- | --- |
| Layout and clearance | Browse [207 parts and fixtures](agent-authoring.md#search-and-place-library-objects), import a mesh or [machine a pocket array](agent-authoring.md#machined-fixtures-and-array-loading). |
| Screen-based control | Open **Teach → Pilot → Challenges**. Try [six exercises](pilot.md) with a human or computer-use agent, replay the attempt and export its measured results. |
| Demonstrations | Use **Teach** for manual control. Record an episode, scrub the replay and [check the exported dataset](validation.md#independent-dataset-checks). |
| Checkpoint branching | Open **Skill Stress Lab → Branch from checkpoint** to [compare 27 lift and placement policies](checkpoints.md) from the same grasp and test the winner on fresh seeds. |
| Failure analysis | Reproduce [a missed grasp](examples.md#try-a-reproducible-failure-first), inspect the first failed check and compare a repair across seeds. |
| Perception | Calibrate [project cameras](agent-authoring.md#save-and-edit-camera-calibration) or try [a pick with RGB-D alone](examples.md#pick-a-block-with-rgb-d-alone). |
| Computer use | [Watch Skydive sort two cubes](demos.md#drive-the-arm-from-the-screen) and try the same challenge. |
| Rendering | [Explore the kitting cell](demos.md#explore-the-kitting-cell) and compare rendering profiles. |

## Read a run

1. **Inspect the scene.** Check [dimensions and slot geometry](agent-authoring.md#machined-fixtures-and-array-loading), [camera calibration](agent-authoring.md#save-and-edit-camera-calibration) and the [kitting cell's visual fixtures](kitting-cell.md).
2. **Check the task.** Read the [stage conditions](agent-authoring.md#edit-scripted-stage-conditions) and run [preflight](agent-authoring.md#preflight-and-trials). A reachable waypoint can still lead to a failed grasp.
3. **Check the evidence.** For a failed trial, start at the first failed condition. For a successful one, read the final checks. In the [fastening example](agent-authoring.md#robot-fastening), zero gap means the ideal thread reached its stop. No torque or preload is inferred.

## Choose the physics and evaluation path

| Path | What it covers | Guide |
| --- | --- | --- |
| Standard Studio and scripted headless runs | Cannon contacts, robot control, task checks and scripted process models | [Simulation reference](reference.md) |
| Dynamics Studio | Offline MuJoCo worker with a limited set of compiled scenes | [Build and run Dynamics Studio](dynamics-studio.md) |
| Native and browser MuJoCo comparison | Replay the same commands from matched initial states | [Parity method and tolerances](mujoco-parity.md) |
| Robotics Agent Harness (RAH) | Author projects, run trusted policies, inspect traces and evaluate trials | [Companion checkout](https://github.com/arpitg1304/robotics-agent-skills/tree/main/harness) |

Standard Studio supports Franka Panda, SO-101, UR5e and xArm 6. It uses velocity-limited kinematic servos and Cannon-es contacts by default. Panda also has an experimental constraint-dynamics mode. Dynamics Studio supports Panda and SO-101 block transfers.

## Can one policy handle different part sizes?

The [mixed-width benchmark](../benchmarks/README.md) generates four public Panda workcells with two to five cubes. The same policy must place and release every cube. Open a generated project in Studio to inspect its geometry, then score the Python policy with `rah bench run` in a matching Robotics Agent Harness checkout. The first track uses a noisy tracker and allows no resets.

## Develop and maintain

Edit `src/` and rebuild. Run `npm test` for core checks and `npm run test:fastening` with Chrome installed for the driver examples, failure cases and replay.

- [Architecture](architecture.md) follows data from a draft through a trial and explains the boundaries between the browser, local processes and the harness.
- [Validation](validation.md) maps checks to commands and describes the limits of the evidence.
- [Deployment](deployment.md) explains what goes into the standalone Pages site.
- [Memory research proposals](next-improvements.md) outline future experiments.
