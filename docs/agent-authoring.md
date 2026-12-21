# Agent authoring for Studio v1

## Try the Agent workspace

[Choose a challenge from the examples](examples.md) to build a scene, run a task and compare the result with your agent’s prediction.

After `npm ci` and `npm run build`, open `dist/armature-agent.html` directly. Choose **Preview example**, compare the proposed layout in 3D and expand the task sequence. Choose **Apply changes**, then **Run task** to watch Panda sort two blocks. The example replaces the current scene and task. Save any work you want to keep with **Export project**. **Undo edit** restores the previous draft in one step. This file works offline and never invokes a model.

## Review a proposal in 3D

Use the comparison controls in the Agent workspace. Rotate the camera to check heights and clearances. All three modes share the same camera.

| View | What you see |
| --- | --- |
| **Before** | The live workcell, including the current object poses. |
| **Changes** | Green additions, cyan edits and red removals. A dashed line connects the old and proposed positions of a moved object. |
| **After** | The proposed initial layout in its assigned colors, with the removed objects hidden. |

The legend counts entities by ID. An edit to mass or friction can highlight an object even if its shape stays the same. Expand **Proposed task sequence** to review stage order, targets, timeouts and retries. The field diff includes the exact values. A top view is available for checking horizontal spacing.

Studio draws the comparison only in the viewport. Sensor images, physics, the saved draft and undo history stay unchanged until you apply. Editing the current draft or resetting the scene closes the preview. **Apply changes** rechecks the revision and commits one undo step. **Run task** is separate.

A spawn warning means that bounding boxes overlap by more than 1 mm along every axis. This check covers new or modified bodies against other proposed bodies and skips target zones. Rotated parts and sockets can trigger warnings even when they fit. Run the task to check reachability and motion even when there are no warnings. Imported meshes use their collider shapes. Robot, scenery and physics configuration changes take effect on apply.

## Chat with Codex inside Studio

From the ARMATURE checkout with Node 22 or newer, run the following command.

```sh
npm run studio -- codex
```

1. Open the private URL printed in the terminal. Keep that terminal running and the link private. The Agent workspace displays connection status, the local account type and available usage limits. Check the account before sending. An API key can incur separate charges.
2. If the panel asks you to sign in, run `npm run studio:login` from the same checkout in another terminal and choose **Reconnect** in Studio. This launches the official Codex login command. Studio looks on PATH, then on macOS checks the Codex app and the active VS Code extension. Set `ARMATURE_CODEX_BIN` to an absolute executable path to override discovery.
3. Type a request and press Enter. Shift+Enter inserts a line break. **Stop** interrupts the turn. Escape collapses the panel.

   > Replace the workcell with a Panda sorting task for red and blue blocks. Give each grasp two retries and propose the changes for review.

4. **Allow once** lets Codex read project metadata, the current Python draft and trial evidence (commands, joint measurements and tracker reads) and work with edits for this turn. Your message goes to the provider when you send it. Declining project access prevents new reads for this turn. Previously shared data remains in the conversation. Embedded mesh bytes are omitted.
5. Compare **Before**, **Changes** and **After** in the viewport, then review the task sequence and field changes. Choose **Discard** or **Apply changes**. **Run task** starts physics separately. Use **Undo edit** to reverse the applied batch before making additional changes.
6. Try “Move the blue target 30 mm along +X.” Codex should inspect the approved project again. A proposal based on a stale revision will be rejected.
7. Export the project before closing the session with Ctrl+C. The companion uses a new port for each launch. Browser drafts are origin-specific. Reloading keeps the conversation in the running companion but clears pending previews. Reconnecting after a provider disconnect starts a fresh Codex thread. Earlier messages remain visible for reference.

