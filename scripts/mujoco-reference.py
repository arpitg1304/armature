"""Produce one local MuJoCo scene, command tape and native reference trace."""
import argparse
import json
import os
import sys
from pathlib import Path
from time import perf_counter

protocol = Path(__file__).resolve().parents[2] / "robotics-agent-skills" / "robot-env-protocol"
sys.path.insert(0, os.environ.get("ROBOT_ENV_PROTOCOL_HOME", str(protocol)))
from robot_env_protocol.adapters import DEFAULT_MENAGERIE_HOME
from robot_env_protocol.adapters.mujoco.bridge import MujocoBackend


def reference(robot, mass):
    bench = MujocoBackend(Path(os.environ.get("MENAGERIE_HOME", DEFAULT_MENAGERIE_HOME)).expanduser())
    bench.configure(rig={"robot": robot, "peripherals": {"cameras": {"names": ["overhead", "wrist"]}}})
    panda = robot == "panda"
    start_x, end_x = (0.02, 0.10) if panda else (0.025, 0.055)
    rest, grasp, carry, close = (0.02, 0.016, 0.13, 0.038) if panda else (0.013, 0.022, 0.065, 0.09)
    goal = [end_x, rest, 0]
    bench.reset(scene={"objectCount": 1, "mass": mass, "spawnPositions": [[start_x, rest, 0]],
                       "goalPositions": [goal]}, seed=42)
    model = bench.model()
    rows, elapsed = [], 0
    for phase, waypoint, jaw, duration in [
        ("approach", [start_x, carry, 0], None, 30),
        ("descend", [start_x, grasp, 0], None, 45),
        ("grasp", None, close, 30),
        ("lift", [start_x, carry, 0], None, 42),
        ("carry", [end_x, carry, 0], None, 30),
        ("lower", [end_x, grasp + 0.005, 0], None, 42),
        ("release", None, bench.robot["open"], 30),
    ]:
        # Generate the tape once in Python. IK and motion planning are outside the timed loop.
        start, joints = bench._tcp(), bench._q()
        if jaw is not None:
            bench.write("gripper", {"position": jaw})
        for tick in range(1, duration + 1):
            if waypoint and tick <= duration - 6:
                p = [a + (b - a) * (tick / (duration - 6)) for a, b in zip(start, waypoint)]
                joints, error = bench._ik(p, joints)
                if error > 0.001:
                    raise RuntimeError(f"{robot} {phase} IK residual {error} m")
                bench.write("arm", {"position": joints})
            target = list(bench.episode["target"])
            t0 = perf_counter()
            result = bench.step(frames=True)
            elapsed += perf_counter() - t0
            frame = result["frames"][0]
            rows.append({"phase": phase, "target": target, "frame": frame, "ncon": bench.scene.data.ncon})
            if result["done"]:
                break
        if result["done"]:
            break
    return {
        "model": model,
        "version": model["mujocoVersion"],
        "controlHz": model["controlHz"],
        "substeps": model["substeps"],
        "rows": rows,
        "elapsed": elapsed,
        "goal": goal,
        "success": bench.episode["success"],
        "massKg": float(bench.scene.model.body_mass[bench.scene.object_bodies[0]]),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("robot", choices=["panda", "so101"])
    parser.add_argument("mass", type=float, help="Payload mass in kg")
    output = parser.add_mutually_exclusive_group()
    output.add_argument("--model", type=Path, help="Write model separately, emit reference trace on stdout")
    output.add_argument("--demo", action="store_true", help="Only output the model and demoTargets")
    args = parser.parse_args()
    result = reference(args.robot, args.mass)
    if args.model:
        with args.model.open("w", encoding="utf-8") as model_file:
            json.dump(result.pop("model"), model_file, allow_nan=False, separators=(",", ":"))
    if args.demo:
        result = {**result["model"], "demoTargets": [row["target"] for row in result["rows"]]}
    json.dump(result, sys.stdout, allow_nan=False, separators=(",", ":"))
