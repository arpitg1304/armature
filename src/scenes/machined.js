// Shape coordinates are X and -Z before rotation onto the bench.
export function machinedMesh(T, spec, material) {
  const {
      grid: g,
      dims: [w, h, d],
    } = spec,
    b = g.chamfer;
  const shape = new T.Shape(),
    x = w / 2 - b,
    y = d / 2 - b,
    r = Math.max(0, g.radius - b);
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  for (const [cx, , cz] of g.slots) {
    const hole = new T.Path(),
      a = g.width / 2 + b,
      k = g.depth / 2 + b;
    if (g.round) hole.absarc(cx, -cz, a, 0, 2 * Math.PI, true);
    else {
      hole.moveTo(cx - a, -cz - k);
      hole.lineTo(cx - a, -cz + k);
      hole.lineTo(cx + a, -cz + k);
      hole.lineTo(cx + a, -cz - k);
      hole.closePath();
    }
    shape.holes.push(hole);
  }
  const group = new T.Group();
  function add(geometry, y) {
    const m = new T.Mesh(geometry, material);
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  }
  if (g.floor) add(new T.BoxGeometry(w, g.floor, d), (-h + g.floor) / 2);
  material.metalness = 0.38;
  const body = add(
    new T.ExtrudeGeometry(shape, {
      depth: h - g.floor - 2 * b,
      bevelEnabled: b > 0,
      bevelSegments: 1,
      bevelThickness: b,
      bevelSize: b,
      curveSegments: 20,
    }),
    -h / 2 + g.floor + b,
  );
  body.rotation.x = -Math.PI / 2;
  return group;
}
