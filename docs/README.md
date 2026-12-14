# Armature · Agent-native robotics

[Project home](../README.md) · [Open Studio](https://arpitg1304.github.io/armature/) · [Example prompts](examples.md) · [Architecture](architecture.md)

## From a chat request to a robot trial

Start with the [two-cube sorting demo](../README.md). Open the [Agent workspace](agent-authoring.md#try-the-agent-workspace), inspect a proposed layout and its task sequence, then test a copy. Connect the [Robotics Agent Harness](agent-authoring.md#run-a-python-policy-in-studio) to replace the scripted sequence with a restricted Python controller and inspect its decisions in replay.

## Choose a first run

| Goal | Start here | What to look for |
| --- | --- | --- |
| Use a local coding agent | [Chat with Codex](agent-authoring.md#chat-with-codex-inside-studio) or [terminal alternatives](agent-authoring.md#terminal-alternatives) | Inspect, preview, approve, run and diagnose |
| Review an agent's changes offline | [Try the Agent workspace](agent-authoring.md#try-the-agent-workspace) | A reversible proposal, a 3D comparison and a stage sequence |
| Evaluate a Python controller | [Run a Python policy](agent-authoring.md#run-a-python-policy-in-studio) | Which observations the policy received and which checks the evaluator applied |
| Run without the UI | [Headless interface](agent-authoring.md#headless-interface) | A project revision, diagnostics, manifest and measured outcome |
| Watch a robot complete a task | [Fasten a four-hole plate](examples.md#fasten-a-four-hole-plate) | Engagement, signed turns, remaining gap and tool return |
| Build a scene by hand | [Studio controls](reference.md) and [object library](agent-authoring.md#search-and-place-library-objects) | Fixed fixtures, moving parts, targets and collision shapes |

The hosted site follows the deployed branch. For examples from this checkout, run `npm ci` and `npm run build` in the repository root. Open `dist/robotics-arm-studio.html` and load an [example project](../examples/) in **Setup → Composer → Open project**.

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

## Develop and maintain

- [Architecture](architecture.md) follows data from a draft through a trial and explains the boundaries between the browser, local processes and the harness.
- [Validation](validation.md) maps checks to commands and describes the limits of the evidence.
- [Deployment](deployment.md) explains what goes into the standalone Pages site.
- [Memory research proposals](next-improvements.md) outline future experiments.