The companion uses the local [Codex app server](https://developers.openai.com/codex/app-server/) over stdio. The browser receives the conversation, account label and usage summaries. Login credentials stay with Codex. The companion creates an ephemeral read-only thread, exposes the six Studio tools as experimental dynamic tools and declines shell and file change approvals. The transcript in the companion is bounded to the latest 100 entries and about 96,000 characters. This integration is for local use. Do not deploy the local authentication flow as a hosted or commercial service. Review [Sign in with ChatGPT](https://developers.openai.com/siwc) for those deployments.

## Terminal alternatives

Use `npm run studio -- codex --terminal` or `npm run studio -- claude`. Open the private link to start the selected CLI. **Copy request** prepares a prompt to paste into the terminal. The CLI receives a temporary MCP configuration. Sign in through the CLI and review its permissions separately. Set `ARMATURE_CLAUDE_BIN` to override Claude Code discovery. Exiting the CLI stops the companion. Use `npm run studio` to preview the example without a provider.

## Run a Python policy in Studio

Use a current robotics-agent-skills checkout alongside ARMATURE on macOS or Linux with
Python 3.10+ and Node.js 22+. For another location set `ARMATURE_RAH_HOME` to the
robotics-agent-skills repository root and `ARMATURE_PYTHON` to the absolute Python path.
Start `npm run studio` for manual use or `npm run studio -- codex` for embedded chat.
Open the private URL, then open [The missed grasp](../examples/missed-grasp.json)
in Scene Composer.

1. In the Agent workspace open **Python policy**. Choose **Scripted · Studio stages**
   and **Run baseline**. The example times out at tick 31.
2. Select **Python · Panda tracker**. Review the [starter](../scripts/studio-starter.py)
   and choose **Review run**. Confirm the project, seed and hashes and click **Approve once**.
   **Stop** cancels the worker. Both controllers run on disposable copies.
3. Inspect named steps and the placement error. **Save report JSON** retains the
   measurements. **Session audit** shows the last ten local events and approval hashes.
   The audit is in memory and closes with the companion.
4. Edit the source or ask the agent to propose a replacement. Review additions and
   deletions, choose **Accept draft** or **Discard**, then request a separate run.
   The draft is stored per browser origin. **Export .py** before ending a session.
   Exported source can include unvalidated edits. Review it before running it elsewhere.

The Python trial uses the Panda bench tracker, legacy contacts and the project's seed.
Each pickPlace goal is evaluated by placement-v1 after 15 settled ticks. The evaluator
does not require the scripted path or its grasp deadline. Different completion times
across these two controllers do not measure speedup on identical objectives.

### Inspect a trial

Playback opens when the first frames arrive. The worker can finish ahead of playback.
Pause, drag the timeline or move one tick at a time with **−1** and **+1**.
Select a named step to seek to it. Select **Line** to open the corresponding Python
statement. A failed requirement takes you to the failing tick and links to its check.
Scrubbing only moves the replay, leaving the live workcell untouched.

Switch between **Workcell**, **Follow tool**, **Top** and enabled project cameras.
Camera views reconstruct the scene from recorded poses and calibration. The tracker
policy receives no camera pixels. Expand **Joints & tracker** to compare commanded
and measured joints. Check the tracker timestamp before interpreting a reading.
In the starter, tick 123 still shows the observation from tick 0.

For agents, call `studio_policy` with action `inspect` and the current project
`revision`. Use action `evidence` with the same `revision`, the returned `policyHash`,
`trialId` from `trial.id` and an integer `tick` from zero through `trial.ticks`.
The response includes commands, measured joints, tool position, holding state,
step, line and the last available tracker read in mount coordinates (metres).
It omits the replay's privileged object poses.

The companion keeps the latest trial in memory. After a reload in the same tab,
reopen the exact project and **Python policy** to recover a completed trial with
matching project and source hashes. Closing the page during execution cancels the run.
Use **Export trace** before changing drafts or ending the session to save all frames.
The trace includes ground-truth object poses for visualization. Keep it out of policy
inputs. Use **Save report JSON** for the smaller outcome and checks.

### Compare Python policies

Open **Python policy → Compare** with a Panda pickPlace project and a reviewed
draft. The baseline is the bundled Python starter. Both policies use the same
placement-v1 goal, legacy contacts, simulated Panda bench and tracker noise seed.
The scripted Studio controller has a different scoring contract and is excluded.

1. Choose 2, 4 or 8 seed pairs starting at the project seed and a cap of 1, 8 or
   64 tracker reads per trial. Reading the same sample twice counts twice.
   Each trial has a fresh worker, 3,600 ticks and a 30-second wall limit.
2. Approve the batch. **Pause** keeps finished trials and stops the current worker.
   **Resume** retries that trial. Closing the comparison dialog keeps it running.
   Leaving the page pauses it. Reopen the same project and draft in the same
   companion session to resume. The queue lives in memory. Approving a different
   configuration replaces it. Save results before changing inputs or quitting.
3. Compare passes and worst placement error by seed. A gain means only the draft
   passed. A loss means only the starter passed. The time difference uses seeds
   where both passed. Positive values mean the draft took longer.
4. Choose **Verify blind…** and approve separately. The companion generates fresh,
   distinct seeds outside the development set. The two policies see matching
   conditions. The browser and agent receive aggregate scores after completion.
   Development rows remain visible in the report. One blind run is available per
   recipe per companion session. This local check assumes a trusted operator.
   It tests sensitivity to tracker noise on the same geometry. It cannot establish
   generalization to new workcells or hardware.

**Save report** exports scores and fingerprints. **Protocol & fingerprints → Save
recipe** includes the full project, embedded assets and both Python sources.
Review before sharing or running. Reproduce the development rows from ARMATURE
with a matching checkout, Node version and local harness.

```sh
node scripts/replay-recipe.mjs /path/to/recipe.json > comparison.json
```

The runner checks the project, policies, objective, rig, simulator, evaluator,
harness and budget fingerprints before execution. A mismatch requires a fresh
review. The recipe contains no blind seeds. Run `npm run build && npm run test:comparison`
for the browser, interruption, budget, export and verification checks.

Agents can call `studio_policy` with action `compare`, current project `revision`
and `policyHash` to open review. Use action `results` with the same fields to
read a matching comparison. A null comparison means no matching batch is
available. Only the user can approve or resume a batch and request verification.

### Supported Python

The companion parses a small Python subset and interprets the allowed syntax in a
one-shot local worker. It never passes the draft to Python exec or eval. The worker
has a minimal environment and uses the RAH device interface directly. This is a
language restriction with process limits. It is not a general Python sandbox or a
service for untrusted remote users. Trust the installed checkouts and executables.

- Begin with `from rah import policy as p` and `ctx = p.connect()`. Use top-level
  assignments, flat lists, tuple unpacking, indexing, simple comparisons, numeric
  arithmetic, `if`, and `for` over lists or bounded ranges. Use `with p.step("name") as s`
  with `s.check(label, condition)` or `s.require(label, condition)`.
- Read `ctx.devices`, `ctx.layout`, `ctx.part` and `ctx.target`. Use `p.read`, `p.state`,
  `p.mount_to_world`, `p.wait`, `p.move_to`, `p.gripper`, `p.close_until_contact` and
  `p.finish`. Other imports, functions, comprehensions, arbitrary attributes, camera
  calls and filesystem or network operations are unavailable. Use the trusted RAH CLI
  for full Python and RGB-D policies.
- Limits include 16 KiB ASCII source, 64 loop entries, 12,000 interpreter operations,
  600 device calls, 80 steps, 3,600 simulation ticks, 30 seconds wall time and the
  companion's 2 MiB browser request limit. Large embedded meshes may exceed it.
- The browser checks both SHA-256 hashes against the reviewed snapshot. Approvals are
  one-use and expire after 60 seconds. A project change, tab release or cancellation
  invalidates the current run. The offline agent HTML supports editing, export and the
  scripted baseline. Python runs need the local companion.

Run `npm run build && npm run test:policy` with Chrome to test the bridge and the
embedded chat flow against a simulated provider.

## Shared Studio tools

| Tool | Result |
| --- | --- |
| `studio_inspect` | Active Composer project, revision and pending review status |
| `studio_discover` | Catalog, or a library search when given query, role, maxGrip or offset |
| `studio_validate` | Dry run of `{revision, operations}` with diagnostics and changes |
| `studio_propose` | Same checks, plus one pending proposal for human review |
| `studio_policy` | Inspect the draft and supported syntax, retrieve trial evidence by tick, open a comparison, read scores, propose replacement source or request a separately approved run |
| `studio_experiment` | Preflight, isolated trials, paired comparisons and approved access to the live scene |

The local bridge accepts one active tab and one tool call at a time. Ordinary requests expire after 15 seconds. Experiments and policy requests have 120 seconds, including a 60-second approval window. Each MCP batch is limited to 96 operations and 128 KiB. The bridge provides no shell or direct edit tool.

## Preflight and trials

Open **Preflight & trials** in the Agent workspace. **Check layout** checks the proposed project if you are reviewing edits, or the current draft otherwise. **Run isolated** uses a fresh worker with a copy of that project. You can cap the trial at 1–24,000 ticks and cancel it. Use **Save report JSON** to retain diagnostics, provenance and the stage results. Reports can include the full project and evaluator-only data. Keep them out of policy inputs.

The initial check identifies overlapping colliders, tabletop penetration, unsupported settings and targets outside a conservative arm reach bound. Tool clearance, inverse kinematics, joint limits and camera coverage are screening checks. They use sampled waypoints and project entity centers at tick zero. Camera coverage checks the enabled camera frustums, falling back to the default overhead view for projects without calibration. A center inside a frustum can still be occluded. Follow the ID and tick links to inspect the source. **Preview repair** builds a reviewable edit. The live scene changes only on approval.

For an agent, call `studio_inspect` once to read the draft revision, then send that revision in each `studio_experiment` call. The optional `operations` array tests an unpublished candidate against the same draft. A proposal and an isolated trial have separate approvals.

| Action | Behavior |
| --- | --- |
| `preview` | Check the starting layout and return diagnostics plus optional repair operations. |
| `run` | Request permission to execute the scripted stages on a disposable copy. Receive measured checks, the failing stage and tick, a compact event history and provenance. |
| `compare` | Supply repair operations and request permission to test the draft and candidate on 1–3 paired held-out trials. Default 2 trials and 2,400 ticks per run, maximum 3,600 ticks per run. |
| `observe` | Read the current live Composer frame and task status. |
| `capture` | Ask to share a single enabled live `overhead`, `wrist` or `custom` RGB image. Preview geometry stays outside the image. |
| `reset` | Ask to pause and reset the live authored scene. This discards current episode progress. |

The browser budgets each page load for 24 agent preflights, six approved agent trials and two approved comparisons. A worker stops after 50 seconds. Normal authored runs keep the specified part masses and poses fixed across seeds. Comparisons draw fresh hidden seeds after both projects are set. Each part ID gets the same relative mass perturbation in each pair, up to ±5% within supported limits. Only aggregate outcomes, configuration and hashes leave the comparison worker. Preserve part IDs, success checks and geometry when testing a controller repair. A few trials demonstrate a specific behavior and cannot estimate field reliability.

## Headless interface

After building, run this from the ARMATURE root. The example intentionally exits with status 1.

```sh
node --input-type=module <<'JS' | node dist/armature-experiment.mjs
import { readFileSync } from "node:fs";
const project = JSON.parse(readFileSync("examples/missed-grasp.json", "utf8"));
console.log(JSON.stringify({op:"run",project}));
JS
```

The single-request JSON interface supports `catalog`, `library`, `inspect`, `validate`, `patch`, `preview`, `run` and `export`. Omit the project on `inspect` to start an empty Panda workcell. Include `revision` and `operations` with `run` or `preview` to edit and evaluate a copy in one call. The response identifies the original and candidate revisions. Status 0 indicates success, 1 indicates a rejected project or failed trial and 2 indicates an invalid request, unsupported backend or runner error. Use `rah author` from robotics-agent-skills for file inputs, timeouts, compact `--summary` output and `--out` artifact bundles. The authored path uses Cannon. MuJoCo policy runs remain separate.

The run manifest records the seed, contact model, tick cap, physics mode and SHA-256 hashes of the project, embedded files, robot asset and bundled simulator. The run hash identifies the inputs. Compare measured stage results separately.

## Edit a project with JSON

Use the same API in the Node module or in Studio. With Composer open, try this in the browser console.

```js
const { authoring, builder } = window.armature;
const project = builder.project;
const edit = {
  revision: authoring.revision(project),
  operations: [
    { op: "configure", changes: { name: "Sorting study", seed: 17 } },
    { op: "configureTask", changes: { name: "Transfer parts" } }
  ]
};
const preview = builder.previewPatch(edit);
console.log(preview.changes, preview.warnings, preview.errors);
// After reviewing the diff, run builder.applyPatch(edit) to commit.
```

For Node use `authoring.patch(project, edit)`. It returns a detached candidate and its new revision on success. Keep the original revision in the request until you commit. Unsupported operations and stale edits leave the original project intact.

See [the sorting example](../scripts/sorting-example.js) for adding parts, zones, skills and retry settings. The `pickPlace` operation expands into six stages with IDs from `<skill-id>-0` to `<skill-id>-5`. Recovery points to the same or an earlier stage, with at most two retries. Use the stage conditions below to add measured checks.

### Search and place library objects

Open **Setup → Composer → Object library**. Search by name, category, shape,
dimension such as `40mm`, or type ID. Select a card and drag its preview to
rotate it. Choose **Add to scene** to place the item in a clear tabletop slot.
The inspector edits scale, pose, color, mass and friction. **Rest on table**
realigns an item after resizing. Use **Undo** to remove the last edit.

The library has 139 movable parts and 68 fixed fixtures. Categories include
shapes, machined parts, electronics, lab supplies, logistics, household objects,
profiles, storage, workholding and obstacles. Open fixtures have separate walls,
supports and floors. A tote can receive parts, a frame has a real opening and a
pallet has gaps between slats. A named product represents its simplified shape.
Vials are solid cylinders, and a vise is a fixed fixture. Nominal mass and friction
are estimates. Check clearance and stability on the selected robot.

Search **Workcell Parts** for 16 industrial components from the [pinned catalog](https://github.com/arpitg1304/workcell-parts/tree/b251cf37275b0082cedc29f478555bdee4c1ee18).
The 4.7 g spacer is below the 5 g project minimum. The original steel balls retain their IDs.
An exact search for `lib_wc_bearing_32_12_10` returns a 32 mm sealed bearing with a 12 mm bore.
Try `lib_wc_pin_118_32` for nominal clearance and `lib_wc_pin_122_32` for interference.

The exact result includes `workcell.grasp` in centered, Y-up local coordinates with
Z closing, SI dimensions at unit scale, bore or key features, symmetry about Y
(zero means continuous), model limits and the source revision. Scale positions
and spans, then rotate into the scene. Candidate grasps need motion validation.
Box yaw is in radians about Y. The 32 overlapping tangent boxes preserve the
ring bore. Locating pins use a 24-sided cylinder. Housing cavities and bracket
slots are visual details. Cannon uses a centered body with diagonal CAD inertia
and assumed friction. These are geometric handling approximations.

Maintainers can refresh the checked-in conversion with
`node scripts/sync-workcell-parts.mjs ../workcell-parts` from the Armature root.
The browser and normal build need no sibling checkout.

Search from the browser or Node with `authoring.searchLibrary({query:"tray",role:"fixture"})`.
With Studio MCP, call `studio_discover` with the same arguments. Use `query:""`
for all entries and increase `offset` by 16 to page through matches. `maxGrip`
filters movable parts by nominal width in metres before scaling. It does not
guarantee a feasible grasp. Pass an exact ID as the query to inspect local
compound box sizes and offsets, in metres from the center of the overall bounds.
From the harness, use these commands.

```sh
rah author library --query cube --max-grip 0.045
rah author library --role fixture --query lib_tray_large
```

Supply the returned type ID in an ordinary entity edit. Every instance needs a
unique entity ID. Library geometry is stored by type in version 1 projects. Keep
the default dimensions and use uniform scale to resize. In agent edits, set
positions explicitly to avoid spawning multiple objects at the origin. An
`update` or `clone` that switches to another library type adopts the new geometry
and default materials. The pose and scale remain unchanged unless supplied.
Adjust Y and any dependent zone heights for the replacement geometry.

```json
[
  {"op":"add","entity":{"id":"cube","type":"lib_cube_40","position":[0.02,0.02,0]}},
  {"op":"add","entity":{"id":"tray","type":"lib_tray_large","position":[0.19,0.015,0]}},
  {"op":"add","entity":{"id":"seat","type":"zone","position":[0.19,0.008,0]}},
  {"op":"pickPlace","id":"pack","object":"cube","target":"seat"},
  {"op":"updateStage","id":"pack-4","changes":{"success":[
    {"kind":"contact","object":"cube","target":"tray"},
    {"kind":"settled","object":"cube"}
  ]}}
]
```

The tray floor is 8 mm thick, so the target sits at Y = 0.008 m. Load
[Precision packing](../examples/precision-packing.json) for the complete example.
Run `npm run build && npm run test:library` to check geometry, placement, the
offline gallery and the stage editor.

### Edit scripted stage conditions

In **Task builder**, expand a skill, select a stage and open **Stage conditions**.
Add a check, choose its object and condition, then choose **Apply stage**.
The editor displays distances in millimetres. The JSON contract uses metres.

| Stage field | Timing | Rule |
| --- | --- | --- |
| `preconditions` | On entry, before motion | All must hold |
| `success` | During the hold interval | All must hold alongside the built-in checks |
| `failure` | After each tick | Any match interrupts the attempt before success |

Each field accepts up to eight checks. Send `[]` to clear a field. A check needs
a `kind` and the `object` ID of a movable part or distractor. Set `not` to true to
invert the test. For example, a failure condition with `kind:"maxDisplacement"`,
`metres:0.015` and `not:true` trips when the object moves farther than 15 mm
from its initial position.

| Kind | Measurement |
| --- | --- |
| `holding` | Both fingers contact the object |
| `released` | Gripper open and fingers clear |
| `settled` | Speed below 35 mm/s and spin below 0.3 rad/s |
| `atTarget` | Zone `target` footprint, stage position tolerance and orientation |
| `contact` | Physical contact with another part, distractor or fixture `target` |
| `minHeight` | Object center at or above world Y in `metres` |
| `maxDisplacement` | Distance from initial center no greater than `metres` |

Use `addStage` or `updateStage` for checks. Use `updateSkill` with a block ID
and `changes` to change shared object and target inputs, insertion depth or
extraction destination. Predicate IDs remain explicit, so review them when
changing a skill. `moveStage` moves a standalone stage or a whole block by ID.
Set `before` to another standalone stage or block ID, or omit it to append.

Failed entry checks, failure triggers and timeouts consume the stage retry
budget. Rewinding preserves previous retry counts. Review `results[].predicates`,
the failed `predicate` and retry events for the measured evidence. These checks
apply to scripted trials. Python comparisons still use the independent
placement-v1 objective.

### Save and edit camera calibration

Set up the views in Cameras, then choose **Save cameras to project** in Scene Composer.
Choose **Update project cameras** after changing the live settings. Save before resetting
the scene. **Export project** writes the saved configuration. Older projects can omit it.

`studio_inspect` returns the current settings in `activeCameras`. Copy that object and edit
the relevant entries. The `configure` operation accepts the full configuration as
`changes.cameras`. In the browser console you can preview an edit as follows.

```js
const { builder, authoring, cameras } = window.armature;
const config = cameras.config;
config.cameras[0].fov = 37;
const edit = {
  revision: authoring.revision(builder.project),
  operations: [{ op: "configure", changes: { cameras: config } }]
};
console.log(builder.previewPatch(edit));
```

Use the fixed order overhead, wrist, custom. Positions are in metres relative to the
world or the hand. Rotations are XYZ Euler angles in degrees. FOV is vertical. At least
one camera must be enabled. Supported image sizes are 160 × 120, 320 × 240 and 640 × 480.
The [camera transfer example](examples.md#pick-a-block-with-rgb-d-alone) includes a
complete configuration and a Python policy walkthrough.

Run `npm run build && npm run test:agent && npm run test:experiment` with Chrome installed to check headless physics, rollback, MCP, offline review and embedded chat against a simulated app server. With a local Codex installation, `npm run test:codex` also verifies two native app-server turns against a loopback Responses fixture using a temporary profile and a dummy key.

## Read and validate v1

Run `npm run build` from the ARMATURE root. The offline Studio API at `window.armature.authoring` and the Node ES module use the same contract. The build exports `dist/armature-project.schema.json` (JSON Schema draft 2020-12) and `dist/armature-catalog.json` for clients that need discovery without JavaScript.

Try a complete read from the repository root.

```sh
node --input-type=module <<'JS'
import { readFileSync } from "node:fs";
import { authoring } from "./dist/armature-authoring.mjs";
const source = readFileSync("tests/fixtures/authoring-v1.json", "utf8");
const result = authoring.read(source, { backend: "cannon", executable: true });
console.log(result.ok, result.errors, result.warnings);
if (result.ok) console.log(JSON.stringify(result.project));
JS
```

In Studio, call `window.armature.authoring.read(source, options)` with the same JSON text or a parsed project object. Reading produces a detached project on success and leaves the open scene unchanged.

1. Use `discover()` for robot joint limits and units, physics modes, entities, assets, materials, cameras, skills and conditions. Studio project execution supports Cannon. Dynamic mode requires Panda. Native MuJoCo runs use a separate model and task path.
2. Use `schema()` for structural constraints. Project coordinates are right-handed with +Y up. Use metres, kilograms, seconds and XYZ rotations in degrees. Older v1 files can omit unit metadata. Read individual joint units from the catalog.
3. Use `validate(input, options)` for structural and Studio checks including entity references. It returns `ok`, `errors` and `warnings`. Drafts can carry task errors as warnings. Set `executable: true` to treat those as errors before running.
4. For each diagnostic use `code` and JSON Pointer `path` for programmatic handling. The empty path refers to the document root. Display `message` and `remedy` for repair. Recheck the entire project after editing.

Validation preserves embedded assets and does not prove that mesh bytes decode or that the robot can complete the task. Load the project and run the task to check those properties. Run `npm run test:contract` for browser and Node parity, round-trips and invalid inputs.

## Industrial workbench

Set `sceneTheme` to `industrial` or open [Industrial packing](../examples/industrial-packing.json). In Composer, select a fixture and choose **Align to 50 mm grid**. Horizontal translation with Snap enabled rounds the moved axes to the grid. Height stays independent. Numeric edits allow arbitrary offsets. The tabletop marks are visual and its collision surface is continuous. The three slotted plates have open slots in both the visual mesh and the collider. Search for `lib_mount_small`, `lib_mount_medium` or `lib_mount_large`. At unit scale their slot centres are 50, 100 and 150 mm either side of the plate centre respectively.

In **Setup → Presets → Robot & environment**, select **Industrial workbench → Manual thread preview**. Drag horizontally or use quarter turns. An M10 bolt advances 9 mm in six turns. An M6 socket screw advances 4 mm in four turns. Reversing from the seat opens a gap. Changing the part or reopening the preview resets the exercise.

Agents can evaluate the same ideal captive thread in Studio or via the Node authoring module.

```js
const api = window.armature.authoring;
const models = api.discover().assets.fasteners;
const result = api.evaluateFastening("screw", [360, 360, 360, 360, -90]);
// result.turns === 3.75, result.gap === 0.25, result.seated === false
```

Supply signed degree increments, positive clockwise viewed from the head. Stops discard excess rotation. Pitch, depth and gap use millimetres in this standalone preview. It has no robot driver, torque or contact model and does not modify a project or award task success.

### Robot fastening

In **Setup → Presets → Robot & environment**, choose **Industrial workbench**. Select **4 × M10 bolts** or **4 × M6 screws**, then **Open task → Run task**. Opening the task replaces the draft and supports Undo. The **Fixture close-up** view points at the active plate. You can also load [the M10 project](../examples/fasten-bolt.json) or [the M6 project](../examples/fasten-screw.json).

For an empty kinematic Panda project, send these operations with the current revision. The same operation works in Studio and the headless authoring API.

```json
[
  {"op":"configure","changes":{"sceneTheme":"industrial"}},
  {"op":"add","entity":{"id":"driver","type":"lib_driver_bolt","position":[-0.04,0.009,0.17]}},
  {"op":"add","entity":{"id":"plate","type":"lib_plate_bolt","position":[0.095,0.013,0]}},
  {"op":"skill","kind":"fasten","id":"tighten","object":"driver","target":"plate"}
]
```

Use `lib_driver_screw` with `lib_plate_screw` for M6. Keep each pair upright and at scale 1. The 11-stage block collects a driver, aligns and turns at sites 1 → 4 → 2 → 3, docks the tool and returns home. Slots use row-major local coordinates from negative Z. Tightening retries once from alignment and retains prior travel. The report records `fastener-seated` events, the hand-relative bit position in metres and `result.fastening.tighten.holes` with angles in degrees, revolutions, depth and gap in millimetres. The M10 and M6 examples took 1306 and 1146 control ticks respectively at 30 Hz.

The scripted controller samples actual robot TCP pose and jaw opening. A kinematic latch holds the tool. An ideal spindle runs at 1.5 rev/s. Thread travel only accumulates with the correct bit, a closed grip, at most 1.5 mm lateral and axial error and at most 2° of tilt. The two driver tips extend 93 and 86 mm along TCP +Z. The obstruction test samples coarse world bounds against other objects and fixtures, excluding the matching plate and dock. It can reject clear paths near hollow shapes or miss collisions between samples. Moving hardware is separate from the fixed Cannon bases. The model cannot predict torque, preload, physical cam-out, frictional tool retention or real cycle time. This task uses the scripted Cannon workflow. Python policy and MuJoCo execution are outside this skill.

The optional top-level `fingerPads` field accepts a custom rectangular pair for kinematic Panda. For example, use `{"op":"configure","changes":{"fingerPads":{"width":0.028,"thickness":0.009,"length":0.046}}}`. The meshes and contact boxes share finger-link coordinates. Thickness grows outward to preserve the commanded opening. Discover bounds and tool dimensions through `authoring.discover().assets`.

### Machined fixtures and array loading

Use a `machined` entity for an agent-defined grid. Dimensions are metres. The following recipe produces six pockets, each with 10 mm of usable depth above its floor.

```json
[
  {"op":"add","entity":{"id":"nest","type":"machined","position":[0.1,0.008,0],"recipe":{"columns":3,"rows":2,"pitchX":0.04,"pitchZ":0.04,"width":0.026,"depth":0.026,"height":0.016,"floor":0.006,"radius":0.006,"chamfer":0.001}}},
  {"op":"loadArray","fixture":"nest","type":"lib_cube_20","id":"stock","count":6}
]
```

Use up to six rows, six columns and 24 slots within the 32-entity project limit. Leave at least 8 mm between openings. The corner radius must fit half the wall spacing. For through cuts use zero floor. Circular bores use equal opening dimensions and `round:true`. Visuals include edge bevels and rounded corners. Collision uses disjoint boxes with square bore proxies. Query `authoring.machineGrid(recipe).grid` for local slot centres, diagonal opening excess and outer edge allowance. Query a library type by exact ID for its grid.

The ready-made options are `lib_nest_array`, `lib_tray_array`, `lib_feeder_array` and `lib_pallet_array`. The feeder is a stationary row. Loading an upright rectangular array transforms the first N slots through its scale and yaw, checks part size and occupied centres, then creates ordinary parts named by ID prefix and slot number. Run preflight for full spawn checks. The loaded parts are independent bodies, so moving the fixture later leaves those parts in place.
