import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { serve } from "../scripts/studio.mjs";

const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
const session = await serve(
  "codex",
  fileURLToPath(new URL("./fixtures/studio-codex.mjs", import.meta.url)),
);
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const panel = page.locator("#agentReview");
  const el = (id) => panel.locator("#" + id);
  const wait = (text) =>
    panel.getByText(text, { exact: false }).first().waitFor();
  const send = async (text) => {
    await el("chatInput").fill(text);
    await el("chatInput").press("Enter");
  };
  const name = () => page.evaluate(() => window.armature.builder.project.name);
  process.env.ARMATURE_TEST_SIGNED_OUT = "1";
  await page.goto(session.url);
  await wait("Sign in required");
  assert.match(await el("chatSignIn").textContent(), /npm run studio:login/);
  delete process.env.ARMATURE_TEST_SIGNED_OUT;
  await el("chatReconnect").click();
  await wait("Connected");
  await wait("64% left");
  const initial = await name();
  await send("Name this workcell Panda study");
  await el("chatAllow").waitFor();
  assert.match(await el("chatHistory").textContent(), /Inspecting/);
  await el("chatAllow").click();
  await wait("Please review");
  assert.equal(await name(), initial);
  assert(await el("chatSend").isDisabled());
  await mkdir("reports", { recursive: true });
  await page.screenshot({ path: "reports/chat-proposal.png" });
  await el("apply").click();
  assert.equal(await name(), "Panda study");
  await wait("Changes applied in Studio");
  await send("Rename it Blue block study");
  await el("chatAllow").click();
  await el("proposal").waitFor();
  await wait("Connected");
  assert.equal(await name(), "Panda study");
  await el("apply").click();
  assert.equal(await name(), "Blue block study");
  const project = JSON.parse(
    await readFile("examples/missed-grasp.json", "utf8"),
  );
  await page.evaluate((p) => armature.builder.loadProject(p), project);
  if (process.env.ARMATURE_TEST_POLICY) {
    await send("edit policy");
    await el("chatAllow").click();
    await el("policyDiff").waitFor();
    await wait("policy proposed");
    await el("policyAccept").click();
    await el("policyClose").click();
    await send("run policy");
    await el("chatAllow").click();
    await el("policyAllow").click();
    await wait("policy succeeded");
    await el("policyClose").click();
  }
  await send("cancel trial");
  await el("chatAllow").click();
  await el("experimentAllow").waitFor();
  await el("chatCancel").click();
  await el("experimentAllow").waitFor({ state: "hidden" });
  await wait("Connected");
  await send("repair");
  await el("chatAllow").click();
  await el("experimentAllow").click();
  await el("experimentAllow").click();
  await panel.getByText("Compare a repair", { exact: false }).waitFor();
  await el("experimentAllow").click();
  await el("proposal").waitFor({ timeout: 18000 });
  await wait("Connected");
  const timeout = () =>
    page.evaluate(() => armature.builder.project.task.stages[0].timeout);
  assert.equal(await timeout(), 1);
  await el("apply").click();
  assert.equal(await timeout(), 10);
  await el("undo").click();
  assert.equal(await timeout(), 1);
  await page.reload();
  await wait("Connected");
  assert.match(await el("chatHistory").textContent(), /Rename it/);
  await send("wait");
  await el("chatCancel").click();
  await wait("Turn cancelled");
  await page.setViewportSize({ width: 360, height: 640 });
  await send("<img src=x onerror=alert(1)>");
  await el("chatDeny").click();
  await wait("Project access denied");
  await wait("Connected");
  assert.equal(await el("chatHistory").locator("img").count(), 0);
  assert(
    await panel
      .locator("section")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  );
  await send("quota");
  await wait("usage limit reached");
  await send("disconnect");
  await el("chatReconnect").click();
  await wait("new Codex conversation");
  assert.doesNotMatch(
    await panel.locator("section").textContent(),
    /private@example|confidential/,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS two-turn stdio chat, streaming, approval gates, denial, reload, cancel, quota, reconnect and mobile",
  );
} finally {
  session.close();
  await browser.close();
}
