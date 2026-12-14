// Local-only edition. Compile models from the user's own Menagerie checkout.
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { homedir } from "node:os";
import fs from "node:fs/promises";
import path from "node:path";

const home = path.join(homedir(), ".cache/robot-harness");
const python =
  process.env.RAH_MUJOCO_PYTHON || path.join(home, "mujoco-venv/bin/python");
const assets =
  process.env.MENAGERIE_HOME || path.join(home, "mujoco_menagerie");
const read = (name) => fs.readFile(name, "utf8");
const models = {};
for (const [robot, dir] of Object.entries({
  panda: "franka_emika_panda",
  so101: "robotstudio_so101",
})) {
  const model = JSON.parse(
    execFileSync(
      python,
      ["scripts/mujoco-reference.py", robot, "0.06", "--demo"],
      { maxBuffer: 200 * 1024 ** 2 },
    ),
  );
  const { demoTargets, limits, target, controlHz, substeps } = model;
  delete model.demoTargets;
  models[robot] = {
    demoTargets,
    limits,
    target,
    controlHz,
    substeps,
    source:
      "https://github.com/google-deepmind/mujoco_menagerie/tree/main/" + dir,
    license: await read(path.join(assets, dir, "LICENSE")),
    data: gzipSync(JSON.stringify(model), { level: 4 }).toString("base64"),
  };
}
const script = (src) =>
  "<script>" + src.replace(/<\/script/gi, "<\\/script") + "</script>";
const css = await read("src/dynamics/studio.css");
const html = (await read("dist/robotics-arm-studio.html"))
  .replace(/<title>.*?<\/title>/, "<title>Armature · MuJoCo Studio</title>")
  .replace("</head>", () => "<style>" + css + "</style></head>");
const extra = [
  await read("src/dynamics/studio.html"),
  script(await read("dist/armature-mujoco.js")),
  script(
    "window.studioModels=" +
      JSON.stringify(models) +
      ";\n" +
      (await read("src/dynamics/studio.js")),
  ),
].join("\n");
const result = html.replace("</body>", () => extra + "</body>");
await fs.writeFile("dist/armature-dynamics.html", result);
console.log(
  "Built dist/armature-dynamics.html",
  Buffer.byteLength(result),
  "bytes",
);
