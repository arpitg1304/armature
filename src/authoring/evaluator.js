import source from "armature:stress-worker";

// A disposable worker keeps physics, solver state and evaluator information out
// of the live scene. Reuse the existing embedded simulator bytes, not its state.
export function evaluateProject(request, { signal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    let worker;
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    function finish(error, value) {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
      if (error) reject(error);
      else resolve(value);
    }
    const cancel = () => finish(signal.reason);
    const timer = setTimeout(
      () => finish(Error("Trial exceeded the worker time budget.")),
      request?.op === "branch" ? 300000 : 50000,
    );
    signal?.addEventListener("abort", cancel, { once: true });
    worker.onmessage = ({ data }) =>
      data.type === "progress"
        ? onProgress?.(data.progress)
        : data.type === "error"
          ? finish(Error(data.message))
          : finish(null, data.result);
    worker.onerror = (e) =>
      finish(Error(e.message || "Could not start the experiment worker."));
    try {
      worker.postMessage({ type: "experiment", request });
    } catch (error) {
      finish(error);
    }
  });
}
