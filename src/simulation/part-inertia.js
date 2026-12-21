// SI units, body-local axes. A block's centre, a spool's symmetry plane
// and a bottle's filled barrel centre are the authored reference origins.
export function principalMoments(spec, scale, mass) {
  const factor = mass * scale * scale;
  // Workcell Parts provides diagonal CAD moments about the bounds midpoint
  // per unit mass. Do not integrate overlapping contact proxies.
  if (spec.workcell) return spec.moments.map((v) => v * factor);
  // Library parts have disjoint, uniform-density boxes symmetric about
  // the body axes. Sum centroid moments and parallel-axis contributions.
  if (spec.library && spec.kind === "compound") {
    const volumes = spec.parts.map(({ size: [x, y, z] }) => x * y * z);
    const total = volumes.reduce((a, b) => a + b, 0);
    const moments = [0, 0, 0];
    for (const [i, { size, offset }] of spec.parts.entries()) {
      const weight = (factor * volumes[i]) / total;
      for (let axis = 0; axis < 3; axis++) {
        for (let j = 0; j < 3; j++)
          if (j !== axis)
            moments[axis] += weight * (size[j] ** 2 / 12 + offset[j] ** 2);
      }
    }
    return moments;
  }
  if (spec.kind === "box") {
    const [x, y, z] = spec.dims.map((v) => v * v);
    return [y + z, x + z, x + y].map((sum) => (factor * sum) / 12);
  }
  if (spec.kind === "sphere")
    return Array(3).fill(0.4 * factor * spec.radius ** 2);
  if (!["cylinder", "spool", "bottle"].includes(spec.kind)) return null;
  // Uniform solid cylinders. Bottle neck and cap are collision-only.
  // Spool flanges span the full radius, so exclude them from the core.
  const sections =
    spec.kind === "spool"
      ? [
          [spec.radius, 0.032, 0],
          [0.021, 0.006, -0.019],
          [0.021, 0.006, 0.019],
        ]
      : [[spec.radius, spec.height, 0]];
  const volume = sections.reduce((sum, [r, h]) => sum + r * r * h, 0);
  let axial = 0,
    transverse = 0;
  for (const [r, h, offset] of sections) {
    const weight = (factor * r * r * h) / volume;
    axial += (weight * r * r) / 2;
    transverse += weight * ((3 * r * r + h * h) / 12 + offset * offset);
  }
  return [transverse, axial, transverse];
}

export function installPartInertia(body, spec, scale) {
  // Arbitrary imported compounds retain Cannon's approximation. Their
  // overlapping boxes do not specify a density or a unique mass distribution.
  if (!body.mass || (spec.kind === "compound" && !spec.library)) return;
  const update = body.updateMassProperties.bind(body);
  body.updateMassProperties = () => {
    update();
    const moments = principalMoments(spec, scale, body.mass);
    if (!moments) return;
    body.inertia.set(...moments);
    body.invInertia.set(
      ...moments.map((i) => (i > 0 && !body.fixedRotation ? 1 / i : 0)),
    );
    body.updateInertiaWorld(true);
  };
  body.updateMassProperties();
}
