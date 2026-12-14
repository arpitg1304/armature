const template = `
<style>
#matches{background:#111e25;color:#ecf4f7;border:1px solid #40535c;border-radius:16px;padding:0;width:min(760px,95vw);max-width:none;max-height:93dvh;overflow:auto;box-shadow:0 25px 90px #0009;font:13px/1.5 system-ui;font-variant-numeric:tabular-nums}
#matches::backdrop{background:#050d12bc;backdrop-filter:blur(6px)}
#matches header,#matches footer,#matchSetup,#matchProgress{display:flex;align-items:center;gap:10px;padding:16px 22px;flex-wrap:wrap}
#matches header{background:#18282f}
#matches h2{font-size:19px;margin:3px 0}
#matches header div,#matchMessage,#matchSetup strong{flex:1;min-width:120px;overflow-wrap:anywhere}
#matches select{background:#20333d;border:1px solid #40535c;padding:7px;color:white;border-radius:7px;font-size:13px;margin-left:5px;width:auto}
#matches label,#matches p,#matchMessage,#matchProgress,#matches th{color:#abc1cb;font-size:12px}
#matches p{margin:2px 0}
#matchCards{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 22px}
#matchCards article{margin:0;background:#192c36;border:1px solid #314b5a;padding:16px;border-radius:11px;--ink:#8bd3fa}
#matchCards article+article{background:#1c302d;border-color:#38564a;--ink:#c3ef74}
#matchCards strong{display:block;font-size:25px;color:var(--ink);letter-spacing:-.6px}
#matches progress{width:100%;height:7px;display:block;margin:9px 0;appearance:none;border:0;border-radius:9px;overflow:hidden;background:#364851;accent-color:var(--ink,var(--accent))}
#matches progress::-webkit-progress-bar{background:#364851}
#matches progress::-webkit-progress-value{background:var(--ink,var(--accent))}
#matchProgress progress{flex:1}
#matchResults{margin:0 22px 18px}
#matches table{width:100%;border-collapse:collapse;text-align:right}
#matches th,#matches td{padding:8px 5px;border-bottom:1px solid #2a3b44;font-weight:500}
#matches th:first-child,#matches td:first-child{text-align:left}
#matches td[data-fail=true]{color:#ffb899}
#matches details{margin:10px 22px 18px;color:#afc1ca;font-size:12px}
#matches pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:18dvh;overflow:auto}
#matches footer{border-top:1px solid #354850;background:#142229}
#matches button:disabled{opacity:.5;cursor:default}
#matches :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(max-width:560px){#matches header,#matches footer,#matchSetup,#matchProgress{padding:12px}#matchCards,#matchResults{margin-inline:12px}#matchCards article{padding:10px}#matchSetup strong,#matchMessage{min-width:100%}#matches td,#matches th{font-size:11px;padding:7px 2px}}
</style>
<dialog id="matches" aria-labelledby="matchTitle">
<header><div><small id="matchPhase">Development</small><h2 id="matchTitle">Compare policies</h2></div><button id="matchClose" aria-label="Close comparison">×</button></header>
<div id="matchSetup"><strong id="matchProject"></strong>
<label>Seed pairs<select id="matchCount"><option>2</option><option selected>4</option><option>8</option></select></label>
<label>Tracker reads / run<select id="matchBudget"><option>1</option><option selected>8</option><option>64</option></select></label></div>
<div id="matchCards"></div>
<div id="matchProgress"><span id="matchState"></span><progress id="matchMeter" aria-label="Trial progress"></progress><span id="matchTotal"></span></div>
<div id="matchResults"></div>
<details><summary>Protocol &amp; fingerprints</summary>
<p>Placement v1 · Panda bench · 3,600 ticks or 30 seconds per trial. Both policies get the same scene and tracker noise seed. Mean time includes successful runs only.</p>
<pre id="matchHashes"></pre><button id="matchRecipe">Save recipe</button></details>
<footer><div id="matchMessage" role="status"></div><button id="matchSave">Save report</button><button id="matchAction" class="primary"></button></footer></dialog>`;

