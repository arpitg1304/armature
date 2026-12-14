// Explicit local execution only. Recipes cannot select the interpreter, rig or backend.
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { comparisonQueue } from "./studio-comparison.mjs";

async function main() {
  if (process.argv.length !== 3)
    throw Error("Usage: node scripts/replay-recipe.mjs recipe.json");
  const recipe = JSON.parse(await readFile(process.argv[2], "utf8"));
  if (recipe?.format !== "armature-comparison-v1" || !recipe.manifest)
    throw Error("Invalid comparison recipe.");
  const { project, source, manifest, starter } = recipe;
  const queue = comparisonQueue();
  const plan = queue.prepare({
    project,
    source,
    count: manifest.count,
    readBudget: manifest.readBudget,
  });
  if (
    !isDeepStrictEqual(plan.manifest, manifest) ||
    starter !==
      (await readFile(new URL("./studio-starter.py", import.meta.url), "utf8"))
  )
    throw Error(
      "Recipe or execution environment changed. Review in Studio and export a fresh recipe.",
    );
  process.once("SIGINT", () => queue.pause());
  queue.start({ id: plan.id, runHash: manifest.runHash });
  while (queue.busy()) await delay(100);
  const report = queue.snapshot();
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "complete") process.exitCode = 2;
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
