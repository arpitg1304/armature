import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const tasks = ["mixed-width-v1", "shifted-blocks-v1"];
const engine = fileURLToPath(
  new URL("../dist/armature-experiment.mjs", import.meta.url),
);
const colors = ["#fc866d", "#67b9ff", "#f4c442", "#7acc9c", "#ae84ee"];

function request(input) {
  if (!existsSync(engine))
    throw Error("Build Armature with npm run build before generating tasks.");
  const result = spawnSync(process.execPath, [engine], {
    input: JSON.stringify(input),
    encoding: "utf8",
    timeout: 15000,
  });
  if (result.error) throw result.error;
  if (!result.stdout) throw Error("Armature runner exited without a response.");
  const report = JSON.parse(result.stdout);
  if (result.status !== 0 || !report.ok || report.diagnostics?.length)
    throw Error(
      "Rejected by Armature preflight: " +
        JSON.stringify(report.diagnostics ?? report.errors),
    );
  return report;
}

function generate(spec, seed, count) {
  const shifted = spec.id === "shifted-blocks-v1";
  const privateLayout = shifted && !spec.publicSeeds.includes(seed);
  const g = spec.generator;
  // Named integer samples keep layouts stable if unrelated fields are added.
  const sample = (key, [low, high]) => {
    const n = createHash("sha256")
      .update([spec.id, seed, key].join(":"))
      .digest()
      .readUInt32BE();
    return low + Math.floor((n * (high - low + 1)) / 2 ** 32);
  };
  const rows = Array.from({ length: count }, (_, i) => i);
  const shuffle = (values, key) => {
    const a = [...values];
    for (let i = a.length - 1; i > 0; i--) {
      const j = sample(key + i, [0, i]);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const destinations = shifted ? rows : shuffle(rows, "goal");
  const z = (i, key) =>
    ((i - (count - 1) / 2) * g.rowPitchMm +
      sample(key, [-g.rowJitterMm, g.rowJitterMm])) /
    1000;
  // Draw one small and one large cube, then distribute them among the rows.
  const widths = shifted
    ? g.widthsMm
    : shuffle(
        rows.map((i) =>
          sample(
            "width" + i,
            i === 0
              ? [g.widthMm[0], 34]
              : i === 1
                ? [46, g.widthMm[1]]
                : g.widthMm,
          ),
        ),
        "order",
      );
  const { project, revision } = request({ op: "inspect" });
  const operations = [
    {
      op: "configure",
      changes: {
        name: shifted ? "Shifted blocks" : "Mixed-width sorting",
        seed,
        robotId: spec.robotId,
        physicsMode: spec.physicsMode,
      },
    },
    { op: "configureTask", changes: { name: "Sort by color" } },
  ];
  for (const i of rows) {
    const color = colors[i],
      object = "cube-" + i,
      target = "zone-" + i;
    const width = widths[i] / 1000;
    const mass =
      Math.round(width ** 3 * sample("density" + i, g.densityKgPerM3) * 1e6) /
      1e6;
    const friction =
      sample(
        "friction" + i,
        g.friction.map((v) => Math.round(v * 100)),
      ) / 100;
    operations.push(
      {
        op: "add",
        entity: {
          id: object,
          type: "box",
          color,
          dimensions: [width, width, width],
          position: [
            sample("sourceX" + i, privateLayout ? g.heldOutXmm : g.sourceXmm) /
              1000,
            width / 2,
            z(i, "sourceZ" + i) +
              (privateLayout
                ? sample("offsetZ" + i, g.heldOutZOffsetMm) / 1000
                : 0),
          ],
          mass,
          friction,
        },
      },
      {
        op: "add",
        entity: {
          id: target,
          role: "zone",
          color,
          dimensions: [g.zoneMm / 1000, 0.006, g.zoneMm / 1000],
          position: [
            sample("targetX" + i, g.targetXmm) / 1000,
            0,
            z(destinations[i], "targetZ" + i),
          ],
        },
      },
      { op: "pickPlace", id: "sort-" + i, object, target },
    );
  }
  return request({
    op: "preview",
    project,
    revision,
    operations,
    backend: spec.engine,
    contactModel: spec.contactModel,
  }).project;
}

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { seed: { type: "string" }, count: { type: "string" } },
  });
  if (positionals.length !== 1 || !tasks.includes(positionals[0]))
    throw Error(
      "Usage: node benchmarks/generate.mjs <mixed-width-v1|shifted-blocks-v1> --seed N [--count N]",
    );
  if (!/^\d+$/.test(values.seed) || Number(values.seed) > 4294967295)
    throw Error("Expected an unsigned 32-bit --seed.");
  const spec = JSON.parse(
    readFileSync(new URL(positionals[0] + ".json", import.meta.url)),
  );
  const seed = Number(values.seed);
  const [min, max] = spec.generator.parts;
  if (
    values.count !== undefined &&
    (!/^\d+$/.test(values.count) ||
      Number(values.count) < min ||
      Number(values.count) > max)
  )
    throw Error(`Expected --count between ${min} and ${max}.`);
  const count =
    values.count === undefined
      ? min + ((seed + 2) % (max - min + 1))
      : Number(values.count);
  process.stdout.write(
    JSON.stringify(generate(spec, seed, count), null, 2) + "\n",
  );
}
try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
