// Project the nameplate onto the existing Panda hand casting. The two faces
// look along opposite X axes. The fingers travel along Y, with +Z at the tips.
function project(T, geometry, finger) {
  // Use a single projection direction per triangle. Interpolating opposite
  // signs across an end cap would stretch the nameplate across the seam.
  const projected = geometry.toNonIndexed();
  const positions = projected.getAttribute("position");
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const start = i - (i % 3);
    const side =
      positions.getX(start) +
        positions.getX(start + 1) +
        positions.getX(start + 2) <
      0
        ? -1
        : 1;
    uv[2 * i] = finger ? 0.5 + x / 0.022 : 0.5 - (side * y) / 0.22;
    uv[2 * i + 1] = 1 - z / (finger ? 0.055 : 0.07);
  }
  projected.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return projected;
}

function finish(T, finger) {
  const canvas = document.createElement("canvas");
  canvas.width = finger ? 96 : 880;
  canvas.height = finger ? 240 : 280;
  const ctx = canvas.getContext("2d");
  if (finger) {
    ctx.fillStyle = "#39454c";
    ctx.fillRect(0, 0, 96, 240);
    ctx.fillStyle = "#171d20";
    ctx.fillRect(0, 153, 96, 87);
    ctx.fillStyle = "#303739";
    for (let y = 160; y < 235; y += 9) ctx.fillRect(0, y, 96, 3);
  } else {
    ctx.fillStyle = "#dde1e2";
    ctx.fillRect(0, 0, 880, 280);
    ctx.fillStyle = "#1f3039";
    ctx.fillRect(290, 146, 300, 56);
    ctx.fillStyle = "#bcf371";
    ctx.fillRect(304, 159, 7, 30);
    ctx.fillStyle = "#f5f7f7";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("ARMATURE", 326, 183);
    ctx.font = "22px monospace";
    ctx.fillText("PANDA", 501, 182);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map,
    roughness: finger ? 0.83 : 0.36,
    metalness: finger ? 0.04 : 0.32,
  });
}

// Reuse two projected meshes and two materials across robot switches.
export function createPandaFinishes(T) {
  const finishes = new Map();
  let current;
  let parts = [];
  return (robot, enabled) => {
    if (current !== robot) {
      current = robot;
      parts = [];
      if (robot.model.id !== "panda") return;
      for (const name of [
        "panda_hand",
        "panda_leftfinger",
        "panda_rightfinger",
      ]) {
        const mesh = robot.links[name].children.find((child) => child.isMesh);
        const finger = name !== "panda_hand";
        if (!finishes.has(finger))
          finishes.set(finger, {
            geometry: project(T, mesh.geometry, finger),
            material: finish(T, finger),
          });
        parts.push({
          mesh,
          original: mesh.material,
          geometry: mesh.geometry,
          studio: finishes.get(finger),
        });
      }
    }
    for (const { mesh, original, geometry, studio } of parts) {
      if (enabled) studio.material.envMapIntensity = original.envMapIntensity;
      mesh.geometry = enabled ? studio.geometry : geometry;
      mesh.material = enabled ? studio.material : original;
    }
  };
}
