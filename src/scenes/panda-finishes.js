import { microFinish, surface } from "./workcell-finishes.js";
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
    // Split line around the lower cover and two pairs of recessed screws.
    ctx.fillStyle = "#889498";
    ctx.fillRect(0, 218, 880, 3);
    for (const x of [120, 760])
      for (const y of [130, 190]) {
        for (const [r, color] of [
          [12, "#748187"],
          [10, "#bbc4c6"],
          [6, "#283338"],
        ]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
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

// Use link-local coordinates so the access covers follow the rotary axes.
// A single paint shader provides the seam, machined rim and socket heads.
function cover(T, index, enamel) {
  const material = enamel.clone();
  const axis = index === 1 ? [0, -1, 0] : index === 3 ? [0, 1, 0] : [0, 0, 1];
  const centre = new T.Vector3(index === 3 ? 0.0825 : 0, 0, 0);
  const depth = index < 3 ? 0.1 : 0.077;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coverAxis = { value: new T.Vector3(...axis) };
    shader.uniforms.coverCentre = { value: centre };
    shader.uniforms.coverDepth = { value: depth };
    shader.vertexShader =
      "varying vec3 shellPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      shellPoint=position;
    `,
      );
    shader.fragmentShader =
      `
      uniform vec3 coverAxis, coverCentre;
      uniform float coverDepth;
      varying vec3 shellPoint;
    ` +
      shader.fragmentShader.replace(
        "#include <metalnessmap_fragment>",
        `
      #include <metalnessmap_fragment>
      vec3 localPoint=shellPoint-coverCentre;
      vec2 cap=vec2(localPoint.x,dot(localPoint,cross(vec3(1.,0.,0.),coverAxis)));
      float radius=length(cap);
      float aa=clamp(fwidth(radius)*.55,.00012,.0016);
      if(dot(localPoint,coverAxis)>coverDepth){
        float seam=1.-smoothstep(.00012,.00055+aa,abs(radius-.031));
        diffuseColor.rgb*=1.-.79*seam;
        vec2 socket=abs(cap)-vec2(.0275,.0275);
        float d=length(socket);
        float rim=smoothstep(.0021-aa,.0026+aa,d);
        float head=1.-smoothstep(.0037-aa,.004+aa,d);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.013+.3*rim),head);
        metalnessFactor=mix(metalnessFactor,.89,head);
        roughnessFactor=mix(roughnessFactor,.24,head);
      }
    `,
      );
  };
  return material;
}

// One bounded Loop subdivision pass on the cast link housings. Open seams
// keep their original boundaries. Limit displacement on long, thin faces.
function refineHousing(T, source) {
  const points = source.attributes.position;
  const ids = source.index.array;
  const vertices = Array.from({ length: points.count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(points, i),
  );
  const neighbours = vertices.map(() => new Set());
  const edges = new Map();
  const faces = [];
  function split(a, b, c) {
    const key = Math.min(a, b) * points.count + Math.max(a, b);
    let edge = edges.get(key);
    if (!edge) {
      edge = { a, b, id: points.count + edges.size, opposite: [] };
      edges.set(key, edge);
      neighbours[a].add(b);
      neighbours[b].add(a);
    }
    edge.opposite.push(c);
    return edge.id;
  }
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i],
      b = ids[i + 1],
      c = ids[i + 2];
    const ab = split(a, b, c),
      bc = split(b, c, a),
      ca = split(c, a, b);
    faces.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const result = new Float32Array(3 * (points.count + edges.size));
  const boundary = new Set();
  const point = new T.Vector3(),
    delta = new T.Vector3();
  for (const { a, b, id, opposite } of edges.values()) {
    point.addVectors(vertices[a], vertices[b]).multiplyScalar(0.5);
    if (opposite.length === 2) {
      delta
        .addVectors(vertices[opposite[0]], vertices[opposite[1]])
        .addScaledVector(point, -2)
        .multiplyScalar(0.125);
      point.add(delta.clampLength(0, 0.0006));
    } else {
      boundary.add(a);
      boundary.add(b);
    }
    point.toArray(result, 3 * id);
  }
  vertices.forEach((v, i) => {
    const ring = neighbours[i];
    point.copy(v);
    if (!boundary.has(i) && ring.size >= 3) {
      delta.set(0, 0, 0);
      for (const j of ring) delta.add(vertices[j]);
      delta
        .addScaledVector(v, -ring.size)
        .multiplyScalar(ring.size === 3 ? 3 / 16 : 3 / (8 * ring.size));
      point.add(delta.clampLength(0, 0.0006));
    }
    point.toArray(result, 3 * i);
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(result, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const uv = new Float32Array((result.length / 3) * 2);
  for (let i = 0; i < result.length / 3; i++) {
    const [x, y, z] = [result[i * 3], result[i * 3 + 1], result[i * 3 + 2]];
    uv[i * 2] = (x + 0.67 * z) * 13;
    uv[i * 2 + 1] = (y - 0.73 * z) * 13;
  }
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return geometry;
}

// Profiles are [radius, height] in millimetres along the link's local Z.
// The pedestal flares towards the offset mounting plate below its bearing.
function casting(T, profile, pedestal = false) {
  const geometry = new T.LatheGeometry(
    profile.map(([r, z]) => new T.Vector2(r / 1000, z / 1000)),
    96,
  ).rotateX(Math.PI / 2);
  if (pedestal) {
    const { position, normal } = geometry.attributes;
    const n = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      const t = T.MathUtils.clamp((position.getZ(i) - 0.028) / 0.103, 0, 1);
      position.setX(i, position.getX(i) - 0.031 * (1 - t * t * (3 - 2 * t)));
      // Inverse transpose of the height-dependent shear.
      n.fromBufferAttribute(normal, i);
      n.z -= n.x * (0.031 / 0.103) * 6 * t * (1 - t);
      n.normalize().toArray(normal.array, i * 3);
    }
  }
  return geometry;
}

// Each bearing is concentric with its link-local Z axis. These decorative
// surfaces attach only during spectator draws, including on replay robots.
function shell(T, geometry, index, enamel, seal, alloy) {
  const fittings = new T.Group();
  function band(radius, height, z, material, segments = 64) {
    const mesh = new T.Mesh(
      new T.CylinderGeometry(radius, radius, height, segments),
      material,
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z;
    mesh.receiveShadow = true;
    fittings.add(mesh);
    return mesh;
  }
  if (index === 0) {
    geometry = casting(
      T,
      [
        [0, 15],
        [88, 15],
        [92, 15.2],
        [93, 16],
        [93, 21],
        [92.6, 23],
        [91, 25],
        [87, 27],
        [82, 28],
        [79, 29],
        [76, 31],
        [74, 34],
        [72, 39],
        [69, 49],
        [64, 66],
        [59, 85],
        [56, 101],
        [55, 112],
        [55, 133],
        [54.7, 135],
        [54, 136],
        [0, 136],
      ],
      true,
    );
    const plate = new T.Mesh(
      casting(T, [
        [0, 2],
        [116, 2],
        [118, 4],
        [118, 13.5],
        [116.5, 15],
        [115, 15],
        [0, 15],
      ]),
      alloy,
    );
    plate.position.x = -0.031;
    plate.receiveShadow = true;
    fittings.add(plate);
    band(0.118, 0.003, 0.0015, seal).position.x = -0.031;
    band(0.054, 0.006, 0.138, alloy);
    band(0.0552, 0.0015, 0.1355, seal);
    for (let i = 0; i < 6; i++) {
      const angle = ((i + 0.5) * Math.PI) / 3;
      const x = 0.105 * Math.cos(angle) - 0.031,
        y = 0.105 * Math.sin(angle);
      band(0.0085, 0.001, 0.0155, seal).position.set(x, y, 0.0155);
      band(0.0065, 0.005, 0.0185, alloy).position.set(x, y, 0.0185);
      band(0.0034, 0.0003, 0.0211, seal, 6).position.set(x, y, 0.0211);
    }
  } else if (index === 7) {
    geometry = casting(T, [
      [0, 52],
      [42, 52],
      [43.8, 54],
      [43.8, 60],
      [44, 61],
      [44, 77],
      [43.9, 79],
      [43, 81],
      [41.5, 82],
      [36, 84],
      [34, 86],
      [33, 88],
      [33, 99],
      [32, 100],
      [31.5, 100],
      [31.5, 106],
      [30.5, 107],
      [0, 107],
    ]);
    band(0.0445, 0.005, 0.054, seal);
    band(0.0443, 0.002, 0.059, seal);
    band(0.0335, 0.004, 0.095, seal);
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const socket = band(0.0035, 0.001, 0.07, seal, 6);
      socket.position.set(
        0.0438 * Math.cos(angle),
        0.0438 * Math.sin(angle),
        0.07,
      );
      socket.rotation.set(0, 0, angle - Math.PI / 2);
    }
  } else {
    geometry = refineHousing(T, geometry);
    const z = [0, -0.192, 0, -0.121, 0, -0.259, 0][index];
    const r = index === 6 ? 0.0495 : 0.0555;
    band(r, 0.009, z + 0.002, seal);
    band(r + 0.0002, 0.0015, z + 0.007, alloy);
  }
  return {
    geometry,
    material:
      index === 7
        ? alloy
        : index >= 1 && index <= 4
          ? cover(T, index, enamel)
          : enamel,
    fittings,
  };
}

// The lead connects two points on the same rotating flange. All fittings
// are hand-local and stay clear of the moving fingertips.
function handHardware(T, seal, alloy) {
  const group = new T.Group();
  group.scale.setScalar(0.001);
  function add(geo, mat, x, y, z) {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const brass = new T.MeshStandardMaterial({
    color: 0xe5ab51,
    roughness: 0.3,
    metalness: 0.79,
  });
  const lead = new T.CatmullRomCurve3(
    [
      [0, -38, -36],
      [0, -55, -36],
      [0, -86, -34],
      [0, -99, -25],
      [0, -100, -6],
    ].map((p) => new T.Vector3(...p)),
  );
  add(new T.TubeGeometry(lead, 30, 3.3, 12, false), seal, 0, 0, 0);
  for (const [y, r, length, mat] of [
    [-45, 7, 6, alloy],
    [-51, 6, 6, brass],
    [-58, 5, 9, seal],
    [-64, 4, 4, alloy],
  ]) {
    add(new T.CylinderGeometry(r, r, length, 24), mat, 0, y, -36);
  }
  // Cover the original relief with a rubber strain relief and steel ferrules.
  add(new T.CylinderGeometry(6.4, 6.4, 40, 24), seal, 0, -66, -20);
  add(new T.CylinderGeometry(6, 6, 16, 24), alloy, 0, -39, -20);
  for (const y of [-48, -55, -78, -84])
    add(new T.CylinderGeometry(6.7, 6.7, 2, 24), alloy, 0, y, -20);
  for (const side of [-1, 1]) {
    add(new T.BoxGeometry(3, 138, 3), seal, side * 13, 0, 65);
    add(new T.BoxGeometry(1.4, 134, 2), alloy, side * 13, 0, 66.4);
  }
  return group;
}

function carriage(T, seal, alloy) {
  const group = new T.Group();
  group.scale.setScalar(0.001);
  const slide = new T.Mesh(new T.BoxGeometry(23, 23, 7), alloy);
  slide.position.set(0, 14, 7);
  group.add(slide);
  for (const x of [-1, 1]) {
    const screw = new T.Mesh(new T.CylinderGeometry(2.2, 2.2, 1, 6), seal);
    screw.rotation.z = Math.PI / 2;
    screw.position.set(11.5 * x, 16, 7);
    group.add(screw);
  }
  return group;
}

export function createPandaFinishes(T) {
  const finishes = new Map();
  const enamel = new T.MeshStandardMaterial({
    color: 0xcccac9,
    metalness: 0.1,
    roughness: 0.32,
  });
  const seal = new T.MeshStandardMaterial({
    color: 0x303039,
    metalness: 0.32,
    roughness: 0.43,
  });
  const alloy = new T.MeshStandardMaterial({
    color: 0xa9abb0,
    metalness: 0.88,
    roughness: 0.26,
  });
  const rubber = microFinish(T, "rubber");
  const paint = microFinish(T, "paint");
  surface(enamel, paint, 0.000057);
  surface(alloy, microFinish(T, "metal"), 0.00004);
  surface(seal, rubber, 0.00006);
  const hardware = new Map();
  let current;
  let parts = [];
  return (robot, enabled) => {
    if (current !== robot) {
      current = robot;
      parts = [];
      if (robot.model.id !== "panda") return;
      for (let i = 0; i < 8; i++) {
        const link = robot.links["panda_link" + i];
        const mesh = link.children.find((child) => child.isMesh);
        if (!finishes.has(i))
          finishes.set(i, shell(T, mesh.geometry, i, enamel, seal, alloy));
        parts.push({
          mesh,
          original: mesh.material,
          geometry: mesh.geometry,
          studio: finishes.get(i),
        });
      }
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
            material: surface(
              finish(T, finger),
              finger ? rubber : paint,
              finger ? 0.00009 : 0.00005,
            ),
          });
        if (!hardware.has(name))
          hardware.set(
            name,
            finger ? carriage(T, seal, alloy) : handHardware(T, seal, alloy),
          );
        parts.push({
          mesh,
          original: mesh.material,
          geometry: mesh.geometry,
          studio: { ...finishes.get(finger), fittings: hardware.get(name) },
        });
      }
    }
    for (const { mesh, original, geometry, studio } of parts) {
      if (studio.fittings) {
        if (enabled) mesh.add(studio.fittings);
        else mesh.remove(studio.fittings);
      }
      if (enabled) studio.material.envMapIntensity = original.envMapIntensity;
      mesh.geometry = enabled ? studio.geometry : geometry;
      mesh.material = enabled ? studio.material : original;
    }
  };
}
