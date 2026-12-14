import { padLimits } from "../robots/finger-pads.js";
import { machineGrid } from "./machining.js";
import { tools } from "./driver.js";
import { fasteners, evaluateFastening } from "./fastening.js";
import {
  libraryEntries,
  libraryIndex,
  searchLibrary,
} from "./library-catalog.js";
import {
  predicates,
  predicatePhases,
  predicateIssues,
  predicateSchema,
} from "./predicates.js";
// Shared by the Studio API and the DOM-free Node entry.
import { revision, patch, operationFields } from "./operations.js";
import { validateProject, validateTask, Ra } from "./project.js";
import { Or } from "./skills.js";
import { OBJECT_TYPES } from "../simulation/objects.js";
import { ROBOT_MODELS } from "../robots/models.js";

const robots = Object.values(ROBOT_MODELS).map((r) => ({
  id: r.id,
  label: r.label,
  physicsModes: r.id === "panda" ? ["kinematic", "dynamic"] : ["kinematic"],
  joints: r.names.map((name, i) => {
    const { lower, upper } =
      i === r.armNames.length
        ? r.jawLimit
        : r.asset.joints.find((j) => j.name === name).limit;
    return { name, unit: r.units[i], lower, upper };
  }),
}));
const types = Object.keys(OBJECT_TYPES).filter((id) => id !== "mixed");
const units = {
  position: "m",
  dimensions: "m",
  rotation: "deg",
  angle: "deg",
  mass: "kg",
  time: "s",
  friction: "1",
  scale: "1",
};
const frame = {
  name: "world",
  up: "+Y",
  handedness: "right",
  rotationOrder: "XYZ",
};
const number = (minimum, maximum) => ({ type: "number", minimum, maximum });
const vector = (min, max) => ({
  type: "array",
  minItems: 3,
  maxItems: 3,
  items: number(min, max),
});
const text = { type: "string", pattern: "\\S", maxLength: 100 };
const ref = { type: "string" };
const record = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
});
const list = (items, maxItems) => ({ type: "array", items, maxItems });
const constants = (values) => ({
  ...record(
    Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, { const: v }]),
    ),
    [],
  ),
  additionalProperties: false,
});
const stage = record(
  {
    id: text,
    name: text,
    kind: { enum: Object.keys(Ra) },
    object: ref,
    target: ref,
    timeout: number(1, 60),
    hold: number(0, 5),
    tolerance: number(0.003, 0.1),
    height: number(0.02, 0.4),
    angle: number(1, 180),
    retries: { ...number(0, 2), type: "integer" },
    recovery: ref,
    preconditions: predicateSchema,
    success: predicateSchema,
    failure: predicateSchema,
    blockId: ref,
    destination: ref,
    depth: number(0.005, 0.4),
  },
  [
    "id",
    "name",
    "kind",
    "timeout",
    "hold",
    "tolerance",
    "height",
    "angle",
    "retries",
  ],
);
const block = record(
  {
    id: text,
    name: text,
    kind: { enum: Object.keys(Or) },
    object: ref,
    target: ref,
    destination: ref,
    depth: number(0.005, 0.4),
  },
  ["id", "name", "kind", "object", "target"],
);
const entity = record(
  {
    id: text,
    name: text,
    role: { enum: ["part", "fixture", "zone", "distractor"] },
    type: {
      enum: [
        ...types,
        ...libraryEntries.map((e) => e.type),
        "box",
        "zone",
        "glb",
        "socket",
        "machined",
      ],
    },
    position: vector(-1.3, 1.3),
    rotation: vector(-360, 360),
    dimensions: vector(0.005, 1),
    mass: number(0.005, 5),
    scale: number(0.1, 4),
    friction: number(0, 2),
    color: { type: "string", pattern: "^#[a-fA-F0-9]{6}$" },
    assetId: text,
    hole: number(0.008, 0.992),
    recipe: record(
      {
        columns: { type: "integer", minimum: 1, maximum: 6 },
        rows: { type: "integer", minimum: 1, maximum: 6 },
        pitchX: number(0.012, 0.7),
        pitchZ: number(0.012, 0.7),
        width: number(0.004, 0.7),
        depth: number(0.004, 0.7),
        height: number(0.005, 0.12),
        floor: number(0, 0.12),
        radius: number(0, 0.35),
        chamfer: number(0, 0.0015),
        round: { type: "boolean" },
      },
      [
        "columns",
        "rows",
        "pitchX",
        "pitchZ",
        "width",
        "depth",
        "height",
        "floor",
      ],
    ),
    collision: record(
      {
        kind: { enum: ["box", "mesh-boxes"] },
        parts: list(
          record({ size: vector(0.0001, 1), offset: vector(-1, 1) }),
          64,
        ),
      },
      ["kind"],
    ),
  },
  [
    "id",
    "name",
    "role",
    "type",
    "position",
    "rotation",
    "dimensions",
    "mass",
    "scale",
    "friction",
    "color",
  ],
);
const asset = record(
  {
    id: text,
    data: {
      type: "string",
      minLength: 1,
      maxLength: 12 * 1024 ** 2,
      pattern: "^[A-Za-z0-9+/]*={0,2}$",
    },
    format: { enum: ["glb", "obj", "stl"] },
    importOptions: record(
      { unit: { enum: ["m", "cm", "mm", "in"] }, up: { enum: ["y", "z"] } },
      ["unit", "up"],
    ),
  },
  ["id", "data"],
);
const camera = {
  ...record({
    id: { enum: ["overhead", "wrist", "custom"] },
    enabled: { type: "boolean" },
    mount: { enum: ["world", "hand"] },
    position: vector(-5, 5),
    rotation: vector(-180, 180),
    width: { enum: [160, 320, 640] },
    height: { enum: [120, 240, 480] },
    near: number(0.001, 1),
    far: number(0.001, 30),
    fov: number(20, 110),
    exposureEV: number(-2, 2),
  }),
  additionalProperties: false,
};
const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "urn:armature:project:1",
  title: "Armature project v1",
  ...record(
    {
      format: { const: "armature-project" },
      version: { const: 1 },
      name: text,
      fingerPads: record(
        Object.fromEntries(
          Object.entries(padLimits).map(([key, bounds]) => [
            key,
            number(...bounds),
          ]),
        ),
      ),
      robotId: { enum: robots.map((r) => r.id) },
      physicsMode: { enum: ["kinematic", "dynamic"] },
      seed: { type: "integer" },
      sceneTheme: {
        enum: ["kitting", "industrial", "lab", "factory", "kitchen", "mars"],
      },
      backend: { const: "cannon" },
      units: constants(units),
      frame: constants(frame),
      cameras: {
        ...record({
          version: { const: "armature-cameras-v1" },
          cameras: { ...list(camera, 3), minItems: 3 },
        }),
        additionalProperties: false,
      },
      entities: list(entity, 32),
      assets: { type: "object", maxProperties: 8, additionalProperties: asset },
      task: record(
        {
          name: text,
          protectDistractors: { type: "boolean" },
          stages: list(stage, 80),
          blocks: { type: "array", items: block },
        },
        ["name", "stages"],
      ),
    },
    ["format", "version", "name", "robotId", "physicsMode", "entities", "task"],
  ),
};
const catalog = {
  version: 1,
  project: schema.$id,
  operations: operationFields,
  units,
  frame,
  robots,
  sceneThemes: schema.properties.sceneTheme.enum,
  backends: {
    cannon: {
      projects: true,
      defaultMode: "kinematic",
      dynamicRobots: ["panda"],
    },
    mujoco: {
      projects: false,
      benchRobots: ["panda", "so101"],
      tasks: ["transfer", "stack"],
      objects: ["blocks"],
    },
  },
  entities: {
    roles: entity.properties.role.enum,
    types: entity.properties.type.enum,
    limits: entity.properties,
  },
  assets: {
    fasteners,
    tools,
    fingerPads: schema.properties.fingerPads,
    library: { ...libraryIndex, items: libraryEntries },
    builtins: Object.fromEntries(types.map((id) => [id, OBJECT_TYPES[id]])),
    importFormats: asset.properties.format.enum,
    sourceUnits: asset.properties.importOptions.properties.unit.enum,
    maxBytesPerFile: 8 * 1024 ** 2,
    maxAssets: 8,
    colliders: ["box", "mesh-boxes"],
  },
  materials: {
    mass: entity.properties.mass,
    friction: entity.properties.friction,
    color: entity.properties.color,
  },
  cameras: {
    configuration: "armature-cameras-v1",
    storage: "project.cameras (optional)",
    operation: "configure.changes.cameras",
    ids: ["overhead", "wrist", "custom"],
    mounts: ["world", "hand"],
    resolutions: [
      [160, 120],
      [320, 240],
      [640, 480],
    ],
    positionM: [-5, 5],
    rotationDeg: [-180, 180],
    nearM: [0.001, 1],
    farMaxM: 30,
    fovDeg: [20, 110],
    exposureEV: [-2, 2],
  },
  skills: Or,
  taskEditing: {
    fasten: {
      object: "lib_driver_bolt or lib_driver_screw dock entity ID",
      target: "lib_plate_bolt or lib_plate_screw entity ID of matching type",
      mode: "kinematic Panda, upright, scale 1, ideal spindle and latch, no torque",
    },
    machined:
      "Add type machined with recipe in metres. Max 24 cells. Set floor to 0 for through cuts, round to true for circular holes of equal width and depth. Leave 8 mm between openings and set radius <= half this spacing.",
    loadArray:
      "Use fixture ID of lib_tray_array, lib_nest_array, lib_pallet_array or lib_feeder_array, id prefix, part type and count. Adds parts in row order.",
    skill: "Assign a unique id. The expanded stages use id-0, id-1 and so on.",
    updateSkill:
      "Edit shared object and target IDs on the block. Predicate IDs remain explicit.",
    moveStage:
      "Move a standalone stage or whole skill by ID before another such ID. Omit before to append.",
    insert: { depth: block.properties.depth, unit: "m" },
    extract: { destination: "Zone ID" },
    press: { object: "table-work-light-switch", target: ["on", "off"] },
    recovery:
      "Retry the current or an earlier stage by ID. Each stage consumes up to two retries across the entire run.",
  },
  stages: Ra,
  predicates: {
    phases: predicatePhases,
    kinds: predicates,
    maxPerPhase: predicateSchema.maxItems,
    object: "Movable entity ID",
    not: "Optional boolean to negate a predicate",
    scope: "Scripted stages only",
  },
  conditions: {
    placement: ["release", "check"],
    seated: ["releasePeg"],
    stableSlide: ["settlePush"],
    switchState: ["pressButton"],
    protectDistractors: "task.protectDistractors",
  },
  limits: { entities: 32, stages: 80, stage: stage.properties },
};
const copy = (value) => JSON.parse(JSON.stringify(value));
const pointer = (k) => String(k).replaceAll("~", "~0").replaceAll("/", "~1");
const issue = (code, path, message, remedy) => ({
  code,
  path,
  message,
  remedy,
});
// Check the small structural vocabulary used above. Composer-specific constraints
// (shared skill inputs, bounds on mesh boxes, task references) use Studio validators.
function check(rule, value, path, errors) {
  if (errors.length >= 64) return;
  const add = (code, message, remedy) =>
    errors.push(issue(code, path, message, remedy));
  if (rule.type) {
    const valid =
      rule.type === "array"
        ? Array.isArray(value)
        : rule.type === "object"
          ? value !== null && typeof value === "object" && !Array.isArray(value)
          : rule.type === "integer"
            ? Number.isInteger(value)
            : rule.type === "number"
              ? Number.isFinite(value)
              : typeof value === rule.type;
    if (!valid)
      return add(
        "invalid_type",
        "Unexpected value type.",
        "Supply a " + rule.type + ".",
      );
  }
  if ("const" in rule && value !== rule.const) {
    const code =
      path === "/version"
        ? "unsupported_version"
        : path.startsWith("/units/")
          ? "invalid_unit"
          : path === "/backend"
            ? "unsupported_backend"
            : "invalid_constant";
    add(
      code,
      "Unexpected contract value.",
      "Use " + JSON.stringify(rule.const) + ".",
    );
  }
  if (rule.enum && !rule.enum.includes(value))
    add(
      path.endsWith("/unit") ? "invalid_unit" : "unsupported_value",
      "Unsupported value.",
      "Choose one of " + rule.enum.join(", ") + ".",
    );
  if (
    typeof value === "number" &&
    (value < rule.minimum || value > rule.maximum)
  )
    add(
      "out_of_range",
      "Outside supported range.",
      "Use a value from " + rule.minimum + " through " + rule.maximum + ".",
    );
  if (
    rule.type === "string" &&
    (value.length < rule.minLength ||
      value.length > rule.maxLength ||
      (rule.pattern && !new RegExp(rule.pattern).test(value)))
  )
    add(
      "invalid_string",
      "Invalid text or encoding.",
      "Check length and pattern against the schema.",
    );
  if (rule.type === "array") {
    if (value.length < rule.minItems || value.length > rule.maxItems)
      return add(
        "invalid_count",
        "Invalid item count.",
        "Use " + (rule.minItems ?? 0) + " to " + rule.maxItems + " items.",
      );
    value.forEach((v, i) => check(rule.items, v, path + "/" + i, errors));
  }
  if (rule.type === "object") {
    if (Object.keys(value).length > rule.maxProperties)
      return add(
        "invalid_count",
        "Too many entries.",
        "Use at most " + rule.maxProperties + ".",
      );
    for (const name of rule.required || [])
      if (!Object.hasOwn(value, name))
        errors.push(
          issue(
            "required",
            path + "/" + name,
            "Missing field.",
            "Supply " + name + ".",
          ),
        );
    for (const [k, v] of Object.entries(value)) {
      const sub = Object.hasOwn(rule.properties ?? {}, k)
        ? rule.properties[k]
        : rule.additionalProperties;
      const key = path + "/" + pointer(k);
      if (sub === false)
        errors.push(
          issue(
            "unknown_field",
            key,
            "Unknown convention.",
            "Remove the field or use a catalog key.",
          ),
        );
      else if (sub) check(sub, v, key, errors);
    }
  }
}
function read(input, { backend, executable = false } = {}) {
  const errors = [],
    warnings = [];
  const result = () => {
    for (const entry of [...errors, ...warnings]) {
      const index = entry.path.match(/^\/task\/stages\/(\d+)/)?.[1];
      const id = project?.task?.stages?.[index]?.id;
      if (index !== undefined && typeof id === "string") entry.stageId = id;
    }
    return { ok: !errors.length, errors, warnings };
  };
  let project;
  try {
    project = typeof input === "string" ? JSON.parse(input) : copy(input);
  } catch {
    return {
      ...result(),
      ok: false,
      errors: [
        issue(
          "invalid_json",
          "",
          "Expected JSON.",
          "Pass a JSON project or its serialized text.",
        ),
      ],
    };
  }
  check(schema, project, "", errors);
  if (backend !== undefined && backend !== "cannon")
    errors.push(
      issue(
        "unsupported_backend",
        "/backend",
        "Authored projects require Cannon.",
        "Use cannon or a dedicated MuJoCo bench scene.",
      ),
    );
  if (errors.length) return result();
  if (project.physicsMode === "dynamic" && project.robotId !== "panda")
    errors.push(
      issue(
        "unsupported_mode",
        "/physicsMode",
        "Dynamic mode requires Panda.",
        "Choose kinematic or switch to panda.",
      ),
    );
  const stages = new Set();
  for (const [path, items, ids] of [
    ["/entities", project.entities, new Set()],
    ["/task/stages", project.task.stages, stages],
    ["/task/blocks", project.task.blocks || [], stages],
  ]) {
    items.forEach((item, i) => {
      if (ids.has(item.id))
        errors.push(
          issue(
            "duplicate_id",
            path + "/" + i + "/id",
            "ID already used.",
            "Assign a unique ID and update references.",
          ),
        );
      ids.add(item.id);
      if (
        item.type === "glb" &&
        !Object.hasOwn(project.assets ?? {}, item.assetId)
      )
        errors.push(
          issue(
            "missing_asset",
            path + "/" + i + "/assetId",
            "Missing asset.",
            "Reference an embedded mesh ID.",
          ),
        );
    });
  }
  if (errors.length) return result();
  for (const [id, asset] of Object.entries(project.assets ?? {})) {
    const path = "/assets/" + pointer(id);
    if (asset.id !== id)
      errors.push(
        issue(
          "asset_id_mismatch",
          path + "/id",
          "Embedded asset key and ID differ.",
          "Use " + id + " as the asset ID.",
        ),
      );
    if (
      asset.data.length % 4 !== 0 ||
      (asset.data.length / 4) * 3 -
        (asset.data.endsWith("==") ? 2 : asset.data.endsWith("=") ? 1 : 0) >
        catalog.assets.maxBytesPerFile
    )
      errors.push(
        issue(
          "invalid_asset_data",
          path + "/data",
          "Invalid length for an embedded file.",
          "Provide padded base64 for a mesh no larger than 8 MiB.",
        ),
      );
  }
  const seen = new Set();
  const blocks = new Map((project.task.blocks ?? []).map((b) => [b.id, b]));
  const visited = new Set();
  project.task.stages.forEach((stage, i) => {
    seen.add(stage.id);
    errors.push(...predicateIssues(stage, i));
    const path = "/task/stages/" + i;
    if (stage.recovery && !seen.has(stage.recovery))
      errors.push(
        issue(
          "invalid_recovery",
          path + "/recovery",
          "Recovery cannot jump forward.",
          "Choose this stage or an earlier stage ID.",
        ),
      );
    if (stage.blockId && !blocks.has(stage.blockId))
      errors.push(
        issue(
          "missing_block",
          path + "/blockId",
          "Unknown skill block.",
          "Reference an existing block or remove blockId.",
        ),
      );
    const block = blocks.get(stage.blockId);
    if (!block) return;
    if (
      visited.has(block.id) &&
      project.task.stages[i - 1]?.blockId !== block.id
    )
      errors.push(
        issue(
          "invalid_skill_order",
          path + "/blockId",
          "A skill has been split across the sequence.",
          "Keep all stages of a skill together.",
        ),
      );
    visited.add(block.id);
    for (const key of ["object", "target", "depth", "destination"]) {
      if (stage[key] !== block[key])
        errors.push(
          issue(
            "shared_skill_input",
            path + "/" + key,
            "Stage input differs from its skill.",
            "Use updateSkill to change the shared input.",
          ),
        );
    }
  });
  if (errors.length) return result();
  try {
    const normalized = validateProject(project, types);
    const diagnostics = validateTask(normalized);
    (executable ? errors : warnings).push(...diagnostics.issues);
    for (const message of diagnostics.errors) {
      if (diagnostics.issues.some((issue) => issue.message === message))
        continue;
      const match = message.match(/^Stage (\d+):/);
      (executable ? errors : warnings).push(
        issue(
          "task_incomplete",
          match ? "/task/stages/" + (Number(match[1]) - 1) : "/task",
          message,
          "Resolve the task requirements before execution.",
        ),
      );
    }
    for (const message of diagnostics.warnings)
      warnings.push(
        issue(
          "task_warning",
          "/task",
          message,
          "Review the scene before execution.",
        ),
      );
  } catch (e) {
    errors.push(
      issue("invalid_project", "", "Composer rejected the project.", e.message),
    );
  }
  return errors.length ? result() : { ...result(), project };
}
export const authoring = Object.freeze({
  revision,
  patch(input, request) {
    return patch(input, request, read, schema, types);
  },
  schema: () => copy(schema),
  discover: ({ compact = false } = {}) =>
    compact
      ? copy({
          ...catalog,
          assets: { ...catalog.assets, library: libraryIndex },
        })
      : copy(catalog),
  searchLibrary,
  evaluateFastening,
  machineGrid,
  read,
  validate(input, options) {
    const { ok, errors, warnings } = read(input, options);
    return { ok, errors, warnings };
  },
});
