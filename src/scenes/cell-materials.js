// Linear reflectance, metallic fraction and roughness. The exported Blender
// batches are keyed by material name. Leave controls and the diffuser live.
const finishes = {
  "Warm white markings": [[0.8, 0.85, 0.8], 0.05, 0.5],
  "Warm grey laminate": [[0.23, 0.22, 0.21], 0.62, 0.58, "steel"],
  "Graphite powder coat": [[0.026, 0.029, 0.033], 0.06, 0.55, "powder"],
  "Anodized aluminum": [[0.31, 0.33, 0.35], 0.83, 0.43, "brushed"],
  "Black polymer": [[0.009, 0.014, 0.019], 0, 0.44],
  "ESD graphite": [[0.022, 0.044, 0.049], 0, 0.91, "mat"],
  "Petrol blue storage": [[0.032, 0.15, 0.166], 0, 0.42, "resin"],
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
  const size = finish === "steel" ? 512 : finish === "mat" ? 256 : 128;
  const pixels = new Uint8ClampedArray(size * size * 4);
  let seed = 98317;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let y = 0; y < size; y++) {
    const streak =
      finish === "brushed" || finish === "steel" ? noise() * 55 : 0;
    for (let x = 0; x < size; x++) {
      let value = 222 + streak + noise() * (finish === "powder" ? 60 : 32);
      const u = (2 * Math.PI * x) / size,
        v = (2 * Math.PI * y) / size;
      if (finish === "resin") {
        value = 226 + noise() * 39 + 4 * Math.sin(5 * u + Math.cos(v));
      } else if (finish === "mat") {
        // Fine registration marks at decimetre intervals on the work mat.
        const dx = Math.min(x, size - x),
          dy = Math.min(y, size - y);
        const nearest = Math.min(dx, dy);
        value =
          149 +
          noise() * 44 +
          7 * Math.sin(64 * (u + v)) * Math.cos(64 * (u - v));
        if (nearest < 2) value += 65;
        if (x % 64 < 2 || y % 64 < 2) value += 38;
        if (nearest < 3 && Math.max(dx, dy) <= 19) value += 70;
        // A fine half-step tick along each grid line.
        if (nearest < 10 && Math.abs(Math.max(dx, dy) - size / 2) <= 1)
          value += 58;
      } else if (finish === "steel") {
        // Long grain with interrupted strokes and slower polishing bands.
        const grain =
          Math.sin(53 * v + 0.6 * Math.sin(2 * u)) +
          0.7 * Math.sin(117 * v + u);
        value =
          184 +
          streak * 0.66 +
          10 * grain +
          noise() * 63 +
          6 * Math.cos(3 * v + Math.sin(u));
      }
      const i = (y * size + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  if (finish === "steel") {
    // Wrap short hairlines across both tile edges to avoid seams.
    for (let i = 0; i < 90; i++) {
      const x0 = (noise() + 0.5) * size,
        y0 = (noise() + 0.5) * size;
      const length = 15 + (noise() + 0.5) * 150,
        slope = noise() * 0.28;
      for (let j = 0; j < length; j++) {
        const x = Math.floor(x0 + j) % size,
          y = Math.floor(y0 + slope * j + size) % size;
        const index = 4 * (x + y * size);
        const wear = Math.sin((Math.PI * j) / length) * 0.6;
        for (let c = 0; c < 3; c++) pixels[index + c] *= 1 - wear;
      }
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
      if (["steel", "resin", "powder"].includes(surface)) {
        studio.bumpMap = studio.map;
        studio.bumpScale = surface === "steel" ? 0.00022 : 0.00009;
      }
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
