// One set of defaults for live Composer, the isolated worker and headless runs.
export function authoredConfig(project) {
  const seconds = project.task.stages.reduce(
    (total, s) => total + (s.timeout ?? 10) * ((s.retries ?? 0) + 1),
    20,
  );
  return {
    robotId: project.robotId,
    physicsMode: project.physicsMode,
    task: "transfer",
    composition: JSON.parse(JSON.stringify(project)),
    ...(project.cameras
      ? { cameras: JSON.parse(JSON.stringify(project.cameras)) }
      : {}),
    randomize: false,
    seed: project.seed ?? 1,
    maxSteps: Math.min(24000, Math.max(1800, Math.ceil(seconds * 30))),
  };
}
