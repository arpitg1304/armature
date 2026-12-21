# Dual Panda motion preview

Open **Setup → Presets → Robot & environment → Open dual Panda workcell**. The preview opens in a separate tab and leaves the current project alone.

For a local build on macOS, run these commands from the Armature repository.

```sh
npm run build
open dist/dual-panda.html
```

Keep the launcher next to `robotics-arm-studio.html`. The simulator also accepts `?example=dual-panda` directly.

## Try a coordinated move

1. Click **Run paired demo**. Both arms approach their rings, close in empty space, lift, bring the tools together, separate, release and return home.
2. Press **Esc** to stop both arms at their current pose. **Run paired demo** starts the sequence again from that pose.
3. Click **Home both arms**, select **Right arm**, enter X 180, Y 240 and Z 0, then click **Move to target**. Only the right arm should descend. Use **+** and **−** for 25 mm steps.
4. Close the gripper and switch to **Left arm**. The left gripper should still read 80 mm.

Both arms use the same world frame in millimetres with Y up. The solver targets a downward gripper orientation and interpolates in joint space, so the tool path can curve. The preview checks reach at the target and samples tool height and separation along each move. An invalid paired move leaves both arms in place.

This is a kinematic preview. The rings are visual guides. Link collisions, contact forces, object transfers and dual-arm policy execution are outside this preview.

Run `npm run test:dual` to exercise the model and offline UI with Chrome.
