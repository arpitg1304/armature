import { LIBRARY } from "./library.js";
import { slotFrames, machineGrid } from "./machining.js";
import { libraryDefaults } from "./library-catalog.js";
import {
  createStage,
  E7 as addSkill,
  q7 as editSkill,
  validateProject,
} from "./project.js";
import { OBJECT_TYPES } from "../simulation/objects.js";

// Property order is immaterial, but stage and entity order affect simulation.
// This synchronous edit token detects stale snapshots. It is not authentication.
export const canonical = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((k) => [k, item[k]]),
        )
      : item,
  );
export function revision(project) {
  const text = canonical(
    typeof project === "string" ? JSON.parse(project) : project,
  );
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}

const settings = [
  "name",
  "seed",
  "robotId",
  "fingerPads",
  "physicsMode",
  "sceneTheme",
  "cameras",
];
const taskSettings = ["name", "protectDistractors"];
export const operationFields = {
  loadArray: ["id", "fixture", "type", "count"],
  configure: ["changes"],
  add: ["entity"],
  update: ["id", "changes"],
  clone: ["id", "newId", "changes"],
  remove: ["id"],
  configureTask: ["changes"],
  clearTask: [],
  skill: ["kind", "id", "object", "target", "destination", "depth"],
  pickPlace: ["id", "object", "target"],
  removeSkill: ["id"],
  updateSkill: ["id", "changes"],
  moveStage: ["id", "before"],
  addStage: ["stage", "before"],
  updateStage: ["id", "changes"],
  removeStage: ["id"],
};

function fields(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Provide a JSON object.");
  for (const key of Object.keys(value))
    if (!keys.includes(key)) throw Error("Unsupported field: " + key);
  return value;
}

export function entityDefaults(item) {
  item = { ...libraryDefaults(item.type), ...item };
  if (item.type === "machined")
    item = {
      role: "fixture",
      dimensions: machineGrid(item.recipe).dims,
      color: "#6594ad",
      ...item,
    };
  const role =
    item.role ??
    (item.type === "zone"
      ? "zone"
      : item.type === "socket"
        ? "fixture"
        : "part");
  const zone = role === "zone";
  const type =
    item.type ?? (zone ? "zone" : role === "fixture" ? "box" : "blocks");
  const spec = Object.hasOwn(OBJECT_TYPES, type)
    ? OBJECT_TYPES[type]
    : undefined;
  const dimensions =
    item.dimensions ??
    (zone
      ? [0.075, 0.006, 0.075]
      : (spec?.dims ??
        (spec?.radius
          ? [2 * spec.radius, spec.height, 2 * spec.radius]
          : [0.04, 0.04, 0.04])));
  return {
    name: item.id,
    role,
    type,
    dimensions: [...dimensions],
    position: [0, zone ? 0 : (dimensions[1] * (item.scale ?? 1)) / 2, 0],
    rotation: [0, 0, 0],
    mass: 0.06,
    friction: 0.8,
    scale: 1,
    color: "#db7757",
    ...item,
  };
}

// Variant swaps preserve the authored pose, scale and semantic identity.
// Adopt the new catalog geometry and material unless explicitly overridden.
function editEntity(source, changes) {
  if (!changes.type || source.type === changes.type)
    return { ...source, ...changes };
  const defaults = libraryDefaults(changes.type);
  if (!defaults) return { ...source, ...changes };
  const previous = libraryDefaults(source.type);
  const next = { ...source, ...defaults, ...changes };
  if (!changes.name && source.name !== previous?.name) next.name = source.name;
  if (
    changes.role === undefined &&
    source.role === "distractor" &&
    defaults.role === "part"
  )
    next.role = source.role;
  delete next.recipe;
  delete next.hole;
  delete next.assetId;
  delete next.collision;
  return next;
}

function index(items, id) {
  const i = items.findIndex((item) => item.id === id);
  if (i < 0) throw Error("Unknown ID: " + id);
  return i;
}

