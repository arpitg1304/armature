// Optional native protocol smoke. A private CODEX_HOME and a fake local Responses
// endpoint keep provider credentials and model usage out of the test.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveCli } from "../scripts/studio-cli.mjs";
import { createChat } from "../scripts/studio-codex.mjs";

const cli = await resolveCli("codex");
const home = await mkdtemp(join(tmpdir(), "armature-native-"));
let count = 0;
const server = createServer(async (req, res) => {
  if (req.method !== "POST" || !req.url.endsWith("/responses")) {
    res.writeHead(404);
    res.end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks));
  const names = body.tools.map((t) => t.name ?? t.type);
  console.log(
    "Local Responses request",
    ++count,
    names.join(",").slice(0, 380),
  );
  const id = "resp_" + count;
  const item =
    count % 2
      ? {
          type: "function_call",
          name: "studio_inspect",
          arguments: "{}",
          call_id: "call_" + count,
          id: "fc_" + count,
          status: "completed",
        }
      : {
          type: "message",
          id: "msg_" + count,
          role: "assistant",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: "Inspection complete",
              annotations: [],
            },
          ],
        };
  res.writeHead(200, { "content-type": "text/event-stream" });
  const emit = (type, data) =>
    res.write(
      "event: " +
        type +
        "\ndata: " +
        JSON.stringify({ type, ...data }) +
        "\n\n",
    );
  emit("response.created", {
    response: { id, status: "in_progress", output: [] },
  });
  emit("response.output_item.added", {
    output_index: 0,
    item: {
      ...item,
      status: "in_progress",
      ...(item.type === "message" ? { content: [] } : { arguments: "" }),
    },
  });
  if (item.type === "message")
    emit("response.output_text.delta", {
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      delta: "Inspection complete",
    });
  emit("response.output_item.done", { output_index: 0, item });
  emit("response.completed", {
    response: { id, status: "completed", output: [item] },
  });
  res.end();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port + "/v1";
process.env.CODEX_HOME = home;
process.env.OPENAI_BASE_URL = base;
process.env.OPENAI_API_KEY = "sk-test-studio";
delete process.env.CHATGPT_ACCESS_TOKEN;
delete process.env.CODEX_API_KEY;
await writeFile(
  join(home, "config.toml"),
  'model = "gpt-5.4"\nopenai_base_url = "' +
    base +
    '"\n[analytics]\nenabled=false\n',
);
await writeFile(
  join(home, "auth.json"),
  JSON.stringify({ OPENAI_API_KEY: "sk-test-studio" }),
);
const calls = [];
const chat = createChat(
  cli,
  async (request) => {
    calls.push(request.name);
    return { ok: true, revision: "test-studio" };
  },
  () => {},
);
try {
  await chat.connect();
  assert.equal(chat.state.status, "ready");
  for (let i = 0; i < 2; i++) {
    chat.action({ action: "send", text: "Test the Studio inspection tool." });
    const start = Date.now();
    while (chat.state.status === "busy" && Date.now() - start < 15000) {
      if (chat.state.permission)
        chat.action({ action: "allow", id: chat.state.permission.id });
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(chat.state.status, "ready");
    console.log(
      chat.state.messages
        .map((m) => m.role + " " + m.text.slice(0, 80))
        .join(" | "),
    );
    assert.equal(chat.state.messages.at(-1).text, "Inspection complete");
  }
  assert.deepEqual(calls, ["studio_inspect", "studio_inspect"]);
  console.log(
    "PASS native Codex app-server dynamic tools and two turns via loopback.",
  );
} finally {
  chat.stop();
  server.close();
  server.closeAllConnections();
  await rm(home, { recursive: true, force: true });
}
