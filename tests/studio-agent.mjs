import { pathToFileURL } from "node:url";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { chromium } from "playwright";
import { serve, launchArgs } from "../scripts/studio.mjs";

const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
const session = await serve("codex");
const config = JSON.parse(launchArgs("claude", session.env)[1]).mcpServers
  .armature;
assert.deepEqual(config.env, session.env);
assert(
  launchArgs("codex", session.env).some((arg) =>
    arg.startsWith("mcp_servers.armature.command="),
  ),
);
const mcp = spawn(config.command, config.args, {
  env: { ...process.env, ...config.env },
  stdio: ["pipe", "pipe", "inherit"],
});
const lines = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]();
let id = 0;
async function rpc(method, params = {}) {
  mcp.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) + "\n",
  );
  const reply = JSON.parse((await lines.next()).value);
  assert.equal(reply.id, id);
  return reply;
}
async function call(name, args = {}) {
  const reply = await rpc("tools/call", { name, arguments: args });
  assert(!reply.error, JSON.stringify(reply.error));
  return JSON.parse(reply.result.content[0].text);
}
try {
  const url = new URL(session.url);
  const post = (path, token, origin) =>
    fetch(url.origin + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify({ client: "test" }),
    });
  assert.equal(
    (await post("/poll", url.hash.slice(1), "https://example.org")).status,
    403,
  );
  assert.equal((await post("/call", url.hash.slice(1))).status, 403);
  assert.equal(
    (await post("/call", session.env.ARMATURE_KEY, url.origin)).status,
    403,
  );
  assert.equal(
    (await rpc("initialize", { protocolVersion: "2025-06-18" })).result
      .protocolVersion,
    "2025-06-18",
  );
  mcp.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.equal((await rpc("tools/list")).result.tools.length, 6);
  assert.equal(
    (await rpc("tools/call", { name: "studio_apply" })).error.code,
    -32602,
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message.slice(0, 250));
  });
  await page.goto(session.url);
  const panel = page.locator("#agentReview");
  const click = (id) => panel.locator("#" + id).click({ timeout: 3000 });
  const project = () => page.evaluate(() => window.armature.builder.project);
  const first = await call("studio_inspect");
  assert(first.ok, first.error);
  assert.deepEqual(first.project, await project());
  assert.equal(first.activeCameras.version, "armature-cameras-v1");
  const calibration = structuredClone(first.activeCameras);
  calibration.cameras[0].fov = 49;
  const cameraPreview = await call("studio_validate", {
    revision: first.revision,
    operations: [{ op: "configure", changes: { cameras: calibration } }],
  });
  assert(cameraPreview.ok);
  assert(
    cameraPreview.changes.some((change) => change.path.startsWith("/cameras")),
  );
  assert.deepEqual(await project(), first.project);
  assert.equal(
    (await post("/poll", url.hash.slice(1), url.origin)).status,
    409,
  );
  const discovery = await call("studio_discover");
  assert(discovery.catalog.operations.pickPlace);
  assert(discovery.catalog.assets.library.count >= 180);
  assert(!discovery.catalog.assets.library.items);
  const { library } = await call("studio_discover", {
    query: "tote",
    role: "fixture",
  });
  assert(library.items.some((item) => item.type === "lib_tote_small"));
  assert(
    (
      await call("studio_validate", {
        revision: first.revision,
        operations: [
          { op: "add", entity: { id: "new-tote", type: "lib_tote_small" } },
        ],
      })
    ).ok,
  );
  const edit = {
    revision: first.revision,
    operations: [{ op: "configure", changes: { name: "MCP test" } }],
  };
  assert((await call("studio_validate", edit)).ok);
  assert(await panel.locator("#proposal").isHidden());
  assert.equal(
    (await call("studio_propose", edit)).status,
    "awaiting_user_approval",
  );
  assert.deepEqual(await project(), first.project);
  assert.equal((await call("studio_propose", edit)).ok, false);
  await click("discard");
  assert.deepEqual(await project(), first.project);
  await call("studio_propose", edit);
  await click("apply");
  assert.equal((await project()).name, "MCP test");
  assert.equal(
    (await call("studio_propose", edit)).errors[0].code,
    "stale_revision",
  );
  await click("undo");
  assert.deepEqual(await project(), first.project);
  const example = (await call("studio_discover")).exampleForEmptyBench;
  const replacement = {
    revision: first.revision,
    operations: [
      { op: "clearTask" },
      ...first.project.entities.map(({ id }) => ({ op: "remove", id })),
      ...example.slice(1),
    ],
  };
  assert((await call("studio_validate", replacement)).ok);
  assert.equal(
    (await call("studio_propose", replacement)).status,
    "awaiting_user_approval",
  );
  await page.evaluate((edit) => window.armature.builder.applyPatch(edit), edit);
  assert(await panel.locator("#proposal").isHidden());
  assert.match(
    await panel.locator("#notice").textContent(),
    /preview was closed/,
  );
  assert.equal(
    (await call("studio_propose", replacement)).errors[0].code,
    "stale_revision",
  );
  assert.equal((await project()).name, "MCP test");
  await page.evaluate(() => window.armature.builder.undo());
  assert.deepEqual(await project(), first.project);
  await mkdir("reports", { recursive: true });
  await click("example");
  assert(
    await panel.locator("#proposal").isVisible(),
    await panel.locator("#notice").textContent(),
  );
  assert.equal(await panel.locator("#steps li").count(), 12);
  await page.screenshot({ path: "reports/agent-preview.png" });
  await panel.locator('[data-mode="after"]').click();
  await page.screenshot({ path: "reports/ag06-after.png" });
  await click("apply");
  assert.equal((await project()).task.stages.length, 12);
  await click("run");
  await page.waitForTimeout(300);
  assert(await panel.locator("#toggle").isVisible());
  await page.reload();
  assert((await call("studio_inspect")).ok);
  const offline = await browser.newPage({ offline: true });
  offline.on("pageerror", (e) => errors.push(e.message));
  await offline.goto(pathToFileURL("dist/armature-agent.html").href);
  await offline.locator("#agentReview #example").click({ timeout: 3000 });
  await offline.locator("#agentReview #apply").click({ timeout: 3000 });
  assert.equal(
    await offline.evaluate(() => armature.builder.project.task.stages.length),
    12,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS session isolation, stdio MCP, offline proposal, stale edits, approval, undo, sorting demo, run and reload",
  );
} finally {
  mcp.stdin.end();
  session.close();
  await browser.close();
}
