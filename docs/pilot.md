# Pilot a simulated Panda

Build Studio with `npm ci` and `npm run build`. Open `dist/robotics-arm-studio.html` in a WebGL browser. Append `?example=pilot-transfer` to the address and press Enter. The exercise opens **Teach → Pilot** with a single cube and a matching square.

## Choose a movement

- **Go** moves a single axis to an absolute position. Type a destination in millimetres in the X, Y or Z row and press Enter or choose **Go**. For example, if Y reads 320, entering 100 lowers the tool by 220 mm. A command can travel up to 400 mm.
- **±** moves relative to the current position. Use 50 or 100 mm for travel and 1, 5 or 10 mm for fine adjustments.
- **Esc** interrupts motion. The simulation pauses between commands. Aim for clear paths. Pilot checks reach and joint limits but does not plan around obstacles.

A long empty move requests up to 120 mm/s. The last 20 mm and moves started with both fingers in contact use up to 60 mm/s. Read the actual position in each axis row after a move. The tool can stop short of the request.

## Make a transfer

1. Use the overhead and wrist previews to align the tool above the cube. The arrows indicate the world directions toward the right and top of the image. An oblique view can show **angled**. The number after **t** is the capture tick. If a frame is stale, wait for it to refresh before moving. Click either image to enlarge it.
2. Lower with **−Y**, then choose **Close**. Check for contact on both fingers and verify the cube rises when you lift with **+Y**.
3. Travel over the square, lower the cube and choose **Open**. The simulator checks position, speed and gripper opening for 15 consecutive ticks. The bottom panel shows the current objective and verified outcome.
4. Compare the command count and elapsed time above the axes. The timer starts with the first accepted command and includes pauses until the episode ends. A destination and a gripper action each count as one command. Typing and selecting a step size are excluded. **Reset** clears the measurements.

The offline browser regression exercises two ways through the default scene. Using 10 mm steps took 70 commands and 399 simulated ticks. Entering axis destinations took seven commands and 330 ticks. These are fixed test sequences. Computer-use agents can choose different paths and take longer to observe and type.

## Try a screen-based operator

Open the exercise first. Give your computer-use agent the following instruction.

> Use only the visible Pilot controls and camera views. Pick up the cube, move it to the matching square and release it. Prefer Go with absolute millimetres for long moves. Use small steps to correct alignment. Wait for each motion to finish. Check that the cube rises with the gripper. Report the final message, command count and time. Stop if you need a reset or manual help.

This is a simulation exercise. The browser test uses a fixed sequence of clicks to check the controls and physics. A computer-use evaluation would also need a record of the operator, interventions and allowed observations.
