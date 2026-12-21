import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import vm from "node:vm";
const context = vm.createContext({
  atob,
  TextDecoder,
  console: { warn() {}, log() {} },
});
vm.runInContext(await readFile("vendor/three.min.js", "utf8"), context);
const bundle = await build({
  entryPoints: ["src/multi/workcell.js"],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "cell",
  loader: { ".b64": "text" },
});
vm.runInContext(bundle.outputFiles[0].text, context);
const { createWorkcell, pairSequence, pandaPair } = context.cell;
const cell = createWorkcell(context.THREE);
const start = () => JSON.stringify([...cell.arms.keys()].map(cell.read));
const initial = start();
for (const [label, commands] of pairSequence()) {
  cell.move(commands);
  cell.advance(10);
  for (const { id, position } of commands)
    if (position)
      assert(
        Math.hypot(...cell.read(id).position.map((v, i) => v - position[i])) <
          0.001,
        label,
      );
}
assert.equal(start(), initial);
assert.throws(
  () => createWorkcell(context.THREE, [pandaPair[0], pandaPair[0]]),
  /mount/,
);
for (const id of ["left", "right"]) {
  const other = id === "left" ? "right" : "left";
  const fixed = cell.read(other);
  const position = cell.read(id).position;
  position[1] -= 0.025;
  cell.move([{ id, position, width: 0 }]);
  cell.advance(0.2);
  assert(cell.read(id).width < 0.08 && cell.read(id).width > 0);
  assert.deepEqual(cell.read(other), fixed);
  cell.stop();
  const pause = start();
  cell.advance(1);
  assert.equal(start(), pause);
  cell.move([{ id, home: true }]);
  cell.advance(3);
  assert.equal(start(), initial);
}
for (const [bad, reason] of [
  [{ position: [2, 0.3, 0] }, /reach/],
  [{ width: 0.09 }, /width/],
  [{ position: [0, 0.02, 0] }, /height/],
]) {
  assert.throws(
    () =>
      cell.move([
        { id: "left", width: 0 },
        { id: "right", ...bad },
      ]),
    reason,
  );
  assert.equal(start(), initial);
}
assert.throws(
  () =>
    cell.move([
      { id: "left", position: [-0.06, 0.3, 0] },
      { id: "right", position: [0.06, 0.3, 0] },
    ]),
  /apart/,
);
assert.equal(start(), initial);
console.log("Independent arms, paired IK, stop and path checks passed.");
