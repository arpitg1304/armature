import example from "../../examples/missed-grasp.json";
import { authoring } from "../authoring/contract.js";

export function installGraspChallenge(builder) {
  const card = document.createElement("section");
  card.id = "graspChallenge";
  card.innerHTML = `
    <header>Guided challenge <button>Exit practice</button></header>
    <div role="status"><h3></h3><p></p></div>
    <div class="practiceActions"><button class="primary"></button><button hidden>Undo</button></div>
    <details><summary>Try with a coding agent</summary>
      <p>From your Armature checkout, run <code>npm run studio -- codex</code> or replace codex with claude. Open the private link locally and keep it secret.</p>
      <p>In Composer, open <code>examples/missed-grasp.json</code>. In Agent, ask</p>
      <blockquote>Run a copy. Find the first failed check and tick. Change one parameter, preserve the layout and checks, then compare both runs before applying.</blockquote>
    </details>`;
  document.getElementById("builderPanel").before(card);
  const [exit, action, undo] = card.querySelectorAll("button");
  exit.onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete("example");
    location.assign(url);
  };
  const title = card.querySelector("h3");
  const message = card.querySelector("p");
  undo.onclick = () => builder.undo();
  const run = () => document.getElementById("run").click();
  function show(heading, body, label, handler = run, canUndo = false) {
    title.textContent = heading;
    message.textContent = body;
    action.hidden = !label;
    action.textContent = label || "";
    action.onclick = handler;
    undo.hidden = !canUndo;
  }
  let request, repaired, previousRunner, revision, last;
  show("The missed grasp", "Opening a temporary copy…");
  builder
    .loadProject(example)
    .then(() => {
      builder.setMode("task");
      request = {
        revision: authoring.revision(builder.project),
        operations: [
          { op: "updateStage", id: "stage-0", changes: { timeout: 10 } },
        ],
      };
      repaired = builder.previewPatch(request).revision;
    })
    .catch((error) => show("Could not open practice", error.message));

  function repair() {
    const result = builder.applyPatch(request);
    if (!result.ok)
      show("Edit unavailable", result.errors[0].message, "Retry edit", repair);
  }
  return {
    update(env, running) {
      if (!request) return;
      const runner = env.taskRunner;
      if (runner !== previousRunner) {
        previousRunner = runner;
        revision = runner && authoring.revision(builder.project);
        last = null;
      }
      const state = [
        builder.mode,
        running,
        runner?.status,
        runner?.index,
        runner?.reason,
      ].join("|");
      if (last === state) return;
      last = state;
      if (
        !runner ||
        builder.mode !== "task" ||
        (revision !== request.revision && revision !== repaired)
      )
        return show(
          "Free practice",
          "Autosave is off. Export your project before leaving.",
        );
      const fixed = revision === repaired;
      if (runner.status === "succeeded")
        return show(
          `All six stages passed · tick ${env.steps}`,
          "The cube reached its goal. Export the project to keep your changes.",
          "Run again",
          run,
          fixed,
        );
      if (runner.status === "failed") {
        const heading = `${runner.current?.name ?? "Verification"} failed · tick ${env.steps}`;
        if (!fixed && runner.index === 0)
          return show(
            heading,
            `Time ran out before both fingers touched the cube. Give the gripper more time and keep the same check.`,
            "Change timeout from 1 to 10 s",
            repair,
          );
        return show(heading, runner.reason, "Run again", run, fixed);
      }
      if (running || env.steps)
        return show(
          `${runner.current ? `Stage ${runner.index + 1} · ${runner.current.name}` : "Final verification"}`,
          runner.reason,
          running ? "Pause" : "Resume",
        );
      if (fixed)
        return show(
          "Test the longer grasp",
          "Only the timeout changed. Can Panda now complete all six stages?",
          "Run again",
          run,
          true,
        );
      show(
        "The missed grasp",
        "Can Panda touch the cube with both fingers before time runs out?",
        "Run challenge",
      );
    },
  };
}
