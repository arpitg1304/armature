import { hash } from "./hash.js";

// Re-run the controller as well as physics. Each tick records the command,
// sensor output, reward, contacts and task progress, including the stop flags.
// Only deterministic rigs with no outside input can use this replay format.
export async function checkpointFor(rig, config, prefix, baseline) {
  const simulatorHash = globalThis.ARMATURE_SIMULATOR_HASH;
  if (!simulatorHash) throw Error("Checkpoint requires a fingerprinted build.");
  const data = {
    format: "armature-replay",
    version: 1,
    rig,
    simulatorHash,
    config,
    configHash: await hash(config),
    tick: prefix.length,
    prefixHash: await hash(prefix),
    continuationHash: await hash(baseline),
    continuationTicks: baseline.length,
  };
  return { ...data, id: await hash(data) };
}

export async function checkCompatibility(checkpoint, rig, config) {
  const { id, ...data } = checkpoint;
  if (
    data.format !== "armature-replay" ||
    data.version !== 1 ||
    data.rig !== rig ||
    !data.simulatorHash ||
    data.simulatorHash !== globalThis.ARMATURE_SIMULATOR_HASH ||
    data.configHash !== (await hash(config)) ||
    data.configHash !== (await hash(data.config)) ||
    id !== (await hash(data))
  )
    throw Error(
      "Incompatible checkpoint version, simulator, configuration or digest.",
    );
}

export async function verifyTrace(checkpoint, trace, continuation = false) {
  const ticks = continuation ? checkpoint.continuationTicks : checkpoint.tick;
  const digest = continuation
    ? checkpoint.continuationHash
    : checkpoint.prefixHash;
  if (trace.length !== ticks || (await hash(trace)) !== digest)
    throw Error(
      continuation
        ? "Continuation diverged from uninterrupted run."
        : "Checkpoint prefix diverged.",
    );
}
