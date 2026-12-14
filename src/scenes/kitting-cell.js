import { installCellMaterials } from "./cell-materials.js";
import { Pe, fe } from "../../vendor/fflate.js";
import baseCell from "../../assets/scenes/kitting-cell.json.gz.b64";
import precisionLab from "../../assets/scenes/precision-lab.json.gz.b64";

function decodeCell(T, asset) {
  const data = JSON.parse(
    Pe(fe(Uint8Array.from(atob(asset), (c) => c.charCodeAt(0)))),
  );
  const group = new T.Group();
  for (const [name, batch] of Object.entries(data.groups)) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(batch.positions, 3),
    );
    geometry.setAttribute(
      "normal",
      new T.Float32BufferAttribute(batch.normals, 3),
    );
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        color: new T.Color().setRGB(...batch.color),
        metalness: batch.metalness,
        roughness: batch.roughness,
      }),
    );
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export function createKittingCell(T) {
  const cell = decodeCell(T, baseCell);
  cell.name = "Kitting cell / Blender";
  installCellMaterials(T, cell, () => decodeCell(T, precisionLab));
  const fill = new T.DirectionalLight("#e6f2f4", 0.65);
  fill.position.set(-1, 1.5, 0.5);
  cell.add(fill);
  return cell;
}
