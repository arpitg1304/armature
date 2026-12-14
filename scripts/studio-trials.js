import { mountExperiments } from "./studio-experiments.js";

export function trials(root, { pending, propose, notice }) {
  const { builder, authoring, evaluateProject } = window.armature;
  const fail = (error) => ({ ok: false, error });
  const current = () => (builder.mode === "presets" ? null : builder.project);
  const active = () => pending()?.project ?? current();
  const contact = () =>
    document.getElementById("contactModel")?.value || "legacy";
  const fingerprint = () => authoring.revision(current());
  function select(item) {
    if (pending()) {
      notice(
        "Review " +
          (item.entityId || item.stageId) +
          " in the proposed field changes.",
      );
      root.getElementById("count").parentElement.open = true;
      return;
    }
    if (!current() || armature.frame().tick !== 0)
      return notice("Reset the workcell before navigating to an edit.");
    document.getElementById("tab-scene").click();
    builder.setMode(item.stageId ? "task" : "scene");
    if (item.stageId) builder.selectStage(item.stageId);
    else builder.selectEntity(item.entityId);
  }
  async function request(payload, options) {
    const settings = contact();
    const result = await evaluateProject(
      { ...payload, contactModel: settings },
      options,
    );
    if (contact() !== settings)
      throw Error("Contact model changed. Check the layout again.");
    return result;
  }
  const ui = mountExperiments(root, {
    request,
    project: active,
    propose,
    select,
  });
  builder.onDraftChange(ui.refresh);
  // Explicit session limits also apply to terminal MCP clients. A comparison
  // consumes one iteration and pairs the two projects on the same hidden inputs.
  let runs = 0,
    comparisons = 0,
    previews = 0;
  async function call(args, signal) {
    const {
      action,
      revision,
      operations,
      seed,
      maxSteps,
      trials = 2,
      camera = "overhead",
    } = args;
    const base = current();
    if (!base || revision !== authoring.revision(base))
      return fail("Draft changed. Inspect the current project.");
    if (pending() && !["observe", "capture"].includes(action))
      return fail("Resolve the pending proposal first.");
    if (action === "observe")
      return {
        ok: true,
        revision,
        frame: armature.frame(),
        task: armature.info().authoredTask,
      };
    const settings = contact();
    const valid = () =>
      !signal.aborted && revision === fingerprint() && settings === contact();
    const allow = async (title, description) =>
      (await ui.approve({ title, description, signal })) && valid();
    if (action === "capture") {
      if (
        !(await allow(
          "Share one live camera image?",
          "Send the " +
            camera +
            " RGB view from the live scene to the agent. Preview objects are excluded.",
        ))
      )
        return fail("Camera access declined or expired.");
      const image = armature.cameras.captureRGB(camera);
      if (image.image.length > 1800000)
        return fail("Use a lower camera resolution and try again.");
      return { ok: true, revision, ...image };
    }
    if (action === "reset") {
      if (
        !(await allow(
          "Reset the live task?",
          "Pause and return the approved workcell to its initial state. Current progress will be lost.",
        ))
      )
        return fail("Reset declined or expired.");
      return builder.resetAuthored()
        ? { ok: true, revision, tick: armature.frame().tick }
        : fail("No active workcell.");
    }
    const candidate = operations
      ? builder.previewPatch({ revision, operations })
      : { ok: true, project: base };
    if (!candidate.ok) return candidate;
    const project = candidate.project;
    const comparison = action === "compare";
    if (action === "preview") {
      if (previews >= 24)
        return fail("Session budget of 24 agent preflights reached.");
      previews++;
    } else {
      if (comparison ? comparisons >= 2 : runs >= 6)
        return fail(
          "Session limit reached. Up to six agent runs and two paired comparisons.",
        );
      const title = comparison
        ? "Compare a repair on held-out trials?"
        : "Run an isolated experiment?";
      const cap = maxSteps ?? (comparison ? 2400 : 24000);
      const description =
        (comparison
          ? trials + " pairs with up to 5% mass variation"
          : project.name +
            " · " +
            (operations
              ? operations.length + " proposed edits"
              : "current draft")) +
        " · " +
        settings +
        " contacts · at most " +
        cap +
        " ticks per run. The live scene stays unchanged.";
      if (!(await allow(title, description)))
        return fail("Trial declined, expired or draft changed.");
      if (comparison) comparisons++;
      else runs++;
    }
    const payload = comparison
      ? { op: "compare", project: base, candidate: project, trials, maxSteps }
      : { op: action, project, seed, maxSteps };
    const report = await request(payload, { signal });
    if (!valid())
      return fail("Experiment superseded. Inspect the latest draft.");
    // Repairs from an unpublished candidate depend on its edits. Rebase them
    // onto the reviewed draft so one approval covers the full batch.
    if (operations && !comparison) {
      report.baseRevision = revision;
    }
    if (operations && report.repairs?.length) {
      report.repairs = report.repairs.map((repair) => ({
        ...repair,
        operations: [...operations, ...repair.operations],
      }));
      report.candidateRevision = report.revision;
      report.revision = revision;
    }
    ui.display(report);
    const { project: omitted, ...brief } = report;
    if (brief.result) {
      const { results, events, ...outcome } = brief.result;
      brief.result = {
        ...outcome,
        stageCount: results.length,
        passed: results.filter((item) => item.status === "passed").length,
        events: events.slice(-6),
      };
    }
    return {
      ...brief,
      budget: {
        runsLeft: 6 - runs,
        comparisonsLeft: 2 - comparisons,
        previewsLeft: 24 - previews,
      },
    };
  }
  return { call, refresh: ui.refresh };
}
