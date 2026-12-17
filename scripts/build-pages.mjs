import { mkdir, copyFile } from "node:fs/promises";
await mkdir("_site", { recursive: true });
await copyFile("dist/robotics-arm-studio.html", "_site/index.html");
console.log("GitHub Pages artifact: _site/index.html (self-contained)");
await mkdir("_site/skydive", { recursive: true });
for (const file of ["index.html", "sort.mp4", "poster.jpg"]) {
  await copyFile("docs/skydive/" + file, "_site/skydive/" + file);
}
