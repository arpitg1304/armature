import { readPilotReport } from "./pilot-import.js";
import { installTimeline } from "./pilot-timeline.js";
import { challenges } from "./challenges.js";
import { newPilotRun, screenLimit } from "./pilot-run.js";

const byId = (id) => document.getElementById(id);
const find = (id) => challenges.find((c) => c.id === id);

export function installPilotLab({
  env,
  busy,
  launch,
  replay,
  save,
  stop,
  toggle,
}) {
  const timeline = installTimeline(toggle);
  const toolbar = document.createElement("div");
  toolbar.id = "pilotLab";
  toolbar.innerHTML =
    '<button id="pilotChallenges">Challenges</button><button id="pilotReport" disabled>Report</button><button id="pilotHelp" hidden>Log help</button>';
  byId("panel-demo").querySelector(".panelHeading").append(toolbar);
  const dialog = document.createElement("dialog");
  dialog.id = "pilotDialog";
  dialog.setAttribute("aria-labelledby", "pilotHeading");
  dialog.innerHTML = `<div class="pilotTop"><small>ARMATURE / PILOT</small><button aria-label="Close" id="pilotDismiss">×</button></div>
    <h2 id="pilotHeading"></h2>
    <section id="pilotChoose">
    <div class="pilotChoices">${challenges.map((c) => `<button data-challenge="${c.id}"><small>${c.level}</small><strong>${c.name}</strong></button>`).join("")}</div>
    <p id="pilotBrief"></p>
    <div class="pilotOptions"><label>Mode<select id="pilotMode"><option value="practice">Practice</option><option value="screen">Screen only</option></select></label>
    <label>Operator · self-reported<select id="pilotOperator"><option>Unspecified</option><option>Human</option><option>Skydive</option><option>Other agent</option></select></label></div>
    <p id="pilotRules"></p>
    <button class="primary wide" id="pilotStart">Start challenge</button>
    <button id="pilotImport" class="wide">Open Pilot JSON…</button>
    <input type="file" id="pilotFile" hidden accept=".json,application/json">
    <div role="alert" id="pilotFileError"></div></section>
    <section id="pilotResults">
    <select aria-label="Recent attempts" id="pilotHistory"></select>
    <div id="pilotNumbers"></div>
    <p id="pilotChecks"></p>
    <div class="fieldPair"><button id="pilotReplay">Replay</button><button class="primary" id="pilotExport">Export JSON</button></div>
    </section>`;
  document.body.append(dialog);
  const history = [];
  let closed = false,
    active = null,
    selected = challenges[0],
    options = { mode: "practice", operator: "Unspecified" };
  const pick = (challenge) => {
    selected = challenge;
    for (const button of dialog.querySelectorAll("[data-challenge]"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.challenge === selected.id),
      );
    byId("pilotBrief").textContent = selected.brief;
  };
  for (const button of dialog.querySelectorAll("[data-challenge]"))
    button.onclick = () => pick(find(button.dataset.challenge));
  byId("pilotMode").onchange = () =>
    (byId("pilotRules").textContent =
      byId("pilotMode").value === "screen"
        ? `Use only visible controls. ${screenLimit} commands, no retries. Reset ends the attempt. Use a fresh scene without any outside help.`
        : "Starts a fresh Panda scene. Starting again ends this attempt. The last five reports stay in this tab.");
  byId("pilotDismiss").onclick = () => dialog.close();
  function show(results) {
    byId("pilotHeading").textContent = results
      ? "Run report"
      : "Choose a challenge";
    byId("pilotChoose").hidden = results;
    byId("pilotResults").hidden = !results;
    if (!dialog.open) dialog.showModal();
  }
  const display = () => {
    const run = history[Number(byId("pilotHistory").value)];
    const a = run.analysis;
    const pct = (v) => (v === null ? "—" : (100 * v).toFixed(0) + "%");
    const metrics = [
      ["Drops", a.drops],
      ["Recovered", a.drops ? a.recoveries + " / " + a.drops : "—"],
      ["Recovery rate", pct(a.recoveryRate)],
      ["Cmd / part", a.commandsPerPart?.toFixed(1) ?? "—"],
      ["Mean error", a.meanErrorMm.toFixed(2) + " mm"],
      ["Help / 100 cmd", a.interventionsPer100Commands?.toFixed(1) ?? "—"],
      ["Commands active", (a.activeMs / 1000).toFixed(1) + " s"],
      ["Idle time", (a.betweenMs / 1000).toFixed(1) + " s"],
      ["Active time", pct(a.activeFraction)],
      ["Steps / submissions", run.commands.length + " / " + a.submissions],
      ["Elapsed", (run.elapsedMs / 1000).toFixed(1) + " s"],
      ["Ticks", run.ticks],
      ["Grasp attempts", run.graspAttempts],
      ["Missed grasps", run.missedGrasps],
      ["Contact losses", run.contactLosses],
      ["Largest error", Math.max(...run.grade.errorsMm).toFixed(1) + " mm"],
      ["Interruptions", run.interruptions],
      ["Resets", run.resets],
      ["Help events", run.interventions],
      ["Travel", Math.round(run.travelMm) + " mm"],
      ["Stable ticks", run.grade.stableTicks],
    ];
    byId("pilotNumbers").innerHTML = metrics
      .map(([name, value]) => `<div>${name}<strong>${value}</strong></div>`)
      .join("");
    const rates = new Set(run.commands.map((c) => c.simulationRate ?? 1));
    const failed = Object.entries(run.grade.checks)
      .filter(([, v]) => !v)
      .map(([key]) => key);
    byId("pilotChecks").textContent = [
      (run.imported ? "Imported · " : "") + run.operator,
      run.mode === "screen" ? "Screen only" : "Practice",
      rates.size > 1
        ? "Mixed speeds"
        : rates.size
          ? [...rates][0] + "×"
          : "No commands",
      failed.length
        ? "Unmet checks · " + failed.join(", ")
        : "All physical checks passed",
    ].join(" · ");
    byId("pilotReplay").disabled =
      !!active?.commands.length ||
      busy() ||
      run.config.robotId !== env().model.id;
  };
  function finish(reason) {
    if (!active) return;
    if (
      active.interventions ||
      active.commands.length ||
      active.mode === "screen"
    ) {
      history.unshift(active.finish(reason));
      history.length = Math.min(5, history.length);
    }
    closed = true;
    active = null;
    byId("pilotHelp").hidden = true;
    document.body.classList.remove("screenTrial");
    byId("pilotReport").textContent = history.length
      ? "Report · " + history[0].outcome
      : "Report";
    byId("pilotReport").disabled = !history.length;
  }
  byId("pilotHelp").onclick = () => {
    if (!active) return;
    active.intervene();
    byId("pilotReport").disabled = false;
    if (active.mode === "screen") {
      stop();
      finish("assisted");
    } else byId("pilotHelp").textContent = "Help · " + active.interventions;
  };
  // Keep alternate Studio controllers and shortcuts out of a screen trial.
  function restrict(event) {
    if (active?.mode !== "screen") return;
    if (event.type === "keydown" && event.key === "Escape") return;
    if (
      event.target.closest?.(
        "#pilot,#pilotLab,#cameraPreviewDialog,.cameraFeeds,.workspaceTools,canvas",
      ) &&
      !(
        event.type === "keydown" &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      )
    )
      return;
    if (event.type === "keydown" && event.key === "Tab") return;
    event.stopImmediatePropagation();
    if (event.type === "click") event.preventDefault();
  }
  for (const type of ["click", "keydown"])
    window.addEventListener(type, restrict, true);
  byId("pilotHistory").onchange = display;
  byId("pilotReport").onclick = () => {
    if (busy()) return;
    if (
      active?.interventions ||
      active?.commands.length ||
      active?.mode === "screen"
    )
      finish("stopped");
    showHistory();
  };
  byId("pilotImport").onclick = () => byId("pilotFile").click();
  byId("pilotFile").onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw Error();
      const run = readPilotReport(await file.text());
      if (busy() || !dialog.open || active?.mode === "screen") return;
      history.unshift(run);
      history.length = Math.min(5, history.length);
      byId("pilotReport").disabled = false;
      showHistory();
    } catch {
      byId("pilotFileError").textContent =
        "Choose a valid Panda Pilot JSON report under 8 MB.";
    }
  };
  function showHistory() {
    if (!history.length) return;
    byId("pilotHistory").replaceChildren(
      ...history.map(
        (run, i) =>
          new Option(
            `${find(run.challenge).name} · ${run.outcome} · ${run.ticks} ticks`,
            String(i),
          ),
      ),
    );
    display();
    show(true);
  }
  byId("pilotExport").onclick = () => {
    const run = history[Number(byId("pilotHistory").value)];
    save(
      JSON.stringify(run),
      "pilot-" + run.challenge + ".json",
      "application/json",
    );
  };
  byId("pilotReplay").onclick = () => {
    if (busy()) return;
    dialog.close();
    const run = history[Number(byId("pilotHistory").value)];
    finish("replaced");
    timeline.show(run.analysis.events);
    replay({
      config: structuredClone(run.config),
      frames: run.frames,
      pilotReplay: true,
    });
  };
  byId("pilotChallenges").onclick = () => {
    if (busy() || active?.mode === "screen") return;
    byId("pilotFileError").textContent = "";
    byId("pilotMode").onchange();
    pick(selected);
    show(false);
  };
  byId("pilotStart").onclick = () => {
    if (busy()) return;
    dialog.close();
    launch(selected, {
      mode: byId("pilotMode").value,
      operator: byId("pilotOperator").value,
    });
  };
  return {
    timeline,
    get remaining() {
      return this.screen ? screenLimit - active.commands.length : undefined;
    },
    get screen() {
      return active?.mode === "screen";
    },
    get closed() {
      return closed;
    },
    reset() {
      timeline.hide();
      finish("reset");
      closed = false;
    },
    get options() {
      return options;
    },
    setup(item, settings) {
      closed = false;
      selected = item;
      byId(byId("pilotConsole").hidden ? "pilotXYZ" : "pilotProgram").focus({
        preventScroll: true,
      });
      byId("pilotHelp").hidden = false;
      byId("pilotHelp").textContent = "Log help";
      byId("pilotHelp").title =
        settings?.mode === "screen"
          ? "Report outside assistance and end trial"
          : "Record one outside intervention";
      options = settings ?? { mode: "practice", operator: "Unspecified" };
      active = newPilotRun(env(), options.mode, options.operator);
      document.body.classList.toggle("screenTrial", this.screen);
      byId("pilotReport").disabled = !this.screen && !history.length;
      byId("pilotReport").textContent = this.screen
        ? "End screen trial"
        : "Report";
    },
    finish,
    begin(request) {
      if (!active) return;
      active.begin(request);
      byId("pilotReport").disabled = false;
      byId("pilotReport").textContent = this.screen
        ? "End · " + active.commands.length + "/" + screenLimit
        : "End & report";
    },
    tick(pilot) {
      if (!active) return;
      if (!pilot) {
        finish("outside control");
        return;
      }
      active.capture();
      if (env().terminated || env().truncated)
        finish(env().terminated ? "completed" : "timeout");
    },
    endCommand(reason) {
      active?.endCommand(reason);
      if (this.screen && active.commands.length >= screenLimit)
        finish("command limit");
    },
    guard() {
      if (!active) return;
      if (byId("panel-demo").hidden || byId("pilot").hidden) {
        if (this.screen) stop();
        finish("left Pilot");
      }
    },
  };
}
