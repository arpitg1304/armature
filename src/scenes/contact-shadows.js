// Short-range occlusion on the horizontal worktop only. Dimensions in metres
// measured from the bundled meshes within 6 mm of the mounting plane.
// [centre offset from the base, width, depth, corner radius]
const mounts = {
  panda: [-0.041, 0.215, 0.178, 0.056],
  so101: [0.021, 0.087, 0.111, 0.014],
  ur5e: [0, 0.151, 0.151, 0.0755],
  xarm6: [0, 0.126, 0.126, 0.063],
};

// Each instance draws just the local footprint and penumbra. No full-screen
// buffer, readback, shadow map or color dependency on the scene lighting.
export function createContactShadows(T, scene) {
  const geometry = new T.InstancedBufferGeometry().copy(
    new T.PlaneGeometry(2, 2),
  );
  const capacity = 128;
  const attribute = (name) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4);
    a.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  };
  const pose = attribute("pose");
  const shape = attribute("shape");
  const shade = attribute("shade");
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      attribute vec4 pose, shape, shade;
      varying vec2 local, table;
      varying vec4 outline;
      varying float opacity;
      void main() {
        outline = shape;
        opacity = shade.x;
        local = vec2(position.x,-position.y) * (shape.xy + 3.0 * shape.w);
        table = pose.xy + mat2(pose.z,pose.w,-pose.w,pose.z) * local;
        gl_Position = projectionMatrix * viewMatrix * vec4(table.x,shade.y,table.y,1.);
      }`,
    fragmentShader: `
      varying vec2 local, table;
      varying vec4 outline;
      varying float opacity;
      void main() {
        if (abs(table.x)>1.4 || abs(table.y)>0.925) discard;
        vec2 d = abs(local) - outline.xy + outline.z;
        float gap = max(length(max(d,vec2(0.))) - outline.z,0.);
        float t = gap / outline.w;
        float occlusion = 0.64 * exp(-3.8*t) + 0.36 * exp(-0.75*t*t);
        gl_FragColor = vec4(0.008,0.016,0.023, opacity * occlusion);
      }`,
  });
  const layer = new T.Mesh(geometry, material);
  layer.name = "Studio / tabletop occlusion";
  layer.frustumCulled = false;
  layer.visible = false;
  layer.raycast = () => {};
  scene.add(layer);

  let count;
  function footprint(x, z, w, d, r, blur, opacity, angle = 0, y = 0.00035) {
    if (count >= capacity || opacity <= 0) return;
    pose.setXYZW(count, x, z, Math.cos(angle), Math.sin(angle));
    shape.setXYZW(count, w / 2, d / 2, r, blur);
    shade.setXYZW(count, opacity, y, 0, 0);
    count++;
  }
  function visible(node) {
    for (let parent = node; parent; parent = parent.parent)
      if (!parent.visible) return false;
    return true;
  }
  const axes = new T.Matrix4();
  return (
    env,
    objects,
    enabled,
    cinema,
    specs = env.objectSpecs,
    kitting = true,
  ) => {
    layer.visible = false;
    if (!enabled) return;
    count = 0;
    if (kitting) {
      // Kitting cell fixed fixtures, aligned to create-kitting-cell.py.
      footprint(-0.9, 0.41, 0.24, 0.19, 0.009, 0.023, 0.58);
      footprint(0.8, 0.35, 0.38, 0.3, 0.007, 0.019, 0.47);
      for (const x of [-0.91, 0.91])
        footprint(x, -0.72, 0.15, 0.158, 0.006, 0.014, 0.48);
    }
    const mount = mounts[env.model.id];
    if (mount && visible(env.root)) {
      const [dx, w, d, r] = mount;
      footprint(
        env.root.position.x + dx,
        env.root.position.z,
        w,
        d,
        r,
        0.22 * d,
        0.61,
        0,
        0.00125,
      );
    }

    for (const [i, object] of objects.entries()) {
      const spec = specs[i];
      if (!spec || !visible(object) || !object.children.some((m) => m.visible))
        continue;
      const p = object.position;
      const scale = object.scale.x;
      const w = (spec.dims?.[0] ?? spec.grip) * scale;
      const d = (spec.dims?.[2] ?? spec.grip) * scale;
      const h = spec.height * scale;
      const e = axes.makeRotationFromQuaternion(object.quaternion).elements;
      // Vertical support of a rotated box or cylinder. Use the actual visual
      // pose so a replay never inherits the live simulation's contact state.
      const support =
        spec.kind === "sphere"
          ? h
          : Math.abs(e[5]) * h +
            (spec.kind === "box"
              ? Math.abs(e[1]) * w + Math.abs(e[9]) * d
              : Math.hypot(e[1], e[9]) * w);
      const gap = Math.max(0, p.y - support / 2);
      const size = Math.min(w, d);
      const fade =
        1 - T.MathUtils.smoothstep(gap, 0, Math.min(size * 0.85, 0.03));
      if (!(fade > 0)) continue;
      const radius = spec.kind === "box" ? size * 0.07 : size / 2;
      const strength = cinema ? 0.62 : 0.54;
      footprint(
        p.x,
        p.z,
        w,
        d,
        radius,
        size * 0.32 + gap,
        strength * fade,
        Math.atan2(e[2], e[0]),
        0.0018,
      );
    }
    geometry.instanceCount = count;
    pose.needsUpdate = shape.needsUpdate = shade.needsUpdate = true;
    layer.visible = true;
  };
}
