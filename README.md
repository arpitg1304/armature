<h1 align="center">ARMATURE</h1>
<p align="center"><strong>An agent-native robotics simulator that runs in your browser.</strong><br>
Give your coding agent a robot and a task. Watch it run, inspect the first failure and test a fix on a copy.</p>

<p align="center">
  <a href="https://arpitg1304.github.io/armature/"><strong>Open Studio</strong></a> &nbsp;·&nbsp;
  <a href="#fix-a-missed-grasp">Fix a missed grasp</a> &nbsp;·&nbsp;
  <a href="#work-with-an-agent">Connect your agent</a> &nbsp;·&nbsp;
  <a href="docs/examples.md">Example prompts</a> &nbsp;·&nbsp;
  <a href="docs/README.md">Documentation</a> &nbsp;·&nbsp;
  <a href="docs/architecture.md">Architecture</a>
</p>

![Franka Panda collects a powered driver, tightens four captive M10 bolts diagonally and returns the tool to its dock. Each bolt has its own progress indicator.](docs/media/fastening.gif)

*Four bolts, one driver, eleven stages. Panda picks up the tool, seats each bolt and returns it to the dock. [M10 project](examples/fasten-bolt.json) · 1,306 simulation ticks · 5× playback.*

## Try an industrial workcell

