<h1 align="center">ARMATURE</h1>

<p align="center">
  <strong>A browser robotics simulator built for AI agents.</strong><br>
  Describe a workcell in chat, watch the robot try it and give your agent the first failed check.
</p>

<p align="center">
  <a href="https://arpitg1304.github.io/armature/?view=photoreal"><strong>Open Studio</strong></a> &nbsp; · &nbsp;
  <a href="https://arpitg1304.github.io/armature/?example=missed-grasp">Fix a missed grasp</a> &nbsp; · &nbsp;
  <a href="docs/README.md">Documentation</a>
</p>

<a href="https://arpitg1304.github.io/armature/?view=photoreal">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/photoreal-kitting.png">
    <img width="100%" src="docs/media/kitting.webp" alt="A simulated Franka Panda transfers three connector blocks onto matching color targets in the kitting cell.">
  </picture>
</a>
<p align="center"><em>Accelerated recording from Studio. Open the cell and press <strong>Run task</strong> to try it in your browser.</em></p>

## Fix a missed grasp

The cube is within reach. The gripper is closing in. Why does the task fail?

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
