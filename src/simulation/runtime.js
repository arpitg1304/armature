// Renderer-independent simulation contract. Integer ticks are authoritative.
export const CONTROL_HZ = 30;
export const CONTROL_DT = 1 / CONTROL_HZ;
export const FAST_HZ = 240;
export const FAST_SUBSTEPS = FAST_HZ / CONTROL_HZ;

export function capabilities(robotId) {
  return {
    version: 1,
    backend: "cannon",
    robotId,
    controlHz: CONTROL_HZ,
    frame: "right-handed-y-up",
    lengthUnit: "m",
    quaternionOrder: "xyzw",
    controllers: robotId === "panda" ? ["kinematic", "dynamic"] : ["kinematic"],
    contacts: ["legacy", "coupled"],
    dynamicContacts: ["legacy"],
    state: true,
    restore: false,
  };
}

// Detached render/evaluator state, deliberately separate from policy inputs.
// A frame lacks solver history and must never be treated as a checkpoint.
export function simulationFrame(env) {
  function pose(body, id) {
    return {
      id,
      position: body.position.toArray(),
      quaternion: body.quaternion.toArray(),
    };
  }
  return {
    version: 1,
    backend: "cannon",
    robotId: env.model.id,
    tick: env.steps,
    ...(env.taskRunner?.drives
      ? {
          fastening: JSON.parse(
            JSON.stringify(Object.fromEntries(env.taskRunner.drives)),
          ),
        }
      : {}),
    seconds: env.steps / CONTROL_HZ,
    joints: env.q.slice(),
    velocities: env.qdot.slice(),
    objects: env.objects.map((body, i) =>
      pose(body, body.composerId ?? "object_" + i),
    ),
    fixtures: [
      ...env.composerFixtures.map(({ entity, body }) => pose(body, entity.id)),
      ...env.trialFixtures.map(({ body }, i) => pose(body, "fixture_" + i)),
      ...(env.insertionFixture
        ? [pose(env.insertionFixture.body, "socket")]
        : []),
    ],
    terminated: env.terminated,
    truncated: env.truncated,
  };
}
