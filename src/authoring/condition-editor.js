import {
  predicatePhases,
  predicates,
  predicateSchema,
  predicateIssues,
} from "./predicates.js";

const phases = {
  preconditions: "Before motion",
  success: "Also require",
  failure: "Fail immediately",
};
const names = {
  holding: "Held by gripper",
  released: "Released",
  settled: "Settled",
  atTarget: "At target",
  contact: "Touching",
  minHeight: "Above height",
  maxDisplacement: "Within start radius",
};

function field(label, items, value) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  if (!items.length || (value && !items.some(([id]) => id === value)))
    select.add(
      new Option(value ? "Missing · " + value : "No compatible objects", ""),
    );
  for (const [id, name] of items) select.add(new Option(name, id));
  if (value) select.value = value;
  return select;
}

// Local form edits are committed together with the stage, preserving one undo.
export function editConditions(host, project, stage) {
  const details = document.createElement("details");
  details.className = "buildDetails";
  details.id = "stageConditions";
  const summary = document.createElement("summary");
  const rows = [];
  const update = () => {
    summary.textContent =
      "Stage conditions" + (rows.length ? " · " + rows.length : "");
    for (const button of details.querySelectorAll("[data-add-condition]"))
      button.disabled =
        !parts.length ||
        rows.filter((row) => row.phase === button.dataset.addCondition)
          .length >= predicateSchema.maxItems;
  };
  details.append(summary);
  const parts = project.entities.filter((e) =>
    ["part", "distractor"].includes(e.role),
  );
  const options = (entities) => entities.map((e) => [e.id, e.name]);
  for (const [phase, title] of Object.entries(phases)) {
    const section = document.createElement("div");
    section.className = "stagePhase";
    section.innerHTML =
      '<div><b></b><button type="button">+ Add</button></div><p class="buildMeta"></p>';
    section.querySelector("b").textContent = title;
    section.querySelector("p").textContent = predicatePhases[phase];
    const add = section.querySelector("button");
    add.dataset.addCondition = phase;
    add.setAttribute("aria-label", "Add condition · " + title);
    add.disabled = !parts.length;
    function append(initial) {
      const row = document.createElement("div");
      row.className = "stageRule";
      const object = field("Object", options(parts), initial.object);
      const kind = field(
        "Condition",
        Object.keys(predicates).map((id) => [id, names[id]]),
        initial.kind,
      );
      const negate = field(
        "Match",
        [
          ["yes", "Is"],
          ["no", "Is not"],
        ],
        initial.not ? "no" : "yes",
      );
      const parameter = document.createElement("div");
      const hint = document.createElement("p");
      hint.className = "buildMeta";
      function refresh(value) {
        const spec = predicates[kind.value];
        hint.textContent = spec.description;
        parameter.replaceChildren();
        if (spec.target) {
          const targets = project.entities.filter(
            (e) =>
              e.id !== object.value &&
              (spec.target === "zone" ? e.role === "zone" : e.role !== "zone"),
          );
          parameter.append(field("Target", options(targets), value?.target));
        } else if (spec.maxMetres) {
          const label = document.createElement("label");
          label.textContent =
            kind.value === "minHeight"
              ? "Centre height · mm"
              : "Distance from start · mm";
          const input = document.createElement("input");
          input.type = "number";
          input.min = 0;
          input.max = spec.maxMetres * 1000;
          input.step = "any";
          input.value =
            (value?.metres ?? (kind.value === "minHeight" ? 0.05 : 0.015)) *
            1000;
          label.append(input);
          parameter.append(label);
        }
      }
      refresh(initial);
      kind.onchange = () => refresh();
      object.onchange = () => {
        if (predicates[kind.value].target === "physical") refresh();
      };
      const record = {
        phase,
        read() {
          const result = { object: object.value, kind: kind.value };
          if (negate.value === "no") result.not = true;
          if (predicates[kind.value].target)
            result.target = parameter.querySelector("select").value;
          if (predicates[kind.value].maxMetres)
            result.metres =
              parameter.querySelector("input").valueAsNumber / 1000;
          return result;
        },
      };
      rows.push(record);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove condition");
      remove.onclick = () => {
        rows.splice(rows.indexOf(record), 1);
        row.remove();
        update();
        add.focus();
      };
      row.append(object, remove, negate, kind, parameter, hint);
      section.append(row);
      update();
      return object;
    }
    if (parts.length)
      add.onclick = () =>
        append({
          object: parts.find((e) => e.id === stage.object)?.id ?? parts[0].id,
          kind: "settled",
        }).focus();
    for (const condition of stage[phase] ?? []) append(condition);
    details.append(section);
  }
  update();
  if (!parts.length) {
    const hint = document.createElement("p");
    hint.textContent = "Add a movable object in Composer first.";
    details.prepend(summary, hint);
  }
  host.before(details);
  return (edited) => {
    for (const phase of Object.keys(phases)) {
      const list = rows
        .filter((row) => row.phase === phase)
        .map((row) => row.read());
      if (list.length) edited[phase] = list;
      else delete edited[phase];
    }
    const issue = predicateIssues(
      edited,
      project.task.stages.indexOf(stage),
      new Map(project.entities.map((e) => [e.id, e])),
    )[0];
    if (issue) throw Error(issue.message + " " + issue.remedy);
  };
}
