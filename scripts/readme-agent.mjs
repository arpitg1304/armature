#!/usr/bin/env node
// Offline, scripted chat peer for the README. The browser executes the edits
// and a real local RAH trial. No provider credentials or external network calls.
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { sortingExample } from "./sorting-example.js";
import { serve } from "./studio.mjs";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

const prompts = [
  "Build a Panda cell to sort red and blue cubes into matching zones.",
  "Write a Python policy. Track both cubes, check the grip and slow down before release.",
];
if (process.argv[2] === "app-server") await peer();
else await record();

async function peer() {
  const send = (o) => console.log(JSON.stringify(o));
  const threadId = "demo";
  let turnId, edit;
  const event = (method, params) =>
    send({ method, params: { threadId, turnId, ...params } });
  function tool(id, tool, args = {}) {
    send({
      method: "item/tool/call",
      id,
      params: { threadId, turnId, tool, arguments: args },
    });
  }
  function finish(text) {
    event("item/completed", {
      item: { id: turnId, type: "agentMessage", text },
    });
    event("turn/completed", { turn: { id: turnId, status: "completed" } });
  }
  for await (const line of createInterface({ input: process.stdin })) {
    const { method, id, params, result } = JSON.parse(line);
    const reply = (result) => send({ id, result });
    if (method === "initialize") reply({});
    else if (method === "account/read")
      reply({ account: { type: "chatgpt", planType: "scripted demo" } });
    else if (method === "account/rateLimits/read") reply({ rateLimits: {} });
    else if (method === "thread/start") reply({ thread: { id: threadId } });
    else if (method === "turn/start") {
      const i = prompts.indexOf(params.input[0].text);
      assert(i >= 0);
      turnId = "demo" + i;
      reply({ turn: { id: turnId } });
      event("turn/started", { turn: { id: turnId } });
      event("item/agentMessage/delta", {
        itemId: turnId,
        delta: "Inspecting the workcell.",
      });
      tool(71, "studio_inspect");
    } else if (id === 71) {
      const { revision, project } = JSON.parse(result.contentItems[0].text);
      if (turnId === "demo0") {
        edit = { revision, operations: sortingExample(project) };
        tool(72, "studio_validate", edit);
      } else {
        edit = { revision };
        tool(74, "studio_policy", { action: "inspect", revision });
      }
    } else if (id === 72) {
      assert(result.success);
      tool(73, "studio_propose", edit);
    } else if (id === 73) {
      assert(result.success);
      finish(
        "Two cubes, two matching zones and 12 stages. Review the layout and sequence.",
      );
    } else if (id === 74) {
      const { source, policyHash } = JSON.parse(result.contentItems[0].text);
      const next = source
        .replace('p.step("Grasp")', 'p.step("Verify grip")')
        .replace(
          's.require("Holding", jaw["state"]["holding"])',
          's.require("Cube secured", jaw["state"]["holding"])',
        )
        .replace("speed=0.06", "speed=0.04");
      assert(next.includes("speed=0.04"));
      tool(75, "studio_policy", {
        ...edit,
        action: "propose",
        policyHash,
        source: next,
      });
    } else if (id === 75) {
      assert(result.success);
      finish(
        "Review the tracker policy and the slower descent before release.",
      );
    }
  }
}

