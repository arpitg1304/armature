import { tooling } from "./tooling.js";
// A single linear daylight profile drives both the visible windows and
// the reflection probe. Keep values above 1 until the final tone map.
export function daylight(T, row, column) {
  const intensity = [0.09, 0.62, 2.4, 5.6][row];
  const variation = 1 + 0.09 * Math.sin(7.1 * column + row);
  return new T.Color()
    .setRGB(0.61, 0.84, 1.08)
    .multiplyScalar(intensity * variation);
}

// Far-side partition, louvres and machine cabinets. Instanced batches
// keep the background inexpensive. All coordinates are in metres.
export function workshop(T) {
  const room = new T.Group();
  room.add(tooling(T));
  const structure = [],
    glass = [],
    panes = [],
    trim = [];
  const box = (batch, x, y, z, w, h, d, color) =>
    batch.push({ x, y, z, w, h, d, color });
  for (let side of [-1, 1]) {
    for (let bay = 0; bay < 4; bay++) {
      const x = side * (1.2 + bay * 0.86),
        z = -2.15;
      box(structure, x, 0.25, z, 0.86, 3.6, 0.11, 0x202831);
      for (let i = -1; i <= 1; i++)
        for (let j = 0; j < 4; j++) {
          const tint = daylight(T, j, side * bay * 3 + i);
          box(
            panes,
            x + i * 0.268,
            0.03 + j * 0.48,
            z + 0.06,
            0.25,
            0.449,
            0.03,
            tint,
          );
        }
      for (const y of [0.55, 0.63, 0.71, 0.79]) {
        box(trim, x, y, z + 0.09, 0.825, 0.012, 0.048, 0x627481);
      }
      box(trim, x + 0.42, 0.28, z + 0.08, 0.062, 3.56, 0.1, 0x354650);
      box(trim, x, 0.24, z + 0.16, 0.86, 0.052, 0.06, 0x222c35);
      const front = -1.71 + (bay % 2) * 0.23;
      box(structure, x, -0.41, front, 0.842, 1.17, 0.46, 0x24303a);
      box(trim, x, 0.19, front, 0.85, 0.05, 0.53, 0x5a6369);
      for (let drawer = 0; drawer < 5; drawer++) {
        const y = 0.054 - drawer * 0.178;
        box(structure, x, y, front + 0.234, 0.797, 0.166, 0.028, 0x35414a);
        box(trim, x, y + 0.033, front + 0.26, 0.48, 0.025, 0.038, 0x13191c);
      }
      if (bay % 2 === 0) {
        for (let j = 0; j < 3; j++) {
          box(
            structure,
            x - 0.26 + j * 0.25,
            0.297,
            front,
            0.228,
            0.16,
            0.32,
            0x133639,
          );
          box(
            trim,
            x - 0.26 + j * 0.25,
            0.294,
            front + 0.163,
            0.17,
            0.059,
            0.009,
            0x252c30,
          );
          box(
            glass,
            x - 0.26 + j * 0.25,
            0.3,
            front + 0.17,
            0.116,
            0.027,
            0.004,
            0x89928e,
          );
        }
        continue;
      }
      box(structure, x - 0.06, 0.337, front, 0.58, 0.24, 0.32, 0x182229);
      for (let i = 0; i < 9; i++)
        box(
          trim,
          x - 0.29 + i * 0.025,
          0.34,
          front + 0.161,
          0.011,
          0.156,
          0.005,
          0x070c0f,
        );
      box(glass, x + 0.16, 0.36, front + 0.163, 0.034, 0.013, 0.004, 0x7fcec4);
    }
  }
  // Under-rail task strip on the rear tooling panel.
  box(trim, -0.24, 0.698, -0.704, 1.02, 0.032, 0.075, 0x252b31);
  box(trim, -0.24, 0.676, -0.705, 1.018, 0.008, 0.068, 0x858584);
  const strip = new T.Mesh(
    new T.BoxGeometry(0.977, 0.014, 0.045),
    new T.MeshBasicMaterial(),
  );
  strip.position.set(-0.24, 0.684, -0.687);
  room.add(strip);
  room.userData.strip = strip;
  const unit = new T.BoxGeometry();
  const glazing = new T.MeshBasicMaterial();
  glazing.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec2 paneUV;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\npaneUV=uv;",
      );
    shader.fragmentShader =
      "varying vec2 paneUV;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      vec2 border=min(paneUV,1.-paneUV);
      float edge=smoothstep(0.,.09,min(border.x,border.y));
      diffuseColor.rgb*=mix(.58,1.,edge)*mix(.55,1.5,paneUV.y);
      `,
      );
  };
  for (const [batch, finish] of [
    [structure, new T.MeshStandardMaterial({ roughness: 0.64 })],
    [trim, new T.MeshStandardMaterial({ metalness: 0.72, roughness: 0.4 })],
    [glass, new T.MeshBasicMaterial()],
    [panes, glazing],
  ]) {
    const instances = new T.InstancedMesh(unit, finish, batch.length);
    batch.forEach(({ x, y, z, w, h, d, color }, i) => {
      instances.setMatrixAt(
        i,
        new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
      );
      instances.setColorAt(i, new T.Color(color));
    });
    room.add(instances);
  }
  return room;
}
