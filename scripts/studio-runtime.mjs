import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const home = fileURLToPath(new URL("../", import.meta.url));
export const runner = join(
  resolve(
    process.env.ARMATURE_RAH_HOME || join(home, "../robotics-agent-skills"),
  ),
  "harness/rah/studio_policy.py",
);
const digest = (text) => createHash("sha256").update(text).digest("hex");

// Only the authenticated browser can prepare and consume a one-use snapshot.
// Neither policy text nor the project can select an executable, rig file or path.
export function policyRuntime({ readBudget } = {}) {
  let ticket, running, trace;
  function frames({ id, cursor = 0, reading = 0 }) {
    if (!trace || trace.id !== id) throw Error("Trial unavailable.");
    if (
      ![cursor, reading].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      cursor > trace.frames.length ||
      reading > trace.readings.length
    )
      throw Error("Invalid trace cursor.");
    const batch = trace.frames.slice(cursor, cursor + 96);
    const readings = trace.readings.slice(reading, reading + 64);
    return {
      id,
      frames: batch,
      readings,
      more:
        cursor + batch.length < trace.frames.length ||
        reading + readings.length < trace.readings.length,
      result: trace.result,
    };
  }
  const audit = [];
  function record(item, event) {
    audit.push({
      time: new Date().toISOString(),
      ...item.hashes,
      id: item.id,
      event,
    });
    if (audit.length > 100) audit.shift();
  }
  function cancel(id) {
    if (ticket && (!id || ticket.id === id)) {
      record(ticket, "cancelled");
      ticket = null;
    }
    if (running && (!id || running.id === id)) running.stop("Cancelled");
  }
  function prepare({ source, project }) {
    if (running) throw Error("An evaluation is already running.");
    if (process.platform === "win32" || !existsSync(runner))
      throw Error(
        "Studio needs a local robotics-agent-skills checkout on macOS or Linux. Set ARMATURE_RAH_HOME to its root.",
      );
    if (
      typeof source !== "string" ||
      !source.trim() ||
      source.length > 16384 ||
      /[^\t\n\x20-\x7e]/.test(source)
    )
      throw Error("Use up to 16 KiB of ASCII Python.");
    if (
      project?.format !== "armature-project" ||
      project.robotId !== "panda" ||
      !project.task?.blocks?.length ||
      project.task.blocks.some((b) => b.kind !== "pickPlace")
    )
      throw Error("Open a Panda pickPlace project first.");
    cancel();
    const hashes = {
      policyHash: digest(source),
      projectHash: digest(JSON.stringify(project)),
    };
    const id = randomUUID(),
      expires = Date.now() + 60000;
    ticket = {
      id,
      expires,
      hashes,
      input: JSON.stringify({
        source,
        project,
        readBudget,
        compact: readBudget !== undefined,
      }),
    };
    record(ticket, "prepared");
    return { id, expires, ...hashes };
  }
  async function run({ id, policyHash, projectHash }) {
    const item = ticket;
    if (!item || id !== item.id || running)
      throw Error("Review the policy again.");
    ticket = null;
    if (
      item.expires <= Date.now() ||
      item.hashes.policyHash !== policyHash ||
      item.hashes.projectHash !== projectHash
    ) {
      record(item, "expired or mismatched");
      throw Error("Approval expired or changed.");
    }
    record(item, "approved");
    const capture = (trace = { id, frames: [], readings: [], result: null });
    return new Promise((resolveRun) => {
      const child = spawn(
        process.env.ARMATURE_PYTHON || "python3",
        ["-I", "-S", "-B", runner],
        {
          cwd: home,
          detached: true,
          stdio: ["pipe", "pipe", "pipe"],
          env: {
            PATH: [
              dirname(process.execPath),
              "/opt/homebrew/bin",
              "/usr/local/bin",
              "/usr/bin",
              "/bin",
            ].join(":"),
            ARMATURE_HOME: home,
          },
        },
      );
      let output = "",
        bytes = 0,
        report,
        reason;
      function line(text) {
        if (reason) return;
        try {
          const packet = JSON.parse(text);
          if (report) throw Error();
          if (!packet.frames) {
            if (typeof packet.ok !== "boolean" || text.length > 131072)
              throw Error();
            report = packet;
            return;
          }
          if (
            !Array.isArray(packet.frames) ||
            !Array.isArray(packet.readings) ||
            capture.frames.length + packet.frames.length > 3601 ||
            capture.readings.length + packet.readings.length > 600
          )
            throw Error();
          for (const frame of packet.frames) {
            if (frame.tick !== capture.frames.length) throw Error();
            capture.frames.push(frame);
          }
          capture.readings.push(...packet.readings);
        } catch {
          stop("Invalid trial stream.");
        }
      }
      function stop(message) {
        if (reason) return;
        reason = message;
        if (child.pid) {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
        }
      }
      running = { id, stop };
      const timer = setTimeout(() => stop("Exceeded 30 seconds."), 30000);
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (data) => {
        bytes += Buffer.byteLength(data);
        if (bytes > 24 * 1024 * 1024) return stop("Trace exceeds 24 MiB.");
        const lines = (output + data).split("\n");
        output = lines.pop();
        for (const text of lines) line(text);
        if (output.length > 2 * 1024 * 1024) stop("Frame packet too large.");
      });
      child.stderr.resume();
      child.on("error", () =>
        stop(
          "Python unavailable. Set ARMATURE_PYTHON to a Python 3.10+ executable.",
        ),
      );
      child.stdin.on("error", () => {});
      child.once("close", (code) => {
        clearTimeout(timer);
        running = null;
        let result;
        try {
          if (reason || code !== 0) throw Error();
          if (output) line(output);
          if (
            !report ||
            (readBudget === undefined &&
              report.ticks != null &&
              report.ticks + 1 !== capture.frames.length)
          )
            throw Error();
          result = report;
        } catch {
          result = {
            ok: false,
            error:
              reason ||
              "Policy worker failed. Check Python 3.10+ and the local RAH checkout.",
          };
        }
        record(item, reason || result.outcome || "rejected");
        capture.result = { ...result, ...item.hashes, id };
        if (reason) {
          capture.frames = [];
          capture.readings = [];
        }
        resolveRun(capture.result);
      });
      child.stdin.end(item.input);
    });
  }
  return {
    prepare,
    run,
    cancel,
    audit,
    frames,
    busy: () => !!(running || (ticket && ticket.expires > Date.now())),
  };
}

// The browser sends only a report. The fixed CLI returns a draft on stdout,
// without writing files or executing the generated code.
export function derivePolicy(report) {
  const cli = resolve(dirname(runner), "../bin/rah");
  if (!existsSync(cli))
    throw Error(
      "Set ARMATURE_RAH_HOME to a matching robotics-agent-skills checkout.",
    );
  if (report?.format !== "armature-pilot-v1")
    throw Error("Select an exported Pilot JSON file.");
  return new Promise((accept, reject) => {
    const child = spawn(
      process.env.ARMATURE_PYTHON || "python3",
      ["-I", "-S", "-B", cli, "derive", "-", "--out", "-", "--armature", home],
      {
        cwd: home,
        timeout: 35000,
        env: {
          PATH: [
            dirname(process.execPath),
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/usr/bin",
            "/bin",
          ].join(":"),
        },
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.stdin.end(JSON.stringify(report));
    child.on("close", (code) => {
      try {
        const result = JSON.parse(output);
        if (code === 0 && result.ok && typeof result.source === "string")
          accept(result);
        else reject(Error(result.error || "Pilot replay failed."));
      } catch {
        reject(
          Error(
            "Could not derive a policy. Check the harness version and rebuild Studio.",
          ),
        );
      }
    });
  });
}
