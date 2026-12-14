import { RobotEnvironment } from "./environment.js";

// All local consumers use the same provider. Unsupported engines must fail
// explicitly so experiments cannot silently fall back to another simulator.
export function createSimulation(T, robotId = "panda", backend = "cannon") {
  if (backend !== "cannon")
    throw Error("Unsupported simulation backend: " + backend);
  return new RobotEnvironment(T, robotId);
}
