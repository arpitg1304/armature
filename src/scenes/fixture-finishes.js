// Printed registration lines and captive screw seats follow the authored
// plate's local coordinate system. Cut out every bore, including the bevel.
export function plateMarkings(T, { grid, dims, hardware }) {
  const [width, height, depth] = dims;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round((1024 * depth) / width);
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  const scale = canvas.width / (width * 1000);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#3f515d";
  ctx.lineWidth = 0.6;
  const w = width * 500 - 6,
    d = depth * 500 - 6;
  ctx.beginPath();
  ctx.roundRect(-w, -d, 2 * w, 2 * d, 5);
  ctx.stroke();
  const radius = grid.width * 500;
  const group = new T.Group();
  const ring = new T.LatheGeometry(
    [
      [radius + 1, 0],
      [radius + 8, 0],
      [radius + 8, 0.25],
      [radius + 7, 0.75],
      [radius + 1, 0.75],
      [radius + 1, 0],
    ].map(([x, y]) => new T.Vector2(x / 1000, y / 1000)),
    48,
  );
  const metal = new T.MeshStandardMaterial({
    color: 0x727d83,
    metalness: 0.85,
    roughness: 0.33,
  });
  for (const [i, [x, , z]] of grid.slots.entries()) {
    const seat = new T.Mesh(ring, metal);
    seat.position.set(x, height / 2, z);
    group.add(seat);
    ctx.save();
    ctx.translate(x * 1000, z * 1000);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#243a45";
    ctx.font = "bold 6px monospace";
    ctx.fillText(String(i + 1).padStart(2, "0"), 17, 2);
    ctx.restore();
  }
  ctx.fillStyle = "#223643";
  ctx.fillRect(-40, -6, 80, 12);
  ctx.fillStyle = "#efb548";
  ctx.fillRect(-38, -4, 2, 8);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 5px monospace";
  ctx.fillText(
    hardware.type === "bolt"
      ? "ARMATURE   /   M10 HEX"
      : "ARMATURE   /   M6 SOCKET",
    -33,
    1.8,
  );
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const ink = new T.Mesh(
    new T.PlaneGeometry(width, depth),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  ink.rotation.x = -Math.PI / 2;
  ink.position.y = height / 2 + 0.00004;
  group.add(ink);
  return group;
}

// Bonded grip and cap details move with the driver, including in replay.
export function driverSleeve(T, radius) {
  const group = new T.Group();
  const black = new T.MeshStandardMaterial({
    color: 0x0d151e,
    roughness: 0.75,
  });
  const silver = new T.MeshStandardMaterial({
    color: 0xabbac7,
    roughness: 0.28,
    metalness: 0.86,
  });
  const ring = new T.TorusGeometry(radius, 0.00045, 6, 48);
  for (const y of [-18, -16, -14, 14, 16, 18]) {
    const rib = new T.Mesh(ring, black);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = y / 1000;
    group.add(rib);
  }
  const recess = new T.CylinderGeometry(0.0018, 0.0018, 0.0004, 6);
  const head = new T.CylinderGeometry(0.003, 0.003, 0.0006, 24);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    const x = radius * 0.6 * Math.cos(a),
      z = radius * 0.6 * Math.sin(a);
    for (const [geo, mat, y] of [
      [head, silver, 0.0502],
      [recess, black, 0.0505],
    ]) {
      const mesh = new T.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      group.add(mesh);
    }
  }
  return group;
}
