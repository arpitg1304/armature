// The top is the same continuous contact plane used by the other themes.
// Recess shading and registration marks are visual layout aids.
const pitchMM = 50;
const pitch = pitchMM / 1000;
export const gridCoordinate = (value) =>
  (Math.round((value * 1000) / pitchMM) * pitchMM) / 1000;
export function createIndustrialBench(T) {
  const bench = new T.Group();
  const finish = (color, metalness = 0.45, roughness = 0.48) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const frame = finish(0x263441),
    alloy = finish(0x8796a4),
    deck = finish(0x2a3846, 0.36, 0.56);
  function block(w, h, d, x, y, z, material) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    bench.add(mesh);
  }
  block(2.8, 0.056, 1.85, 0, -0.028, 0, deck);
  block(2.799, 0.004, 1.849, 0, -0.058, 0, alloy);
  block(2.76, 0.105, 1.81, 0, -0.1125, 0, frame);
  for (const x of [-1.23, 1.23])
    for (const z of [-0.76, 0.76]) block(0.11, 0.85, 0.11, x, -0.59, z, frame);
  const points = [];
  for (let x = -26; x <= 26; x++)
    for (let z = -17; z <= 17; z++) points.push([x * pitch, z * pitch]);
  function array(geometry, material, y, locations) {
    const mesh = new T.InstancedMesh(geometry, material, locations.length);
    const transform = new T.Matrix4().makeRotationX(-Math.PI / 2);
    locations.forEach(([x, z], i) =>
      mesh.setMatrixAt(i, transform.setPosition(x, y, z)),
    );
    mesh.receiveShadow = true;
    bench.add(mesh);
  }
  array(
    new T.CircleGeometry(0.005, 16),
    finish(0x0b111b, 0.05, 0.9),
    0.00008,
    points,
  );
  array(new T.RingGeometry(0.005, 0.00565, 16), alloy, 0.00009, points);
  const tick = finish(0xcad6df, 0.12);
  for (const side of [-1, 1]) {
    for (const major of [false, true]) {
      const ticks = (n) =>
        Array.from({ length: n * 2 + 1 }, (_, i) => i - n).filter(
          (i) => (i % 5 === 0) === major,
        );
      const len = major ? 0.023 : 0.011;
      array(
        new T.PlaneGeometry(0.0016, len),
        tick,
        0.0001,
        ticks(26).map((i) => [i * pitch, side * 0.9]),
      );
      array(
        new T.PlaneGeometry(len, 0.0016),
        tick,
        0.0001,
        ticks(17).map((i) => [side * 1.36, i * pitch]),
      );
    }
  }
  return bench;
}
