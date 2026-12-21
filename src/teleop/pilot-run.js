import { analyzePilot } from "./pilot-analysis.js";
// The operator supplies commands. Only measured simulator state can pass a run.
export const screenLimit = 120;
export function gradePilot(robot) {
  const errors = robot.objects.map(({ position }, i) => {
    const [x, y, z] = robot.goals[i];
    return Math.hypot(position.x - x, position.y - y, position.z - z);
  });
  const trial = robot.trialMetrics?.();
  const insertion = robot.insertionFixture ? robot.insertionMetrics() : null;
  const checks = {
    stable: robot.stable >= 15,
    released: robot.isOpen,
    placement: insertion
      ? insertion.seated
      : trial
        ? trial.placement
        : errors.every((e) => e < 0.018),
  };
  if (trial)
    Object.assign(checks, {
      grasp: trial.targetGrasp,
      lift: trial.transported,
      withdraw: trial.withdrawn,
      noDrop: !trial.dropped,
      clear: trial.obstacleContactControlSteps === 0,
    });
  return {
    checks,
    errorsMm: errors.map((e) => e * 1000),
    stableTicks: robot.stable,
    trial,
    insertion,
    success:
      robot.terminated &&
      (!trial || trial.cleanSuccess) &&
      Object.values(checks).every(Boolean),
  };
}

export function snapshot(robot) {
  const o = robot.observe();
  return {
    _simulationStep: robot.steps,
    graspIndex: robot.graspIndex,
    "observation.state": o.state.slice(),
    "observation.tcp": o.tcp.slice(),
    "observation.object_positions": o.objectPositions.slice(),
    "observation.object_orientations": o.objectOrientations.slice(),
    "observation.grasped": [robot.grasped],
    action: robot.target.slice(),
  };
}

export function newPilotRun(robot, mode, operator) {
  const commands = [],
    frames = [snapshot(robot)];
  const config = structuredClone(robot.config);
  let started,
    previousGrasp = false,
    losses = 0,
    travel = 0;
  let grade = gradePilot(robot);
  const elapsed = () =>
    started === undefined ? 0 : Math.round(performance.now() - started);
  return {
    mode,
    commands,
    interventions: 0,
    intervene() {
      this.interventions++;
    },
    begin(request) {
      started ??= performance.now();
      commands.push({ ...request, tick: robot.steps, elapsedMs: elapsed() });
    },
    capture() {
      const frame = snapshot(robot);
      const point = frame["observation.tcp"],
        last = frames.at(-1)["observation.tcp"];
      travel += Math.hypot(...point.map((p, i) => p - last[i]));
      if (previousGrasp && !robot.grasped && commands.at(-1)?.kind !== "open")
        losses++;
      previousGrasp = robot.grasped;
      frames.push(frame);
      grade = gradePilot(robot);
    },
    endCommand(reason) {
      const c = commands.at(-1);
      if (!c || c.endTick !== undefined) return;
      Object.assign(c, {
        endTick: robot.steps,
        endMs: elapsed(),
        contact: robot.grasped,
        reason,
      });
    },
    finish(reason) {
      this.endCommand(reason);
      const attempts = commands.filter((c) => c.kind === "close");
      const run = {
        format: "armature-pilot-v1",
        mode,
        operator,
        challenge: config.pilotChallenge,
        config,
        outcome:
          reason === "completed"
            ? grade.success
              ? "passed"
              : "failed"
            : reason,
        elapsedMs: elapsed(),
        ticks: frames.at(-1)._simulationStep,
        commandLimit: mode === "screen" ? screenLimit : null,
        graspAttempts: attempts.length,
        missedGrasps: attempts.filter((c) => c.reason === "done" && !c.contact)
          .length,
        interruptions: commands.filter((c) => c.reason === "interrupted")
          .length,
        interventions: this.interventions,
        resets: Number(reason === "reset"),
        contactLosses: losses,
        travelMm: travel * 1000,
        grade,
        commands,
        frames,
      };
      run.analysis = analyzePilot(run);
      return run;
    },
  };
}
