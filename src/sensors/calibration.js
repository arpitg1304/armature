export const cameraIds = ["overhead", "wrist", "custom"];
const fields = [
  "id",
  "enabled",
  "mount",
  "position",
  "rotation",
  "width",
  "height",
  "near",
  "far",
  "fov",
  "exposureEV",
];
export function validateCameraConfig(config) {
  if (
    config?.version !== "armature-cameras-v1" ||
    !Array.isArray(config.cameras) ||
    config.cameras.length !== 3 ||
    Object.keys(config).length !== 2
  )
    throw Error("Expected a configuration with three cameras.");
  let copy = JSON.parse(JSON.stringify(config));
  for (const [index, camera] of copy.cameras.entries()) {
    if (!camera || Object.keys(camera).some((key) => !fields.includes(key)))
      throw Error("Unexpected camera field.");
    if (
      camera.id !== cameraIds[index] ||
      !["world", "hand"].includes(camera.mount) ||
      typeof camera.enabled != "boolean"
    )
      throw Error("Invalid camera identity or mount.");
    if (
      ![160, 320, 640].includes(camera.width) ||
      camera.height !== (camera.width * 3) / 4
    )
      throw Error("Choose a supported image size.");
    for (let key of ["position", "rotation"])
      if (
        !Array.isArray(camera[key]) ||
        camera[key].length !== 3 ||
        !camera[key].every(Number.isFinite) ||
        camera[key].some((v) => Math.abs(v) > (key === "position" ? 5 : 180))
      )
        throw Error("Invalid camera " + key);
    for (let key of ["fov", "near", "far", "exposureEV"])
      if (!Number.isFinite(camera[key])) throw Error("Invalid camera " + key);
    if (
      camera.fov < 20 ||
      camera.fov > 110 ||
      camera.near < 0.001 ||
      camera.near > 1 ||
      camera.far <= camera.near ||
      camera.far > 30 ||
      camera.exposureEV < -2 ||
      camera.exposureEV > 2
    )
      throw Error("Camera range is invalid; far must exceed near.");
  }
  if (!copy.cameras.some((camera) => camera.enabled))
    throw Error("Keep at least one camera included.");
  return copy;
}

// Both preflight and the renderer use the same hand transform and XYZ degrees.
export function positionCamera(
  T,
  env,
  spec,
  camera = new T.PerspectiveCamera(),
) {
  const rotation = new T.Quaternion().setFromEuler(
    new T.Euler(...spec.rotation.map(T.MathUtils.degToRad), "XYZ"),
  );
  const position = new T.Vector3(...spec.position);
  if (spec.mount === "hand") {
    env.root.updateMatrixWorld(true);
    camera.position.copy(env.hand.localToWorld(position));
    camera.quaternion.copy(
      env.hand.getWorldQuaternion(new T.Quaternion()).multiply(rotation),
    );
  } else {
    camera.position.copy(position);
    camera.quaternion.copy(rotation);
  }
  camera.fov = spec.fov;
  camera.aspect = spec.width / spec.height;
  camera.near = spec.near;
  camera.far = spec.far;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return camera;
}

export function lookRotation(s, fe, Oe, Me = [0, 0, -1]) {
  let ke = new s.Matrix4().lookAt(
      new s.Vector3(...fe),
      new s.Vector3(...Oe),
      new s.Vector3(...Me),
    ),
    Ee = new s.Euler().setFromRotationMatrix(ke, "XYZ");
  return [Ee.x, Ee.y, Ee.z].map(s.MathUtils.radToDeg);
}
export function defaultCameraConfig(s, fe) {
  let Oe = fe.model.id === "so101",
    Me = [0.02, Oe ? 0.6 : 1.3, 0.025],
    ke = fe.model.cameraOffset.slice(),
    Ee = fe.hand.worldToLocal(fe.tcp().clone()).toArray(),
    Q = {
      enabled: !0,
      width: 320,
      height: 240,
      near: 0.006,
      far: 8,
      exposureEV: 0,
    };
  return {
    version: "armature-cameras-v1",
    cameras: [
      {
        ...Q,
        id: "overhead",
        mount: "world",
        position: Me,
        rotation: lookRotation(s, Me, [0.02, 0, 0]),
        fov: 42,
      },
      {
        ...Q,
        id: "wrist",
        mount: "hand",
        position: ke,
        rotation: lookRotation(s, ke, Ee, [0, 1, 0]),
        fov: 75,
      },
      {
        ...Q,
        id: "custom",
        enabled: !1,
        mount: "world",
        position: [0.55, 0.55, 0.7],
        rotation: lookRotation(
          s,
          [0.55, 0.55, 0.7],
          [0.02, 0.04, 0],
          [0, 1, 0],
        ),
        fov: 55,
      },
    ],
  };
}
