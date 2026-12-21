<h1 align="center">ARMATURE</h1>

<p align="center">
  <strong>A browser robotics simulator built for AI agents.</strong><br>
  Build a workcell in chat, run a Python policy and trace a missed grasp to the line that failed.
</p>

<p align="center">
  <a href="https://arpitg1304.github.io/armature/?view=photoreal"><strong>Open Studio</strong></a> &nbsp; · &nbsp;
  <a href="docs/media/policy-repair.mp4">Watch the repair · 50s</a> &nbsp; · &nbsp;
  <a href="benchmarks/repair/README.md">Reproduce the run</a> &nbsp; · &nbsp;
  <a href="docs/README.md">Documentation</a>
</p>

<p align="center">
  <a href="docs/media/policy-repair.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/policy-repair.jpg">
      <img width="848" src="docs/media/policy-repair.gif" alt="A Panda misses a block, Codex edits the Python grasp and transfer steps between runs, and the policy passes all four development layouts.">
    </picture>
  </a>
</p>

At tick 114, the Panda stopped with its jaws **36 mm** apart around a **32 mm** block. Armature recorded the failed hold. The [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills/tree/main/harness) gave Codex the evidence to edit the Python policy between trials.

A [grasp retry](benchmarks/repair/retry.py) took the policy from **0/4 to 3/4**. The last layout missed the placement tolerance by 0.3 mm. A [higher transfer path](benchmarks/repair/clearance.py) brought it to **4/4**. These are four public development layouts in simulation. The preview runs at 4×. [Watch all 50 seconds](docs/media/policy-repair.mp4).

## Explore Studio

| Try it | What you can do |
| --- | --- |
| [Open the kitting cell](https://arpitg1304.github.io/armature/?view=photoreal) | Press **Run task** to watch the built-in controller sort three parts. [Preview the cell](docs/media/kitting.webp) |
| [Chat with an agent](#work-with-an-agent) | Review a proposed scene, task and [Python controller](docs/agent-authoring.md#run-a-python-policy-in-studio). |
| [Build a fixture](docs/agent-authoring.md#machined-fixtures-and-array-loading) | Choose from [207 parts and fixtures](docs/agent-authoring.md#search-and-place-library-objects) and check fit before a run. |
| [Branch from a checkpoint](docs/checkpoints.md) | Compare alternative motions from a recorded grasp. |
| [Coordinate two Pandas](docs/dual-panda.md) | Try the kinematic preview with independent grippers and synchronized motion. |
| [Drive the robot through the screen](#can-an-agent-use-just-the-screen) | Watch Skydive use Pilot or try the same exercise yourself. |

## Fix a missed grasp

Try a different failure in the browser. The gripper is closing in on the cube when the scripted task stops.

[Run the challenge](https://arpitg1304.github.io/armature/?example=missed-grasp) and watch what happens at **tick 31**. You can try it without an account or a local agent.

<details>
<summary>See the repair and the result</summary>

The grasp stage times out before both fingers make contact. Choose **Change timeout from 1 to 10 s**, then **Run again**. The reference run passes all six stages in 533 ticks. The cube, gripper and contact check stay exactly the same.

[Give the original failure to a coding agent](docs/demos.md#fix-a-missed-grasp) and ask it to compare the two versions on held-out trials.

</details>

## What makes Armature agent-native?

Your agent can change the workcell and test its own changes. One [versioned project](docs/agent-authoring.md#read-and-validate-v1) describes the parts, robot, task stages and success checks. Studio and the [headless runner](docs/agent-authoring.md#headless-interface) use the same file.

> Build a Panda cell to sort red and blue cubes into matching zones.

![Studio turns a chat request into a 3D preview and a 12-stage task. The user reviews the changes and runs the robot.](docs/media/authoring.gif)

*This accelerated walkthrough uses [scripted chat replies](docs/validation.md#reproduce-the-agent-workflow). Studio executes the task.*

You review the proposed changes and approve runs separately. The agent can test a copy, read the first failed check and its measurements, then test a repair against the same criteria. You can also [replace the scripted stages with a Python policy](docs/demos.md#give-the-same-robot-a-python-policy) and trace a movement back to the line of code that chose it.

## Work with an agent

With Node.js 22+ and a signed-in Codex CLI, run these commands from the repository root.

```sh
npm ci
npm run studio -- codex
```

Open the private link printed in your terminal, select **Agent** and try the sorting prompt above. Messages go to your [configured provider](docs/agent-authoring.md#chat-with-codex-inside-studio).

[Claude Code and terminal setup](docs/demos.md#work-with-an-agent) · [MCP tools](docs/agent-authoring.md#shared-studio-tools) · [Example prompts](docs/examples.md)

## Can an agent use just the screen?

[![Skydive submits a motion sequence through Pilot and the Panda sorts two cubes onto matching targets.](docs/media/skydive.gif)](https://arpitg1304.github.io/armature/skydive/)

Skydive used the on-screen **Pilot** controls to submit **57 motion steps in one batch**. Armature solved the joint movements and verified both placements in 36.1 seconds of execution, excluding planning and typing.

*The clip shows one accelerated run. [Watch the full video](https://arpitg1304.github.io/armature/skydive/) or [try it with Skydive](https://arpitg1304.github.io/armature/skydive/#try).*

## Build locally

Run `npm ci` and `npm run build`, then open `dist/robotics-arm-studio.html` offline. [Explore the demo projects](docs/demos.md) or [inspect the architecture](docs/architecture.md).

Studio uses Cannon-es contacts and approximate collision shapes. [MuJoCo runs separately](docs/README.md#choose-the-physics-and-evaluation-path). A passing simulation alone cannot establish hardware performance.

## License

Copyright © 2026 Arpit Gupta. [GNU GPL v3.0 only](LICENSE), without warranty. Bundled dependencies and robot assets retain their own licenses. The standalone page includes the application license and [third-party notices](assets/third-party-notices.json).
