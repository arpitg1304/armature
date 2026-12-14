# Nine robotics challenges for Armature Studio

Start with [Deceptive grasps](#7-deceptive-grasps) to see how identical cubes can behave differently. Try [Precision insertion](#3-precision-insertion) for a tight fit, then combine several skills in [Industrial assembly](#1-industrial-assembly).

These are prompts to try. The layouts and outcomes depend on the agent's proposal and your simulation settings. The built-in **Preview sorting example** is a useful first run if you want to try the controls before designing a challenge.

## Fasten a four-hole plate

Open [M10 bolts](../examples/fasten-bolt.json) or [M6 screws](../examples/fasten-screw.json). In a new Studio session, try this prompt.

> Build a new industrial workbench with a kinematic Panda. Use the fasten skill with lib_driver_bolt at [-0.04, 0.009, 0.17] and lib_plate_bolt at [0.095, 0.013, 0]. Add lib_tray_array at [0.09, 0.008, -0.17] and load four lib_cube_20 parts using loadArray. Keep the fixtures upright at unit scale. Preview and test the proposed project. Check the seat order 1 → 4 → 2 → 3, six turns and 9 mm travel at each bolt, the parked driver and home return. Show me the evidence and propose the project for review.

After accepting, ask the agent to swap both fixtures to the M6 screw variants and compare the revolutions and travel. The [skill guide](agent-authoring.md#robot-fastening) documents the ideal drive and its limits.

## Pack a part into a physical tray

In Composer open [Precision packing](../examples/precision-packing.json) and run
the task. The reference Panda run completed in 533 ticks. Preflight warns when
the tool center approaches the tray floor. Inspect the release stage for measured
tray contact and settling. Try this in Studio chat.

```text
Inspect this packing scene. Search the object library for a smaller tray.
Read its floor and wall geometry and check the gripper clearance. On a copy,
replace the tray, adjust its target height and preserve the cube contact and
settling checks. Run the trial with my approval. Report the first failed
condition or the measured release evidence. Leave the live scene unchanged.
```

To build a new challenge, try this prompt.

```text
Create a lab workcell with a vial rack, two colored sample vials and a
protected object. Use the library to find matching sizes. Check each opening
against both the vial and the fingers before proposing a placement task.
Add a failure condition if the protected object moves more than 10 mm.
Show the proposed geometry and explain any limits of the collision model.
```

## Try a reproducible failure first

Open [The missed grasp](../examples/missed-grasp.json) with **Open project** in Composer. In the Agent workspace expand **Preflight & trials**. Choose **Check layout**, then **Run isolated**. The layout passes, but the gripper runs out of time. Try this prompt in the connected workspace.

```text
Run this project on a copy. Identify the first failing stage and tick.
Change only one parameter, keeping the geometry and success checks
fixed. Test the repair, compare it with the original on two held-out
trials and show me the evidence. Propose the edit for my review.
```

Approve the individual experiments when prompted. For a manual version, choose **Preview repair** after the failed trial, run the proposal on a copy, then apply or discard. The reference run failed at tick 31. Changing only the first grasp timeout from one to ten seconds let Panda complete the six stages in 533 ticks with legacy contacts.

### Try the Python editor and agent review

With the [local policy setup](agent-authoring.md#run-a-python-policy-in-studio), leave
the original missed-grasp project open. Try this in the Agent workspace.

```text
Inspect my project and Python draft. Run the current tracker policy once
with my approval. Report the measured placement error and tick count.
Then propose a single edit to slow the final descent to 0.04 m/s.
Keep the scene and goal checks fixed. Wait for my review.
```

Accept the draft, close the editor and send the follow-up.

```text
Inspect the accepted policy and request a new policy run. Compare it
with the previous result. Explain what actually changed and flag any
claims that would need more trials.
```

The bundled starter completed seed 42 in 362 ticks with 2.1 mm placement error.
To investigate the original run before accepting edits, try this follow-up.

```text
Use studio_policy inspect and evidence on the completed starter trial.
Compare ticks 95, 123 and 205. For each, report the step, jaw command,
measured opening and holding state. Show when the tracker was last read.
Can we tell whether the cube slipped during transfer? Separate what you
measured from what you inferred. Leave the draft and scene unchanged.
```

The full CLI example below uses a different policy with repeated observations.

### Test a policy change across seeds

After accepting the slower descent above, try this in Studio.

```text
Open a matched Python comparison for the accepted draft against the starter
on The missed grasp. Leave the goal, contacts and tracker setup unchanged.
Wait for me to approve the batch.
```

Select four seed pairs and eight reads per trial. Approve, then select **Verify
blind…** when development finishes. Once verification completes, try this prompt.

```text
Read studio_policy results. Compare pass counts and paired time differences
on development and blind trials. Did slowing down help? Which development
seed had the worst placement error? Explain what these trials cannot show.
Do not change the draft.
```

### Solve the same scene with a Python policy

With a current sibling robotics-agent-skills checkout, run these commands from ARMATURE.
Use the original file without applying the timeout repair.

```sh
export ARMATURE_HOME="$PWD"
cd ../robotics-agent-skills/harness
bin/rah live examples/tracker_pick_place/policy.py --rig armature-panda-bench --task "$ARMATURE_HOME/examples/missed-grasp.json"
```

This launches a separate RAH viewer. The trusted Python example reads a noisy tracker,
commands Panda and checks contact. The external evaluator requires settled, released
placement for 15 ticks. It ignores stage order and the scripted grasp timeout. On seed 42
the reference policy finished in 367 ticks with 2.7 mm of position error. Use `bin/rah run`
for a headless trial. The first release supports pickPlace blocks on ARMATURE.

### Pick a block with RGB-D alone

Open [Camera transfer](../examples/camera-transfer.json) in Composer. This project uses
a 640 × 480 overhead view with a 37° vertical field of view and a 160 × 120 wrist view.
Run the following from ARMATURE after building Studio. The Python example uses RGB, metric
depth, anonymous object segments and camera calibration to estimate the blue block's centre.
The destination is supplied by the public task layout.

```sh
export ARMATURE_HOME="$PWD"
cd ../robotics-agent-skills/harness
bin/rah live examples/camera_pick_place/policy.py --rig armature-panda-cameras --task "$ARMATURE_HOME/examples/camera-transfer.json"
```

Try the following in connected Studio.

```text
Inspect the active cameras. Keep the arm, parts and success checks fixed.
Narrow the overhead field of view to 32 degrees, and leave the wrist
camera unchanged. Check the initial framing and propose the camera edit.
After I apply it, ask to capture one overhead RGB image and tell me if
the block is visible. Distinguish framing from occlusion.
```

Export the approved project and rerun the Python command using its path. Compare the
observation error and final placement in the reports. Studio's Run task uses the scripted
controller. The Python policy runs separately through RAH.


## How to play

From the ARMATURE checkout, install the dependencies with `npm ci` and run `npm run studio -- codex`. Open the private link printed in the terminal. For Claude Code, run `npm run studio -- claude` and paste your prompt into the terminal. See the [agent setup guide](agent-authoring.md) for sign-in, permissions and the offline demo.

1. Export any work you want to keep. Each challenge can replace the current scene and task.
2. Copy one prompt into the Agent workspace. Allow project access when prompted. Ask the agent to validate and propose the edits if it only describes a plan.
3. Review the layout and stage list. Choose **Apply changes**, then **Run task**. Validation checks the project structure. The run tests whether the robot can actually do it.
4. Keep the seed fixed when comparing two designs. For a reproducible showcase, save the exported project, seed, robot, physics mode, contact model and observed result alongside a screenshot or recording.

## 1. Industrial assembly

**Hard · Pick and place, insertion, button press**

```text
Build a miniature Panda assembly station in the kitting cell. Arrange
three colored parts, two staging zones, an upright insertion peg and a
socket. Give the parts separate landing spots across the two zones.
Stage all three parts, seat the peg, then use the red table switch to
turn on the work lights. Name the stages like an operator's checklist.
Include settling checks and at most two retries per grasp. Validate the
sequence and propose the complete workcell.
```

**Watch for** the gripper disturbing a staged part during insertion or reaching for the switch before the peg is seated.

## 2. Tower of Hanoi

**Very hard · Planning, stacking and unstacking**

```text
Create three stations A, B and C and three graspable blocks of different
widths. Start with all three stacked on A, largest at the bottom. Move
the tower to C in exactly seven moves. Move only one exposed block at
a time and never put a larger block on a smaller one. Show the seven
moves first. Translate them into supported stack, unstack and transfer
skills. Check whether intermediate placements can be superseded during
final verification. If the full sequence cannot be represented, explain
the limitation and propose the first playable segment.
```

**Watch for** a legal move that fails physically because the fingertips hit the block underneath. Score the move sequence and the physical execution separately.

## 3. Precision insertion

**Very hard · Alignment and contact**

```text
Build a Panda insertion benchmark. Put an upright insertion peg and a
matching socket on opposite sides of the reachable work area. Start with
a hole 2 mm wider than the peg and leave enough peg exposed to grasp.
State the dimensions, total clearance and required seating depth.
Compose grasp, lift, alignment, insertion, release and retreat. Allow
two recovery attempts. Explain what could cause a jam, then validate
and propose the project.
```

**Try next** a 1.5 mm width difference with the same seed and starting positions. Studio requires the hole to be more than 1 mm wider than the peg. Check that the peg stays seated after release.

## 4. Warehouse fulfillment

**Hard · Mixed objects and protected distractors**

```text
Design a compact fulfillment cell with six products drawn from blocks,
cans, bottles and spools. Vary their masses. Sort them into three
color-coded categories with two distinct landing spots per category.
Add a divider and two protected distractors. Choose a picking order
that keeps the gripper clear of neighboring products and minimizes
cross-table travel. Explain the order and propose the full task with
placement and release checks for every product.
```

**Watch for** the first product in each category shifting when the second one arrives. Check the distractors at the end.

## 5. Robotic billiards

**Expert · Push and settle**

```text
Make a tabletop challenge with three colored pieces, three matching
target zones and fixed obstacles. The robot may only push. No grasping,
lifting or teleporting. Leave a straight push lane for each piece, but
make the approach angles different and leave limited room for the
gripper behind each piece. Choose an order that keeps the remaining
lanes open. Use push skills with settling checks. Validate and propose
the layout and task.
```

**Watch for** overshoot after contact ends. Repeat with a single change to friction and compare where each piece stops.

## 6. Miniature skyline

**Expert · Stable stacking**

```text
Scatter six movable colored blocks across a construction bench. Build
a skyline with a three-block tower, a two-block tower and one standalone
block. Give each structure a designated location. Choose dimensions
that leave room for the gripper to withdraw. Place the foundations,
then build upward with stack skills. Check stability after each release
and avoid sweeping through finished structures. Propose the scene
and ordered task.
```

**Watch for** the tallest tower after the arm retreats. A block balanced on an edge may slide after the gripper opens.

## 7. Deceptive grasps

**Research challenge · Mass and friction**

```text
Create four visually identical 40 mm cubes for Panda. Use a two-by-two
experiment with masses of 40 g and 100 g and friction coefficients of
0.3 and 0.9. Use every combination once. Give each cube a stable ID
but keep its appearance identical. Arrange parallel transfers of equal
length to separate target zones. Keep lift height, tolerances, timeouts
and retry counts identical. Predict which cube will be hardest to
transfer, explain why, then validate and propose the experiment.
```

**Try next** swapping the cube properties between lanes while keeping the paths fixed. Does the failure follow the material or the location?

## 8. Satellite servicing

**Extreme · Extraction and precision handling**

```text
Turn the Panda kitting cell into a satellite servicing mock-up. Use
rectangular fixtures for the satellite body, a maintenance peg initially
seated in an upright socket, a storage zone and three colored replacement
parts. Extract the peg and deposit it in storage. Arrange the replacement
parts in separate service bays, then turn on the work lights using the
table switch. Protect nearby components, leave clearance above the
socket and specify recovery steps for failed grasps. Validate and
propose the workcell.
```

**Watch for** the difference between clearing the socket and successfully placing the extracted peg in storage.

## 9. The self-improving robot

**Open challenge · Design, diagnose and retest**

Use these prompts in order in the same conversation. Run the task yourself between turns and replace the brackets with observations.

```text
Design the hardest manipulation benchmark you expect this simulator
can reliably execute. Combine at least three supported skills. Optimize
for physical difficulty while keeping the geometry simple. Predict
the first likely failure stage and define measurable success. Validate
and propose the experiment.
```

```text
The run failed during [stage]. I observed [what moved, slipped or
collided]. Inspect the current project. Separate my observations from
your hypotheses. Propose the smallest single change that could improve
reliability while preserving the goal and seed. Tell me what to look
for on the next run.
```

```text
The revised run [describe the outcome]. Choose one measurable difficulty
parameter, such as travel distance, and make it 20% harder. Show the old
and new values, keep everything else fixed and propose the edit. Explain
what result would support your prediction.
```

**Watch for** whether the predicted failure actually changes. If the first attempt succeeds, skip the repair prompt and increase the difficulty.
