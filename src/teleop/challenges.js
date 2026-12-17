const cube = (x, z = 0, y = 21) => [x / 1000, y / 1000, z / 1000];

export const challenges = [
  {
    id: "transfer",
    name: "Single cube",
    level: "Easy",
    task: "transfer",
    brief:
      "Move the cube onto the square. Use ± for steps or Go for an axis destination in mm.",
    spawnPositions: [cube(20)],
    goalPositions: [cube(190)],
  },
  {
    id: "sort",
    name: "Colour sorting",
    level: "Medium",
    task: "sort",
    brief:
      "Place both cubes on their matching colours. Release each before picking up the next.",
    spawnPositions: [cube(20, -80), cube(20, 80)],
    goalPositions: [cube(190, 80), cube(190, -80)],
  },
  {
    id: "tray",
    name: "Precision tray",
    level: "Medium",
    task: "trial_place",
    brief:
      "Lift the cube, place it upright inside the tray, then open and withdraw at least 75 mm.",
  },
  {
    id: "divider",
    name: "Clear the divider",
    level: "Medium",
    task: "trial_obstacle",
    brief:
      "Cross the divider without contact. Place the cube on its square, release and withdraw.",
  },
  {
    id: "stack",
    name: "Three-block tower",
    level: "Hard",
    task: "stack",
    brief:
      "Build a tower on the target. Stack orange, blue then green from bottom to top.",
    spawnPositions: [cube(20, -110), cube(20), cube(20, 110)],
    goalPositions: [cube(190), cube(190, 0, 61), cube(190, 0, 101)],
  },
  {
    id: "peg",
    name: "Peg insertion",
    level: "Hard",
    task: "insert",
    brief:
      "Grasp the upper peg, lift above the socket and lower it straight into the bore. Open to release.",
    spawnPositions: [cube(20)],
  },
];

export function challengeConfig(item) {
  return {
    pilotChallenge: item.id,
    pilotTransfer: item.id === "transfer",
    task: item.task,
    robotId: "panda",
    object: item.task === "insert" ? "insertion_peg" : "blocks",
    seed: 42,
    randomize: false,
    contactModel: "legacy",
    physicsMode: "kinematic",
    difficulty: "standard",
    trialJitter: 0,
    mass: 0.06,
    friction: 0.8,
    sizeScale: 1,
    objectCount: item.spawnPositions?.length ?? 1,
    spawnPositions: item.spawnPositions,
    goalPositions: item.goalPositions,
    maxSteps: 1800,
  };
}
