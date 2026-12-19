// Shared, repeatable microrelief. Height uses red and roughness uses green.
// Generate once per finish without touching a simulation random stream.
export function microFinish(T, kind) {
  const size = 256,
    pixels = new Uint8Array(size * size * 4);
  let seed = 763;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  const metal = kind === "metal",
    rubber = kind === "rubber";
  for (let y = 0; y < size; y++) {
    const line = metal ? random() * 74 : 0;
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      const grain = random() * (rubber ? 100 : 56) + line;
      const ridges = rubber
        ? Math.cos(2 * Math.PI * 24 * (u + v)) *
          Math.cos(2 * Math.PI * 24 * (u - v)) *
          43
        : 0;
      // Faint handling marks in the gloss, leaving pigment untouched.
      const r = Math.hypot((u - 0.44) * 1.5, v - 0.55);
      const print =
        metal && r < 0.33
          ? Math.cos(209 * r + 3 * Math.sin(9 * u)) * (1 - r / 0.33) * 30
          : 0;
      const i = 4 * (y * size + x);
      pixels[i] = 128 + grain + ridges;
      pixels[i + 1] = Math.min(255, 210 + 0.6 * grain + print);
      pixels[i + 3] = 255;
    }
  }
  const map = new T.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

export function surface(material, map, scale) {
  material.roughnessMap = material.bumpMap = map;
  material.bumpScale = scale;
  return material;
}

// Two halves of one atlas cover the cap and sidewalls of a kitting block.
// Keep these markings flush so the coloured part retains its grasp envelope.
export function blockSkin(T) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 1024, 512);
  function rect(x, y, w, h, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  rect(40, 40, 432, 432, 45, "#858585");
  rect(45, 45, 422, 422, 41, "#fff");
  for (const x of [92, 420])
    for (const y of [92, 420]) {
      for (const [r, color] of [
        [22, "#676767"],
        [18, "#cecece"],
        [10, "#242424"],
      ])
        rect(x - r, y - r, 2 * r, 2 * r, r, color);
    }
  rect(135, 122, 242, 268, 15, "#ccc");
  rect(141, 130, 230, 255, 12, "#222");
  for (const x of [204, 308])
    for (const y of [177, 256, 335]) {
      rect(x - 33, y - 29, 66, 58, 8, "#626262");
      rect(x - 28, y - 21, 56, 44, 6, "#111");
      rect(x - 20, y + 3, 40, 10, 2, "#eee");
    }
  rect(512, 69, 512, 6, 0, "#717171");
  rect(512, 75, 512, 4, 0, "#eee");
  for (let i = 0; i < 9; i++) rect(603 + i * 39, 163, 17, 173, 8, "#939393");
  rect(512, 444, 512, 9, 0, "#919191");
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function blockUV(geometry, dimensions) {
  const { position, uv } = geometry.attributes;
  const { width, height, depth } = dimensions;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / width,
      y = position.getY(i) / height,
      z = position.getZ(i) / depth;
    const face = Math.floor(i / (position.count / 6));
    const cap = face === 2 || face === 3;
    const u = face < 2 ? z : x;
    uv.setXY(i, (cap ? 0 : 0.5) + (0.5 + u) * 0.5, 0.5 + (cap ? -z : y));
  }
}
