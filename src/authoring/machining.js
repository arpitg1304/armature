// Local SI frames. The machined face points up, slots are row-major from -Z.
export function machineGrid({
  columns,
  rows,
  pitchX,
  pitchZ,
  width,
  depth,
  height,
  floor,
  radius = 0.006,
  chamfer = 0.001,
  round = false,
}) {
  if (
    typeof round !== "boolean" ||
    ![columns, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 6) ||
    columns * rows > 24 ||
    ![pitchX, pitchZ, width, depth, height, floor, radius, chamfer].every(
      Number.isFinite,
    ) ||
    width < 0.004 ||
    depth < 0.004 ||
    height < 0.005 ||
    height > 0.12 ||
    floor < 0 ||
    floor > height - 0.003 ||
    (floor > 0 && floor < 0.002) ||
    pitchX * columns > 0.7 ||
    pitchZ * rows > 0.7 ||
    Math.min(pitchX - width, pitchZ - depth) < 0.008 ||
    radius < 0 ||
    radius > Math.min(pitchX - width, pitchZ - depth) / 2 ||
    chamfer < 0 ||
    chamfer > Math.min(0.0015, (height - floor) / 3, width / 4, depth / 4) ||
    (round && width !== depth)
  )
    throw Error("Invalid grid dimensions, wall thickness or edge treatment.");
  const x = columns * pitchX,
    z = rows * pitchZ,
    parts = [],
    slots = [];
  const box = (size, offset) => parts.push({ size, offset });
  if (floor) box([x, floor, z], [0, (floor - height) / 2, 0]);
  const wallZ = (pitchZ - depth) / 2,
    wallX = (pitchX - width) / 2;
  for (let row = 0; row <= rows; row++) {
    const end = row === 0 || row === rows;
    box(
      [x, height - floor, wallZ * (end ? 1 : 2)],
      [
        0,
        floor / 2,
        row * pitchZ -
          z / 2 +
          (row === 0 ? wallZ / 2 : row === rows ? -wallZ / 2 : 0),
      ],
    );
    if (row === rows) break;
    const cz = (row + 0.5) * pitchZ - z / 2;
    for (let col = 0; col <= columns; col++) {
      const edge = col === 0 || col === columns;
      box(
        [wallX * (edge ? 1 : 2), height - floor, depth],
        [
          col * pitchX -
            x / 2 +
            (col === 0 ? wallX / 2 : col === columns ? -wallX / 2 : 0),
          floor / 2,
          cz,
        ],
      );
      if (col < columns)
        slots.push([(col + 0.5) * pitchX - x / 2, floor - height / 2, cz]);
    }
  }
  return {
    dims: [x, height, z],
    parts,
    grid: {
      columns,
      rows,
      pitchX,
      pitchZ,
      width,
      depth,
      floor,
      radius,
      chamfer,
      round,
      slots,
      // Box proxies keep every opening clear. Report the diagonal excess.
      openingExcess: round ? (width * (Math.SQRT2 - 1)) / 2 : 0,
      edgeAllowance: radius * (1 - Math.SQRT1_2) + chamfer,
    },
  };
}

export function slotFrames(fixture) {
  const { grid } = fixture.spec;
  const { position, rotation, scale } = fixture.entity;
  if (rotation[0] || rotation[2]) throw Error("Keep array fixtures upright.");
  const yaw = (rotation[1] * Math.PI) / 180,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return grid.slots.map(([x, y, z]) => [
    position[0] + scale * (c * x + s * z),
    position[1] + scale * y,
    position[2] + scale * (c * z - s * x),
  ]);
}
