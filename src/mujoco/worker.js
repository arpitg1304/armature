import init from "@mujoco/mujoco";
import wasmBinary from "@mujoco/mujoco/mujoco.wasm";
import { loadScene } from "./scene.js";

let scene;
let engine;
async function run(method, params) {
  if (method === "load") {
    engine ??= await init({ wasmBinary, locateFile: (path) => path });
    const model =
      params instanceof Blob ? JSON.parse(await params.text()) : params;
    const next = await loadScene(engine, model);
    scene?.dispose();
    scene = next.scene;
    return next.initial;
  }
  if (!scene) throw Error("Load a MuJoCo model first");
  if (method === "step") return scene.step(params);
  if (method === "reset") return scene.reset();
  throw Error("Unknown MuJoCo operation");
}

// File IO and hashing are asynchronous. Serialize requests so a queued step
// can never overtake the model it belongs to.
let queue = Promise.resolve();
self.onmessage = ({ data: { id, method, params } }) => {
  queue = queue.then(async () => {
    try {
      self.postMessage({ id, result: await run(method, params) });
    } catch (error) {
      self.postMessage({ id, error: error?.message || String(error) });
    }
  });
};
