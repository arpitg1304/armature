// Everything except static panel markup is rendered as text, including agent and project strings.
const template = `
<style>
#experiments { border-top:1px solid #344147; margin-top:13px; padding-top:4px; overflow-wrap:anywhere }
#experiments > summary { color:#e4ecef; font-weight:600; margin:7px 0 }
#experiments > summary span { color:#a1b5bf; font-size:11px; font-weight:400; float:right }
#experiments p { font-size:12px; margin:6px 0 9px }
#experiments button:disabled { opacity:.5; cursor:default }
#experiments label { color:#a1b5bf; display:flex; justify-content:space-between; align-items:center; font-size:12px; margin:8px 0 }
#experimentSteps { background:#0c1419; color:#e7edf1; border:1px solid #425158; border-radius:6px; padding:5px 8px; width:90px; font:12px system-ui }
#experimentSummary:not(:empty) { border-top:1px solid #344147; font-weight:600; padding-top:9px; margin:10px 0 6px; white-space:pre-line }
#experiments [data-level=error] { color:#ffab96 }
#experiments [data-level=warning] { color:#ffcf88 }
#experiments [data-level=pass] { color:var(--accent) }
#experimentDiagnostics { max-height:28dvh; overflow:auto; scrollbar-width:thin; overscroll-behavior:contain }
#experimentDiagnostics > div { border-left:2px solid currentColor; padding-left:9px; margin:9px 0; font-size:12px }
#experimentDiagnostics button, #experimentSave { color:#a0deff; font-weight:500; background:none; border:none; padding:2px 0; text-decoration:underline; text-underline-offset:3px; text-align:left }
#experimentRepairs button { display:block; width:100%; text-align:left; margin:7px 0 }
#experimentApprove { border:1px solid #795e3d; padding:10px; background:#312c24; border-radius:10px; margin-top:10px; overflow-wrap:anywhere }
#experimentApprove p { color:#f9e1c8; white-space:pre-line; max-height:27dvh; overflow:auto }
#experimentApprove strong { font-size:14px }
#experimentAllow { background:#ffcf88; color:#2a2116 }
</style>
<details id="experiments">
  <summary>Preflight &amp; trials <span id="experimentBadge"></span></summary>
  <p>Check the layout or run a copy. The live workcell stays unchanged.</p>
  <div class="row">
    <button id="experimentCheck">Check layout</button>
    <button id="experimentRun">Run isolated</button>
    <button id="experimentCancel" hidden>Cancel</button>
  </div>
  <label>Trial limit in ticks <input id="experimentSteps" type="number" min="1" max="24000" step="1" placeholder="Auto"></label>
  <div id="experimentSummary" role="status"></div>
  <div id="experimentDiagnostics"></div>
  <div id="experimentRepairs"></div>
  <button id="experimentSave" hidden>Save report JSON</button>
</details>`;

const permission = `<div id="experimentApprove" hidden role="group" aria-labelledby="experimentTitle">
  <strong id="experimentTitle"></strong>
  <p id="experimentDescription"></p>
  <div class="row"><button id="experimentDeny">Deny</button><button id="experimentAllow">Allow once</button></div>
</div>`;

