# MuJoCo Dynamics Studio

Open `dist/armature-dynamics.html` in Chrome. The local page contains the Studio renderer, the official MuJoCo 4.1.0 WebAssembly module and two compiled Menagerie scenes. After the build, the entire experiment runs locally in a browser worker with networking disabled. Python is needed only to compile the scenes and produce the example joint targets.

Dynamics Studio starts in Photoreal where supported. Choose **Performance** under **Workspace quality** if playback slows down. Changing quality leaves the MuJoCo worker and its timestep unchanged.

## First experiment

1. Choose Franka Panda or SO-101 and press **Run**. The demo sends joint targets at 30 Hz. MuJoCo advances the robot and the 60 g block at 480 Hz.
2. Pause during the lift. Use **Step** to advance one control tick. Compare the orbit, wrist and overhead views. The decorative kitting cell and its bins are visual only. The simulated scene contains the bench, robot, block and target. Viewer camera transforms come from MuJoCo. Studio supplies the shading and meshes.
3. Select **Joint targets** to reset and take manual control. Move a slider and press **Step** or **Run**. Joint angles are radians. Panda gripper width is in metres and the SO-101 gripper angle is in radians.
4. Pause and export the most recent 1,800 states as JSON. Each state includes the requested targets and a privileged frame with timing, actual joints, velocity, actuator torques, object and camera poses, contacts and model hash. Loads are solver estimates at the last substep. Poses use integrated joint positions. A finished command sequence does not imply that the block reached its goal.

This edition covers block transfer on two bench robots. Other tasks, including peg insertion, continue to use the standard Studio build. Use the native harness for policy evaluation and sensor images.

## Browser policy interface

Use the following in the Dynamics Studio console or from an automation script. Wait for each command and keep the UI paused while driving the worker.

```js
const sim = window.armature.dynamics;
await sim.ready;
const obs = await sim.reset("panda"); // or "so101"
const command = [...obs.q, obs.gripper].map((value, i) => {
  const [low, high] = sim.limits[i];
  return Math.max(low, Math.min(high, value));
});
const next = await sim.step(command);
console.log(next.step, next.stamp, next.tcp);
```

The returned observations contain robot ID, tick, seconds, joint angles and velocities, gripper position and TCP in metres in the Y-up world. Out-of-range targets are rejected. The page is a development tool with evaluator data visible to its owner. Use a separate policy process for blind evaluation. The existing top-level ARMATURE methods address the original simulator. Use the dedicated `dynamics` interface here.

## Build and verify

Use Node 22+, Chrome, and the sibling robotics-agent-skills checkout. Run `harness/bin/rah setup mujoco` there and verify that its Python runtime has MuJoCo 4.1.0. Override `RAH_MUJOCO_PYTHON`, `MENAGERIE_HOME` and `ROBOT_ENV_PROTOCOL_HOME` for other installations. The default locations are under `~/.cache/robot-harness`. Run these commands from ARMATURE.

```sh
npm ci
npm run build:dynamics
npm run test:dynamics
npm run test:mujoco
npm run test:native-viewer
npm run check:mujoco-parity
```

The dynamics build embeds compiled models, so keep it local. The standard `npm run build` creates the lighter Studio page with native state viewing support. The [worker API](../src/mujoco/README.md) supports other trusted model exports for the two bench robots. See [parity checks](mujoco-parity.md) for the tested motion, tolerances and limits.

## Visual assets

The SO-101 visuals use complete triangle sets for nine previously sampled meshes. The optional one-time conversion in `scripts/restore-so101.py` checks winding and vertex coordinates against the installed Menagerie STLs and only replaces matching 18,000-face samples. The indexed geometry retains micrometre precision. Robot articulation, collision shapes and inertia are unchanged. The corrected meshes affect Studio RGB output and occlusion for SO-101, so earlier pixel baselines for that robot may differ.
