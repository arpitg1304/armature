import { LIBRARY } from "./library.js";

// Expose the same type IDs in saved projects and agent operations. Compound
// collider data belongs to the versioned catalog, never to untrusted patches.
export const libraryEntries = Object.entries(LIBRARY).map(([type, spec]) => {
  const {
    label,
    category,
    role,
    kind,
    dims,
    grip,
    mass,
    friction,
    color,
    tags,
  } = spec;
  return {
    type,
    label,
    category,
    role,
    kind,
    dimensions: dims,
    grip,
    mass,
    friction,
    color,
    tags,
    shapes: spec.parts?.length ?? 1,
  };
});
export const libraryIndex = {
  count: libraryEntries.length,
  categories: [...new Set(libraryEntries.map((entry) => entry.category))],
  usage:
    "Use add with entity.id and entity.type. Defaults include role and SI dimensions. Use scale for uniform resizing. Library fixtures are fixed.",
};
export function filterLibrary({ query = "", role, maxGrip } = {}) {
  if (
    typeof query !== "string" ||
    query.length > 100 ||
    (role !== undefined && !["part", "fixture"].includes(role)) ||
    (maxGrip !== undefined && (!Number.isFinite(maxGrip) || maxGrip <= 0))
  )
    throw Error("Invalid library search.");
  const tokens = query.toLowerCase().trim().split(/\s+/);
  const found = libraryEntries.filter((entry) => {
    if (role && entry.role !== role) return false;
    if (
      maxGrip !== undefined &&
      (entry.role !== "part" || entry.grip > maxGrip)
    )
      return false;
    const text = [
      entry.type,
      entry.label,
      entry.category,
      entry.kind,
      ...entry.tags,
      ...entry.dimensions.map((n) => Math.round(n * 10000) / 10 + "mm"),
    ]
      .join(" ")
      .toLowerCase();
    return tokens.every((word) => text.includes(word));
  });
  return found;
}
export function searchLibrary({ offset = 0, ...filters } = {}) {
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw Error("Invalid library offset.");
  const found = filterLibrary(filters);
  // Exact ID lookup provides interior clearances without sending the entire
  // collider catalog on every discovery call.
  const exact = filters.query?.trim().toLowerCase();
  const geometry = found.find((e) => e.type === exact);
  if (offset === 0 && geometry) {
    const spec = LIBRARY[geometry.type];
    return {
      total: 1,
      offset,
      items: [
        structuredClone({
          ...geometry,
          ...(spec.grid ? { grid: spec.grid } : {}),
          ...(spec.hardware ? { hardware: spec.hardware } : {}),
          ...(spec.workcell ? {workcell:spec.workcell} : {}),
          parts: spec.parts,
          radius: spec.radius,
        }),
      ],
    };
  }
  return {
    total: found.length,
    offset,
    items: structuredClone(found.slice(offset, offset + 16)),
  };
}
export function libraryDefaults(type) {
  if (!Object.hasOwn(LIBRARY, type)) return null;
  const spec = LIBRARY[type];
  return {
    type,
    name: spec.label,
    role: spec.role,
    dimensions: [...spec.dims],
    mass: spec.mass,
    friction: spec.friction,
    color: spec.color,
  };
}

// Place a new item on clear tabletop space. Use the existing bodies' rotated
// bounds plus the footprints of goal markers, including the current selection.
export function tabletopSlot(env, project, dimensions) {
  const [width, , depth] = dimensions;
  const bodies = [
    ...env.objects,
    ...env.composerFixtures.map((f) => f.body),
    ...env.proxies.map((proxy) => proxy.body),
  ];
  const occupied = bodies.map((body) => {
    body.updateAABB();
    const { lowerBound: a, upperBound: b } = body.aabb;
    return [a.x, b.x, a.z, b.z];
  });
  for (const e of project.entities.filter((e) => e.role === "zone")) {
    const half = (Math.hypot(e.dimensions[0], e.dimensions[2]) * e.scale) / 2;
    occupied.push([
      e.position[0] - half,
      e.position[0] + half,
      e.position[2] - half,
      e.position[2] + half,
    ]);
  }
  const candidates = [];
  for (let ix = -7; ix <= 7; ix++)
    for (let iz = -9; iz <= 9; iz++) {
      const x = ix * 0.05,
        z = iz * 0.05;
      if (Math.abs(x) + width / 2 > 0.43 || Math.abs(z) + depth / 2 > 0.52)
        continue;
      candidates.push([x, z]);
    }
  candidates.sort(
    ([a, b], [c, d]) =>
      Math.hypot(a - env.model.spawnX, b - 0.15) -
      Math.hypot(c - env.model.spawnX, d - 0.15),
  );
  const slot = candidates.find(([x, z]) =>
    occupied.every(
      ([left, right, near, far]) =>
        x + width / 2 + 0.012 < left ||
        x - width / 2 - 0.012 > right ||
        z + depth / 2 + 0.012 < near ||
        z - depth / 2 - 0.012 > far,
    ),
  );
  if (!slot)
    throw Error("No clear tabletop slot. Move or remove an item first.");
  return [slot[0], dimensions[1] / 2 + 0.001, slot[1]];
}
