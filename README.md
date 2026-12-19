<h1 align="center">ARMATURE</h1>
<p align="center"><strong>An agent-native robotics simulator that runs in your browser.</strong><br>
Your coding agent can build a workcell, run the robot on a copy and use the first failed check to test a repair.</p>

<p align="center">
  <a href="https://arpitg1304.github.io/armature/"><strong>Open Studio</strong></a> &nbsp;·&nbsp;
  <a href="https://arpitg1304.github.io/armature/skydive/"><strong>Watch Skydive drive the arm</strong></a> &nbsp;·&nbsp;
  <a href="https://arpitg1304.github.io/armature/?view=photoreal">Open Photoreal</a> &nbsp;·&nbsp;
  <a href="#what-makes-armature-agent-native">Why agent-native?</a> &nbsp;·&nbsp;
  <a href="https://arpitg1304.github.io/armature/?example=missed-grasp">Fix a missed grasp</a> &nbsp;·&nbsp;
  <a href="#work-with-an-agent">Connect your agent</a> &nbsp;·&nbsp;
  <a href="docs/examples.md">Example prompts</a> &nbsp;·&nbsp;
  <a href="docs/README.md">Documentation</a> &nbsp;·&nbsp;
  <a href="docs/architecture.md">Architecture</a>
</p>

[![Skydive enters a motion sequence in Armature’s browser console and the simulated Panda sorts two cubes onto matching targets.](docs/media/skydive.gif)](https://arpitg1304.github.io/armature/skydive/)

**57 steps · 1 submission · 36.1 seconds of execution · 0 unintended grip losses**

Skydive used the on-screen controls to submit a complete motion plan. Armature solved the joint movements and checked both placements. The accelerated clip shows one run at 1× simulation speed. Execution time excludes planning and typing.

**[Watch the full demo](https://arpitg1304.github.io/armature/skydive/) · [Try it with Skydive](https://arpitg1304.github.io/armature/skydive/#try)**

## What makes Armature agent-native?

**The project is data the agent can read and edit.** The scene, task stages and success checks share a versioned JSON format across Studio and the [headless runner](docs/agent-authoring.md#headless-interface). A local coding agent can work through [six Studio tools](docs/agent-authoring.md#shared-studio-tools), also available over MCP.

| What the agent does | What you can inspect |
| --- | --- |
| Reads the current revision and searches for parts that fit the gripper | Object IDs, dimensions and camera calibration |
| Validates a proposed edit against that revision | A 3D preview, field changes and layout warnings |
| Runs a disposable copy and investigates a failure | The failed check, its simulation tick and recorded measurements |
| Proposes a Python policy change and compares it with the starter | A code diff, paired development results and an optional blind score |

You approve edits and runs separately. During a trial, the simulator executes the scripted stages or the approved policy. The agent can use the resulting evidence to decide what to try next.

[Try a failed grasp in your browser](https://arpitg1304.github.io/armature/?example=missed-grasp) · [Connect a local coding agent](#work-with-an-agent) · [Set up Python policy trials](docs/agent-authoring.md#run-a-python-policy-in-studio)

## Explore the kitting cell

[![Franka Panda over a brushed steel workbench with three colored connector blocks, matching targets and a rack of spare parts.](docs/media/photoreal-kitting.png)](https://arpitg1304.github.io/armature/?view=photoreal)

[Open this view in Studio](https://arpitg1304.github.io/armature/?view=photoreal) and press **Run task** to watch the Panda sort the blocks. Drag to orbit or zoom in on the gripper.

Studio rendered this image in the browser. **Snapshot** combines eight samples of the same pose in Photoreal mode. Switching [rendering profiles](docs/reference.md#rendering-quality) leaves the robot’s camera feeds and physics unchanged.

## Try an industrial workcell

![Franka Panda collects a powered driver, tightens four captive M10 bolts diagonally and returns the tool to its dock. Each bolt has its own progress indicator.](docs/media/fastening.gif)

*Four bolts, one driver, eleven stages. Panda picks up the tool, seats each bolt and returns it to the dock. [M10 project](examples/fasten-bolt.json) · 1,306 simulation ticks · 5× playback.*

[Open Studio](https://arpitg1304.github.io/armature/) in a WebGL browser. No install or account required.

1. Under **Setup → Presets → Robot & environment**, choose **Industrial workbench**.
2. Select **4 × M10 bolts**, then **Open task → Run task**. Watch the Panda tighten bolts in the order **1 → 4 → 2 → 3**.
3. Try [four M6 screws](examples/fasten-screw.json). Each screw takes four turns to close a 4 mm gap. The M10 bolts take six turns to close 9 mm.

The [fastening skill](docs/agent-authoring.md#robot-fastening) counts spindle rotation only while the bit is aligned and the grip is closed. It models an ideal latch and thread. It cannot predict torque, preload or grip reliability on hardware.

## Fix a missed grasp

**The layout passes. The grasp fails at tick 31.** Can you get both fingers onto the cube without moving it or relaxing the contact check?

1. [Open the challenge](https://arpitg1304.github.io/armature/?example=missed-grasp) and choose **Run challenge**. Watch the gripper and read the first failed check.
2. Choose **Change timeout from 1 to 10 s**, then **Run again**. The reference run finishes all six stages in **533 ticks**.
3. Choose **Undo** to reproduce the failure or **Export project** to keep the repair. Practice leaves your saved draft untouched.

Offline, append `?example=missed-grasp` to the standalone HTML address. You can also open [the project file](examples/missed-grasp.json) through **Setup → Composer → Open project** and edit the **Grasp** timeout in **Task builder**.

With a [local agent session](#work-with-an-agent), open the original [project](examples/missed-grasp.json) and ask your agent to find the repair.

> Run this project on a copy. Show me the first failed check and tick. Change one parameter, keep the geometry and success checks fixed, and compare both versions on two held-out trials. Show the evidence before I apply anything.

[Walk through preflight and repair](docs/examples.md#try-a-reproducible-failure-first) or [try a tighter packing challenge](#how-small-can-the-tray-be).

## Build a workcell in chat

Use [Codex in Studio or Claude Code in a terminal](#work-with-an-agent). The clips below use [scripted chat replies](docs/validation.md#reproduce-the-agent-workflow) for repeatability. Studio and the Python harness executed the recorded runs. Playback is accelerated.

> Build a Panda cell to sort red and blue cubes into matching zones.

![A user types a request in Studio's Agent workspace. Studio previews two cubes, matching zones and a 12-stage task. The user reviews the sequence, applies the edit and runs the Panda.](docs/media/authoring.gif)

The proposal adds two cubes, two matching zones and a 12-stage sequence. Review the changes before applying them.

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
| Screen-based control | Open **Teach → Pilot → Challenges**. Try [six exercises](docs/pilot.md) with a human or computer-use agent, replay the attempt and export its measured results. |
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

## Can one policy handle different part sizes?

The [mixed-width benchmark](benchmarks/README.md) generates four public Panda workcells with two to five cubes. The same policy must place and release every cube. Open a generated project in Studio to inspect its geometry, then score the Python policy with `rah bench run` in a matching Robotics Agent Harness checkout. The first track uses a noisy tracker and allows no resets.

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
