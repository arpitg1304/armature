const template = `
<style>
#playback{height:calc(56dvh + 40px);display:flex;flex-direction:column;background:#0d171d;color:#e6eff4;font-variant-numeric:tabular-nums}
#playStage{position:relative;flex:1;min-height:0;overflow:hidden}
#playCanvas,#playCanvas canvas{display:block;background:#14222e;width:100%;height:100%;margin:0;border-radius:0}
#playStage>div:not(#playCanvas){position:absolute;left:14px;right:14px;display:flex;gap:7px;align-items:center;pointer-events:none}
#playHud{top:12px}
#playHud>*{border-radius:7px;background:#101c25e8;padding:7px 10px;font:600 11px/1.3 system-ui;letter-spacing:.04em}
#playHud #playStatus{color:#bdf980}
#playHud #playStatus[data-error=true]{color:#ffb090}
#playHud select{margin:0;width:auto;min-width:0;color:#d7e8ec;pointer-events:auto}
#playHud #playQuality{margin-left:auto;max-width:29%}
#playStep{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#playTelemetry{bottom:10px;font:11px/1.4 ui-monospace,monospace;color:#e3eef2;flex-wrap:wrap}
#playTelemetry span{background:#0c1921dd;border-radius:5px;padding:5px 8px}
#playTelemetry #playGrip[data-held=true]{color:#c4fa86}
#playDeck{padding:12px 16px;border-top:1px solid #30444f;background:#101d24}
#playLine{display:flex;align-items:center;gap:6px;font-size:12px}
#playLine button,#playLine select{background:#1d303b;min-width:30px;padding:6px 8px;width:auto;margin:0}
#playLine #playToggle{min-width:62px;color:#c3ef74}
#playClock{margin-left:auto;color:#bad0da;font:12px ui-monospace,monospace}
#playSeek{margin:0 0 5px;height:21px;width:100%;accent-color:#c3ef74;cursor:ew-resize;appearance:none;background:transparent}
#playSeek::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(to right,#c3ef74 var(--position,0%),#40535f var(--position,0%))}
#playSeek::-webkit-slider-thumb{appearance:none;width:13px;height:13px;margin-top:-4.5px;border-radius:100%;background:#cff990;border:2px solid #24382f;box-shadow:0 0 0 1px #c3ef74}
#playSeek::-moz-range-track{background:#40535f;height:4px}
#playSeek::-moz-range-thumb{background:#c3ef74;border:0;border-radius:50%}
#playLine button{min-height:32px}
#playClock{white-space:nowrap}
#playLine #playToggle{background:#2a4037;color:#c3ef74;border-color:#51664c}
#playBands{height:4px;position:relative;margin:1px 6px 0}
#playBands span{position:absolute;height:100%;min-width:2px;box-sizing:border-box;border-right:2px solid #101d24;background:#476a7a;border-radius:4px}
#playBands span:nth-child(even){background:#6393a7}
#playBands span.active{background:#c3ef74}
#playBands span.failed{background:#ff9077}
#playSource{pointer-events:auto;color:#9cddf4!important}
#policySteps[data-seek]{list-style:none;padding:0;margin:9px 0}
#policySteps[data-seek] li{padding:2px 0;border:none}
#policySteps button{display:flex;align-items:center;width:100%;gap:8px;padding:8px 9px;text-align:left;border:1px solid transparent;background:transparent;color:#aec1ca}
#policySteps button:hover{background:#233944}
#policySteps button[aria-current=true]{background:#263d40;border-color:#456459;color:#cdf799}
#policySteps button[data-failed=true]{color:#ffad94}
#policySteps button span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#policySteps button span:last-child{margin-left:auto;color:#95b3be;font:11px ui-monospace,monospace}
#playSensors{font:11px/1.5 ui-monospace,monospace;margin:7px 0;color:#b3cad5;white-space:pre-wrap}
#playInstruments summary{margin:8px 0}
#policy[data-playback] :is(#policyHelp,#policyUndo,#policyStarter,#policyDownload){display:none}
#policy[data-playback] #playSwitch{color:#cae6f2}
#policy[data-playback] #policyResult{margin-bottom:6px}
#playStage #playHud #playAngle{max-width:38%}
#playInstruments summary{cursor:pointer;color:#b7d4e2}
#policy[data-playback] #policyScene{font-size:14px;margin-bottom:12px}
#policy[data-playback] #policyTitle{color:#f4f9fa}
@media(max-width:740px){#playback{height:43dvh}#playLine{gap:4px}#playLine button,#playLine select{padding:5px}#playClock{font-size:10px}#playDeck{padding:8px}#playTelemetry{font-size:10px}#playHud>*{padding:5px}#playTelemetry #playTCP{display:none}}
</style>
<div id="playback" hidden>
<div id="playStage">
<div id="playCanvas"></div>
<div id="playHud"><span id="playStatus">BUFFERING</span><span id="playStep"></span>
<select id="playQuality" aria-label="Replay quality"><option value="photoreal">Photoreal</option><option value="cinema">Cinema</option><option value="studio">Studio</option><option value="performance">Performance</option></select>
<select id="playAngle" aria-label="View angle"><option value="cell">Workcell</option><option value="tool">Follow tool</option><option value="top">Top</option></select></div>
<div id="playTelemetry"><span id="playGrip"></span><span id="playTCP"></span><button id="playSource" title="Show line in policy"></button></div>
</div>
<div id="playDeck">
<div id="playBands" aria-hidden="true"></div>
<input type="range" id="playSeek" min="0" max="0" value="0" step="1" aria-label="Policy tick">
<div id="playLine">
<button id="playPrev" aria-label="Previous tick">−1</button><button id="playToggle">Pause</button><button id="playNext" aria-label="Next tick">+1</button>
<select id="playSpeed" aria-label="Playback speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select>
<span id="playClock"></span>
</div></div></div>`;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const mm = (values) => values.map((v) => Math.round(v * 1000)).join("  ");
const failed = (s) => ["failed", "error", "check_failed"].includes(s.status);
export function playback(root, api, download) {
  const el = (id) => root.getElementById(id);
  const dialog = el("policy"),
    code = el("policyCode"),
    file = el("policyFile");
  const host = document.createElement("div");
  host.innerHTML = template;
  code.parentElement.prepend(host);
  el("policySteps").insertAdjacentHTML(
    "afterend",
    `<details id="playInstruments" hidden><summary>Joints &amp; tracker</summary><div id="playSensors"></div><button id="playSave">Export trace</button></details>`,
  );
  el("policyStarter").insertAdjacentHTML(
    "beforebegin",
    '<button id="playSwitch" hidden>View code</button>',
  );
  let run, raf;
  const visible = () => dialog.open && !el("playback").hidden;
  function pause() {
    if (run) run.playing = false;
    cancelAnimationFrame(raf);
    el("playToggle").textContent = "Play";
  }
  function view(on) {
    dialog.toggleAttribute("data-playback", on);
    el("playback").hidden = !on;
    file.hidden = code.hidden = on;
    el("playSwitch").textContent = on ? "View code" : "View replay";
    el("policyTitle").textContent = on ? "Trial playback" : "Python workspace";
    if (!on) pause();
    else {
      draw();
      el("playSeek").focus({ preventScroll: true });
    }
  }
  function clear() {
    view(false);
    run?.renderer?.dispose();
    run = null;
    el("playCanvas").replaceChildren();
    el("playBands").replaceChildren();
    el("playSwitch").hidden = el("playInstruments").hidden = true;
    delete el("policySteps").dataset.seek;
  }
  function sensors(frame) {
    if (!el("playInstruments").open) return;
    const format = (n) => n.toFixed(3).padStart(7);
    const lines = [
      "Joint   Target   Actual  rad",
      ...frame.q
        .slice(0, 7)
        .map(
          (v, i) =>
            "J" +
            (i + 1) +
            "     " +
            format(frame.command[i]) +
            "  " +
            format(v),
        ),
      "Jaw    " +
        format(frame.command[7] * 1000) +
        "  " +
        format(frame.q[7] * 1000) +
        " mm",
    ];
    const last = run.readings.findLast((sample) => sample.tick <= frame.tick);
    if (last)
      lines.push(
        "",
        "Tracker read at tick " + last.tick,
        "Sample " + last.stamp.toFixed(3) + " s · mount mm",
        ...last.positions.map((p, i) => "#" + i + "   " + mm(p)),
      );
    else lines.push("", "No tracker read yet");
    el("playSensors").textContent = lines.join("\n");
  }
  function draw() {
    if (!run || !visible()) return;
    const { frames, index, result } = run,
      frame = frames[index];
    if (!frame) return;
    let stepIndex = run.steps.findIndex(
      (s) => s.start <= index && s.tick >= index && s.name === frame.step,
    );
    if (stepIndex < 0)
      stepIndex = run.steps.findIndex(
        (s) => s.start === index && s.tick === index,
      );
    if (!result?.ok && result && index === result.ticks && run.steps.length)
      stepIndex = run.steps.length - 1;
    if (!run.renderer) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-label", "Panda policy playback");
      el("playCanvas").replaceChildren(canvas);
      const quality = el("playQuality");
      run.renderer = window.armature.createPolicyView(canvas, run.project, {
        quality: quality.value,
      });
      quality.value = run.renderer.quality;
    }
    run.renderer.draw(frames, index, el("playAngle").value);
    const last = index === frames.length - 1;
    const failure = result && !result.ok && last;
    el("playStatus").textContent = failure
      ? "FAILED"
      : !result
        ? "STREAMING"
        : run.playing
          ? "REPLAY"
          : last
            ? "END"
            : "PAUSED";
    el("playStatus").dataset.error = !!failure;
    el("playStep").textContent =
      run.steps[stepIndex]?.name ||
      frame.step ||
      (index ? "Settling" : "Initial state");
    el("playGrip").textContent =
      (frame.holding ? "Holding" : "Jaw") +
      " · " +
      (frame.q[7] * 1000).toFixed(1) +
      " mm";
    el("playGrip").dataset.held = frame.holding;
    el("playTCP").textContent = "TCP   " + mm(frame.tcp) + " mm";
    const line = (failure && result.failureLine) || frame.line;
    el("playSource").hidden = !line;
    el("playSource").textContent = "Line " + line + " ↗";
    el("playSource").onclick = () => {
      view(false);
      code.focus();
      const start = code.value
        .split("\n")
        .slice(0, line - 1)
        .reduce((a, b) => a + b.length + 1, 0);
      code.setSelectionRange(
        start,
        code.value.indexOf("\n", start) < 0
          ? code.value.length
          : code.value.indexOf("\n", start),
      );
      code.scrollTop = Math.max(
        0,
        (line - 4) * parseFloat(getComputedStyle(code).lineHeight),
      );
    };
    el("playClock").textContent =
      (index / 30).toFixed(2) + " s  ·  " + index + " / " + (frames.length - 1);
    el("playSeek").max = frames.length - 1;
    el("playSeek").setAttribute(
      "aria-valuetext",
      "Tick " + index + " of " + (frames.length - 1),
    );
    el("playSeek").value = index;
    el("playSeek").style.setProperty(
      "--position",
      (100 * index) / Math.max(1, frames.length - 1) + "%",
    );
    el("playToggle").textContent = run.playing
      ? "Pause"
      : last
        ? "Replay"
        : "Play";
    for (const [i, b] of [...el("playBands").children].entries())
      b.classList.toggle("active", i === stepIndex);
    for (const [i, b] of [
      ...el("policySteps").querySelectorAll("button"),
    ].entries())
      b.setAttribute("aria-current", String(i === stepIndex));
    sensors(frame);
  }
  function seek(index) {
    if (!run?.frames.length) return;
    pause();
    run.index = Math.min(run.frames.length - 1, Math.max(0, index));
    draw();
  }
  function play() {
    if (!run || !visible()) return;
    if (run.result && run.index === run.frames.length - 1) run.index = 0;
    run.playing = true;
    let previous = performance.now(),
      rest = 0;
    function advance(now) {
      if (!run?.playing || !visible()) return;
      rest += (now - previous) * 0.03 * Number(el("playSpeed").value);
      previous = now;
      if (rest >= 1) {
        run.index = Math.min(
          run.frames.length - 1,
          run.index + Math.floor(rest),
        );
        rest %= 1;
        if (run.result && run.index === run.frames.length - 1) pause();
        draw();
      }
      if (run.playing) raf = requestAnimationFrame(advance);
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(advance);
  }
  dialog.addEventListener("keydown", (event) => {
    if (
      !visible() ||
      event.target.closest("input, select, summary, button") ||
      event.metaKey ||
      event.ctrlKey
    )
      return;
    if (event.key === " ") el("playToggle").click();
    else if (event.key === "ArrowLeft") el("playPrev").click();
    else if (event.key === "ArrowRight") el("playNext").click();
    else return;
    event.preventDefault();
  });
  el("playToggle").onclick = () => {
    if (run?.playing) {
      pause();
      draw();
    } else play();
  };
  el("playQuality").onchange = ({ target }) => {
    if (!run?.renderer) return;
    target.value = run.renderer.setQuality(target.value);
    draw();
  };
  el("playAngle").onchange = draw;
  el("playSeek").oninput = (e) => seek(Number(e.target.value));
  el("playPrev").onclick = () => seek(run.index - 1);
  el("playNext").onclick = () => seek(run.index + 1);
  el("playSwitch").onclick = () => view(!visible());
  el("playInstruments").ontoggle = draw;
  new ResizeObserver(() => draw()).observe(el("playCanvas"));
  el("playSave").onclick = () => {
    if (run)
      download(
        "policy-trace.json",
        JSON.stringify({
          version: 1,
          hz: 30,
          frames: run.frames,
          readings: run.readings,
          result: run.result,
        }),
      );
  };
  function steps(result) {
    if (!run?.frames.length) return;
    run.steps = result.steps || [];
    run.result = result;
    const list = el("policySteps");
    list.dataset.seek = "";
    list.replaceChildren();
    el("playBands").replaceChildren();
    for (const step of run.steps) {
      const band = document.createElement("span");
      band.style.left = (100 * step.start) / Math.max(1, result.ticks) + "%";
      band.style.width =
        (100 * (step.tick - step.start)) / Math.max(1, result.ticks) + "%";
      band.classList.toggle("failed", failed(step));
      el("playBands").append(band);
      const li = document.createElement("li"),
        b = document.createElement("button");
      b.dataset.failed = failed(step);
      b.title =
        step.error || step.status + " · ticks " + step.start + "–" + step.tick;
      const name = document.createElement("span"),
        end = document.createElement("span");
      name.textContent = (failed(step) ? "! " : "") + step.name;
      end.textContent = step.start + "–" + step.tick;
      b.append(name, end);
      b.onclick = () => {
        view(true);
        seek(failed(step) ? step.tick : Math.min(step.tick, step.start + 1));
      };
      li.append(b);
      list.append(li);
    }
    if (!result.ok) seek(result.ticks ?? run.frames.length - 1);
    draw();
  }
  async function stream(item, restore = false) {
    clear();
    const current = (run = {
      project: item.project,
      frames: [],
      readings: [],
      index: 0,
      steps: [],
    });
    const angle = el("playAngle");
    while (angle.options.length > 3) angle.remove(3);
    for (const camera of item.project.cameras?.cameras ?? [
      { id: "wrist", enabled: true },
      { id: "overhead", enabled: true },
    ]) {
      if (camera.enabled)
        angle.add(new Option(camera.id + " · reconstructed", camera.id));
    }
    angle.value = "cell";
    let retries = 0;
    while (run === current) {
      let packet;
      try {
        packet = await api({
          action: "frames",
          id: item.ticket.id,
          cursor: current.frames.length,
          reading: current.readings.length,
        });
        retries = 0;
      } catch (e) {
        if (++retries > 6) throw e;
        await delay(150);
        continue;
      }
      if (run !== current) return;
      const initial = !current.frames.length;
      for (const frame of packet.frames) {
        if (frame.tick !== current.frames.length)
          throw Error("Non-sequential trial frames.");
        current.frames.push(frame);
      }
      current.readings.push(...packet.readings);
      if (initial && current.frames.length) {
        el("playSwitch").hidden = el("playInstruments").hidden = false;
        el("playSave").disabled = true;
        view(true);
        if (!restore) play();
      }
      if (!packet.more && packet.result) {
        if (!current.frames.length) {
          clear();
          return packet.result;
        }
        el("playSave").disabled = false;
        return packet.result;
      }
      if (!packet.more) await delay(75);
    }
  }
  function evidence(tick) {
    if (!run?.result || !run.frames[tick])
      return { ok: false, error: "No completed trial at this tick." };
    const { command, q, tcp, holding, line, step } = run.frames[tick];
    const reading = run.readings.findLast((r) => r.tick <= tick);
    return {
      ok: true,
      tick,
      command,
      q,
      tcp,
      holding,
      line,
      step,
      tracker: reading,
      trackerFrame: "mount (m)",
    };
  }
  return {
    clear,
    steps,
    pause,
    stream,
    draw,
    evidence,
    summary: () =>
      run?.result && {
        ticks: run.result.ticks,
        outcome: run.result.outcome,
        id: run.result.id,
      },
    has: () => !!run?.frames.length,
  };
}