function apply(project, op, schema) {
  if (typeof op?.op !== "string" || !Object.hasOwn(operationFields, op.op))
    throw Error("Unknown operation.");
  fields(op, ["op", ...operationFields[op.op]]);
  const { entities, task } = project,
    { stages } = task;
  const entityKeys = Object.keys(schema.properties.entities.items.properties);
  const stageKeys = Object.keys(
    schema.properties.task.properties.stages.items.properties,
  );
  const edits = (keys) =>
    fields(
      op.changes,
      keys.filter((k) => k !== "id" && k !== "blockId"),
    );
  switch (op.op) {
    case "loadArray": {
      const entity = entities[index(entities, op.fixture)],
        spec =
          entity.type === "machined"
            ? machineGrid(entity.recipe)
            : LIBRARY[entity.type],
        part = LIBRARY[op.type];
      if (
        !spec?.grid?.floor ||
        spec.grid.round ||
        spec.hardware ||
        part?.role !== "part" ||
        typeof op.id !== "string" ||
        !op.id
      )
        throw Error("Choose a pocket array, library part and ID prefix.");
      const frames = slotFrames({ entity, spec }),
        count = op.count ?? frames.length;
      if (
        !Number.isInteger(count) ||
        count < 1 ||
        count > frames.length ||
        part.dims[0] + 0.001 > spec.grid.width * entity.scale ||
        part.dims[2] + 0.001 > spec.grid.depth * entity.scale
      )
        throw Error("Part or quantity exceeds pocket capacity.");
      for (const [i, position] of frames.slice(0, count).entries()) {
        position[1] += part.height / 2 + 0.0001;
        if (
          entities.some(
            (e) =>
              e.role !== "zone" &&
              e.id !== entity.id &&
              Math.abs(e.position[1] - position[1]) <
                (e.dimensions[1] * e.scale + part.height) / 2 &&
              Math.hypot(
                e.position[0] - position[0],
                e.position[2] - position[2],
              ) <
                (Math.min(spec.grid.pitchX, spec.grid.pitchZ) * entity.scale) /
                  2,
          )
        )
          throw Error("Occupied slot " + (i + 1));
        entities.push(
          entityDefaults({
            id: op.id + "-" + (i + 1),
            type: op.type,
            position,
            rotation: entity.rotation.slice(),
          }),
        );
      }
      return;
    }
    case "configure":
      return Object.assign(project, edits(settings));
    case "configureTask":
      return Object.assign(task, edits(taskSettings));
    case "add":
      return entities.push(entityDefaults(fields(op.entity, entityKeys)));
    case "update": {
      const i = index(entities, op.id);
      entities[i] = editEntity(entities[i], edits(entityKeys));
      return;
    }
    case "clone": {
      const source = entities[index(entities, op.id)];
      return entities.push({
        ...editEntity(
          source,
          op.changes === undefined ? {} : edits(entityKeys),
        ),
        id: op.newId,
      });
    }
    case "remove":
      return entities.splice(index(entities, op.id), 1);
    case "clearTask":
      task.stages = [];
      task.blocks = [];
      return;
    case "pickPlace":
    case "skill": {
      if (op.depth !== undefined && op.kind !== "insert")
        throw Error("Only insert uses depth.");
      if (op.destination !== undefined && op.kind !== "extract")
        throw Error("Only extract uses destination.");
      const start = stages.length;
      const block = addSkill(
        project,
        op.op === "pickPlace" ? op.op : op.kind,
        op.object,
        op.target,
        op,
      );
      const ids = new Map(
        stages.slice(start).map((s, i) => [s.id, op.id + "-" + i]),
      );
      for (const s of stages.slice(start))
        if (s.recovery) s.recovery = ids.get(s.recovery);
      block.id = op.id;
      // Replace Studio's random IDs so preview and commit agree.
      stages.slice(start).forEach((stage, i) => {
        stage.id = op.id + "-" + i;
        stage.blockId = op.id;
      });
      return;
    }
    case "updateSkill": {
      const blocks = task.blocks ?? [];
      const block = blocks[index(blocks, op.id)];
      const keys = ["object", "target"];
      if (block.kind === "insert") keys.push("depth");
      if (block.kind === "extract") keys.push("destination");
      const changes = edits(keys);
      const next = { ...block, ...changes };
      return editSkill(project, block.id, next.object, next.target, changes);
    }
    case "moveStage": {
      // A skill's stages always travel together. Block order follows execution order.
      const group = (stage) => stage.blockId || stage.id;
      const moved = stages.filter((stage) => group(stage) === op.id);
      if (!moved.length) throw Error("Choose a standalone stage or skill ID.");
      if (op.before === op.id) return;
      const rest = stages.filter((stage) => group(stage) !== op.id);
      const i =
        op.before === undefined
          ? rest.length
          : rest.findIndex((stage) => group(stage) === op.before);
      if (i < 0)
        throw Error(
          "Choose a standalone stage or skill as the insertion point.",
        );
      rest.splice(i, 0, ...moved);
      task.stages = rest;
      task.blocks?.sort(
        (a, b) =>
          rest.findIndex((s) => s.blockId === a.id) -
          rest.findIndex((s) => s.blockId === b.id),
      );
      return;
    }
    case "removeSkill": {
      const blocks = task.blocks ?? [];
      blocks.splice(index(blocks, op.id), 1);
      task.stages = stages.filter((s) => s.blockId !== op.id);
      return;
    }
    case "addStage": {
      const stage = fields(
        op.stage,
        stageKeys.filter((k) => k !== "blockId"),
      );
      if (!Object.hasOwn(stage, "id"))
        throw Error("Provide a stable stage ID.");
      const i =
        op.before === undefined ? stages.length : index(stages, op.before);
      return stages.splice(i, 0, { ...createStage(stage.kind), ...stage });
    }
    case "updateStage":
      return Object.assign(stages[index(stages, op.id)], edits(stageKeys));
    case "removeStage":
      return stages.splice(index(stages, op.id), 1);
  }
}

