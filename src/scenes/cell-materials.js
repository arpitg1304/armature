// Linear reflectance, metallic fraction and roughness. The exported Blender
// batches are keyed by material name. Leave controls and the diffuser live.
const finishes = {
  "Warm grey laminate": [[0.245, 0.26, 0.255], 0, 0.63, "laminate"],
  "Graphite powder coat": [[0.037, 0.053, 0.069], 0.06, 0.55, "powder"],
  "Anodized aluminum": [[0.62, 0.69, 0.73], 0.92, 0.33, "brushed"],
  "Black polymer": [[0.009, 0.014, 0.019], 0, 0.44],
  "ESD graphite": [[0.022, 0.044, 0.049], 0, 0.91, "mat"],
  "Petrol blue storage": [[0.015, 0.15, 0.18], 0, 0.36],
};

// The cell has no exported UVs. Project each unindexed triangle onto its
// dominant plane so adjoining faces share a consistent scale in metres.
function projectSurface(T, geometry) {
  const { position, normal } = geometry.attributes;
  const uv = new Float32Array(position.count * 2);
  const face = new T.Vector3(),
    corner = new T.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    face.set(0, 0, 0);
    for (let j = i; j < i + 3; j++)
      face.add(corner.fromBufferAttribute(normal, j));
    const x = Math.abs(face.x),
      y = Math.abs(face.y),
      z = Math.abs(face.z);
    for (let j = i; j < i + 3; j++) {
      uv[2 * j] = x > y && x > z ? position.getZ(j) : position.getX(j);
      uv[2 * j + 1] = y >= x && y >= z ? position.getZ(j) : position.getY(j);
    }
  }
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
}

// One mipmapped 100 mm tile per finish. Generate locally so spectator
// rendering never advances any simulation or sensor random stream.
function surfaceTile(T, finish) {
  const size = finish === "mat" || finish === "laminate" ? 256 : 128;
  const pixels = new Uint8ClampedArray(size * size * 4);
  let seed = 98317;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let y = 0; y < size; y++) {
    const streak = finish === "brushed" ? noise() * 55 : 0;
    for (let x = 0; x < size; x++) {
      let value = 222 + streak + noise() * (finish === "powder" ? 60 : 32);
      if (finish === "mat") {
        // Fine registration marks at decimetre intervals on the work mat.
        const dx = Math.min(x, size - x),
          dy = Math.min(y, size - y);
        const nearest = Math.min(dx, dy);
        value = 149 + noise() * 44;
        if (nearest < 2) value += 35;
        if (nearest < 3 && Math.max(dx, dy) <= 19) value += 70;
        // A fine half-step tick along each grid line.
        if (nearest < 10 && Math.abs(Math.max(dx, dy) - size / 2) <= 1)
          value += 58;
      } else if (finish === "laminate") {
        // Small mineral flecks under a fine satin finish.
        const chip = noise();
        value = 214 + noise() * 23;
        if (chip < -0.47) value -= 72;
        if (chip > 0.46) value += 36;
      }
      const i = (y * size + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  const tile = new T.DataTexture(new Uint8Array(pixels.buffer), size, size);
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.repeat.set(10, 10);
  tile.magFilter = T.LinearFilter;
  tile.minFilter = T.LinearMipmapLinearFilter;
  tile.anisotropy = 4;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

export function installCellMaterials(T, cell, createDetails) {
  const batches = [];
  const finishesByName = new Map();
  for (const mesh of cell.children) {
    const finish = finishes[mesh.name];
    if (!finish) continue;
    const [color, metalness, roughness, surface] = finish;
    const original = mesh.material;
    const studio = original.clone();
    studio.color.setRGB(...color);
    studio.metalness = metalness;
    studio.roughness = roughness;
    if (surface) {
      projectSurface(T, mesh.geometry);
      studio.map = surfaceTile(T, surface);
      if (surface !== "mat") studio.roughnessMap = studio.map;
    }
    finishesByName.set(mesh.name, studio);
    batches.push({ mesh, original, studio });
  }
  // Only the spectator uses the extra geometry. Reuse the exact same
  // finishes, lighting response and texture tiles as the base cell.
  let details;
  cell.userData.setStudioMaterials = (enabled) => {
    if (enabled && !details) {
      details = createDetails();
      details.name = "Precision Lab / spectator";
      for (const mesh of details.children) {
        const material = finishesByName.get(mesh.name);
        if (material) {
          if (material.map) projectSurface(T, mesh.geometry);
          mesh.material = material;
        }
        // Short, unique names keep lookups on the original batches stable.
        mesh.name = "Detail / " + mesh.name;
      }
      cell.add(details);
    }
    if (details) details.visible = enabled;
    for (const { mesh, original, studio } of batches) {
      if (enabled) studio.envMapIntensity = original.envMapIntensity;
      mesh.material = enabled ? studio : original;
    }
  };
}
