export function resolveScene(model, options = {}) {
  if (
    options.contactModel !== undefined &&
    !["legacy", "coupled"].includes(options.contactModel)
  )
    throw Error("Unknown contact model");
  if (options.physicsMode === "dynamic" && options.contactModel === "coupled")
    throw Error("Coupled contacts require kinematic control.");
  if (options.physicsMode === "dynamic" && model.id !== "panda")
    throw Error("Dynamics mode supports Panda only.");
  if (
    options.physicsMode !== void 0 &&
    !["kinematic", "dynamic"].includes(options.physicsMode)
  )
    throw Error("Unknown physics mode");
  if (options.robotId && options.robotId !== model.id)
    throw Error("Create an environment for the requested robot.");
  const config = {
    physicsMode: "kinematic",
    effortScale: 1,
    robotId: model.id,
    sizeScale: model.sizeScale,
    seed: 1,
    task: "transfer",
    object: "blocks",
    friction: 0.8,
    mass: 0.06,
    randomize: !1,
    maxSteps: 1800,
    ...options,
  };
  config.task === "insert" &&
    ((config.object = "insertion_peg"), (config.objectCount = 1));
  // Resolved scenes supply per-part values in kg and metres. Validate the
  // entire set before creating bodies so a partial override cannot mix
  // explicit and backend-randomized physics in the same episode.
  const { objectCount = 3, objectMasses, goalPositions } = config;
  if (
    objectMasses !== undefined &&
    (!Array.isArray(objectMasses) ||
      objectMasses.length !== objectCount ||
      !Array.from(objectMasses).every(
        (mass) => Number.isFinite(mass) && mass > 0,
      ))
  )
    throw Error("objectMasses must supply one positive mass per object.");
  if (
    goalPositions !== undefined &&
    (!Array.isArray(goalPositions) ||
      goalPositions.length !== objectCount ||
      !Array.from(goalPositions).every(
        (point) =>
          Array.isArray(point) &&
          point.length === 3 &&
          Array.from(point).every(Number.isFinite),
      ))
  )
    throw Error("goalPositions must supply one finite xyz vector per object.");
  return config;
}
