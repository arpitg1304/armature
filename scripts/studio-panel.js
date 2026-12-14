import { mountPolicy } from "./studio-policy.js";
import { trials } from "./studio-trials.js";
import { mountChat } from "./studio-chat.js";
import { sortingExample } from "./sorting-example.js";
const offline =
  location.protocol === "file:" || location.hostname !== "127.0.0.1";
const key = location.hash.slice(1);
if (!offline && !/^[a-f0-9]{64}$/.test(key))
  throw Error("Use the private Studio link printed by the companion.");
const { builder, authoring } = window.armature;
const client = crypto.randomUUID();
const host = document.createElement("div");
host.id = "agentReview";
document.body.append(host);
const root = host.attachShadow({ mode: "open" });
root.innerHTML = `
<style>
:host{font:13px/1.5 system-ui,sans-serif;color:#eef3f4;--accent:#c3ef74;position:fixed;right:16px;top:72px;z-index:105}
*{box-sizing:border-box} [hidden]{display:none!important}
section{width:min(334px,calc(100vw - 32px));background:#151d21;border:1px solid #405158;box-shadow:0 16px 48px #0006;border-radius:16px;max-height:calc(100dvh - 88px);overflow:auto;padding:16px}
header,.row{display:flex;align-items:center;justify-content:space-between;gap:8px}
header{border-bottom:1px solid #344147;padding-bottom:12px}
h2{font-size:16px;margin:0}strong{display:block;font-size:15px;overflow-wrap:anywhere}
small{font:600 10px/1.5 ui-monospace,monospace;text-transform:uppercase;color:var(--accent);letter-spacing:1.2px}
p,summary{color:#b2c1c8;margin:8px 0 12px;overflow-wrap:anywhere}
button{font:600 12px system-ui;color:inherit;cursor:pointer;background:#253238;border:1px solid #425158;border-radius:8px;padding:9px 11px}
button:hover{border-color:var(--accent)}button.primary{background:var(--accent);color:#172011}
.row button{flex:1} #toggle{float:right;color:var(--accent);box-shadow:0 5px 22px #0006}
#status{font-size:12px;padding-top:10px;color:#acc3ce}
#close{font-size:18px;padding:0 8px}
article{margin-top:14px}summary{cursor:pointer}pre{font:11px/1.5 monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow:auto}
canvas{display:block;background:#0f171b;width:100%;border-radius:8px;margin:12px 0 5px}
#notice{color:#f6c17c;margin-bottom:8px;white-space:pre-line;overflow-wrap:anywhere}
textarea{font:13px/1.5 system-ui;background:#0c1419;color:white;border:1px solid #425158;border-radius:8px;padding:10px;width:100%;resize:vertical;margin-bottom:8px}
#compare{padding:3px;background:#0c1419;border-radius:10px;gap:2px}
#compare button{background:transparent;border:1px solid transparent;color:#b4c3ca;padding:7px 2px}
#compare button[aria-pressed=true]{background:#2a4034;border-color:#618654;color:var(--accent)}
#legend{font-size:12px;margin:9px 0 12px;display:flex;gap:12px;flex-wrap:wrap}
#legend span:nth-child(1){color:#a6f27c}
#legend span:nth-child(2){color:#66dbff}
#legend span:nth-child(3){color:#ff827d}
#reviewWarnings{color:#f6c17c;font-size:12px;white-space:pre-line;overflow-wrap:anywhere;max-height:110px;overflow:auto}
#steps ol{max-height:170px;overflow:auto;padding-left:25px;font-size:12px;overflow-wrap:anywhere}
#steps li{margin-bottom:6px}
#steps li::marker{color:#a6b9c3}
#proposal details{margin-bottom:8px}
#proposal summary{margin:6px 0}
#proposal summary:hover{color:white}
</style>
<button id="toggle" hidden>Agent</button>
<section aria-label="Agent review">
<header><h2>Agent workspace</h2><small id="provider">Starting</small><button id="close" aria-label="Minimize agent panel">−</button></header>
<div id="status" role="status">Opening the local connection…</div>
<article id="start">
<strong>Design a workcell</strong>
<p id="hint">Try a built-in example. Review the layout and task before applying any changes.</p>
<div id="handoff" hidden>
<textarea rows="4" aria-label="Request for terminal agent">Create a Panda sorting task with red and blue blocks, matching target zones and two retries per grasp.</textarea>
</div>
<div class="row"><button id="example">Preview example</button><button class="primary" id="copy" hidden>Copy request</button></div>
</article>
<article id="proposal" hidden>
<small id="source"></small><strong id="title"></strong>
<p id="summary"></p>
<div id="compare" class="row" role="group" aria-label="3D viewport comparison">
<button data-mode="before">Before</button>
<button data-mode="changes">Changes</button>
<button data-mode="after">After</button>
</div>
<div id="legend"></div>
<div id="reviewWarnings" role="status"></div>
<details><summary>Top view and orientation</summary>
<canvas width="600" height="272" aria-label="Proposed top view of object footprints"></canvas>
<small>Top view · schematic · +X right, +Z down</small>
</details>
<details id="steps"><summary>Proposed task sequence</summary><ol></ol></details>
<details><summary id="count"></summary><pre></pre></details>
<div class="row"><button id="discard">Discard</button><button class="primary" id="apply">Apply changes</button></div>
</article>
<article id="accepted" hidden><strong>Changes applied</strong><p>Review the workcell in Studio or run the authored task.</p><div class="row"><button id="undo">Undo edit</button><button id="run" class="primary">Run task</button></div></article>
<div id="notice" role="alert"></div>
</section>`;
const el = (id) => root.getElementById(id);
const show = (open) => {
  el("toggle").hidden = open;
  root.querySelector("section").hidden = !open;
};
el("close").onclick = () => {
  show(false);
  el("toggle").focus();
};
el("toggle").onclick = () => {
  show(true);
  (el("chatInput") || el("close")).focus();
};
root.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.isComposing && el("toggle").hidden) {
    event.preventDefault();
    el("close").click();
  }
});
for (const name of ["keydown", "keyup", "keypress"])
  host.addEventListener(name, (e) => e.stopPropagation());