function changesBetween(base, project) {
  const changes = [];
  function compare(path, before, after) {
    if (canonical(before) !== canonical(after))
      changes.push({ path, before: before ?? null, after: after ?? null });
  }
  for (const k of settings) {
    if (k === "cameras" && base.cameras && project.cameras) {
      project.cameras.cameras.forEach((camera, index) => {
        const previous = base.cameras.cameras[index];
        for (const field of Object.keys(camera))
          compare(
            "/cameras/cameras/" + index + "/" + field,
            previous[field],
            camera[field],
          );
      });
    } else compare("/" + k, base[k], project[k]);
  }
  for (const k of taskSettings)
    compare("/task/" + k, base.task[k], project.task[k]);
  for (const [path, oldItems, newItems] of [
    ["/entities", base.entities, project.entities],
    ["/task/blocks", base.task.blocks ?? [], project.task.blocks ?? []],
    ["/task/stages", base.task.stages, project.task.stages],
  ]) {
    for (let i = 0; i < Math.max(oldItems.length, newItems.length); i++)
      compare(path + "/" + i, oldItems[i], newItems[i]);
  }
  return changes;
}

export function patch(input, request, read, schema, types) {
  const source = read(input);
  if (!source.ok) return { ...source, changes: [] };
  const base = source.project;
  const current = revision(base);
  const fail = (code, path, message, remedy) => ({
    ok: false,
    revision: current,
    changes: [],
    warnings: [],
    errors: [{ code, path, message, remedy }],
  });
  if (request?.revision !== current)
    return fail(
      "stale_revision",
      "/revision",
      "Project revision differs.",
      "Read the latest project and regenerate the patch.",
    );
  if (
    !Array.isArray(request.operations) ||
    !request.operations.length ||
    request.operations.length > 256
  )
    return fail(
      "invalid_operations",
      "/operations",
      "Invalid operation list.",
      "Send 1 to 256 operations.",
    );
  const draft = structuredClone(base);
  for (const [i, op] of request.operations.entries()) {
    try {
      apply(draft, structuredClone(op), schema);
    } catch (error) {
      return fail(
        "invalid_operation",
        "/operations/" + i,
        error.message,
        "Check operation fields, IDs and skill inputs against the catalog.",
      );
    }
  }
  const result = read(draft, { executable: draft.task.stages.length > 0 });

  if (result.errors.length)
    return {
      ok: false,
      revision: current,
      changes: [],
      errors: result.errors,
      warnings: result.warnings,
    };
  const project = validateProject(result.project, types);
  return {
    ...result,
    project,
    revision: revision(project),
    changes: changesBetween(base, project),
  };
}
