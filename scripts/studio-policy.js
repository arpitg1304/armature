import { mountMatches } from "./studio-matches.js";
import { playback } from "./studio-playback.js";
import starter from "./studio-starter.py";

const template = `
<style>
#policyOpen{width:100%;text-align:left;margin-top:12px;color:#eaf3f7;background:#202f36}
#policyOpen span{float:right;color:var(--accent)}
#policy{width:min(1020px,96vw);max-width:none;max-height:94dvh;background:#152127;color:#edf4f6;border:1px solid #41535b;border-radius:16px;padding:0;box-shadow:0 24px 80px #0009;overflow:auto}
#policy::backdrop{background:#050d12ad;backdrop-filter:blur(4px)}
#policy header,#policy footer{padding:14px 20px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#policy header div{flex:1}
#policy footer{border-top:1px solid #354850}
#policy :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#policy button:disabled{opacity:.48;cursor:default}
#policyGrid{display:grid;grid-template-columns:minmax(0,1fr) 308px}
#policyGrid>div{background:#0a1319;min-width:0}
#policyFile{display:flex;align-items:center;justify-content:space-between;color:#a5c2d0;padding:10px 16px;font:12px monospace;border-bottom:1px solid #263840}
#policyCode,#policyDiff{font:13px/1.65 ui-monospace,monospace;white-space:pre;tab-size:4;overflow:auto;resize:none;background:#0a1319;color:#cee5ef;height:56dvh;max-height:none;box-sizing:border-box;width:100%;border:none;margin:0;padding:12px 16px;display:block}
#policy aside{padding:16px;overflow:auto;max-height:calc(56dvh + 40px)}
#policy p,#policy li{font-size:12px}
#policy select{padding:9px;width:100%;margin:7px 0;border:1px solid #455961;border-radius:8px;background:#20323a;color:white}
#policyResult[data-outcome]{padding:10px;border-radius:8px;background:#1e362e;color:#c3ef74;font-weight:600}
#policyResult[data-outcome=fail]{color:#ffbf9d;background:#37291f}
#policy li{padding:6px 0;border-bottom:1px solid #33434c}
#policy ol{padding-left:18px}
#policyMessage{flex:1;min-width:160px;font-size:12px;color:#c8dae3;overflow-wrap:anywhere}
#policyApproval{padding:12px 20px;color:#ffdbab;background:#30291e;font-size:13px}
#policyAudit{white-space:pre-wrap;word-break:break-all}
#policyDiff .plus{color:#bbf887;background:#193426}
#policyDiff .minus{color:#ffaca0;background:#392324}
#policy [hidden]{display:none!important}
@media(max-width:740px){#policyGrid{grid-template-columns:1fr}#policyCode,#policyDiff{height:37dvh;font-size:12px}#policy aside{max-height:25dvh}#policy footer{padding:10px}}
</style>
<dialog id="policy" aria-labelledby="policyTitle">
<header><div><small>Code as policy</small><h2 id="policyTitle">Python workspace</h2></div>
<button id="policyCompare">Compare</button><button id="policyStarter">Restore starter</button><button id="policyUndo">Undo edit</button><button id="policyDownload">Export .py</button><button id="policyClose" aria-label="Close policy editor">×</button></header>
<div id="policyGrid"><div><div id="policyFile">policy.py <span id="policyRevision"></span></div>
<textarea id="policyCode" aria-label="Python policy" maxlength="16384" wrap="off" spellcheck="false" autocapitalize="off"></textarea>
<pre id="policyDiff" hidden tabindex="0"></pre></div>
<aside><small>Controller</small><select id="policyMode" aria-label="Evaluation controller"><option value="python">Python · Panda tracker</option><option value="baseline">Scripted · Studio stages</option></select>
<strong id="policyScene"></strong>
<p id="policyHelp"></p>
<div id="policyPilot"><button id="policyDerive">Generate from Pilot JSON</button>
<input type="file" id="policyPilotFile" accept=".json,application/json" hidden>
<p>Replay a single cube or colour sorting demo locally. Review a tracker policy for flat benches.</p></div>
<small>Latest trial</small><p id="policyResult">No trial yet</p><ol id="policySteps"></ol>
<button id="policyReport" hidden>Save report JSON</button><details><summary>Session audit</summary><pre id="policyAudit"></pre></details>
</aside></div>
<div id="policyApproval" hidden></div>
<footer><div id="policyMessage" role="status"></div>
<button id="policyStop" hidden>Cancel</button><button id="policyAccept" class="primary" hidden>Accept draft</button>
<button id="policyRun" class="primary">Review run</button><button id="policyAllow" class="primary" hidden>Approve once</button>
</footer></dialog>`;

