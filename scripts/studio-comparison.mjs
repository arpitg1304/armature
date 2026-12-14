import { createHash, randomInt, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { placementObjective } from "../src/authoring/policy-objective.js";
import { policyRuntime, runner } from "./studio-runtime.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const rah = dirname(runner);
const hash = (value) =>
  createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");
const starter = readFileSync(join(root, "scripts/studio-starter.py"), "utf8");
function tree(dir, pattern) {
  return readdirSync(dir, { recursive: true })
    .filter((f) => pattern.test(f))
    .sort()
    .map((f) => [f, hash(readFileSync(join(dir, f), "utf8"))]);
}
export function fingerprints() {
  const file = (path) => hash(readFileSync(path, "utf8"));
  return {
    rigHash: file(join(rah, "rigs/armature-panda-bench.json")),
    evaluatorHash: file(join(root, "src/authoring/policy-objective.js")),
    simulatorHash: hash([
      process.version,
      file(join(root, "package-lock.json")),
      tree(join(root, "src"), /\.js$/),
      tree(join(root, "assets"), /\.b64$/),
      file(
        resolve(
          rah,
          "../../robot-env-protocol/robot_env_protocol/adapters/armature/bridge.mjs",
        ),
      ),
    ]),
    harnessHash: hash([
      tree(rah, /\.py$/),
      file(join(root, "scripts/studio-runtime.mjs")),
      file(join(root, "scripts/studio-comparison.mjs")),
      file(join(root, "scripts/studio-starter.py")),
    ]),
  };
}
function totals(rows) {
  const scores = ["starter", "draft"].map((side) => {
    const runs = rows.filter((r) => r.side === side);
    const successes = runs.filter((r) => r.ok);
    return {
      side,
      passed: successes.length,
      total: runs.length,
      meanTicks: successes.length
        ? Math.round(
            successes.reduce((v, r) => v + r.ticks, 0) / successes.length,
          )
        : null,
    };
  });
  let gains = 0,
    losses = 0;
  for (let i = 1; i < rows.length; i += 2) {
    if (rows[i].ok && !rows[i - 1].ok) gains++;
    if (!rows[i].ok && rows[i - 1].ok) losses++;
  }
  const deltas = [];
  for (let i = 1; i < rows.length; i += 2)
    if (rows[i].ok && rows[i - 1].ok)
      deltas.push(rows[i].ticks - rows[i - 1].ticks);
  const meanDeltaTicks = deltas.length
    ? Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length)
    : null;
  return { scores, gains, losses, pairedPasses: deltas.length, meanDeltaTicks };
}
// The browser receives a projection only. Never expose the private runner,
// held-out seeds, diagnostics, intermediate scores or individual blind outcomes.
export function comparisonQueue({
  fingerprint = fingerprints,
  runtime = policyRuntime,
} = {}) {
  let job, candidate;
  const verifying = new Set();
  function snapshot(item = job ?? candidate) {
    if (!item) return null;
    const { id, phase, status, manifest, rows, development, warning } = item;
    const blind = phase === "blind";
    return structuredClone({
      id,
      phase,
      status,
      manifest,
      warning,
      development,
      completed: rows.length,
      total: manifest.count * 2,
      ...(!blind
        ? { rows: [...rows], summary: totals(rows) }
        : status === "complete"
          ? { summary: totals(rows) }
          : {}),
    });
  }
  function prepare({ source, project, count, readBudget }) {
    if (busy()) throw Error("Pause the active comparison first.");
    if (![2, 4, 8].includes(count) || ![1, 8, 64].includes(readBudget))
      throw Error("Invalid comparison budget.");
    const worker = runtime({ readBudget });
    const frozen = structuredClone(project);
    worker.prepare({ source, project: frozen });
    worker.cancel();
    const base = frozen.seed ?? 1;
    if (!Number.isSafeInteger(base) || base < 0 || base > 2147483647 - count)
      throw Error("Choose a nonnegative 31-bit project seed.");
    const manifest = {
      version: 1,
      count,
      readBudget,
      ticks: 3600,
      timeoutSeconds: 30,
      seeds: Array.from({ length: count }, (_, i) => base + i),
      projectHash: hash(frozen),
      goalHash: hash(placementObjective(frozen)),
      policyHash: hash(source),
      baselineHash: hash(starter),
      ...fingerprint(),
    };
    manifest.runHash = hash(manifest);
    // A review request (including an agent request) cannot evict scored work.
    if (
      job?.manifest.runHash === manifest.runHash &&
      job.status !== "invalid"
    ) {
      candidate = undefined;
      return snapshot();
    }
    candidate = {
      id: randomUUID(),
      phase: "development",
      status: "ready",
      manifest,
      source,
      project: frozen,
      worker,
      rows: [],
      seeds: manifest.seeds,
    };
    return { ...snapshot(candidate), replacesPrevious: !!job };
  }
  function busy() {
    return ["running", "pausing"].includes(job?.status);
  }
  function pause() {
    if (job?.status === "running") {
      job.status = "pausing";
      job.worker.cancel();
    }
  }
  function check(j) {
    const current = fingerprint();
    if (Object.keys(current).some((k) => current[k] !== j.manifest[k])) {
      j.status = "invalid";
      throw Error("Simulation or harness changed. Prepare a new comparison.");
    }
  }
  async function execute(j) {
    try {
      while (j.rows.length < j.manifest.count * 2) {
        check(j);
        const i = j.rows.length,
          seed = j.seeds[Math.floor(i / 2)],
          side = i % 2 ? "draft" : "starter";
        const ticket = j.worker.prepare({
          source: i % 2 ? j.source : starter,
          project: { ...j.project, seed },
        });
        const result = await j.worker.run(ticket);
        if (j.status === "pausing") {
          j.status = "paused";
          return;
        }
        check(j);
        if (!Number.isInteger(result.ticks))
          throw Error(
            "Trial could not finish. Check the draft, worker and time limit.",
          );
        const { ok, ticks, reads, goalErrorM, outcome } = result;
        j.rows.push({ seed, side, ok, ticks, reads, goalErrorM, outcome });
      }
      j.status = "complete";
    } catch (error) {
      if (j.status !== "invalid") j.status = "paused";
      j.warning =
        j.phase === "blind"
          ? "Verification interrupted. Check the local runtime."
          : error.message;
    }
  }
  function start({ id, runHash, blind = false }) {
    const selected = candidate?.id === id ? candidate : job;
    if (
      !selected ||
      selected.id !== id ||
      selected.manifest.runHash !== runHash ||
      busy()
    )
      throw Error("Review the current comparison.");
    check(selected);
    if (selected === candidate) {
      if (blind || selected.status !== "ready")
        throw Error("Complete development first.");
      job = selected;
    }
    candidate = undefined;
    if (blind) {
      if (
        job.phase !== "development" ||
        job.status !== "complete" ||
        verifying.has(runHash)
      )
        throw Error("Complete a fresh development comparison first.");
      verifying.add(runHash);
      const hidden = new Set();
      while (hidden.size < job.manifest.count) {
        const seed = randomInt(1, 2147483647);
        if (!job.manifest.seeds.includes(seed)) hidden.add(seed);
      }
      job.development = { rows: job.rows, summary: totals(job.rows) };
      job.phase = "blind";
      job.seeds = [...hidden];
      job.rows = [];
    } else if (!["ready", "paused"].includes(job.status))
      throw Error("Comparison is closed.");
    job.status = "running";
    job.warning = undefined;
    void execute(job);
    return snapshot();
  }
  return { prepare, start, snapshot, busy, pause };
}
