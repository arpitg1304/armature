#!/usr/bin/env node
// Deterministic app-server peer. Never authenticates or contacts a provider.
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
const send = (value) => console.log(JSON.stringify(value));
let n = 0,
  turnId,
  edit,
  policyAction,
  firstRevision,
  experiment;
const threadId = "thread";
const event = (method, params) =>
  send({ method, params: { threadId, turnId, ...params } });
const done = (status = "completed", error) =>
  event("turn/completed", { turn: { id: turnId, status, error } });
const tool = (id, name, args = {}) =>
  send({
    id,
    method: "item/tool/call",
    params: { threadId, turnId, tool: name, arguments: args },
  });
assert.equal(process.argv[2], "app-server");
for await (const line of createInterface({ input: process.stdin })) {
  const { method, id, params: p, result } = JSON.parse(line);
  const reply = (result) => send({ id, result });
  if (method === "initialize") {
    assert(p.capabilities.experimentalApi);
    reply({});
  } else if (method === "account/read")
    reply({
      account: process.env.ARMATURE_TEST_SIGNED_OUT
        ? null
        : {
            type: "chatgpt",
            planType: "plus",
            email: "private@example.org",
          },
    });
  else if (method === "account/rateLimits/read")
    reply({
      rateLimits: { primary: { usedPercent: 36, windowDurationMins: 300 } },
    });
  else if (method === "thread/start") {
    assert(
      p.ephemeral && p.sandbox === "read-only" && p.dynamicTools.length === 6,
    );
    reply({ thread: { id: threadId } });
  } else if (method === "turn/start") {
    assert.equal(p.threadId, threadId);
    const text = p.input[0].text;
    policyAction =
      text === "edit policy" || text === "run policy" ? text : null;
    experiment = text === "repair" || text === "cancel trial";
    turnId = "t" + ++n;
    reply({ turn: { id: turnId } });
    event("turn/started", { turn: { id: turnId } });
    if (text === "wait") continue;
    if (text === "disconnect") process.exit(0);
    if (text === "quota") {
      done("failed", { message: "429 confidential details" });
      continue;
    }
    event("item/agentMessage/delta", { itemId: turnId, delta: "Inspecting " });
    tool(71, "studio_inspect");
  } else if (method === "turn/interrupt") {
    assert.equal(p.turnId, turnId);
    reply({});
    done("interrupted");
  } else if (id === 71) {
    if (!result.success) {
      done();
      continue;
    }
    const { revision, project } = JSON.parse(result.contentItems[0].text);
    if (policyAction) {
      edit = { revision };
      tool(91, "studio_policy", { action: "inspect", revision });
      continue;
    }
    if (experiment) {
      edit = { revision };
      tool(81, "studio_experiment", { action: "run", revision });
      continue;
    }
    if (n === 1) firstRevision = revision;
    else {
      assert.notEqual(revision, firstRevision);
      assert.equal(project.name, "Panda study");
    }
    edit = {
      revision,
      operations: [
        {
          op: "configure",
          changes: { name: n === 1 ? "Panda study" : "Blue block study" },
        },
      ],
    };
    tool(72, "studio_validate", edit);
  } else if (id === 91) {
    const { policyHash, source } = JSON.parse(result.contentItems[0].text);
    assert(policyHash && source.includes("p.read"));
    if (policyAction === "edit policy")
      tool(92, "studio_policy", {
        ...edit,
        action: "propose",
        policyHash,
        source: source.replace("speed=0.25", "speed=0.23"),
      });
    else tool(93, "studio_policy", { ...edit, action: "run", policyHash });
  } else if (id === 92 || id === 93) {
    assert(result.success);
    if (id === 93) assert(JSON.parse(result.contentItems[0].text).ticks > 31);
    event("item/agentMessage/delta", {
      itemId: turnId,
      delta: id === 92 ? "policy proposed" : "policy succeeded",
    });
    done();
  } else if (id === 81) {
    const outcome = JSON.parse(result.contentItems[0].text);
    if (!outcome.result) continue;
    assert.equal(outcome.result.status, "failed");
    edit.operations = outcome.repairs[0].operations;
    tool(82, "studio_experiment", { action: "run", ...edit });
  } else if (id === 82) {
    const outcome = JSON.parse(result.contentItems[0].text);
    assert.equal(outcome.result.status, "succeeded");
    tool(83, "studio_experiment", { action: "compare", trials: 1, ...edit });
  } else if (id === 83) {
    const summary = JSON.parse(result.contentItems[0].text);
    assert.equal(summary.passDelta, 1);
    assert(!summary.seeds && !summary.objects);
    tool(72, "studio_validate", edit);
  } else if (id === 72) {
    assert(result.success);
    tool(73, "studio_propose", edit);
  } else if (id === 73) {
    assert(result.success);
    event("item/agentMessage/delta", {
      itemId: turnId,
      delta: "the scene. Please review the draft.",
    });
    event("item/completed", {
      item: {
        id: turnId,
        type: "agentMessage",
        text: "Inspecting the scene. Please review the draft.",
      },
    });
    done();
  }
}
