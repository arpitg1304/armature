import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { resolveCli } from "../scripts/studio-cli.mjs";

const home = await mkdtemp(join(tmpdir(), "armature cli "));
try {
  const env = { PATH: join(home, "bin") };
  const options = {
    home,
    env,
    platform: "darwin",
    arch: "arm64",
    applications: home,
  };
  const extensions = join(home, ".vscode", "extensions");
  const active = "openai.chatgpt-26.1209.32027-darwin-arm64";
  const bundled = join(extensions, active, "bin", "macos-aarch64", "codex");
  const registry = join(extensions, "extensions.json");
  await mkdir(dirname(bundled), { recursive: true });
  await symlink(process.execPath, bundled);
  await assert.rejects(resolveCli("codex", options), /ARMATURE_CODEX_BIN/);
  await writeFile(
    registry,
    JSON.stringify([
      { identifier: { id: "openai.chatgpt" }, relativeLocation: active },
    ]),
  );
  assert.equal(await resolveCli("codex", options), bundled);
  await mkdir(env.PATH);
  const cli = join(env.PATH, "codex");
  await symlink(process.execPath, cli);
  assert.equal(await resolveCli("codex", options), cli);
  env.ARMATURE_CODEX_BIN = bundled;
  assert.equal(await resolveCli("codex", options), bundled);
  env.ARMATURE_CODEX_BIN = "broken";
  await assert.rejects(resolveCli("codex", options), /absolute path/);
  await assert.rejects(resolveCli("claude", options), /ARMATURE_CLAUDE_BIN/);
  console.log(
    "PASS CLI preflight, VS Code fallback, paths with spaces, PATH and explicit override precedence",
  );
} finally {
  await rm(home, { recursive: true, force: true });
}