export function mountExperiments(root, { request, project, propose, select }) {
  const el = (id) => root.getElementById(id);
  el("notice").insertAdjacentHTML("beforebegin", template);
  root.querySelector("header").insertAdjacentHTML("afterend", permission);
  const details = el("experiments"),
    summary = el("experimentSummary"),
    diagnostics = el("experimentDiagnostics"),
    repairs = el("experimentRepairs");
  const limit = el("experimentSteps");
  let pending, active, report;
  function controls() {
    el("experimentCheck").disabled =
      el("experimentRun").disabled =
      limit.disabled =
        !!active || !!pending;
    el("experimentCancel").hidden = !active;
  }
  function approve({ title, description, signal, timeoutMs = 60000 }) {
    // One visible decision, bound to this request only. A new request cannot replace it.
    if (active || pending || signal?.aborted) return Promise.resolve(false);
    return new Promise((resolve) => {
      const cancel = () => decide(false);
      const timer = setTimeout(cancel, Math.min(60000, timeoutMs));
      const decide = (allow) => {
        if (pending !== decide) return;
        pending = null;
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        el("experimentApprove").hidden = true;
        controls();
        resolve(allow);
      };
      pending = decide;
      signal?.addEventListener("abort", cancel, { once: true });
      if (!el("toggle").hidden) el("toggle").click();
      el("experimentTitle").textContent = title;
      el("experimentDescription").textContent = description;
      el("experimentApprove").hidden = false;
      controls();
      el("experimentDeny").focus();
      el("experimentApprove").scrollIntoView({ block: "nearest" });
    });
  }
  el("experimentDeny").onclick = () => pending?.(false);
  el("experimentAllow").onclick = () => pending?.(true);
  el("close").addEventListener("click", () => pending?.(false));
  window.addEventListener("pagehide", () => refresh());

  function refresh() {
    pending?.(false);
    active?.abort();
    active = null;
    report = null;
    controls();
    summary.textContent = el("experimentBadge").textContent = "";
    delete summary.dataset.level;
    el("experimentSave").hidden = true;
    diagnostics.replaceChildren();
    repairs.replaceChildren();
  }

  function diagnostic(item, level) {
    const card = document.createElement("div");
    card.dataset.level = item.severity || level;
    const label = card.dataset.level === "error" ? "Error" : "Warning";
    card.textContent = label + " · " + (item.message || item.code || item);
    if (item.remedy) {
      const remedy = document.createElement("p");
      remedy.textContent = item.remedy;
      card.append(remedy);
    }
    if (item.stageId || item.entityId) {
      const link = document.createElement("button");
      link.textContent = [
        item.stageId,
        item.entityId,
        item.tick != null ? "Tick " + item.tick : null,
      ]
        .filter(Boolean)
        .join(" · ");
      link.onclick = () => select(item);
      card.append(document.createElement("br"), link);
    }
    diagnostics.append(card);
  }

  function display(value) {
    refresh();
    report = value;
    details.open = true;
    const findings = new Set();
    for (const [items, level] of [
      [value.diagnostics, "warning"],
      [value.errors, "error"],
      [value.warnings, "warning"],
    ]) {
      for (const item of items || []) {
        const key = JSON.stringify([
          item.code,
          item.message || item,
          item.entityId,
          item.stageId,
          item.tick,
        ]);
        if (findings.has(key)) continue;
        findings.add(key);
        diagnostic(item, level);
      }
    }
    const { result: run, baseline, candidate, trials, manifest } = value;
    const comparison = baseline && candidate;
    const badge =
      run?.status ||
      (comparison ? "Compared" : value.ok ? "Checked" : "Needs review");
    el("experimentBadge").textContent = badge;
    summary.dataset.level = !value.ok
      ? "error"
      : findings.size
        ? "warning"
        : comparison
          ? "neutral"
          : "pass";
    if (comparison) {
      summary.textContent = [
        "Passed · " +
          baseline.passed +
          "/" +
          trials +
          " baseline → " +
          candidate.passed +
          "/" +
          trials +
          " proposed",
        value.variation,
      ]
        .filter(Boolean)
        .join("\n");
    } else if (run) {
      const stages = run.results;
      const passed = stages?.filter(
        (stage) => stage.status === "passed",
      ).length;
      const counts = stages?.length
        ? passed + "/" + stages.length + " stages"
        : "";
      const seed = manifest?.seed != null ? "Seed " + manifest.seed : "";
      const heading = ["Trial " + badge, run.steps + " ticks", seed]
        .filter(Boolean)
        .join(" · ");
      summary.textContent = [heading, counts, run.stageId, run.reason]
        .filter(Boolean)
        .join("\n");
    } else {
      summary.textContent =
        value.error || (value.ok ? "Layout checked" : "Review the layout");
    }
    for (const repair of value.repairs || []) {
      if (!repair.operations?.length) continue;
      const button = document.createElement("button");
      button.textContent = "Preview repair · " + repair.description;
      button.onclick = async () => {
        if (report !== value) return;
        try {
          const response = await propose({
            revision: value.revision,
            operations: repair.operations,
          });
          if (response?.ok === false)
            diagnostic(
              response.errors?.[0] ||
                response.error ||
                "Check the latest draft first.",
              "error",
            );
        } catch (error) {
          diagnostic(error.message, "error");
        }
      };
      repairs.append(button);
    }
    el("experimentSave").hidden = false;
  }

  async function execute(op) {
    if (active || pending) return;
    const run = op === "run";
    if (run && !limit.reportValidity()) return;
    refresh();
    const controller = (active = new AbortController());
    controls();
    try {
      const draft = project();
      if (!draft) throw Error("Open Scene Composer to check a project.");
      const payload = { op, project: draft };
      if (run && limit.value !== "") payload.maxSteps = limit.valueAsNumber;
      summary.textContent = run
        ? "Running an isolated trial…"
        : "Checking the layout…";
      const response = await request(payload, { signal: controller.signal });
      if (active !== controller) return;
      active = null;
      display(response);
    } catch (error) {
      if (active !== controller) return;
      refresh();
      summary.dataset.level = "error";
      summary.textContent = error.message;
    }
  }
  el("experimentCheck").onclick = () => execute("preview");
  el("experimentRun").onclick = () => execute("run");
  el("experimentCancel").onclick = () => {
    refresh();
    summary.textContent = "Cancelled";
  };
  el("experimentSave").onclick = () => {
    if (!report) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
    );
    link.download = "armature-experiment.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return { approve, refresh, display };
}
