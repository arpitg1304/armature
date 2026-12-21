import { evaluateProject } from "../authoring/evaluator.js";

export function installLiftPanel(lab, save) {
  const open = document.createElement("button");
  open.textContent = "Branch from checkpoint";
  open.id = "liftOpen";
  lab.querySelector(".stressControls h2").before(open);
  const panel = document.createElement("dialog");
  panel.id = "liftPanel";
  panel.setAttribute("aria-labelledby", "liftTitle");
  panel.innerHTML = `
    <div class="liftBar"><span class="stressEyebrow">DEVELOPMENT / DYNAMIC PANDA</span>
    <button data-close>Close</button></div>
    <h2 id="liftTitle">Branch before lift</h2>
    <p>Start a separate block transfer on seed 42. Verify the grasp by replaying the same run, then compare 27 ways to finish it.</p>
    <div class="liftBar"><button class="primary" data-run>Verify checkpoint</button>
    <button data-export disabled>Export JSON</button></div>
    <p role="status">Cannon · 240 Hz physics · 30 Hz control</p>
    <section data-summary></section>
    <section data-results></section>`;
  lab.append(panel);
  const get = (selector) => panel.querySelector(selector);
  const run = get("[data-run]"),
    download = get("[data-export]"),
    status = get('[role="status"]');
  let saved, report, active;
  open.onclick = () => panel.showModal();
  get("[data-close]").onclick = () => panel.close();
  panel.onclose = () => active?.abort();
  download.onclick = () =>
    save(
      JSON.stringify({ ...saved, report }, null, 2),
      "panda-checkpoint.json",
      "application/json",
    );
  function showResults() {
    const { outcomes, validation, selected } = report;
    const count = (rows) =>
      rows.filter((row) => row.success).length + " / " + rows.length;
    const rows = (items) =>
      items
        .map(
          ({ seed, policy, success, errorMm, ticks }) =>
            `<tr><td>${seed}</td><td>${policy.liftSeconds} s</td><td>${policy.fingerForceN} N</td><td>+${policy.offsetMm} mm</td><td>${ticks}</td><td>${errorMm.toFixed(2)} mm</td><td class="${success ? "pass" : "fail"}">${success ? "Pass" : "Fail"}</td></tr>`,
        )
        .join("");
    const table = (items) =>
      `<div class="liftTable"><table><thead><tr><th>Seed</th><th>Lift</th><th>Finger limit</th><th>X offset</th><th>Ticks</th><th>Goal error</th><th>Result</th></tr></thead><tbody>${rows(items)}</tbody></table></div>`;
    status.textContent = `${count(outcomes)} branches passed · ${count(validation)} fresh seeds passed`;
    get("[data-results]").innerHTML = `
      <h3>Selected policy · ${selected.liftSeconds} s lift · ${selected.fingerForceN} N per finger · +${selected.offsetMm} mm X</h3>
      <p>Ranked by success, then final distance and ticks. Fresh seeds vary block mass and starting position.</p>
      ${table(validation)}
      <details><summary>All 27 branches</summary>${table(outcomes)}</details>`;
  }
  function ready() {
    run.textContent = active
      ? "Cancel"
      : saved
        ? "Run 27 branches"
        : "Verify checkpoint";
    download.disabled = !saved || !!active;
  }
  run.onclick = async () => {
    if (active) return active.abort();
    active = new AbortController();
    ready();
    report = undefined;
    get("[data-results]").replaceChildren();
    status.textContent = saved
      ? "Checking replay before branching…"
      : "Comparing replay with uninterrupted run…";
    try {
      const request = saved
        ? { op: "branch", checkpoint: saved.checkpoint }
        : { op: "checkpoint", seed: 42 };
      const result = await evaluateProject(
        { ...request, mode: "development" },
        {
          signal: active.signal,
          onProgress: ({ phase, completed, total }) => {
            status.textContent =
              (phase === "branch"
                ? "Comparing branches"
                : "Checking fresh seeds") +
              " · " +
              completed +
              " / " +
              total;
          },
        },
      );
      if (!result.ok) throw Error(result.errors[0].message);
      if (saved) {
        report = result;
        showResults();
      } else {
        saved = result;
        const { checkpoint, baseline } = saved;
        status.textContent = `Replay verified · ${checkpoint.continuationTicks} continuation ticks matched`;
        get("[data-summary]").textContent =
          `Tick ${checkpoint.tick} · Both fingers in contact · Baseline ${baseline.success ? "passed" : "failed"} · ${baseline.errorMm.toFixed(2)} mm from goal`;
      }
    } catch (error) {
      status.textContent = active.signal.aborted
        ? "Run cancelled."
        : error.message;
    } finally {
      active = null;
      ready();
    }
  };
}