export function mountMatches(
  root,
  { api, project, code, hash, download, starter },
) {
  const host = document.createElement("div");
  host.innerHTML = template;
  root.append(host);
  const el = (id) => root.getElementById("match" + id);
  const modal = root.getElementById("matches"),
    button = el("Action"),
    message = el("Message"),
    count = el("Count"),
    budget = el("Budget");
  let state,
    view,
    timer,
    confirming = false,
    locked = false;
  const active = () => ["running", "pausing"].includes(state?.status);
  const matches = async (data) =>
    !!data &&
    data.manifest.policyHash === (await hash(code.value)) &&
    data.manifest.projectHash === (await hash(JSON.stringify(project())));
  function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }
  function render() {
    const {
      manifest: m,
      phase,
      status,
      summary,
      rows,
      completed,
      total,
      warning,
    } = state;
    const blind = phase === "blind",
      done = status === "complete";
    const fixed = active() || locked;
    count.disabled = budget.disabled = fixed;
    count.value = m.count;
    budget.value = m.readBudget;
    el("Phase").textContent = blind
      ? "Blind verification"
      : "Development · matched trials";
    el("Project").textContent = view.project.name;
    el("State").textContent = {
      ready: "Ready",
      running: "Running",
      pausing: "Pausing",
      paused: "Paused",
      complete: "Complete",
      invalid: "Outdated",
    }[status];
    el("Meter").max = total;
    el("Meter").value = completed;
    el("Total").textContent = completed + " / " + total + " trials";
    el("Cards").replaceChildren(
      ...["Python starter", "Your draft"].map((title, i) => {
        const s = summary?.scores[i],
          card = node("article", title);
        const bar = document.createElement("progress");
        bar.max = m.count;
        bar.value = s?.passed || 0;
        bar.setAttribute("aria-label", title + " passes");
        card.append(
          node("strong", s?.total ? s.passed + " / " + s.total : "—"),
          bar,
          node(
            "p",
            s?.meanTicks != null
              ? s.meanTicks + " ticks · mean on pass"
              : blind && !done
                ? "Sealed until complete"
                : s?.total
                  ? "No successful trials"
                  : "Awaiting results",
          ),
        );
        return card;
      }),
    );
    const results = el("Results");
    results.replaceChildren();
    if (!blind) {
      const table = document.createElement("table");
      const head = table.createTHead().insertRow();
      for (const title of ["Seed", "Starter", "Draft", "Δ ticks"])
        head.append(node("th", title));
      const body = table.createTBody();
      for (const [i, seed] of m.seeds.entries()) {
        const tr = body.insertRow(),
          a = rows[i * 2],
          b = rows[i * 2 + 1];
        tr.insertCell().textContent = seed;
        for (const r of [a, b]) {
          const cell = tr.insertCell();
          cell.textContent = !r
            ? "—"
            : r.ok
              ? r.ticks +
                " · " +
                (1000 * Math.max(...r.goalErrorM)).toFixed(1) +
                " mm"
              : r.outcome === "read-limit"
                ? "Read limit"
                : "Failed";
          if (r) {
            cell.dataset.fail = !r.ok;
            cell.title = r.outcome + " · " + r.reads + " tracker reads";
          }
        }
        const delta = b?.ticks - a?.ticks;
        tr.insertCell().textContent =
          a?.ok && b?.ok ? (delta > 0 ? "+" : "") + delta : "—";
      }
      results.append(
        table,
        node("p", "Ticks · worst placement error. Δ is draft minus starter."),
      );
    } else {
      const table = document.createElement("table");
      const head = table.createTHead().insertRow();
      for (const title of ["Split", "Starter", "Draft", "Δ ticks"])
        head.append(node("th", title));
      const body = table.createTBody();
      for (const [name, split] of [
        ["Development", state.development.summary],
        ["Blind", summary],
      ]) {
        const row = body.insertRow();
        row.insertCell().textContent = name;
        for (const i of [0, 1])
          row.insertCell().textContent = split
            ? split.scores[i].passed + " / " + m.count
            : "—";
        const delta = split?.meanDeltaTicks;
        row.insertCell().textContent =
          delta == null ? "—" : (delta > 0 ? "+" : "") + delta;
      }
      results.append(table);
      results.append(
        node(
          "p",
          "Pass counts and mean time difference on joint successes. Blind seeds stay private.",
        ),
      );
    }
    el("Recipe").disabled = false;
    el("Hashes").textContent = JSON.stringify(m, null, 2);
    el("Save").hidden = !done;
    button.disabled =
      locked || status === "pausing" || status === "invalid" || (blind && done);
    button.hidden = blind && done;
    button.textContent = active()
      ? "Pause"
      : done
        ? confirming
          ? "Approve blind run"
          : "Verify blind…"
        : status === "paused"
          ? "Resume"
          : "Approve " + total + " trials";
    message.textContent =
      warning ||
      (confirming
        ? "Freeze this draft and run " +
          total +
          " more trials on private seeds. One verification per recipe this session."
        : done
          ? summary.gains +
            " gained · " +
            summary.losses +
            " lost" +
            (summary.meanDeltaTicks == null
              ? ""
              : summary.meanDeltaTicks === 0
                ? " · Same mean ticks on joint passes"
                : " · Draft " +
                  Math.abs(summary.meanDeltaTicks) +
                  " ticks " +
                  (summary.meanDeltaTicks > 0 ? "slower" : "faster") +
                  " on joint passes")
          : active()
            ? "Runs locally. Closing this view keeps the queue running."
            : status === "paused"
              ? "Completed trials kept. Resume retries the interrupted trial."
              : state.replacesPrevious
                ? "Approval replaces the previous batch. Close to keep it."
                : m.baselineHash === m.policyHash
                  ? "Identical code. Run to check reproducibility."
                  : "Review both policies before approving this local batch.");
  }
  function schedule() {
    clearTimeout(timer);
    if (active() && modal.open)
      timer = setTimeout(() => request("comparison"), 450);
  }
  let sequence = 0;
  async function request(action) {
    if (locked || !modal.open) return;
    const token = ++sequence;
    // Progress polling must never interrupt a click on Pause.
    if (action !== "comparison") {
      locked = true;
      button.disabled = count.disabled = budget.disabled = true;
    }
    try {
      const data = await api({
        action,
        ...(action === "planComparison"
          ? { ...view, count: +count.value, readBudget: +budget.value }
          : {
              id: state?.id,
              runHash: state?.manifest.runHash,
              blind: confirming,
            }),
      });
      if (!modal.open) return;
      if (!data || !(await matches(data)))
        throw Error("Project or code changed. Reopen comparison.");
      if (token !== sequence || !modal.open) return;
      state = data;
      confirming = false;
      locked = false;
      render();
      schedule();
    } catch (e) {
      if (token !== sequence || !modal.open) return;
      message.textContent = e.message;
      if (action === "comparison") {
        schedule();
        return;
      }
      button.disabled = true;
      count.disabled = budget.disabled = false;
    } finally {
      if (token === sequence) locked = false;
    }
  }
  async function open() {
    if (modal.open || locked) return;
    const token = ++sequence;
    view = { source: code.value, project: structuredClone(project()) };
    if (!view.project) return;
    confirming = false;
    state = null;
    el("Cards").replaceChildren();
    el("Results").replaceChildren();
    el("Hashes").textContent = "";
    el("Project").textContent = view.project.name;
    el("Recipe").disabled = true;
    el("State").textContent = el("Total").textContent = "";
    el("Meter").value = 0;
    button.hidden = el("Save").hidden = true;
    button.disabled = count.disabled = budget.disabled = true;
    message.textContent = "Checking project and policy…";
    modal.showModal();
    try {
      const existing = await api({ action: "comparison" });
      if (!modal.open) return;
      const current = await matches(existing);
      if (token !== sequence || !modal.open) return;
      if (current) {
        state = existing;
        render();
        schedule();
      } else if (["running", "pausing"].includes(existing?.status))
        throw Error(
          "Another draft is running. Return to it or wait for completion.",
        );
      else await request("planComparison");
    } catch (e) {
      message.textContent = e.message;
    }
  }
  button.onclick = () => {
    if (state.status === "complete" && !confirming) {
      confirming = true;
      render();
      return;
    }
    request(active() ? "pauseComparison" : "startComparison");
  };
  count.onchange = budget.onchange = () => request("planComparison");
  el("Save").onclick = () =>
    download("comparison.json", JSON.stringify(state, null, 2));
  el("Recipe").onclick = () =>
    download(
      "recipe.json",
      JSON.stringify(
        {
          format: "armature-comparison-v1",
          ...view,
          starter,
          manifest: state.manifest,
        },
        null,
        2,
      ),
    );
  el("Close").onclick = () => modal.close();
  modal.onclose = () => clearTimeout(timer);
  return {
    open,
    visible: () => modal.open,
    close: () => modal.close(),
    async report() {
      const data = await api({ action: "comparison" });
      return (await matches(data)) ? data : null;
    },
  };
}
