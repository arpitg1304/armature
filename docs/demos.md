# Armature walkthroughs

[Documentation](README.md) · [Open Studio](https://arpitg1304.github.io/armature/) · [Project files](../examples/)

| Try it | What you’ll learn |
| --- | --- |
| [Missed grasp](#fix-a-missed-grasp) | Identify the first failed condition and retest one edit. |
| [Two-cube sort](#work-with-an-agent) | Review an agent’s proposal and inspect a Python controller in replay. |
| [Skydive](#drive-the-arm-from-the-screen) | Drive the arm through the visible controls. |
| [Kitting cell](#explore-the-kitting-cell) | Inspect a browser render up close. |
| [Fastening](#try-an-industrial-workcell) | Check spindle turns in Studio and headless Node. |
| [Precision packing](#how-small-can-the-tray-be) | Find the clearance needed to release a part. |

## Fix a missed grasp

**The layout passes. The grasp fails at tick 31.** Can you get both fingers onto the cube without moving it or relaxing the contact check?

1. [Open the challenge](https://arpitg1304.github.io/armature/?example=missed-grasp) and choose **Run challenge**. Watch the gripper and read the first failed check.
2. Choose **Change timeout from 1 to 10 s**, then **Run again**. The reference run finishes all six stages in **533 ticks**.
3. Choose **Undo** to reproduce the failure or **Export project** to keep the repair. Practice leaves your saved draft untouched.

Offline, append `?example=missed-grasp` to the standalone HTML address. You can also open [the project file](../examples/missed-grasp.json) through **Setup → Composer → Open project** and edit the **Grasp** timeout in **Task builder**.

With a [local agent session](#work-with-an-agent), open the original [project](../examples/missed-grasp.json) and ask your agent to find the repair.

> Run this project on a copy. Show me the first failed check and tick. Change one parameter, keep the geometry and success checks fixed, and compare both versions on two held-out trials. Show the evidence before I apply anything.

[Walk through preflight and repair](examples.md#try-a-reproducible-failure-first) or [try a tighter packing challenge](#how-small-can-the-tray-be).

## Work with an agent

From the repository root, run `npm ci` with Node.js 22+. Install and sign in to your preferred CLI, then choose a session.

| Command | Where you chat |
| --- | --- |
| `npm run studio -- codex` | Inside the Studio Agent panel |
| `npm run studio -- codex --terminal` | Codex in your terminal |
| `npm run studio -- claude` | Claude Code in your terminal |

Open the private link printed in your terminal. Use the [sorting prompt](#build-a-workcell-in-chat) to propose your first project.

Review **Before → Changes → After**. You decide whether to apply the edit and when to run it. Messages go to the selected provider. Read the [access and approval guide](agent-authoring.md#chat-with-codex-inside-studio) before sharing a project. Export the project before closing the session.

The local companion uses the [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills) to [run restricted Python](agent-authoring.md#run-a-python-policy-in-studio) on Panda tracker pick-and-place tasks and [compare policies](agent-authoring.md#compare-python-policies) on matched seeds.

## Build a workcell in chat

Use [Codex in Studio or Claude Code in a terminal](#work-with-an-agent). The sorting and policy clips use [scripted chat replies](validation.md#reproduce-the-agent-workflow) for repeatability. Studio and the Python harness executed the recorded runs. Playback is accelerated.

> Build a Panda cell to sort red and blue cubes into matching zones.

![A user types a request in Studio's Agent workspace. Studio previews two cubes, matching zones and a 12-stage task. The user reviews the sequence, applies the edit and runs the Panda.](media/authoring.gif)

The proposal adds two cubes, two matching zones and a 12-stage sequence. After reviewing the changes, ask for a trial.

> Run the sort on a copy. If a grasp fails, show me the first failed check and its tick. Test one repair without changing the success conditions. If it passes, show me the final placement checks.

## Give the same robot a Python policy

This step requires [local Python setup](agent-authoring.md#run-a-python-policy-in-studio) with Python 3.10+ and a Robotics Agent Harness checkout on macOS or Linux.

> Write a Python policy. Track both cubes, check the grip and slow down before release.

![A second chat request opens a Python diff. The user accepts the draft and approves a trial. Studio replays both transfers alongside their Python steps and measured result.](media/policy.gif)

The [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills) ran the revised tracker policy on a copy of the same workcell. Both cubes passed the placement and release checks in **937 ticks**, with **8.2 mm** worst placement error. Select a step in the replay to inspect the corresponding Python line or tracker reading.

## Drive the arm from the screen

[![Skydive enters a motion sequence in Armature’s browser console and the simulated Panda sorts two cubes onto matching targets.](media/skydive.gif)](https://arpitg1304.github.io/armature/skydive/)

**57 steps · 1 submission · 36.1 seconds of execution · 0 unintended grip losses**

Skydive used the on-screen controls to submit a complete motion plan. Armature solved the joint movements and checked both placements. The accelerated clip shows one run at 1× simulation speed. Execution time excludes planning and typing.

**[Watch the full demo](https://arpitg1304.github.io/armature/skydive/) · [Try it with Skydive](https://arpitg1304.github.io/armature/skydive/#try)**

## Explore the kitting cell

[![Franka Panda over a brushed steel workbench with three colored connector blocks, matching targets and a rack of spare parts.](media/photoreal-kitting.png)](https://arpitg1304.github.io/armature/?view=photoreal)

[Open this view in Studio](https://arpitg1304.github.io/armature/?view=photoreal) and press **Run task** to watch the Panda sort the blocks. Drag to orbit or zoom in on the gripper.

Studio rendered this image in the browser. **Snapshot** combines eight samples of the same pose in Photoreal mode. Switching [rendering profiles](reference.md#rendering-quality) leaves the robot’s camera feeds and physics unchanged.

## Try an industrial workcell

![Franka Panda collects a powered driver, tightens four captive M10 bolts diagonally and returns the tool to its dock. Each bolt has its own progress indicator.](media/fastening.gif)

*Four bolts, one driver, eleven stages. Panda picks up the tool, seats each bolt and returns it to the dock. [M10 project](../examples/fasten-bolt.json) · 1,306 simulation ticks · 5× playback.*

[Open Studio](https://arpitg1304.github.io/armature/) in a WebGL browser. No install or account required.

1. Under **Setup → Presets → Robot & environment**, choose **Industrial workbench**.
2. Select **4 × M10 bolts**, then **Open task → Run task**. Watch the Panda tighten bolts in the order **1 → 4 → 2 → 3**.
3. Try [four M6 screws](../examples/fasten-screw.json). Each screw takes four turns to close a 4 mm gap. The M10 bolts take six turns to close 9 mm.

The [fastening skill](agent-authoring.md#robot-fastening) counts spindle rotation only while the bit is aligned and the grip is closed. It models an ideal latch and thread. It cannot predict torque, preload or grip reliability on hardware.

## Reproduce the fastening run without a browser

[Build locally](../README.md#build-locally), then run these commands from the repository root.

```sh
node -p 'JSON.stringify({op:"run", project:require("./examples/fasten-bolt.json")})' \
  | node dist/armature-experiment.mjs > dist/fastening-run.json

node -p 'require("./dist/fastening-run.json").result.checks'
```

The [headless runner](agent-authoring.md#headless-interface) reports the parked driver and six turns at each seat. The JSON also includes stage events, diagnostics and a run manifest. Studio and Node share the [project schema and capability catalog](agent-authoring.md#read-and-validate-v1).

## How small can the tray be?

![Panda moves a 40 mm cube into a shallow tray while the workcell tracks the lift and release.](media/packing.gif)

*[Precision packing](../examples/precision-packing.json) at 3× speed. A successful release requires contact with the tray and a settled cube.*

Download the project JSON and open it through **Setup → Composer → Open project**. In **Task builder**, expand **Pick & place** and inspect **Release & settle → Stage conditions**. Now try a smaller tray. Can the gripper still release the cube without hitting a wall?
