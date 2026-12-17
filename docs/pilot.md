# Pilot a simulated Panda

Build Studio with `npm ci` and `npm run build`. Open `dist/robotics-arm-studio.html` in a WebGL browser. Append `?example=pilot-transfer` to the address and press Enter. The exercise opens **Teach → Pilot** with a single cube and a matching square.

## Make a transfer

1. Choose **10 mm** for the approach. Move the gripper above the cube using X and Z. Use the overhead and wrist views to check alignment. Click either preview to enlarge it.
2. Lower with **↓ −Y**. Switch to **5 mm** or **1 mm** for small corrections. Directions follow the world axes even if you orbit the camera.
3. Choose **Close**. Watch for contact on both fingers. Lift with **↑ +Y** and check that the cube follows.
4. Move above the square, lower the cube and choose **Open**. The simulator checks the position, speed and open gripper for 15 consecutive ticks. Choose **Reset** to start again.

Each click requests one movement. The pose readout shows the actual tool position in millimetres. The controller can stop short at a workspace or joint limit. Simulation pauses between commands. **Esc** interrupts an active move.

## Try a screen-based operator

Open the exercise first. Give your computer-use agent the following instruction.

> Use only the visible Pilot controls and camera views. Pick up the cube, move it to the matching square and release it. Wait for each motion to finish. Check that the cube rises with the gripper. Report the final message. Stop if you need a reset or manual help.

This is a simulation exercise. The browser test uses a fixed sequence of clicks to check the controls and physics. A computer-use evaluation would also need a record of the operator, interventions and allowed observations.