const hash = async (text) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
const rules =
  "Restricted ASCII Python, up to 16 KiB. Start with from rah import policy as p then ctx = p.connect(). Use top-level assignments, flat lists, indexing, numeric + - * /, comparisons, if, for over lists or range up to 64, with p.step('name') as s, s.check(label, condition), s.require(label, condition), ctx.layout, ctx.devices, ctx.target, ctx.part, p.read, p.state, p.mount_to_world, p.move_to, p.gripper, p.wait, p.close_until_contact, p.finish. No functions, other imports, while or comprehensions. Panda tracker pickPlace only.";

export function mountPolicy(root, { post, offline, pending }) {
  const { builder, authoring, evaluateProject } = window.armature;
  const el = (id) => root.getElementById("policy" + id);
  const container = document.createElement("div");
  container.innerHTML = template;
  root.append(container);
  el("").addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  const modal = el(""),
    code = el("Code"),
    mode = el("Mode"),
    message = el("Message");
  const open = document.createElement("button");
  open.id = "policyOpen";
  open.innerHTML = "Python policy <span>Open editor ↗</span>";
  root.getElementById("status").after(open);
  let deriving = false,
    proposal,
    job,
    previous,
    revision = 1;
  const project = () => (builder.mode === "presets" ? null : builder.project);
  const storage = "armature.studio.policy.v1";
  try {
    code.value = localStorage.getItem(storage) ?? starter;
  } catch {
    code.value = starter;
  }
  const api = async (data) => {
    const response = await post("policy", data);
    const value = await response.json();
    if (!response.ok) throw Error(value.error);
    return value;
  };
  const matches = mountMatches(root, {
    api,
    project,
    code,
    hash,
    download,
    starter,
  });
  el("Compare").onclick = () => {
    player.pause();
    matches.open();
  };
  const player = playback(root, api, download);
  const replayKey = "armature.policy.last";
  let restoring = false;
  async function recover() {
    if (
      restoring ||
      offline ||
      job ||
      proposal ||
      player.has() ||
      mode.value !== "python" ||
      !project()
    )
      return;
    restoring = true;
    const source = code.value,
      draft = project();
    try {
      const ticket = JSON.parse(sessionStorage.getItem(replayKey));
      if (
        !ticket ||
        ticket.policyHash !== (await hash(source)) ||
        ticket.projectHash !== (await hash(JSON.stringify(draft)))
      )
        return;
      if (
        job ||
        proposal ||
        !modal.open ||
        code.value !== source ||
        JSON.stringify(project()) !== JSON.stringify(draft)
      )
        return;
      const result = await player.stream({ ticket, project: draft }, true);
      if (result && player.has() && result.id === ticket.id) {
        report(result);
        message.textContent = "Previous trial restored";
      }
    } catch {
      if (!job) message.textContent = "Previous trial unavailable.";
    } finally {
      restoring = false;
    }
  }
  const audit = () => {
    if (!offline)
      api({ action: "audit" })
        .then(({ events }) => {
          el("Audit").textContent =
            events
              .slice(-10)
              .reverse()
              .map(
                (e) =>
                  e.event +
                  " · " +
                  e.time +
                  "\nPolicy " +
                  e.policyHash +
                  "\nProject " +
                  e.projectHash,
              )
              .join("\n\n") || "No approvals yet";
        })
        .catch(() => {});
  };
  function render() {
    const draft = project();
    const locked = !!(job || proposal);
    code.readOnly = !!job;
    code.hidden = !!proposal || modal.hasAttribute("data-playback");
    el("Diff").hidden = !proposal;
    mode.disabled = locked;
    el("Revision").textContent = proposal
      ? "Review changes"
      : "Draft " + revision + " · " + code.value.split("\n").length + " lines";
    el("Scene").textContent = draft?.name || "Open a Composer project";
    el("Help").textContent =
      mode.value === "python"
        ? (offline ? "Start npm run studio for policy trials. " : "") +
          "Restricted Python · noisy tracker · 3,600 ticks. Checks settled placement and release. Use the starter syntax. No files, network or extra imports."
        : "Run the project's scripted stages and timeouts on a copy. The Python draft is ignored.";
    el("Pilot").hidden = offline || mode.value !== "python";
    el("Derive").disabled = locked || deriving || !!pending();
    el("Compare").hidden = offline || mode.value !== "python";
    el("Compare").disabled = locked || !draft || !!pending();
    el("Starter").disabled = locked || code.value === starter;
    el("Undo").disabled = locked || previous === undefined;
    el("Download").disabled = !!proposal;
    el("Run").hidden = locked;
    el("Run").textContent =
      mode.value === "python" ? "Review run" : "Run baseline";
    el("Run").disabled =
      !draft || !!pending() || (offline && mode.value === "python");
    el("Accept").hidden = !proposal;
    el("Stop").hidden = !locked;
    el("Stop").textContent = proposal
      ? "Discard"
      : job?.running
        ? "Stop"
        : "Cancel";
    el("Approval").hidden = el("Allow").hidden = !job?.waiting;
  }
  function show() {
    render();
    if (!modal.open) modal.showModal();
    player.draw();
    recover();
    audit();
  }
  function close() {
    if (proposal || job) stop("Cancelled");
    player.pause();
    modal.close();
  }
  function changed() {
    matches.close();
    revision++;
    try {
      localStorage.setItem(storage, code.value);
      message.textContent = "Draft saved in this browser";
    } catch {
      message.textContent = "Export to keep this draft";
    }
    clearResult();
    render();
  }
  function clearResult() {
    player.clear();
    el("Report").hidden = true;
    el("Report").onclick = null;
    el("Steps").replaceChildren();
    delete el("Result").dataset.outcome;
    el("Result").textContent = "No trial yet";
  }
  function finish(item, result) {
    if (job !== item) return;
    clearTimeout(item.timer);
    job = null;
    item.resolve(result);
    message.textContent =
      result.error || result.playbackError || "Trial complete";
    render();
    audit();
  }
  function stop(reason) {
    proposal = null;
    if (job) {
      player.clear();
      job.controller.abort();
      if (job.ticket)
        api({ action: "cancel", id: job.ticket.id }).catch(() => {});
      finish(job, { ok: false, error: reason });
    }
    message.textContent = reason;
    render();
  }
  const valid = (item) =>
    job === item &&
    !pending() &&
    project() &&
    authoring.revision(project()) === item.revision &&
    code.value === item.source;
  function report(result) {
    el("Report").hidden = false;
    el("Report").onclick = () =>
      download("trial.json", JSON.stringify(result, null, 2));
    el("Result").dataset.outcome = result.ok ? "pass" : "fail";
    el("Result").textContent = [
      result.outcome?.replaceAll("_", " "),
      result.ticks != null ? result.ticks + " ticks" : null,
      result.goalErrorM?.length
        ? (1000 * Math.max(...result.goalErrorM)).toFixed(1) + " mm worst error"
        : null,
      result.failure || result.error,
    ]
      .filter(Boolean)
      .join(" · ");
    el("Steps").replaceChildren(
      ...(result.steps || []).map((step) => {
        const li = document.createElement("li");
        li.textContent =
          step.name +
          " · " +
          step.status +
          (step.tick != null ? " · " + step.tick : "");
        return li;
      }),
    );
    player.steps(result);
  }
  async function execute(item) {
    if (!valid(item)) return stop("Project or code changed. Review again.");
    clearTimeout(item.timer);
    item.waiting = false;
    item.running = true;
    render();
    message.textContent = "Running on an isolated copy…";
    try {
      let result;
      if (item.ticket) {
        const execution = api({ action: "run", ...item.ticket });
        const stream = player
          .stream(item)
          .catch((error) => ({ streamError: error.message }));
        result = await execution;
        if (job !== item) return;
        const recorded = await stream;
        if (job !== item) return;
        if (recorded?.streamError) {
          player.clear();
          result.playbackError = recorded.streamError;
        } else if (player.has()) {
          try {
            sessionStorage.setItem(replayKey, JSON.stringify(item.ticket));
          } catch {}
        }
      } else {
        const base = await evaluateProject(
          { op: "run", project: item.project },
          { signal: item.controller.signal },
        );
        result = {
          ok: base.ok,
          outcome: base.result?.status,
          ticks: base.result?.steps,
          error: base.errors?.[0]?.message,
          steps: base.result?.results.map((step, i) => ({
            name: item.project.task.stages[i].name,
            status: step.status,
          })),
        };
      }
      if (job !== item) return;
      if (!valid(item)) return stop("Draft changed. Result discarded.");
      report(result);
      finish(item, result);
    } catch (error) {
      if (job === item) player.clear();
      finish(item, { ok: false, error: error.message });
    }
  }
  async function review(signal) {
    const draft = project();
    if (!draft || pending() || job || proposal)
      return {
        ok: false,
        error: "Resolve pending edits and open a Composer project.",
      };
    clearResult();
    const item = {
      project: draft,
      revision: authoring.revision(draft),
      source: code.value,
      controller: new AbortController(),
    };
    const complete = new Promise((resolve) => (item.resolve = resolve));
    job = item;
    signal?.addEventListener(
      "abort",
      () => {
        if (job === item) stop("Agent stopped.");
      },
      { once: true },
    );
    show();
    if (mode.value === "baseline") {
      execute(item);
      return complete;
    }
    message.textContent = "Preparing review…";
    try {
      const ticket = await api({
        action: "prepare",
        source: item.source,
        project: draft,
      });
      item.ticket = ticket;
      if (
        !valid(item) ||
        signal?.aborted ||
        ticket.policyHash !== (await hash(item.source)) ||
        ticket.projectHash !== (await hash(JSON.stringify(draft))) ||
        job !== item
      ) {
        await api({ action: "cancel", id: ticket.id });
        if (job === item) stop("Review changed. Try again.");
        return complete;
      }
      item.waiting = true;
      item.timer = setTimeout(
        () => {
          if (job === item) stop("Approval expired.");
        },
        Math.max(0, ticket.expires - Date.now()),
      );
      el("Approval").textContent =
        "Run this draft once on a copy of " +
        draft.name +
        "? Seed " +
        (draft.seed ?? 1) +
        " · legacy contacts · 30 s limit · code " +
        ticket.policyHash.slice(0, 12) +
        " · scene " +
        ticket.projectHash.slice(0, 12);
      message.textContent = signal
        ? "The agent will receive the trial report."
        : "Review the code before approving.";
      render();
    } catch (error) {
      finish(item, { ok: false, error: error.message });
    }
    return complete;
  }
  function diff(next) {
    const before = code.value.split("\n"),
      after = next.split("\n");
    let start = 0,
      end = 0;
    while (
      start < Math.min(before.length, after.length) &&
      before[start] === after[start]
    )
      start++;
    while (
      end < Math.min(before.length, after.length) - start &&
      before.at(-end - 1) === after.at(-end - 1)
    )
      end++;
    const lines = document.createDocumentFragment();
    for (const [list, kind] of [
      [before.slice(0, start), ""],
      [before.slice(start, before.length - end), "minus"],
      [after.slice(start, after.length - end), "plus"],
      [after.slice(after.length - end), ""],
    ]) {
      for (const line of list) {
        const row = document.createElement("div");
        row.className = kind;
        row.textContent = (kind === "plus" ? "+ " : kind ? "- " : "  ") + line;
        lines.append(row);
      }
    }
    el("Diff").replaceChildren(lines);
    el("Diff").scrollTop = Math.max(0, start - 3) * 21;
  }
  open.onclick = show;
  el("Close").onclick = close;
  el("Stop").onclick = () =>
    stop(proposal ? "Proposal discarded" : "Cancelled");
  el("Run").onclick = () => review();
  el("Allow").onclick = () => {
    if (job?.waiting) execute(job);
  };
  const pilotFile = el("PilotFile");
  el("Derive").onclick = () => pilotFile.click();
  pilotFile.onchange = async () => {
    const file = pilotFile.files[0];
    pilotFile.value = "";
    if (!file || deriving || job || proposal || pending()) return;
    const initial = revision;
    deriving = true;
    render();
    message.textContent = "Replaying joint commands and checking placement…";
    try {
      if (file.size > 8 * 1024 * 1024)
        throw Error("Pilot report exceeds 8 MiB.");
      const report = JSON.parse(await file.text());
      const response = await post("derive", { report });
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error);
      if (
        !modal.open ||
        initial !== revision ||
        job ||
        proposal ||
        pending() ||
        mode.value !== "python"
      )
        throw Error("Editor changed. Select the report again.");
      if (code.value === result.source) {
        message.textContent =
          "Replay verified. The current draft already matches.";
        return;
      }
      clearResult();
      proposal = { source: result.source, localPilot: true };
      diff(result.source);
      const { ticks, jawOffsetMm, contacts } = result.skill;
      message.textContent =
        "Verified " +
        ticks +
        " ticks · " +
        contacts.length +
        " grasps · " +
        jawOffsetMm +
        " mm jaw offset. Accept to edit or export.";
    } catch (error) {
      if (!job && !proposal) message.textContent = error.message;
    } finally {
      deriving = false;
      render();
    }
  };
  el("Accept").onclick = () => {
    if (
      !proposal ||
      (!proposal.localPilot &&
        (!project() || proposal.revision !== authoring.revision(project()))) ||
      pending()
    )
      return stop("Stale proposal.");
    previous = code.value;
    code.value = proposal.source;
    proposal = null;
    changed();
  };
  el("Undo").onclick = () => {
    code.value = previous;
    previous = undefined;
    changed();
  };
  el("Starter").onclick = () => {
    previous = code.value;
    code.value = starter;
    changed();
  };
  el("Download").onclick = () => download("policy.py", code.value);
  function download(filename, text) {
    const a = document.createElement("a");
    a.download = filename;
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  code.onkeydown = (event) => {
    if (event.key !== "Tab" || event.shiftKey || code.readOnly) return;
    event.preventDefault();
    code.setRangeText("    ", code.selectionStart, code.selectionEnd, "end");
    code.dispatchEvent(new Event("input"));
  };
  code.oninput = () => {
    if (job || proposal) stop("Draft changed.");
    previous = undefined;
    changed();
  };
  mode.onchange = () => {
    clearResult();
    render();
  };
  builder.onDraftChange(() => {
    matches.close();
    if (job || proposal) stop("Project changed. Review again.");
    clearResult();
    render();
  });
  return async function policyTool(args, signal) {
    const source = code.value,
      policyHash = await hash(source);
    if (
      signal?.aborted ||
      !project() ||
      pending() ||
      source !== code.value ||
      args.revision !== authoring.revision(project())
    )
      return { ok: false, error: "Stale project or editor. Inspect again." };
    if (args.action === "inspect")
      return {
        ok: true,
        source,
        policyHash,
        rules,
        trial: player.summary(),
        proposalPending: !!proposal,
      };
    if (job || proposal || args.policyHash !== policyHash)
      return {
        ok: false,
        error: "Resolve pending edits or inspect the latest policy.",
      };
    if (args.action === "results")
      return { ok: true, comparison: await matches.report() };
    if (matches.visible())
      return { ok: false, error: "Close the comparison first." };
    if (args.action === "compare") {
      mode.value = "python";
      show();
      player.pause();
      await matches.open();
      return { ok: true, status: "review_comparison_in_studio" };
    }
    if (args.action === "evidence") {
      if (player.summary()?.id !== args.trialId)
        return { ok: false, error: "Inspect the latest trial." };
      return player.evidence(args.tick);
    }
    mode.value = "python";
    if (args.action === "run") return review(signal);
    if (source === args.source)
      return { ok: false, error: "No policy changes." };
    clearResult();
    proposal = { source: args.source, revision: args.revision };
    show();
    diff(args.source);
    message.textContent =
      "Review the agent edit. Accepting only updates the draft.";
    return { ok: true, status: "awaiting_user_approval" };
  };
}
