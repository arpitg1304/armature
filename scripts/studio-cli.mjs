import { constants } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";

async function executable(path) {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

// Use the extension registered by VS Code, ignoring stale update directories.
async function extensionBinary(home, arch) {
  const folder = join(home, ".vscode", "extensions");
  let entries;
  try {
    entries = JSON.parse(
      await readFile(join(folder, "extensions.json"), "utf8"),
    );
  } catch {
    return;
  }
  if (!Array.isArray(entries)) return;
  const active = entries.find(
    (entry) => entry?.identifier?.id === "openai.chatgpt",
  )?.relativeLocation;
  if (typeof active !== "string" || !/^openai\.chatgpt-[\w.-]+$/.test(active))
    return;
  const cpu = arch === "arm64" ? "aarch64" : "x86_64";
  return join(folder, active, "bin", "macos-" + cpu, "codex");
}

export async function resolveCli(
  provider,
  {
    env = process.env,
    home = homedir(),
    platform = process.platform,
    arch = process.arch,
    applications = "/Applications",
  } = {},
) {
  if (!["codex", "claude"].includes(provider))
    throw Error("Unknown Studio provider");
  const setting = "ARMATURE_" + provider.toUpperCase() + "_BIN";
  if (env[setting]) {
    if (isAbsolute(env[setting]) && (await executable(env[setting])))
      return env[setting];
    throw Error(setting + " must be an absolute path to an executable file.");
  }
  if (platform === "win32") return provider;
  for (const dir of (env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    const path = resolve(dir, provider);
    if (await executable(path)) return path;
  }
  if (provider === "codex" && platform === "darwin") {
    const app = join(applications, "Codex.app/Contents/Resources/codex");
    if (await executable(app)) return app;
    const bundled = await extensionBinary(home, arch);
    if (bundled && (await executable(bundled))) return bundled;
  }
  throw Error(
    "Cannot find " +
      provider +
      ". Add it to PATH or set " +
      setting +
      " to its full executable path.",
  );
}
