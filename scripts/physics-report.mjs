import fs from "node:fs/promises";

const suffix = process.argv.includes("--coupled") ? "-coupled" : "";
const read = async (name) =>
  JSON.parse(await fs.readFile("reports/" + name + suffix + ".json", "utf8"));
const lab = await read("physics-lab");
const motion = await read("manipulation-lab");
const template = await fs.readFile("scripts/physics-report.html", "utf8");
const data = JSON.stringify({ lab, motion }).replaceAll("<", "\\u003c");
await fs.writeFile(
  "reports/physics-lab" + suffix + ".html",
  template
    .replace(
      "PANDA · CANNON-ES",
      "PANDA · " + lab.contactModel.toUpperCase() + " · CANNON-ES",
    )
    .replace("/*DATA*/", () => data),
);
console.log(
  "Open reports/physics-lab" + suffix + ".html for the interactive traces.",
);
