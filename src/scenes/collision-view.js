// Live diagnostic layer. Read the actual physics shapes and local transforms,
// never derive a collision volume from the decorative mesh.
export function createCollisionView(T) {
  const root = new T.Group();
  root.name = "Collision inspection";
  const marker = new T.SphereGeometry(0.0035, 10, 8);
  const paint = (color) =>
    new T.LineBasicMaterial({
      color,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.88,
    });
  const part = paint(0xbafa64),
    pad = paint(0xffac51),
    fixture = paint(0x56ceff);
  const center = new T.MeshBasicMaterial({
    color: 0xff477b,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  let world;
  function add(body, material) {
    const group = new T.Group();
    group.userData.body = body;
    body.shapes.forEach((shape, i) => {
      let geometry;
      if (shape.halfExtents) {
        const { x, y, z } = shape.halfExtents;
        const box = new T.BoxGeometry(2 * x, 2 * y, 2 * z);
        geometry = new T.EdgesGeometry(box);
        box.dispose();
      } else if (shape.vertices && shape.faces) {
        const points = [];
        for (const face of shape.faces)
          for (let j = 0; j < face.length; j++) {
            const a = face[j],
              b = face[(j + 1) % face.length];
            if (a < b) points.push(shape.vertices[a], shape.vertices[b]);
          }
        geometry = new T.BufferGeometry().setFromPoints(points);
      } else if (shape.radius) {
        const sphere = new T.SphereGeometry(shape.radius, 12, 8);
        geometry = new T.WireframeGeometry(sphere);
        sphere.dispose();
      } else return;
      const lines = new T.LineSegments(geometry, material);
      lines.position.copy(body.shapeOffsets[i]);
      lines.quaternion.copy(body.shapeOrientations[i]);
      lines.renderOrder = 100;
      group.add(lines);
    });
    if (body.mass > 0) {
      const dot = new T.Mesh(marker, center);
      dot.renderOrder = 101;
      group.add(dot);
    }
    root.add(group);
  }
  return (env) => {
    if (world !== env.world) {
      root.traverse((node) => {
        if (node.isLineSegments) node.geometry.dispose();
      });
      root.clear();
      world = env.world;
      for (const body of env.objects) add(body, part);
      for (const proxy of env.proxies)
        if (proxy.kind.startsWith("finger")) add(proxy.body, pad);
      for (const { body } of [...env.composerFixtures, ...env.trialFixtures])
        add(body, fixture);
      if (env.insertionFixture) add(env.insertionFixture.body, fixture);
    }
    for (const group of root.children) {
      const { body } = group.userData;
      group.position.copy(body.position);
      group.quaternion.copy(body.quaternion);
    }
    return root;
  };
}
