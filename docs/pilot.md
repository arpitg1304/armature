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

The first field on the **Axis pad** keeps focus after each command. Type one command and press Enter. You can type the next command during motion. Wait for **Paused** before pressing Enter again.

| Input | Effect |
| --- | --- |
| `60 150 -30` or `60,150,-30` | Move in a straight line to an absolute X, Y, Z point in millimetres. Y is height. |
| `Y120` | Move only Y. X and Z work the same way. |
| `C` or `close` | Close the gripper. |
| `O` or `open` | Open the gripper. |

Each command costs one action. The straight-line distance limit is 400 mm. Lift separately before crossing obstacles. **4×** is the default Pilot simulation rate. **1×** makes delicate motions easier to watch. Both run the same physics ticks and joint limits. Actual speed depends on browser performance. Record the rate when comparing wall times.

## Run a Cartesian sequence

In **Teach → Pilot**, click **Console**. Enter one command per line and choose **Run sequence** or press ⌘/Ctrl + Enter. You can also separate commands with semicolons in the single-line XYZ field. The console shows measured tool position and orientation.

| Command | Effect |
| --- | --- |
| `MOVE 60 150 -30` | Move to absolute world XYZ in mm while holding tool orientation. |
| `POSE 10 300 0 95 0 0` | Move and rotate to an absolute tool pose. The final three values are intrinsic XYZ Euler angles in degrees, relative to the world frame. Rotation follows the shortest quaternion path. |
| `Y120` | Set the height of the planned waypoint. Single-axis X and Z work too. |
| `RETRACT 80` | Add 80 mm to the preceding planned world Y height. |
| `CLOSE` or `OPEN` | Close or release the gripper and check contact before continuing. |

Before moving, Studio checks syntax, remaining command budget, the 400 mm limit per move and sampled inverse kinematics along each segment. A rejected sequence consumes no physics ticks. This check cannot predict collisions or guarantee a grasp. Use explicit clearance waypoints. A batch stops on missed contact, loss of the carried part, failed release, tracking error, completion or timeout. **Esc** cancels the remaining steps. Inspect the scene and replace the text before running again. The editor retains the full original sequence.

One submission can contain up to 120 commands. Each executed line counts against the screen budget. **Steps / submissions** distinguishes robot commands from operator submissions. Exported commands include batch ID, step number, planned batch size and pose angles where applicable.

<details>
<summary>Practice only · reproduce the colour sorting regression</summary>

Start a fresh **Colour sorting** challenge. Paste the following into **Console** and run once. This scripted test uses known coordinates. Keep it out of independent screen-only evaluations.

```text
MOVE 20 20 -80
CLOSE
RETRACT 80
MOVE 190 100 80
Y30
OPEN
Y100
MOVE 20 100 80
Y20
CLOSE
RETRACT 80
MOVE 190 100 -80
Y30
OPEN
```

</details>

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

> Use only the visible Pilot controls and camera views. Pick up the cube, move it to the matching square and release it. Use the first XYZ field. Enter absolute X Y Z in mm, a single axis like Y100, C to close or O to open. Press Enter after each command. Use small steps to correct alignment. Wait for each motion to finish. Check that the cube rises with the gripper. Report the final message, command count and time. Stop if you need a reset or manual help.

For an independent sorting trial, start **Colour sorting** in **Screen only** and open **Console** before invoking your operator.

> Sort both cubes onto their matching colours using the visible cameras and Cartesian console. Estimate positions from the scene. Submit multiple lines together using MOVE x y z in absolute millimetres, CLOSE, RETRACT mm upward and OPEN. Y is height. Lift before crossing the table. On a stop, inspect the scene and replace the old sequence with a recovery plan. Use no scripts, developer tools, resets or supplied solutions. Report the outcome, steps, submissions and elapsed time.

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

## Generate a Python policy from a demonstration

Use a matching [Robotics Agent Harness](https://github.com/arpitg1304/robotics-agent-skills) checkout alongside Armature. For another location set `ARMATURE_RAH_HOME` to the checkout root. Run `npm run studio` and open the private local URL. The companion uses Python and Node locally. No model account is required.

1. Export a completed **Single cube** or **Colour sorting** run from **Teach → Pilot → Report**. You can reuse a saved Pilot JSON.
2. In a fresh session choose **Agent → Preview example → Apply changes** to set up the two-colour workcell. Applying the example replaces your current draft, so export any work you want to keep first.
3. Open **Python policy → Generate from Pilot JSON** and select your recording. The companion rebuilds the preset and replays the joint targets. It checks measured states and placement independently of the recorded pass flag.
4. Inspect the diff. **Accept draft** updates the editor. **Undo edit** restores the previous draft. **Export .py** saves the policy.
5. Choose **Review run → Approve once** to run against a copy of the current Composer workcell. Inspect the result and playback. Use [RAH Bench](https://github.com/arpitg1304/robotics-agent-skills/blob/main/harness/BENCH.md) to evaluate changed layouts.

This is a template for flat Panda cube transfers. It adapts grasp order, jaw offset and carry speed from the replay. It uses a noisy tracker and public goal relations during execution. A screen-only recording does not make the derived controller a screen-only agent. The compiler skips intermediate regrips and does not learn recovery, perception or obstacle avoidance. A replay match provides no proof of who operated the controls.
