// Scripted stage guards are additive. They cannot replace the physical skill
// checks or change the external policy evaluator's independent objective.
export const predicatePhases = {
  preconditions: "All must hold on entry, before motion.",
  success: "All must hold alongside the built-in checks for the hold duration.",
  failure: "Any match after a tick interrupts the attempt before success.",
};
export const predicates = {
  holding: { description: "Both fingers contact the object." },
  released: { description: "Gripper open and both fingers clear." },
  settled: {
    description:
      "Linear speed below 35 mm/s and angular speed below 0.3 rad/s.",
  },
  atTarget: {
    description: "Within stage tolerance, orientation and footprint of a zone.",
    target: "zone",
  },
  contact: {
    description: "Contact with a different physical entity.",
    target: "physical",
  },
  minHeight: {
    description: "Object centre at or above this world Y coordinate.",
    maxMetres: 1.3,
  },
  maxDisplacement: {
    description:
      "Object centre within this 3D distance from its initial position.",
    maxMetres: 3,
  },
};
const id = { type: "string", pattern: "\\S", maxLength: 100 };
export const predicateSchema = {
  type: "array",
  maxItems: 8,
  items: {
    oneOf: Object.entries(predicates).map(([kind, spec]) => {
      const properties = { kind: { const: kind }, object: id };
      if (spec.target) properties.target = id;
      if (spec.maxMetres)
        properties.metres = {
          type: "number",
          minimum: 0,
          maximum: spec.maxMetres,
        };
      return {
        type: "object",
        properties: { ...properties, not: { type: "boolean" } },
        required: Object.keys(properties),
        additionalProperties: false,
      };
    }),
  },
};

// Shared by Studio imports (including files that bypass the agent API) and
// contract diagnostics. Missing scene references remain editable in drafts.
export function predicateIssues(stage, index, entities) {
  const issues = [];
  for (const phase of Object.keys(predicatePhases)) {
    const list = stage[phase];
    if (list === undefined) continue;
    const path = "/task/stages/" + index + "/" + phase;
    const issue = (
      suffix,
      message,
      remedy = "Use a predicate from the catalog.",
    ) =>
      issues.push({
        code: entities ? "missing_predicate_entity" : "invalid_predicate",
        path: path + suffix,
        stageId: stage.id,
        message,
        remedy,
      });
    if (!Array.isArray(list) || list.length > predicateSchema.maxItems) {
      issue(
        "",
        "Expected up to eight predicates.",
        "Use an array or [] to clear the conditions.",
      );
      continue;
    }
    for (const [i, p] of list.entries()) {
      const key = "/" + i;
      if (
        !p ||
        typeof p.kind !== "string" ||
        !Object.hasOwn(predicates, p.kind)
      ) {
        issue(key + "/kind", "Unknown predicate.");
        continue;
      }
      const spec = predicates[p.kind];
      if (!entities) {
        const rule = predicateSchema.items.oneOf.find(
          (r) => r.properties.kind.const === p.kind,
        );
        if (Object.keys(p).some((k) => !Object.hasOwn(rule.properties, k)))
          issue(key, "Unexpected predicate field.");
        for (const prop of spec.target ? ["object", "target"] : ["object"])
          if (
            typeof p[prop] !== "string" ||
            !p[prop].trim() ||
            p[prop].length > 100
          )
            issue(key + "/" + prop, "Expected a valid entity ID.");
        if (p.not !== undefined && typeof p.not !== "boolean")
          issue(key + "/not", "Expected a boolean.");
        if (
          spec.maxMetres &&
          (!Number.isFinite(p.metres) ||
            p.metres < 0 ||
            p.metres > spec.maxMetres)
        )
          issue(
            key + "/metres",
            "Expected a distance in metres from 0 to " + spec.maxMetres + ".",
          );
        continue;
      }
      if (!["part", "distractor"].includes(entities.get(p.object)?.role))
        issue(
          key + "/object",
          "Predicate needs a movable object.",
          "Choose a part or distractor ID.",
        );
      if (spec.target) {
        const target = entities.get(p.target);
        if (
          !target ||
          p.object === p.target ||
          (spec.target === "zone") !== (target.role === "zone")
        )
          issue(
            key + "/target",
            "Invalid predicate target.",
            spec.target === "zone"
              ? "Choose a target zone ID."
              : "Choose another part, distractor or fixture ID.",
          );
      }
    }
  }
  return issues;
}
