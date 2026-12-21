import packed from "../generated/workcell-visuals.js";
import { Pe, fe } from "../../vendor/fflate.js";

const decoded = new Map();
export function workcellMesh(T, spec, color) {
  const id = spec.workcell.id;
  if (!decoded.has(id)) {
    decoded.set(
      id,
      JSON.parse(
        Pe(fe(Uint8Array.from(atob(packed[id]), (c) => c.charCodeAt(0)))),
      ),
    );
  }
  const group = new T.Group();
  group.userData.partType = spec.id;
  for (const [name, b] of Object.entries(decoded.get(id))) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        b.position.map((x) => x / 1e6),
        3,
      ),
    );
    geometry.setAttribute(
      "normal",
      new T.Float32BufferAttribute(
        b.normal.map((x) => x / 32767),
        3,
      ),
    );
    geometry.setIndex(b.index);
    const material = new T.MeshStandardMaterial({
      color: new T.Color().setRGB(...b.color),
      metalness: b.metalness,
      roughness: b.roughness,
    });
    if (
      typeof color === "string" &&
      color.toLowerCase() !== spec.color &&
      !["seal", "gold", "key"].includes(name)
    )
      material.color.set(color);
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

// One reusable offscreen renderer per open library. Cards retain only pixels.
export function workcellPreview(T) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 2);
  const key = new T.DirectionalLight(0xfffaf1, 2.8);
  key.position.set(2, 4, 3);
  const rim = new T.DirectionalLight(0xc1ddff, 2.4);
  rim.position.set(-3, 2, -1);
  scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xa7b5c1, 1.4));
  const models = new Map();
  return {
    draw(canvas, spec, angle) {
      const id = spec.workcell.id;
      if (!models.has(id)) {
        const model = workcellMesh(T, spec);
        model.children.forEach((m) => {
          m.material.metalness *= 0.42;
        });
        models.set(id, model);
      }
      const mesh = models.get(id);
      const radius = Math.hypot(...spec.dims) * 0.54;
      const aspect = canvas.width / canvas.height;
      renderer.setSize(canvas.width, canvas.height, false);
      camera.top = radius / Math.min(1, aspect);
      camera.bottom = -camera.top;
      camera.right = camera.top * aspect;
      camera.left = -camera.right;
      camera.position.set(Math.sin(angle), 0.79, Math.cos(angle));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      scene.add(mesh);
      renderer.render(scene, camera);
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(renderer.domElement, 0, 0);
      scene.remove(mesh);
    },
    dispose() {
      for (const mesh of models.values())
        for (const m of mesh.children) {
          m.geometry.dispose();
          m.material.dispose();
        }
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
