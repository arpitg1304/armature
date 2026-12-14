import fs from "node:fs/promises";
const dir = "reports/mujoco-parity";
const read = async (name) =>
  JSON.parse(await fs.readFile(dir + "/" + name + ".json", "utf8"));
const data = await read("summary");
for (const run of data.runs) run.trace = (await read(run.id)).trace;
const html = await fs.readFile("scripts/mujoco-report.html", "utf8");
await fs.writeFile(
  dir + "/index.html",
  html.replace("ARMATURE_PARITY_DATA", () =>
    JSON.stringify(data).replaceAll("<", "\\u003c"),
  ),
);
console.log("Open " + dir + "/index.html");