const notice = (msg) => {
  el("notice").textContent = msg;
};
el("copy").onclick = async () => {
  const prompt =
    "Use Armature MCP studio_inspect and studio_discover, then studio_validate and studio_propose. Leave approval to me in Studio. " +
    el("handoff").querySelector("textarea").value;
  try {
    await navigator.clipboard.writeText(prompt);
    notice("Paste the request into your agent terminal.");
  } catch {
    notice(prompt);
  }
};
builder.setMode("scene");
let pending, applied, chat, chatUI, proposed;
const experiments = trials(root, {
  pending: () => pending && { project: proposed, request: pending },
  notice,
  propose: (request) => {
    if (pending) {
      if (request.revision !== authoring.revision(proposed))
        return { ok: false, error: "Draft changed. Check again." };
      request = {
        revision: pending.revision,
        operations: [...pending.operations, ...request.operations],
      };
      const check = builder.previewPatch(request);
      if (!check.ok) return check;
      clear();
    }
    return preview(request, "Suggested repair");
  },
});
const describe = (items) =>
  items.map((d) => [d.path, d.message, d.remedy].join(" ")).join("\n");
function draw(entities) {
  const ctx = root.querySelector("canvas").getContext("2d");
  ctx.clearRect(0, 0, 600, 272);
  const span = Math.max(
    0.18,
    ...entities.map(
      (e) =>
        Math.max(Math.abs(e.position[0]) * 0.5, Math.abs(e.position[2])) +
        (Math.max(...e.dimensions) * e.scale) / 2,
    ),
  );
  const scale = 120 / span;
  ctx.strokeStyle = "#27363d";
  for (let i = -8; i <= 8; i++) {
    const d = i * scale * 0.1;
    ctx.beginPath();
    ctx.moveTo(300 + d, 0);
    ctx.lineTo(300 + d, 272);
    ctx.moveTo(0, 136 + d);
    ctx.lineTo(600, 136 + d);
    ctx.stroke();
  }
  for (const e of entities) {
    const zone = e.role === "zone";
    ctx.save();
    ctx.translate(300 + scale * e.position[0], 136 + scale * e.position[2]);
    ctx.rotate((-e.rotation[1] * Math.PI) / 180);
    const w = e.dimensions[0] * scale * e.scale,
      h = e.dimensions[2] * scale * e.scale;
    ctx.fillStyle = ctx.strokeStyle = e.color;
    ctx.lineWidth = 3;
    if (zone) ctx.setLineDash([6, 4]);
    ctx.globalAlpha = zone ? 0.16 : 0.85;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
}
function compare(mode) {
  builder.reviewMode(mode);
  for (const button of el("compare").children)
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  el("legend").hidden = mode !== "changes";
  el("toggle").textContent = "Agent · " + mode;
}
for (const button of el("compare").children)
  button.onclick = () => compare(button.dataset.mode);
function invalidate() {
  clear();
  notice(
    "Studio changed during review. The preview was closed. Request a new proposal for this draft.",
  );
}
function clear() {
  builder.endReview();
  pending = proposed = null;
  experiments.refresh();
  el("proposal").hidden = true;
  el("start").hidden = false;
  el("toggle").textContent = "Agent";
  notice("");
  chatUI?.controls();
}
function preview(request, source) {
  if (pending)
    return { ok: false, error: "Review the pending proposal first." };
  const { project, ...result } = source
    ? builder.reviewPatch(request, invalidate)
    : builder.previewPatch(request);
  if (!result.ok) return result;
  if (!source) return result;
  if (!result.changes.length)
    return { ok: false, error: "The proposal makes no changes." };
  experiments.refresh();
  pending = request;
  proposed = project;
  show(true);
  el("toggle").textContent = "Agent · Review";
  el("accepted").hidden = el("start").hidden = true;
  el("proposal").hidden = false;
  el("source").textContent = source;
  el("title").textContent = project.name;
  draw(project.entities);
  el("compare").hidden = false;
  compare("changes");
  const { added, changed, removed } = result.counts;
  el("legend").replaceChildren(
    ...[added + " added", changed + " changed", removed + " removed"].map(
      (text) => {
        const label = document.createElement("span");
        label.textContent = text;
        return label;
      },
    ),
  );
  if (!added && !changed && !removed) {
    el("legend").textContent =
      "No object changes · review task or settings below";
  }
  el("proposal")
    .querySelectorAll("details")
    .forEach((detail) => (detail.open = false));
  el("summary").textContent = [
    project.robotId,
    project.entities.length + " items",
    project.task.stages.length + " stages",
    project.task.name,
  ].join("  ·  ");
  el("steps").hidden = !project.task.stages.length;
  const labels = new Map(project.entities.map((item) => [item.id, item.name]));
  el("steps")
    .querySelector("ol")
    .replaceChildren(
      ...project.task.stages.map((stage) => {
        const row = document.createElement("li");
        row.textContent = [
          stage.name,
          labels.get(stage.object) || stage.object,
          labels.get(stage.target) || stage.target,
          stage.timeout + " s",
          stage.retries ? stage.retries + " retries" : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return row;
      }),
    );
  el("count").textContent =
    "Review " + result.changes.length + " field changes";
  el("proposal").querySelector("pre").textContent = JSON.stringify(
    result.changes,
    null,
    2,
  );
  notice("");
  el("reviewWarnings").textContent = describe(result.warnings);
  chatUI?.controls();
  return { ...result, status: "awaiting_user_approval" };
}
function record(action) {
  if (chatUI) post("chat", { action }).catch(() => {});
}
el("discard").onclick = () => {
  clear();
  record("discarded");
};
el("apply").onclick = () => {
  builder.endReview();
  const result = builder.applyPatch(pending);
  clear();
  if (!result.ok) return notice(describe(result.errors));
  applied = result.revision;
  record("applied");
  el("accepted").hidden = false;
  chatUI?.controls();
  el("run").hidden = !result.project.task.stages.length;
};
el("undo").onclick = () => {
  if (authoring.revision(builder.project) !== applied)
    return notice("Project changed. Use Studio’s undo history.");
  builder.undo();
  record("undone");
  el("accepted").hidden = true;
  chatUI?.controls();
  notice("Previous draft restored.");
};
el("run").onclick = () => {
  try {
    builder.run();
    record("running");
    el("accepted").hidden = true;
    show(false);
  } catch (e) {
    notice(e.message);
  }
};
el("example").onclick = () => {
  const project = builder.project;
  if (!project || builder.mode === "presets")
    return notice("Open Scene Composer to edit the workcell.");
  const ops = sortingExample(project);
  const result = preview(
    { revision: authoring.revision(project), operations: ops },
    "Local example · replace scene & task",
  );
  if (!result.ok) notice(result.error || describe(result.errors));
};
function tool({ name, arguments: args }, signal) {
  if (name === "studio_policy") return policyTool(args, signal);
  if (name === "studio_experiment") return experiments.call(args, signal);
  if (name === "studio_discover" && Object.keys(args??{}).length)
    return {ok:true,library:authoring.searchLibrary(args)};
  if (name === "studio_discover")
    return {
      ok: true,
      catalog: authoring.discover({compact:true}),
      exampleForEmptyBench: sortingExample({ entities: [] }),
      instructions:
        "Set op to the operation name. Use studio_inspect revision. Update existing IDs unless replacement is requested. For camera edits copy activeCameras, edit its three entries in place, and use configure with changes.cameras. PickPlace stage IDs use the skill ID followed by -0 through -5.",
    };
  if (name === "studio_inspect") {
    const project = builder.project;
    if (!project || builder.mode === "presets")
      return { ok: false, error: "Open Scene Composer." };
    const revision = authoring.revision(project);
    for (const asset of Object.values(project.assets ?? {})) delete asset.data;
    return {
      ok: true,
      revision,
      project,
      proposalPending: !!pending,
      activeCameras: window.armature.cameras.config,
    };
  }
  if (name === "studio_validate" || name === "studio_propose")
    return preview(args, name === "studio_propose" ? "Agent proposal" : null);
  return { ok: false, error: "Unsupported tool" };
}
const post = (path, data = {}, keepalive = false) =>
  fetch("/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ client, ...data }),
    keepalive,
  });
const policyTool = mountPolicy(root, { post, offline, pending: () => pending });
if (!offline)
  window.addEventListener("pagehide", () => {
    post("release", {}, true).catch(() => {});
  });
async function connect() {
  let linked = false,
    inflight;
  for (;;) {
    try {
      const response = await post("poll", { version: chat?.version ?? -1 });
      const {
        id,
        call,
        provider,
        error,
        activeId,
        chat: nextChat,
      } = await response.json();
      if (!response.ok) {
        el("status").textContent = error || "Session unavailable";
        chatUI?.update(chat, el("status").textContent);
        if (response.status !== 409) return;
        await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }
      if (inflight && activeId !== inflight.id) inflight.controller.abort();
      if (nextChat) {
        chat = nextChat;
        chatUI ??= mountChat(root, post, () => !!pending);
      }
      if (chatUI) chatUI.update(chat);
      else if (!linked) {
        el("provider").textContent =
          provider === "local"
            ? "Local demo"
            : provider === "claude"
              ? "Claude Code"
              : "Codex";
        if (provider !== "local") {
          el("hint").textContent =
            "Copy a request into the terminal. Your agent can inspect this project and send edits here for review.";
          el("copy").hidden = el("handoff").hidden = false;
        }
      }
      if (!chatUI)
        el("status").textContent = id
          ? "Tool received · " + call.name
          : "Local bridge ready";
      linked = true;
      if (id) {
        const controller = new AbortController();
        inflight = { id, controller };
        // Keep polling during the approval dialog so Stop can cancel work.
        Promise.resolve()
          .then(() => tool(call, controller.signal))
          .catch((error) => ({ ok: false, error: error.message }))
          .then((result) => {
            if (!controller.signal.aborted)
              return post("reply", { id, result });
          })
          .catch(() => notice("Could not return the result to the agent."))
          .finally(() => {
            if (inflight?.id === id) inflight = null;
          });
      }
    } catch {
      inflight?.controller.abort();
      el("status").textContent = "Disconnected · restart the local companion";
      chatUI?.update(chat, el("status").textContent);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}
if (offline) {
  el("provider").textContent = "Offline";
  el("status").textContent = "Local demo · no agent connected";
} else connect();
