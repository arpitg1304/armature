# ARMATURE MuJoCo worker

Run `npm ci` and `npm run build:mujoco` in ARMATURE. The separate
`dist/armature-mujoco.js` contains the pinned single-threaded
`@mujoco/mujoco` 4.1.0 bindings, WASM binary, worker and notices.
Load it as a classic script. Chrome can run it from a local file, including
with networking disabled. A hosted page needs a secure context for SHA-256
and permission to run WebAssembly and Blob workers.

## One local scene

Use a **trusted** v1 JSON export from the matching 4.1.0 RAH MuJoCo adapter.
The SHA-256 check detects a damaged model. It cannot authenticate its author
or verify metadata. Keep exports local and respect each model's asset licence.
The worker bundle contains no Menagerie robot meshes.

To export a Panda bench with overhead and wrist cameras, run the following
from the sibling `robotics-agent-skills/robot-env-protocol` checkout after
setting up MuJoCo in the harness. Change `robot` to `"so101"` for SO-101.

```python
import json
from pathlib import Path
from robot_env_protocol.client import Backend

robot = "panda"
rig = json.loads(Path(f"../harness/rah/rigs/mujoco-{robot}-cameras.json").read_text())
with Backend({"type": "mujoco"}) as simulator:
    simulator.request("configure", rig=rig)
    simulator.request("reset", seed=42)
    package = simulator.request("model")
    Path(f"{robot}.json").write_text(json.dumps(package))
```

Python can exit after export. Select the JSON using a file input in the local
page. Passing the File directly keeps parsing and hashing off the UI thread.

```js
const client = ArmatureMuJoCo.create();
try {
  const initial = await client.load(document.querySelector('input[type=file]').files[0]);
  const target = [...initial.frame.q, initial.frame.gripper];
  target[0] += 0.1;
  const moved = await client.step({ target, steps: 6 });
  console.log(moved.frame.tcp, moved.frame.contacts);
  await client.reset();
} finally {
  client.dispose();
}
```

- Each client runs one worker. Loads replace the current model. Requests run
  in order. Disposal cancels outstanding requests and releases the WASM heap.
- `target` lists arm joint positions in radians followed by the jaw command
  in metres for Panda or radians for SO-101. Omitting it continues the previous
  target. Each call advances 1–300 control ticks (default 1) at 30 Hz with
  16 physics substeps per tick, returning only the final sample.
- `reset()` restores the exported integration state and servo setpoint, even
  if exported mid-motion. Episode scoring, tracker history, action limits
  on episode length and policy execution remain in the harness.
- `result.frame` follows the evaluator-only RAH state frame in +Y-up world
  coordinates. Poses come from integrated positions at the tick boundary.
  Forces come from the last solver substep. At load and reset the worker
  recomputes forces with `mj_forward` because the integration state omits
  derived quantities. Start force comparisons on the first stepped tick.
- Raw diagnostics (`qpos`, `qvel`, `ctrl`, `qfrc_actuator`, `site_xpos`,
  `time`, `ncon`, summed `normalN`) retain MuJoCo conventions. Native time
  includes settling and raw site positions reflect the last solver pass.
  Use `frame.stamp` and `frame.tcp` for synchronized display.
- The worker accepts the two rigid block bench models. Cameras in a frame
  are poses and intrinsics. The worker has no offscreen image renderer.

## Verification

`npm run test:mujoco` generates temporary native scenes and checks both in
offline Chrome. Set `RAH_ROOT` if the sibling checkout is elsewhere. Tests
cover mid-motion continuation, camera and link alignment, reset repeatability,
input rejection, UI responsiveness, disposal and cancellation.

The licence files under `vendor/mujoco-*` are from the matching 4.1.0
MuJoCo distribution and include its third-party notices.
