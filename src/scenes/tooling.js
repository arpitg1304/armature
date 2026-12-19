// All dimensions here are millimetres in the kitting cell's display frame.
// Register fixtures against the shelf and hole pitch in create-kitting-cell.py.
export function tooling(T) {
  const group = new T.Group();
  group.scale.setScalar(0.001);
  const steel = new T.MeshStandardMaterial({
    metalness: 0.78,
    roughness: 0.29,
  });
  const polymer = new T.MeshStandardMaterial({ roughness: 0.48 });
  const box = new T.BoxGeometry();
  const collar = new T.LatheGeometry(
    [
      [18, 0],
      [20, 0],
      [21, 1],
      [21, 4],
      [20, 5],
      [18, 5],
    ].map(([x, y]) => new T.Vector2(x, y)),
    32,
  );
  const batches = new Map();
  function part(material, geometry, color, x, y, z, w = 1, h = 1, d = 1) {
    if (!batches.has(material)) batches.set(material, new Map());
    const batch = batches.get(material);
    if (!batch.has(geometry)) batch.set(geometry, []);
    batch
      .get(geometry)
      .push([
        new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
        new T.Color(color),
      ]);
  }
  const alloy = 0xc2c9d1,
    brass = 0xffbf52,
    graphite = 0x1d272f;
  // Slip-on collars on the six exported steel blanks. Populate the rear
  // row with turned bushings seated in a dark organizer.
  const bushing = new T.LatheGeometry(
    [
      [8, 0],
      [16, 0],
      [17, 1],
      [17, 43],
      [16, 44],
      [9, 44],
      [8, 43],
      [8, 0],
    ].map(([x, y]) => new T.Vector2(x, y)),
    32,
  );
  for (const x of [-630, 320]) {
    part(polymer, box, graphite, x, 242, -612, 219, 6, 114);
    for (let i = -1; i <= 1; i++) {
      const cx = x - 3 + i * 60;
      for (const y of [247, 270]) part(steel, collar, alloy, cx, y, -575);
      part(steel, bushing, brass, cx, 245, -635);
      part(steel, collar, alloy, cx, 245, -635, 0.93, 1, 0.93);
    }
  }
  // The black inserts in the other two bins become keyed connectors.
  for (const x of [-320, 630]) {
    part(polymer, box, graphite, x, 241, -603, 213, 4, 144);
    for (let i = -1; i <= 1; i++) {
      const cx = x - 6 + i * 59;
      for (const z of [-575, -642]) {
        if (z === -642) part(polymer, box, graphite, cx, 258, z, 41, 30, 59);
        part(polymer, box, 0xd2d5cf, cx, 275, z, 35, 5, 45);
        part(polymer, box, graphite, cx, 278, z, 29, 2, 38);
        for (const dx of [-16, 16])
          part(polymer, box, 0xe0e3dc, cx + dx, 282, z, 3, 10, 45);
        for (const dz of [-15, -5, 5, 15])
          for (const dx of [-6, 6])
            part(steel, box, brass, cx + dx, 285, z + dz, 2.5, 13, 2.5);
      }
    }
  }
  // Combination spanners hang by their box ends on the existing peg grid.
  const outline = new T.Shape();
  outline.moveTo(-6, -10);
  outline.bezierCurveTo(-19, -3, -12, 13, 0, 13);
  outline.bezierCurveTo(12, 13, 19, -3, 6, -10);
  outline.lineTo(6, -130);
  outline.bezierCurveTo(6, -139, 27, -144, 12, -169);
  outline.lineTo(9, -169);
  outline.lineTo(9, -150);
  outline.lineTo(-9, -150);
  outline.lineTo(-9, -169);
  outline.lineTo(-12, -169);
  outline.bezierCurveTo(-27, -144, -6, -139, -6, -130);
  outline.closePath();
  const eye = new T.Path();
  eye.absarc(0, 0, 8, 0, 2 * Math.PI);
  outline.holes.push(eye);
  const wrench = new T.ExtrudeGeometry(outline, {
    depth: 5,
    bevelThickness: 1,
    bevelSize: 1,
    bevelSegments: 3,
  });
  const hook = new T.CylinderGeometry(3, 3, 34, 16).rotateX(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const x = 22 + 64 * i,
      scale = 1.17 - 0.12 * i;
    part(steel, hook, alloy, x, 636, -728);
    part(steel, wrench, alloy, x, 639 - 7 * scale, -727, scale, scale, 1);
    part(
      steel,
      box,
      0x86939b,
      x,
      639 - 77 * scale,
      -721,
      7 * scale,
      108 * scale,
      1,
    );
    part(polymer, box, graphite, x, 638, -711, 8, 12, 4);
  }
  for (const [material, batch] of batches)
    for (const [geometry, instances] of batch) {
      const mesh = new T.InstancedMesh(geometry, material, instances.length);
      instances.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);
    }
  return group;
}
