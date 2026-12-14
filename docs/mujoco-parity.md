# Compare native MuJoCo with offline browser MuJoCo

Run from the ARMATURE checkout. Install the Node dependencies, Chrome, and a sibling `robotics-agent-skills` checkout with the MuJoCo adapter that supports `model()` and `step(frames=True)`. The test needs the native MuJoCo version matching the pinned browser dependency (4.1.0) and the Panda and SO-101 Menagerie models. The harness command `harness/bin/rah setup mujoco` installs the native runtime and models. If using custom paths, set `RAH_MUJOCO_PYTHON`, `MENAGERIE_HOME` and `ROBOT_ENV_PROTOCOL_HOME` (the directory containing `robot_env_protocol/`).

```sh
npm run build:mujoco
node scripts/check-mujoco-parity.mjs
```

Open `reports/mujoco-parity/index.html` to compare the four runs interactively. Use the slider to inspect a single tick, or switch between block height, tool height, contact count and normal load. Run `node scripts/mujoco-report.mjs` to regenerate the offline report from the saved JSON traces.

The check opens a local file with Playwright in offline mode. Each run starts a fresh worker. The Python adapter compiles one model, settles the scene, saves the exact integration state and creates an action tape by inverse kinematics. The browser restores that state and accepts joint targets and a jaw target at 30 Hz. Both engines implement the velocity limits and advance 16 physics substeps per tick. The worker verifies the compiled model's SHA-256 hash. The harness can continue to run native headless episodes independently.

## What gets exercised

Each robot transfers one block at 60 g and again at 120 g with seed 42. Both implementations must maintain positive contact load from **both** jaw bodies throughout the carry, keep the object at least 25 mm above its starting height during that phase, transport it more than 20 mm horizontally and release within 10 mm of the target centre. The final jaw opening must exceed 60 mm for Panda or 0.9 rad for SO-101. The Python adapter must also declare success using its own placement and settling rules.

The test compares every control tick. It exits with a failure if any error exceeds these absolute limits. These are regression tolerances for the two builds of the same simulator. They do not estimate physical accuracy.

| Signal | Maximum allowed discrepancy |
| --- | --- |
| Step, total contact count and count per active body pair | Exact |
| Control timestamp and actuator commands | 1e-10 s or native control units |
| Arm joint positions and velocities | 1e-5 rad and 1e-3 rad/s |
| Gripper opening | 1e-5 m for Panda or 1e-5 rad for SO-101 |
| Arm actuator torques | 0.01 N·m |
| Tool, robot links, camera and fixture positions | 0.01 mm |
| Block position | 0.1 mm |
| Block, robot link, camera and fixture rotations | 0.001 rad |
| Summed normal force per active body pair | 0.1 N |

Positions use Euclidean distance in the harness world frame (+Y up). Quaternion comparison uses the shortest rotation, accounting for equivalent opposite signs. Contact forces use the last solver substep. Poses use the integrated tick boundary. Camera checks cover transforms only.

## Reading the results

`reports/mujoco-parity/summary.json` contains versions, host metadata, model and action hashes, peak errors and their ticks, threshold failures, transfer metrics and throughput. Each sibling trace JSON contains the target and phase, both trajectories, body pair loads and discrepancies per tick. Compiled models remain in a temporary directory for the duration of the check.

Throughput is control ticks per second. Native timing covers the Python adapter step including evaluation and snapshot creation. Browser timing covers the worker round trip including snapshot creation and structured cloning. Both exclude loading, rendering and planning. Short samples are sensitive to scheduling. Use the results to assess whether these specific workloads support interactive stepping. Other tasks, hardware and longer contact sequences need independent validation.

To generate a local demonstration with the same planner, use the matching Python environment. Replace `panda` with `so101` for the second arm.

```sh
mkdir -p reports
~/.cache/robot-harness/mujoco-venv/bin/python scripts/mujoco-reference.py panda 0.06 --demo > reports/panda-demo.json
```

The demo contains the compiled model and its assets, integration state, and `demoTargets`. Keep these exports local and review upstream asset licences before redistribution.
