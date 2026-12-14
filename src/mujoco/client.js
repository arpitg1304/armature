import source from "armature:mujoco-worker";

// Every client owns one engine. Termination also releases the WASM heap if
// disposal interrupts a long load or step before native handles can be freed.
export function create() {
  const url = URL.createObjectURL(
    new Blob([source], { type: "text/javascript" }),
  );
  let worker;
  try {
    worker = new Worker(url, { name: "ARMATURE MuJoCo" });
  } finally {
    URL.revokeObjectURL(url);
  }
  const pending = new Map();
  let id = 0;
  function stop(error) {
    worker?.terminate();
    worker = null;
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }
  worker.onerror = (e) => stop(new Error(e.message || "MuJoCo worker failed"));
  worker.onmessageerror = () => stop(new Error("Unreadable MuJoCo result"));
  worker.onmessage = ({ data: { id, result, error } }) => {
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);
    if (error) task.reject(new Error(error));
    else task.resolve(result);
  };
  function request(method, params) {
    return new Promise((resolve, reject) => {
      if (!worker) throw Error("MuJoCo worker disposed");
      worker.postMessage({ id: ++id, method, params });
      pending.set(id, { resolve, reject });
    });
  }
  return {
    load: (model) => request("load", model),
    reset: () => request("reset"),
    step: (options = {}) => request("step", options),
    dispose: () => stop(new Error("MuJoCo worker disposed")),
  };
}
