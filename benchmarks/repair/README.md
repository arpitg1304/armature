# Two edits to a Panda sorting policy

These are the complete Python proposals from a saved Codex run on the four public `mixed-width-v1` workcells. The starting point was [Studio starter](../../scripts/studio-starter.py). [Retry](retry.py) checks the hold after closing and tries narrower openings when needed. [Clearance](clearance.py) also raises the transfer based on the tallest previously placed block.

[Watch the 50-second recording](../../docs/media/policy-repair.mp4) · [Inspect the workcell specification](../mixed-width-v1.json)

## Reproduce the repair

On macOS or Linux with Git, Python 3.10+ and Node.js 22+ with npm, start from [Robotics Agent Skills](https://github.com/arpitg1304/robotics-agent-skills). One command builds the pinned simulator in a separate cache and opens the replay.

```sh
git clone https://github.com/arpitg1304/robotics-agent-skills.git
cd robotics-agent-skills
python3 harness/bin/rah demo repair --setup
```

For [headless verification and cache details](https://github.com/arpitg1304/robotics-agent-skills/blob/main/harness/BENCH.md#replay-a-real-policy-repair), see the harness guide. To test an existing Armature checkout alongside the skills repository instead, run these commands from the Armature root.

```sh
npm ci
npm run build
python3 ../robotics-agent-skills/harness/bin/rah demo repair --armature "$PWD"
```

RAH checks all three source hashes and runs the saved policies in its restricted interpreter. No model account is needed. The first launch scores 12 trials. Open **Inspect trials** to scrub a recording or review the Python diff. Later launches reuse validated recordings. Add `--fresh` to rerun all trials.

| Policy | Public layouts passed | What happened |
| --- | --- | --- |
| Starter | 0/4 | On seed 42 the hold check failed at line 24. |
| Retry | 3/4 | On seed 43 the largest final error was 18.3 mm against an 18 mm limit. |
| Clearance | 4/4 | On the same layout the largest final error fell to 8.4 mm. |

All policies used the same four layouts, a noisy tracker and known block widths. The simulation used kinematic Panda control and approximate contacts. The scores measure development performance only.

For a new agent session, follow the [RAH benchmark guide](https://github.com/arpitg1304/robotics-agent-skills/blob/main/harness/BENCH.md).
