// Panda finger-link coordinates in metres. Keep the inner faces at the
// commanded opening, extending extra thickness away from the grasp.
export const padLimits = {
  width: [0.012, 0.04],
  thickness: [0.005, 0.014],
  length: [0.025, 0.055],
};
export function fingerPad(profile, index) {
  const { width, thickness, length } = profile ?? {
    width: 0.024,
    thickness: 0.008,
    length: 0.044,
  };
  return {
    half: [width / 2, thickness / 2, length / 2],
    center: [0, ((index ? -1 : 1) * thickness) / 2, 0.014 + length / 2],
  };
}
export function syncPadMeshes(T, env) {
  for (const [i, joint] of env.fingers.entries()) {
    const link = joint.link;
    const old = link.getObjectByName("custom-pad");
    if (old) {
      link.remove(old);
      old.geometry.dispose();
      old.material.dispose();
    }
    const profile = env.config.composition?.fingerPads;
    for (const child of link.children)
      if (child.isMesh) child.visible = !profile;
    if (!profile) continue;
    const { center, half } = fingerPad(profile, i);
    const mesh = new T.Mesh(
      new T.BoxGeometry(...half.map((n) => 2 * n)),
      new T.MeshStandardMaterial({
        color: 0x273b49,
        metalness: 0.24,
        roughness: 0.54,
      }),
    );
    mesh.name = "custom-pad";
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.fromArray(center);
    link.add(mesh);
  }
}
