# Pilot a simulated Panda

Build Studio with `npm ci` and `npm run build`. Open `dist/robotics-arm-studio.html` in a WebGL browser. Append `?example=pilot-transfer` to the address and press Enter. The exercise opens **Teach → Pilot** with a single cube and a matching square.

## Pick a challenge

Open **Teach → Pilot → Challenges**. Select an exercise, mode and operator, then choose **Start challenge**. Each attempt starts a fresh Panda simulation. You can also append a query to the standalone file address to open in practice mode.

| Exercise | Query | Goal |
| --- | --- | --- |
| Single cube | `?example=pilot-transfer` | Move one cube to its target and release it. |
| Colour sorting | `?example=pilot-sort` | Match two cubes to their coloured squares. |
| Precision tray | `?example=pilot-tray` | Lift the cube, place it upright, release and withdraw. |
| Clear the divider | `?example=pilot-divider` | Deliver the cube without touching the divider or dropping the cube. Withdraw after release. |
| Three-block tower | `?example=pilot-stack` | Stack orange, blue and green in order from the bottom. |
| Peg insertion | `?example=pilot-peg` | Seat the peg in the socket and release it. The simulator checks depth, alignment and tilt. |

**Practice** allows resets. Resetting after a command saves the previous attempt with a reset outcome. Choose **Log help** whenever another person or agent intervenes.

**Screen only** allows up to 120 accepted commands and 1,800 simulation ticks. Use the visible Pilot controls, readouts and camera views. You may pause and inspect the scene between commands. The trial disables reset, scripted playback controls and external stepping. Logging help ends the trial as assisted. Choose **End** while paused to stop early.

Operator identity and assistance are self-reported. Screen mode runs in the same browser as the evaluator. Developer tools, page scripting, simulator APIs, solution scripts and outside advice are out of bounds for a screen-only evaluation. The page cannot independently detect all such access. These fixed exercises are for repeatable comparisons in simulation.

## Drive from the keyboard

The first field in **World axes** keeps focus after each command. Type one command and press Enter. You can type the next one during motion. Wait for **Paused** before pressing Enter again. Pilot never queues a move.

| Input | Effect |
| --- | --- |
| `60 150 -30` or `60,150,-30` | Move in a straight line to an absolute X, Y, Z point in millimetres. Y is height. |
| `Y120` | Move only Y. X and Z work the same way. |
| `C` or `close` | Close the gripper. |
| `O` or `open` | Open the gripper. |

Each command costs one action. The straight-line distance limit is 400 mm. Lift separately before crossing obstacles. **4×** is the default Pilot simulation rate. **1×** makes delicate motions easier to watch. Both run the same physics ticks and joint limits. Actual speed depends on browser performance. Record the rate when comparing wall times.

## Choose a movement

- **Go** in an individual axis row moves a single axis to an absolute position. Type a destination in millimetres in the X, Y or Z row and press Enter or choose **Go**. For example, if Y reads 320, entering 100 lowers the tool by 220 mm. A command can travel up to 400 mm.
- **±** moves relative to the current position. Use 50 or 100 mm for travel and 1, 5 or 10 mm for fine adjustments.
- **Esc** interrupts motion. The simulation pauses between commands. Aim for clear paths. Pilot checks reach and joint limits but does not plan around obstacles.

For peg insertion, Pilot uses a narrower grasp and eases into and out of loaded moves to reduce tilt. A long empty move requests up to 120 mm/s. The last 20 mm and moves started with both fingers in contact use up to 60 mm/s. Read the actual position in each axis row after a move. The tool can stop short of the request.

## Make a transfer

1. Use the overhead and wrist previews to align the tool above the cube. The arrows indicate the world directions toward the right and top of the image. An oblique view can show **angled**. The number after **t** is the capture tick. If a frame is stale, wait for it to refresh before moving. Click either image to enlarge it.
2. Lower with **−Y**, then choose **Close**. Check for contact on both fingers and verify the cube rises when you lift with **+Y**.
3. Travel over the square, lower the cube and choose **Open**. The simulator checks position, speed and gripper opening for 15 consecutive ticks. The bottom panel shows the current objective and verified outcome.
4. Compare the command count and elapsed time above the axes. The timer starts with the first accepted command and includes pauses until the episode ends. A destination and a gripper action each count as one command. Typing and selecting a step size are excluded. **Reset** clears the measurements.

The offline browser regression exercises two ways through the default scene. Using 10 mm steps took 70 commands and 399 simulated ticks. Entering axis destinations took seven commands and 330 ticks. These are fixed test sequences. Computer-use agents can choose different paths and take longer to observe and type.

## Try a screen-based operator

Start **Single cube** in **Screen only** mode. Select the appropriate operator before starting. Give your computer-use agent the following instruction.

> Use only the visible Pilot controls and camera views. Pick up the cube, move it to the matching square and release it. Use the first World axes field. Enter absolute X Y Z in mm, a single axis like Y100, C to close or O to open. Press Enter after each command. Use small steps to correct alignment. Wait for each motion to finish. Check that the cube rises with the gripper. Report the final message, command count and time. Stop if you need a reset or manual help.

## Inspect a run

Open **Report** after an attempt, or **End & report** to stop a practice run. Compare elapsed wall time, simulation ticks, grasp attempts, unexpected contact losses, help events and unmet checks. The last five attempts stay in this tab until reload. Export each attempt before closing the tab.

- **Replay** plays the recorded states at 30 ticks per second, skipping time spent deciding between commands. Click a timeline event to pause at its exact simulation tick. Use **Play** to resume or drag the slider to inspect a frame. Event labels show estimated wall time interpolated within the command. **Exit replay** starts a fresh practice scene.
- **Challenges → Open Pilot JSON** loads an earlier Panda challenge locally. Studio rebuilds the preset and computes events from the recorded frames. Imported outcomes and operator labels are self-reported. Old traces infer part identity from the closest part at grasp onset. New recordings include the object index from both finger contacts.
- **Export JSON** saves an `armature-pilot-v1` file with scene configuration, operator label, command sources and timing, outcomes, physical checks, joint states and object poses. The trace contains privileged simulator state. Keep it away from the operator during evaluation. It excludes video and camera images.
- For a local regression, run `npm run build && npm run test:pilot` with Chrome installed. The tests use predetermined inputs to verify reachability, reporting and controls. Measure a computer-use agent separately and retain failed attempts.

## Read the scorecard

A **drop** requires loss of both-finger contact outside an Open command and a fall of at least 8 mm within 12 ticks before the next grasp. A **recovery** requires regrasping the same part and lifting it at least 10 mm. A brief contact loss without a fall is tracked separately. These thresholds are heuristics. Inspect the timeline for borderline cases. Task success still comes from the simulator checks.

- **Recovery rate** divides recoveries by drops. A dash means there were no drops.
- **Commands per part** divides accepted commands by part count on passed attempts. **Mean error** averages final 3D target distances.
- **Active time** divides time executing commands by total elapsed wall time. Idle time includes observation, typing and pauses. **Help per 100 commands** uses manually logged interventions.