[Open Studio](https://arpitg1304.github.io/armature/) in a WebGL browser. No install or account required.

1. Under **Setup → Presets → Robot & environment**, choose **Industrial workbench**.
2. Select **4 × M10 bolts**, then **Open task → Run task**. Watch the Panda tighten bolts in the order **1 → 4 → 2 → 3**.
3. Try [four M6 screws](examples/fasten-screw.json). Each screw takes four turns to close a 4 mm gap. The M10 bolts take six turns to close 9 mm.

The [fastening skill](docs/agent-authoring.md#robot-fastening) counts spindle rotation only while the bit is aligned and the grip is closed. It models an ideal latch and thread. It cannot predict torque, preload or grip reliability on hardware.

## Fix a missed grasp

**The layout passes. The grasp fails at tick 31.** Can you get both fingers onto the cube without moving it or relaxing the contact check?

1. Save [missed-grasp.json](https://raw.githubusercontent.com/arpitg1304/armature/main/examples/missed-grasp.json) to your computer. In [Studio](https://arpitg1304.github.io/armature/), choose **Setup → Composer → Open project** and select the file.
2. In **Task builder**, choose **Resume** or **Run task**. Watch the first stage and read the failed check.
3. Expand **Pick & place** if needed. Select **Grasp**, change **Timeout** from **1** to **10** seconds, choose **Apply stage**, then run again. The reference run finishes all six stages in **533 ticks**.

With a [local agent session](#work-with-an-agent), open the original [project](examples/missed-grasp.json) and ask your agent to find the repair.

> Run this project on a copy. Show me the first failed check and tick. Change one parameter, keep the geometry and success checks fixed, and compare both versions on two held-out trials. Show the evidence before I apply anything.

[Walk through preflight and repair](docs/examples.md#try-a-reproducible-failure-first) or [try a tighter packing challenge](#how-small-can-the-tray-be).

## Build a workcell in chat

Use [Codex in Studio or Claude Code in a terminal](#work-with-an-agent). The clips below use [scripted chat replies](docs/validation.md#reproduce-the-agent-workflow) for repeatability. Studio and the Python harness executed the recorded runs. Playback is accelerated.

> Build a Panda cell to sort red and blue cubes into matching zones.

![A user types a request in Studio's Agent workspace. Studio previews two cubes, matching zones and a 12-stage task. The user reviews the sequence, applies the edit and runs the Panda.](docs/media/authoring.gif)

**The scene and the task are both editable by an agent.** Your coding agent can inspect the current project, search for parts, propose an edit and test a copy. You review the 3D changes and the sequence before applying them. If a grasp fails, the agent can read the failed check and simulation tick, change one parameter and try again.

## Give the same robot a Python policy

This step requires [local Python setup](docs/agent-authoring.md#run-a-python-policy-in-studio) with Python 3.10+ and a Robotics Agent Harness checkout on macOS or Linux.

> Write a Python policy. Track both cubes, check the grip and slow down before release.

![A second chat request opens a Python diff. The user accepts the draft and approves a trial. Studio replays both transfers alongside their Python steps and measured result.](docs/media/policy.gif)

The [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills) ran the revised tracker policy on a copy of the same workcell. Both cubes passed the placement and release checks in **937 ticks**, with **8.2 mm** worst placement error. Select a step in the replay to inspect the corresponding Python line or tracker reading.

## Build locally

For a standalone copy, choose **Tools → About this simulation → Download standalone HTML** in Studio. To build from source, use **Node.js 22+** from the repository root.

```sh
npm ci
npm run build
```

Open `dist/robotics-arm-studio.html` for the simulator or `dist/armature-agent.html` for the offline proposal editor. In the editor, choose **Preview example** to review a two-block sorting task in 3D before applying it. Both files work offline.

### Work with an agent

Install and sign in to your preferred CLI, then choose a session.

| Command | Where you chat |
| --- | --- |
| `npm run studio -- codex` | Inside the Studio Agent panel |
| `npm run studio -- codex --terminal` | Codex in your terminal |
| `npm run studio -- claude` | Claude Code in your terminal |

Open the private link printed in your terminal. Try the sorting prompt above, then ask your agent to investigate a failure.

> Run the sort on a copy. If a grasp fails, show me the first failed check and its tick. Test one repair without changing the success conditions. If it passes, show me the final placement checks.

Review **Before → Changes → After**. You decide whether to apply the edit and when to run it. Messages go to the selected provider. Read the [access and approval guide](docs/agent-authoring.md#chat-with-codex-inside-studio) before sharing a project. Export the project before closing the session.

The local companion uses the [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills) to [run restricted Python](docs/agent-authoring.md#run-a-python-policy-in-studio) on Panda tracker pick-and-place tasks and [compare policies](docs/agent-authoring.md#compare-python-policies) on matched seeds.

## How small can the tray be?

![Panda moves a 40 mm cube into a shallow tray while the workcell tracks the lift and release.](docs/media/packing.gif)

*[Precision packing](examples/precision-packing.json) at 3× speed. A successful release requires contact with the tray and a settled cube.*

Download the project JSON and open it through **Setup → Composer → Open project**. In **Task builder**, expand **Pick & place** and inspect **Release & settle → Stage conditions**. Now try a smaller tray. Can the gripper still release the cube without hitting a wall?

| To explore | Start here |
| --- | --- |
| Layout and clearance | Browse [191 parts and fixtures](docs/agent-authoring.md#search-and-place-library-objects), import a mesh or [machine a pocket array](docs/agent-authoring.md#machined-fixtures-and-array-loading). |
| Demonstrations | Use **Teach** for manual control. Record an episode, scrub the replay and [check the exported dataset](docs/validation.md#independent-dataset-checks). |
| Failure analysis | Reproduce [a missed grasp](docs/examples.md#try-a-reproducible-failure-first), inspect the first failed check and compare a repair across seeds. |
| Perception | Calibrate [project cameras](docs/agent-authoring.md#save-and-edit-camera-calibration) or try [a pick with RGB-D alone](docs/examples.md#pick-a-block-with-rgb-d-alone). |

## Reproduce the fastening run without a browser

```sh
node -p 'JSON.stringify({op:"run", project:require("./examples/fasten-bolt.json")})' \
  | node dist/armature-experiment.mjs > dist/fastening-run.json

node -p 'require("./dist/fastening-run.json").result.checks'
```

The [headless runner](docs/agent-authoring.md#headless-interface) reports the parked driver and six turns at each seat. The JSON also includes stage events, diagnostics and a run manifest. Studio and Node share the [project schema and capability catalog](docs/agent-authoring.md#read-and-validate-v1).

## Choose a simulation path

| Environment | Robots and scope |
| --- | --- |
| **Studio** | Franka Panda, SO-101, UR5e and xArm 6. Velocity-limited kinematic servos and Cannon-es contacts by default. An experimental constraint-dynamics mode is available for Panda. |
| **[Dynamics Studio](docs/dynamics-studio.md)** | Separate offline MuJoCo WebAssembly build for Panda and SO-101 block transfers. Includes joint control and state inspection. |
| **[Native MuJoCo](docs/mujoco-parity.md)** | The harness runs native physics and can stream frames to Studio for inspection. |

Studio uses approximate collision geometry. Some kitting-cell scenery is visual only. A pass means the simulated run met the project’s success conditions. Hardware performance and sim-to-real transfer require independent validation.

## Develop and verify

Edit `src/` and rebuild. Run `npm test` for core checks and `npm run test:fastening` with Chrome installed for the driver examples, failure cases and replay.

[Architecture](docs/architecture.md) · [Workspace and physics reference](docs/reference.md) · [Validation](docs/validation.md) · [Deployment](docs/deployment.md) · [All documentation](docs/README.md)

## License

Copyright © 2026 Arpit Gupta. [GNU GPL v3.0 only](LICENSE), without warranty. Bundled dependencies and robot assets retain their own licenses. The standalone page includes the application license and [third-party notices](assets/third-party-notices.json).