async function record() {
  const session = await serve("codex", fileURLToPath(import.meta.url));
  const browser = await chromium.launch(
    process.env.CI ? {} : { channel: "chrome" },
  );
  const dir = "reports/readme-agent";
  await mkdir(dir, { recursive: true });
  await mkdir("docs/media", { recursive: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1344, height: 840 },
    });
    const errors = [];
    page.on("pageerror", (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (fn) =>
        fn.name === "animate" ? ((window.paintFrame = fn), 0) : raf(fn);
    });
    await page.goto(session.url);
    const el = (id) => page.locator("#agentReview #" + id);
    await el("chatInput").waitFor();
    await page.evaluate(async () => {
      const p = armature.builder.project;
      p.entities = [];
      p.task = { name: "New task", blocks: [], stages: [] };
      p.name = "Empty workcell";
      await armature.builder.loadProject(p);
      window.t = performance.now();
      paintFrame(t);
    });
    await page.click("#sidebarToggle");
    await page.waitForTimeout(440);
    await page.evaluate(() => paintFrame((t += 100)));
    const scratch = await browser.newPage();
    await scratch.setContent('<canvas width="960" height="600"></canvas>');
    let frames = 0,
      clip = "authoring";
    const fast = process.argv.includes("--check");
    async function shot(label, hold = 1, crop = null) {
      if (fast && !label) return;
      const data = await page.screenshot();
      if (label) await writeFile(dir + "/" + label + ".png", data);
      if (fast) return;
      const png = await scratch.evaluate(
        async ({ base, crop, clip }) => {
          const img = new Image();
          img.src = "data:image/png;base64," + base;
          await img.decode();
          const c = document.querySelector("canvas").getContext("2d");
          const [x, y, w] = crop || [0, 0, 1344];
          c.drawImage(img, x, y, w, w * 0.625, 0, 0, 960, 600);
          c.fillStyle = "#0a121af5";
          c.fillRect(0, 0, 960, 36);
          c.font = "bold 14px system-ui";
          c.fillStyle = "#c3ef74";
          c.fillText(
            clip === "authoring"
              ? "01    /    BUILD A WORKCELL"
              : "02    /    RUN A PYTHON POLICY",
            16,
            23,
          );
          c.textAlign = "right";
          c.fillStyle = "#c4d4de";
          c.font = "13px system-ui";
          c.fillText("Scripted chat   ·   Studio simulation", 942, 23);
          c.textAlign = "left";
          return c.canvas.toDataURL().split(",")[1];
        },
        { base: data.toString("base64"), crop, clip },
      );
      const buf = Buffer.from(png, "base64");
      for (let i = 0; i < hold; i++)
        await writeFile(
          dir + "/" + clip + String(frames++).padStart(4, "0") + ".png",
          buf,
        );
    }
    function encode() {
      if (fast) return;
      execFileSync("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-framerate",
        "12",
        "-i",
        dir + "/" + clip + "%04d.png",
        "-frames:v",
        String(frames),
        "-filter_complex",
        "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
        "-loop",
        "0",
        "docs/media/" + clip + ".gif",
      ]);
      console.log(clip, frames);
      frames = 0;
    }
    async function type(i) {
      const input = el("chatInput");
      await input.click();
      const close = [550, i ? 308 : 108, 794];
      await shot("blank" + i, 5);
      // Ease toward the input, keeping the arm visible at the left.
      for (let j = 1; j <= 6; j++) {
        const f = (1 - Math.cos((Math.PI * j) / 6)) / 2;
        await shot(null, 1, [close[0] * f, close[1] * f, 1344 - 550 * f]);
      }
      for (const group of prompts[i].match(/.{1,3}/g)) {
        await page.keyboard.insertText(group);
        await shot(null, 1, close);
      }
      await shot("prompt" + i, 10, close);
      await input.press("Enter");
      await el("chatAllow").waitFor();
      await el("chatAllow").hover();
      await shot("allow" + i, 8);
      await el("chatAllow").click();
    }
    await type(0);
    await el("apply").waitFor();
    await page.evaluate(() => paintFrame((t += 80)));
    await shot("preview", 12);
    await el("steps").locator("summary").click();
    await el("apply").scrollIntoViewIfNeeded();
    await el("apply").hover();
    await shot("sequence", 16, [454, 283, 890]);
    await el("proposal").locator('[data-mode="after"]').click();
    await page.evaluate(() => paintFrame((t += 100)));
    await shot("after", 9);
    await el("apply").click();
    await el("run").waitFor();
    await page.evaluate(() => paintFrame((t += 80)));
    await el("run").hover();
    await shot("accepted", 10);
    await el("run").click();
    await page.evaluate(() => (document.querySelector("#speed").value = "2"));
    for (let i = 0; i < 90; i++) {
      await page.evaluate(() => {
        paintFrame((t += 100));
        paintFrame((t += 100));
      });
      await shot(i === 14 ? "lift" : null);
    }
    assert.equal(
      await page.evaluate(() => armature.info().authoredTask.status),
      "succeeded",
    );
    await shot("sorted", 10);
    encode();
    clip = "policy";
    await el("toggle").click();
    await type(1);
    await el("policyAccept").waitFor();
    const editor = [78, 24, 1188];
    await el("policyAccept").hover();
    await shot("diff", 22, editor);
    await el("policyAccept").click();
    await el("policyRun").click();
    await el("policyAllow").waitFor();
    await el("policyAllow").hover();
    await shot("approve", 14, editor);
    await el("policyAllow").click();
    await el("policyReport").waitFor({ timeout: 35000 });
    assert.equal(await el("policyResult").getAttribute("data-outcome"), "pass");
    console.log(await el("policyResult").innerText());
    await el("playCanvas").locator("canvas").waitFor();
    const seek = el("playSeek");
    const max = Number(await seek.getAttribute("max"));
    for (let i = 0; i <= 72; i++) {
      await seek.evaluate(
        (e, n) => {
          e.value = n;
          e.dispatchEvent(new Event("input"));
        },
        Math.round((i * max) / 72),
      );
      await shot(i === 22 ? "policyRun" : null, 1, editor);
    }
    await shot("complete", 18, editor);
    encode();
    assert.deepEqual(errors, []);
  } finally {
    session.close();
    await browser.close();
  }
}
