# Validation

Run from the repository root:

```sh
npm ci
npm run build
npm test
npm run test:browser
npm run test:stress-ui
npm run test:bookmarks
npm run test:ui
npm run test:comfort
npm run build:pages
npm run test:pages
```

Browser checks use installed Chrome with a temporary profile. Set `ARMATURE_BROWSER_CHANNEL` to another compatible installed channel for the integration and stress suites. The Pages check uses Chrome locally and Playwright Chromium in CI.

## Studio projects and local agents

Build once before running these commands. The offline project suites also run in the Pages workflow. The companion tests run locally and use loopback servers.

| Command | Evidence |
| --- | --- |
| `npm run test:contract` | Agreement between browser and Node project schemas, catalog and validation |
| `npm run test:library` | Visual and collision bounds, searchable assets, stable IDs, gallery and physical tray placement |
| `npm run test:industrial` | Mounting-grid alignment, undo and manual thread preview |
| `npm run test:fastening` | Both four-site projects, negative engagement cases, tool obstruction, custom pads, recording and replay |
| `npm run test:experiment` | Preflight, repairs and deterministic execution |
| `npm run test:agent` | CLI selection, revision guards, local sessions, review, approval and undo |

For the cross-repository check, build this checkout first. From a sibling `robotics-agent-skills` checkout, run the following commands. They use the source checkout of the [harness](https://github.com/arpitg1304/robotics-agent-skills/tree/main/harness).

```sh
export ARMATURE_HOME="$(cd ../ARMATURE && pwd)"
harness/bin/rah author run --project "$ARMATURE_HOME/examples/fasten-bolt.json" --summary
harness/bin/rah author run --project "$ARMATURE_HOME/examples/fasten-screw.json" --summary
```

Look for four `fastener-seated` events in order 1, 4, 2, 3 and a parked tool. Read the [model limits](agent-authoring.md#robot-fastening) before interpreting the events.

## Checks

- Source analysis detects unresolved application bindings.
- Four worker controllers and eight rollouts (four robots × two friction settings) reproduce deterministically in independent worker contexts. Zero pad friction misses the grasp; the tested high-friction cases succeed with final goal error below 5 mm.
- A nominal SO-101 three-part kit succeeds; a UR5e six-stage grasp/lift/move/place/release/retreat task checks measured final conditions.
- Browser integration exercises seeded resets and finite stepping for all four robots, six additional task settings, and experimental Panda effort settings.
- The Blob-worker UI runs 25 trials, exports a report, pins a baseline, inspects/scrubs a trajectory, and reproduces its final state.
- Project edit/undo/load, operator takeover, camera configuration and synthetic capture are exercised.
- Research checks cover four memory protocols, physical success versus memory failure, hidden-history ambiguity in observations/RGB, and manual interruption.
- Unit checks cover phone release/stale/out-of-order input handling, immutable demonstration slicing, human-label/evaluator separation, deterministic sweeps, OBJ parsing, collision validation, and sensor encoding.
- The Pages smoke boots the self-contained HTML under a project URL path, verifies memory is hidden by default, steps the simulator, checks that no additional resources are requested, and verifies research opt-in.

The bookmark/view suite checks per-robot persistence, non-teleporting velocity-limited moves, stopping and deletion, exact workspace-view restoration, and unchanged sensor RGB/configuration.

The UI polish check exercises real run/pause/record/replay/finished status transitions, empty-state guidance, save/download confirmations, keyboard focus, and desktop/tablet/phone layout bounds. It writes review screenshots to `test-results/ui-review/`.

The workspace comfort check covers pointer/keyboard sidebar sizing, preference persistence/reset, bookmark rename and file validation, enlarged camera pixel copies, focus return and phone dialog bounds. Review images are in `test-results/comfort-review/`.

## Independent dataset checks

After the browser suite creates its recordings:

```sh
python3 -m venv .venv-validation
.venv-validation/bin/python -m pip install -r tests/requirements-validation.txt
npm run test:dataset
```

The reader decodes Parquet and PNG data independently. It checks frame counts, dimensions, nonblank RGB, pixel-identical recordings with debug overlays off/on, timestamps, and state/action/next-state alignment. Synthetic depth and instance checks cover array dimensions, valid ranges, label pixel counts, and matching RGB dimensions. Memory sidecars are checked for frame alignment, evaluator separation, and a completed trial with physical success but memory failure.

Outputs live in `test-results/integration/`; worker and nominal kitting reports are in `test-results/`. These generated recordings and reports are not committed.

## Limits

No real robot, hardware calibration, stock LeRobot training/loader, external policy inference, phone backend/client, network pairing, or live gamepad is covered. Arbitrary GLB/STL assets, every skill/layout, large sweep throughput, long recording sessions, and cross-browser/GPU agreement are not established by this suite.

Experimental Panda dynamics are checked for finite execution, not physical accuracy. Depth and instances are ideal visual-mesh ground truth, not validated sensor measurements. Successful scripted examples do not establish general task feasibility.

## Reproduce the agent workflow

Use Node.js 22+, Python 3.10+, Chrome and a matching [Robotics Agent Harness checkout](agent-authoring.md#run-a-python-policy-in-studio) in `../robotics-agent-skills` or set `ARMATURE_RAH_HOME` to its root. From the Armature repository, run the browser checks without encoding video.

```sh
npm ci
npm run build
node scripts/readme-agent.mjs --check
```

The [capture script](../scripts/readme-agent.mjs) types two fixed prompts into Studio and supplies scripted replies over a local connection. It needs no provider account. It reviews and applies the sorting project, checks that the simulated task succeeds, then accepts a change to the tracker starter policy and approves one local Python trial. The script checks that RAH reports a pass and samples the recorded replay.

With FFmpeg on your path, run `node scripts/readme-agent.mjs` to regenerate [authoring.gif](media/authoring.gif) and [policy.gif](media/policy.gif). Check the prompts, proposed sequence, policy diff and final placement result at README width. The clips use accelerated playback and camera crops. For a live model session, [connect Codex to Studio](agent-authoring.md#chat-with-codex-inside-studio). Its proposals may differ.

## Reproduce the fastening and packing clips

These commands generate the GIFs in the [workcell walkthroughs](demos.md#try-an-industrial-workcell). The README opener is a separate WebGL recording of the default kitting task in Photoreal mode. It samples every 12 ticks starting at tick 6 and ends at tick 1,170.

With Chrome installed and FFmpeg on your path, run these commands from the Armature root.

```sh
npm run build
node scripts/readme-motion.mjs
```

The [capture script](../scripts/readme-motion.mjs) runs two unmodified example projects offline. It frames the robot with a temporary display camera, samples the simulation at fixed tick intervals and adds counters or a height trace for the GIFs. These overlays belong to the clips. The live Studio interface has its own controls. The script checks the outcome and tick count before encoding each clip.

| Clip | Project | Simulation ticks | Playback |
| --- | --- | ---: | ---: |
| [Fastening](media/fastening.gif) | [Four captive M10 bolts](../examples/fasten-bolt.json) | 1,306 | 5× |
| [Packing](media/packing.gif) | [Cube and tray](../examples/precision-packing.json) | 533 | 3× |

If an intentional change affects timing, review the events and camera cuts before updating the expected duration. Check the first frame, the moment of engagement or release and the final result at README width.
