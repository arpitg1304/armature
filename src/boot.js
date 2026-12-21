// esbuild inlines both paths so a file:// launch never fetches a module.
if (
  !globalThis.ARMATURE_TEST &&
  new URLSearchParams(location.search).get("example") === "dual-panda"
) {
  import("./multi/studio.js").then(({ openDualPanda }) => openDualPanda(THREE));
} else {
  import("./main.js");
}
