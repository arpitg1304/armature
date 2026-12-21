# Mixed-width sorting · v1

Can one Panda policy sort cubes of different sizes into their matching color zones? Each public seed produces a complete Studio workcell. The [specification](mixed-width-v1.json) declares the task, variation ranges, tracker track, scoring rules and budgets.

## Inspect a development case

After the [local build](../README.md#build-locally), run these commands from the Armature root.

```sh
node benchmarks/generate.mjs mixed-width-v1 --seed 42 > dist/mixed-width.json
node benchmarks/test.mjs
```

In Studio choose **Setup → Composer → Open project** and select `dist/mixed-width.json`. **Run task** plays the authored stages. To test a Python submission on this layout, use the [local Python workspace](../docs/agent-authoring.md#run-a-python-policy-in-studio) with the Panda tracker. The benchmark uses the independent `placement-v1` checks. Stage completion alone earns no credit.

| Development seed | Cubes |
| --- | ---: |
| 42 | 2 |
| 43 | 3 |
| 44 | 4 |
| 45 | 5 |

## Generator contract

- Supply an unsigned 32-bit seed. For exploratory layouts only, override the count with `--count 2` through `--count 5`. The default count is `2 + ((seed + 2) % 4)`.
- Armature generates one 25–34 mm cube, one 46–65 mm cube and any remaining cubes in the full 25–65 mm range. It varies density, friction, spawn positions, destination positions and goal order. The seed also controls tracker noise. To compare policies, use the same generated projects for both.
- Each CLI invocation constructs the scene through the revision-checked project API and runs Studio preflight. Success prints one project to stdout. On rejection it exits nonzero and prints diagnostics to stderr. Preflight checks layout and reachability. A particular policy may still fail to pick, transfer or place a cube.
- Keep evaluation projects and seeds outside the agent's workspace. The generated JSON includes the full starting layout. Use a separate verifier to enforce observation and resource limits. The Studio comparison panel varies noise on the current project, whereas changing the generator seed creates a new layout.

A successful trial requires every cube to be within 18 mm of its goal, inside the zone footprint, released and settled for 15 consecutive ticks. Each tracker submission has up to eight tracker reads, 3,600 simulation ticks and 30 seconds per trial, with zero resets. Report the fraction of successful episodes, counting each episode once regardless of cube count.

## Score a policy

Use a matching robotics-agent-skills checkout with `rah bench`. From that repository, set `ARMATURE_HOME` to this built Armature checkout and run the starter on one layout.

```sh
python3 harness/bin/rah bench describe mixed-width-v1
python3 harness/bin/rah bench run mixed-width-v1 --episodes 1 \
  --policy "$ARMATURE_HOME/scripts/studio-starter.py"
```

Remove `--episodes 1` for the full public set. Read `rows` for per-seed measurements and failed policy checks. The matching harness guide (`harness/BENCH.md` in robotics-agent-skills) covers the observation boundary and operator verification. The public generator and evaluator run locally. Keep private evaluation on a separate operator-controlled system.

## Test a change in pickup positions

[Shifted blocks](shifted-blocks-v1.json) keeps the 30, 42 and 54 mm cubes, materials and color targets fixed. Seeds 42–45 repeat one development layout with the same X coordinate of 25 mm. Each other seed moves each cube independently to X between −65 and −30 mm and offsets its Z position by up to 15 mm. The ranges are public. The verifier samples the actual test seeds after policy selection.

Generate a development scene with `node benchmarks/generate.mjs shifted-blocks-v1 --seed 42`. Use the matching RAH experiment verifier to compare frozen policies.
