import { comparisonQueue } from "./studio-comparison.mjs";
import { derivePolicy, policyRuntime } from "./studio-runtime.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveCli } from "./studio-cli.mjs";
import { createChat } from "./studio-codex.mjs";
import { validCall } from "./studio-mcp.mjs";

const key = () => randomBytes(32).toString("hex");
const adapter = fileURLToPath(new URL("./studio-mcp.mjs", import.meta.url));
export function launchArgs(provider, env) {
  const config = { command: process.execPath, args: [adapter], env };
  if (provider === "claude")
    return [
      "--mcp-config",
      JSON.stringify({ mcpServers: { armature: config } }),
    ];
  if (provider === "codex")
    return Object.entries(config).flatMap(([name, value]) => [
      "-c",
      "mcp_servers.armature." +
        name +
        "=" +
        (name === "env"
          ? "{" +
            Object.entries(value)
              .map(([k, v]) => k + "=" + JSON.stringify(v))
              .join(",") +
            "}"
          : JSON.stringify(value)),
    ]);
  throw Error("Choose codex or claude.");
}
export async function serve(provider = "local", embeddedCli = null) {
  const html = await readFile(
    new URL("../dist/armature-agent.html", import.meta.url),
    "utf8",
  );
  const policies = policyRuntime();
  const comparisons = comparisonQueue();
  let connected;
  const ready = new Promise((resolve) => {
    connected = resolve;
  });
  const browserKey = key(),
    agentKey = key();
  let origin,
    client,
    seen = 0,
    poll,
    active;
  const finish = (status, msg) => {
    if (!active) return;
    clearTimeout(active.timer);
    active.send(status, msg);
    active = undefined;
    poll?.({});
  };
  const dispatch = () => {
    if (!poll || !active || active.sent) return;
    active.sent = true;
    poll({ id: active.id, call: active.call });
  };
  function enqueue(call, send) {
    if (active)
      return send(409, { ok: false, error: "Wait for the previous tool call" });
    active = {
      send,
      call,
      id: randomUUID(),
      timer: setTimeout(
        () =>
          finish(504, {
            ok: false,
            error: "Open the Studio link in the terminal and retry.",
          }),
        ["studio_policy", "studio_experiment"].includes(call.name)
          ? 120000
          : 15000,
      ),
    };
    dispatch();
  }
  const chat = embeddedCli
    ? createChat(
        embeddedCli,
        (request, signal) =>
          new Promise((resolve) => {
            const send = (_, result) => {
              signal.removeEventListener("abort", cancel);
              resolve(result);
            };
            const cancel = () => {
              if (active?.send === send)
                finish(409, { ok: false, error: "Cancelled" });
            };
            signal.addEventListener("abort", cancel, { once: true });
            enqueue(request, send);
          }),
        () => poll?.({}),
      )
    : null;
  const snapshot = () => ({
    provider,
    chat: chat?.state,
    activeId: active?.id,
  });
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const send = (status, msg) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(msg));
    };
    const fail = (status, error) => send(status, { ok: false, error });
    if ("http://" + req.headers.host !== origin)
      return fail(403, "Invalid host");
    if (req.method === "GET" && req.url === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(html);
    }
    const agent = req.url === "/call";
    if (
      req.method !== "POST" ||
      req.headers.authorization !==
        "Bearer " + (agent ? agentKey : browserKey) ||
      req.headers["content-type"] !== "application/json" ||
      (agent ? req.headers.origin !== undefined : req.headers.origin !== origin)
    )
      return fail(403, "Unauthorized session");
    let body;
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        if (
          (length += chunk.length) >
          (agent ? 131072 : req.url === "/derive" ? 9 * 1024 * 1024 : 2097152)
        )
          return fail(413, "Payload too large");
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks));
      if (!body || typeof body !== "object") throw Error();
    } catch {
      return fail(400, "Invalid JSON");
    }
    if (agent) {
      if (!validCall(body))
        return fail(400, "Unknown tool or invalid arguments");
      if (chat) return fail(403, "Terminal API disabled during embedded chat");
      enqueue(body, send);
      res.once("close", () => {
        if (active?.send === send)
          finish(499, { ok: false, error: "Agent disconnected" });
      });
      return;
    }
    if (!body.client || typeof body.client !== "string")
      return fail(400, "Missing client");
    if (client && body.client !== client && Date.now() - seen < 12000)
      return fail(409, "Studio already connected in another tab.");
    if (client !== body.client) {
      comparisons.pause();
      policies.cancel();
      poll?.({});
      if (active?.sent)
        finish(409, { ok: false, error: "Studio reloaded. Inspect again." });
      client = body.client;
    }
    seen = Date.now();
    if (req.url === "/release") {
      comparisons.pause();
      policies.cancel();
      client = undefined;
      poll?.({});
      if (active?.sent) finish(409, { ok: false, error: "Studio closed." });
      return send(200, {});
    }
    if (req.url === "/derive") {
      try {
        return send(200, await derivePolicy(body.report));
      } catch (error) {
        return fail(400, error.message);
      }
    }
    if (req.url === "/policy") {
      try {
        switch (body.action) {
          case "comparison":
            return send(200, comparisons.snapshot());
          case "pauseComparison":
            comparisons.pause();
            return send(200, comparisons.snapshot());
          case "planComparison":
          case "startComparison":
            if (policies.busy())
              throw Error("Finish the current policy trial first.");
            return send(
              200,
              body.action === "planComparison"
                ? comparisons.prepare(body)
                : comparisons.start(body),
            );
          case "prepare":
            if (comparisons.busy()) throw Error("Pause the comparison first.");
            return send(200, policies.prepare(body));
          case "cancel":
            if (!body.id) throw Error("Missing run ID.");
            policies.cancel(body.id);
            return send(200, { ok: true });
          case "frames":
            return send(200, policies.frames(body));
          case "audit":
            return send(200, { events: policies.audit });
          case "run":
            res.once("close", () => {
              if (!res.writableEnded) policies.cancel(body.id);
            });
            return send(200, await policies.run(body));
          default:
            return fail(400, "Unknown policy action.");
        }
      } catch (error) {
        return fail(409, error.message);
      }
    }
    if (req.url === "/reply") {
      if (!active || active.id !== body.id)
        return fail(409, "Tool call expired");
      finish(200, body.result);
      return send(200, {});
    }
    if (req.url === "/chat" && chat) {
      try {
        chat.action(body);
        return send(200, { ok: true });
      } catch (error) {
        return fail(409, error.message);
      }
    }
    if (req.url !== "/poll") return fail(404, "Missing route");
    if (connected) {
      connected();
      connected = null;
      chat?.connect();
      return send(200, snapshot());
    }
    poll?.({});
    const deliver = (msg) => {
      clearTimeout(timer);
      if (poll === deliver) poll = undefined;
      send(200, { ...snapshot(), ...msg });
    };
    const timer = setTimeout(() => deliver({}), 4000);
    poll = deliver;
    res.once("close", () => {
      clearTimeout(timer);
      if (poll === deliver) poll = undefined;
    });
    dispatch();
    if (chat && poll === deliver && body.version !== chat.state.version)
      deliver({});
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const port = String(server.address().port);
  origin = "http://127.0.0.1:" + port;
  return {
    ready,
    url: origin + "/#" + browserKey,
    env: { ARMATURE_PORT: port, ARMATURE_KEY: agentKey },
    close() {
      comparisons.pause();
      policies.cancel();
      chat?.stop();
      poll?.({});
      finish(503, { ok: false, error: "Session ended" });
      server.close();
      server.closeAllConnections();
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const provider = process.argv[2] || "local";
  if (!["codex", "claude", "local"].includes(provider))
    throw Error("Use npm run studio -- codex, claude or local");
  let executable;
  if (provider !== "local") {
    try {
      executable = await resolveCli(provider);
      console.log("Using " + provider + " at " + executable);
    } catch (error) {
      console.error(error.message + " Run npm run studio for local preview.");
      process.exit(1);
    }
  }
  if (provider === "codex" && process.argv.includes("--login")) {
    const login = spawnSync(executable, ["login"], { stdio: "inherit" });
    if (login.error) console.error(login.error.message);
    process.exit(login.status ?? 1);
  }
  const embedded = provider === "codex" && !process.argv.includes("--terminal");
  const session = await serve(provider, embedded ? executable : null);
  console.log(
    "\nOpen your private Studio session in a browser\n" + session.url + "\n",
  );
  if (embedded) {
    console.log("Chat in Studio. Press Ctrl+C here to end the session.");
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => session.close());
  } else if (provider !== "local") {
    await session.ready;
    const child = spawn(executable, launchArgs(provider, session.env), {
      stdio: "inherit",
    });
    child.once("error", (error) =>
      console.error(
        "Could not launch " +
          executable +
          " (" +
          error.code +
          "). Check executable permissions or run npm run studio for local preview.",
      ),
    );
    child.once("close", (code) => {
      session.close();
      process.exitCode = code ?? 1;
    });
  }
}
