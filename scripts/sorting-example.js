export function sortingExample(project) {
  const ops = [
    { op: "clearTask" },
    ...project.entities.map(({ id }) => ({ op: "remove", id })),
    {
      op: "configure",
      changes: {
        robotId: "panda",
        name: "Two-colour sorting",
        physicsMode: "kinematic",
      },
    },
    { op: "configureTask", changes: { name: "Sort by colour" } },
  ];
  for (const [id, color, z] of [
    ["coral", "#fc866d", -0.09],
    ["blue", "#67b9ff", 0.09],
  ]) {
    ops.push(
      {
        op: "add",
        entity: {
          id,
          color,
          position: [0.02, 0.02, z],
          dimensions: [0.04, 0.04, 0.04],
        },
      },
      {
        op: "add",
        entity: {
          id: id + "-goal",
          color,
          role: "zone",
          position: [0.19, 0, z],
        },
      },
      { op: "pickPlace", id: "move-" + id, object: id, target: id + "-goal" },
      { op: "updateStage", id: "move-" + id + "-0", changes: { retries: 2 } },
    );
  }
  return ops;
}
