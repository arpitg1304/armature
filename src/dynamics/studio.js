(() => {
  const el = (id) => document.getElementById("dyn" + id);
  const spectator = window.armature.spectator;
  // Dynamics shares the workspace renderer. Expose its existing control
  // here because the standard Studio sidebar is hidden in this edition.
  const quality = document.getElementById("displayQuality");
  el("Mode").after(quality.labels[0], quality);
  quality.value = "photoreal";
  quality.onchange();
  const worker = window.ArmatureMuJoCo.create();
  const manual = () => el("Mode").value === "manual";
  let scene,
    targets,
    busy = true,
    running = false,
    frame = null,
    trace = [],
    due = 0,
    stepping = false;
  const end = () =>
    !!scene && !manual() && frame?.step >= scene.demoTargets.length;
  const mm = (x) => (1000 * x).toFixed(2) + " mm";
  const views = [...document.querySelectorAll("#dynamics [data-lens]")];
  function lens(name) {
    spectator.camera(name);
    for (const button of views)
      button.setAttribute("aria-pressed", String(button.dataset.lens === name));
  }
  for (const button of views) button.onclick = () => lens(button.dataset.lens);
  function controls() {
    for (const id of ["Robot", "Mode", "Reset", "Run", "Step", "Export"])
      el(id).disabled = busy;
    for (const b of views) b.disabled = busy;
    el("Step").disabled = busy || running || end();
    el("Export").disabled = busy || running || !trace.length;
    el("Run").textContent = running ? "Ⅱ Pause" : end() ? "↻ Repeat" : "▶ Run";
  }
  function refresh() {
    const object = frame.objects[0],
      goal = frame.goals[0];
    const contacts = frame.contacts.filter(
      (c) => c.a === object.name || c.b === object.name,
    );
    el("Height").textContent = mm(object.position[1]);
    el("Jaw").textContent =
      frame.units.gripper === "m"
        ? mm(frame.gripper)
        : frame.gripper.toFixed(3) + " rad";
    el("Error").textContent = mm(
      Math.hypot(...goal.map((x, i) => x - object.position[i])),
    );
    el("Contacts").textContent = contacts.length;
    el("Load").textContent =
      contacts.reduce((sum, c) => sum + c.normalN, 0).toFixed(2) + " N";
    el("Progress").hidden = manual();
    el("Progress").max = scene.demoTargets.length;
    el("Progress").value = frame.step;
    el("Clock").textContent =
      frame.stamp.toFixed(2) + " s · tick " + frame.step;
    el("Status").textContent = end()
      ? "Demo complete"
      : running
        ? "Running"
        : frame.step
          ? "Paused"
          : "Ready";
    controls();
  }
  function save(snapshot, target, start = false) {
    spectator.show(snapshot.frame, start);
    frame = snapshot.frame;
    trace.push({ target, frame });
    if (trace.length > 1800) trace.shift();
    el("Export").textContent = "Export trace · " + trace.length + " states ↓";
    refresh();
  }
  function sliders() {
    const panel = el("Targets");
    panel.replaceChildren();
    panel.hidden = !manual();
    if (!manual()) return;
    scene.limits.forEach(([min, max], i) => {
      const input = document.createElement("input");
      const label = document.createElement("label"),
        output = document.createElement("output");
      const jaw = i === scene.limits.length - 1;
      label.textContent = jaw ? "Gripper" : "Joint " + (i + 1);
      label.htmlFor = input.id = "dynJoint" + i;
      label.append(output);
      Object.assign(input, {
        type: "range",
        min,
        max,
        step: "any",
        value: targets[i],
      });
      input.oninput = () => {
        targets[i] = Number(input.value);
        output.textContent =
          jaw && frame.units.gripper === "m"
            ? mm(targets[i])
            : targets[i].toFixed(3) + " rad";
      };
      input.oninput();
      panel.append(label, input);
    });
  }
  function fail(error) {
    running = false;
    busy = true;
    controls();
    el("Robot").disabled = false;
    el("Status").textContent = error.message;
    console.error(error);
  }
  async function reset(load = false) {
    running = false;
    busy = true;
    controls();
    el("Status").textContent = load ? "Loading physics…" : "Resetting…";
    scene = window.studioModels[el("Robot").value];
    try {
      let snapshot;
      if (load) {
        const bytes = Uint8Array.fromBase64
          ? Uint8Array.fromBase64(scene.data)
          : Uint8Array.from(atob(scene.data), (c) => c.charCodeAt(0));
        const stream = new Blob([bytes])
          .stream()
          .pipeThrough(new DecompressionStream("gzip"));
        snapshot = await worker.load(await new Response(stream).blob());
      } else snapshot = await worker.reset();
      targets = scene.target.slice();
      trace = [];
      busy = false;
      save(snapshot, targets.slice(), load);
      if (load) lens("");
      sliders();
      el("Hash").textContent = frame.modelHash;
      el("Source").textContent = scene.source;
      el("License").textContent = scene.license;
      el("Info").textContent =
        "Menagerie model compiled locally. Physics at " +
        scene.controlHz * scene.substeps +
        " Hz, controls at " +
        scene.controlHz +
        " Hz. Model SHA-256";
    } catch (error) {
      fail(error);
    }
  }
  async function advance() {
    if (busy || stepping || end()) return;
    stepping = true;
    const target = manual() ? targets.slice() : scene.demoTargets[frame.step];
    try {
      const result = await worker.step({ target });
      if (busy) return;
      save(result, target);
      if (end()) {
        running = false;
        refresh();
      }
    } catch (error) {
      fail(error);
    } finally {
      stepping = false;
    }
  }
  function tick(now) {
    if (running && !stepping && now >= due) {
      due =
        Math.max(now - 70, due) +
        1000 / (scene.controlHz * Number(el("Speed").value));
      advance();
    }
    requestAnimationFrame(tick);
  }
  el("Robot").onchange = () => reset(true);
  el("Mode").onchange = () => reset();
  el("Reset").onclick = () => reset();
  el("Step").onclick = advance;
  el("Run").onclick = async () => {
    if (end()) await reset();
    if (busy) return;
    running = !running;
    due = performance.now();
    refresh();
  };
  el("Export").onclick = () => {
    const blob = new Blob(
      [
        JSON.stringify({
          version: 1,
          engine: "MuJoCo 4.1.0 WASM",
          controlHz: scene.controlHz,
          states: trace,
        }),
      ],
      { type: "application/json" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = frame.robot + "-mujoco-" + frame.step + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) worker.dispose();
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && running) {
        running = false;
        refresh();
      }
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  // Readbacks for browser policies deliberately exclude the evaluator's object and contact data.
  function observe() {
    if (busy || !frame) throw Error("MuJoCo is unavailable or loading");
    const { robot, step, stamp, q, velocity, gripper, tcp } = frame;
    return structuredClone({ robot, step, stamp, q, velocity, gripper, tcp });
  }
  function requireIdle() {
    if (busy || stepping || running)
      throw Error("Pause and await the current MuJoCo command first");
  }
  window.armature.dynamics = {
    ready: reset(true).then(observe),
    observe,
    get limits() {
      return structuredClone(scene.limits);
    },
    async reset(robot = frame?.robot) {
      requireIdle();
      if (!["panda", "so101"].includes(robot))
        throw Error("Unknown bench robot");
      el("Robot").value = robot;
      el("Mode").value = "manual";
      await reset(robot !== frame.robot);
      return observe();
    },
    async step(command) {
      requireIdle();
      if (!manual())
        throw Error("Call dynamics.reset() before sending joint targets");
      if (
        !Array.isArray(command) ||
        command.length !== scene.limits.length ||
        scene.limits.some(
          ([min, max], i) =>
            !Number.isFinite(command[i]) ||
            command[i] < min ||
            command[i] > max,
        )
      )
        throw Error(
          "Expected one finite target per joint and gripper, within limits",
        );
      for (const [i, value] of command.entries()) {
        const input = el("Joint" + i);
        input.value = value;
        input.oninput();
      }
      await advance();
      return observe();
    },
  };
  requestAnimationFrame(tick);
})();
