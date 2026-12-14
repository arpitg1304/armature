import { build } from "esbuild";
import fs from "node:fs/promises";

const options = {
  bundle: true,
  write: false,
  target: "es2022",
  legalComments: "inline",
};
const worker = await build({
  ...options,
  entryPoints: ["src/mujoco/worker.js"],
  format: "iife",
  define: { process: "undefined", "import.meta.url": "self.location.href" },
  external: ["module"],
  loader: { ".wasm": "binary" },
});
const client = await build({
  ...options,
  entryPoints: ["src/mujoco/client.js"],
  format: "iife",
  globalName: "ArmatureMuJoCo",
  plugins: [
    {
      name: "inline-dynamics",
      setup(b) {
        b.onResolve({ filter: /^armature:mujoco-worker$/ }, () => ({
          path: "worker",
          namespace: "inline",
        }));
        b.onLoad({ filter: /.*/, namespace: "inline" }, () => ({
          contents: worker.outputFiles[0].text,
          loader: "text",
        }));
      },
    },
  ],
});
const licenses = await Promise.all(
  ["LICENSE", "vendor/mujoco-LICENSE.txt", "vendor/mujoco-THIRD-PARTY.md"].map(
    (path) => fs.readFile(path, "utf8"),
  ),
);
const notice = [
  "ARMATURE browser worker, GPL-3.0-only. https://github.com/arpitg1304/armature",
  licenses[0],
  "MuJoCo 4.1.0 by Google DeepMind. https://github.com/google-deepmind/mujoco",
  "Includes the official single-threaded WASM module and JS bindings bundled for offline use.",
  ...licenses.slice(1),
]
  .join("\n\n")
  .replaceAll("*/", "* /");
const source = (
  "/*!\n" +
  notice +
  "\n*/\n" +
  client.outputFiles[0].text
).replace(/<\/script/gi, "<\\/script");
await fs.mkdir("dist", { recursive: true });
await fs.writeFile("dist/armature-mujoco.js", source);
console.log(
  "Built offline dist/armature-mujoco.js (" +
    Buffer.byteLength(source) +
    " bytes)",
);
