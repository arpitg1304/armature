// One command at a time. The regular Teach controller still owns IK and limits.
export function createPilot({
  getPilotLab,
  panel,
  env,
  state,
  start,
  pause,
  message,
  grip,
}) {
  const root = document.createElement("section");
  root.id = "pilot";
  root.hidden = true;
  root.innerHTML = `
    <div class="pilotTitle"><strong>World axes · mm</strong><span id="pilotState">Paused</span></div>
    <form id="pilotQuick">
      <input id="pilotXYZ" aria-label="XYZ in mm, one axis, open or close" autocomplete="off" spellcheck="false" placeholder="X Y Z mm · Y80 · C · O" required>
      <button type="submit" class="primary">Go</button>
      <select id="pilotRate" aria-label="Simulation speed" title="Simulation speed"><option value="1">1×</option><option value="4" selected>4×</option></select>
    </form>
    <div class="pilotSteps" role="group" aria-label="Step distance in millimetres">
      ${[1, 5, 10, 50, 100].map((mm) => `<button data-mm="${mm}" aria-label="${mm} mm step" aria-pressed="${mm === 10}">${mm}</button>`).join("")}
    </div>
    <div class="pilotPad">
      ${["X", "Y", "Z"]
        .map(
          (name, i) => `
        <form class="pilotRow" aria-label="${name} axis">
          <label for="pilot${name}">${name} <output></output></label>
          <button type="button" data-axis="${i}" data-sign="-1">−${name}</button>
          <button type="button" data-axis="${i}" data-sign="1">+${name}</button>
          <input id="pilot${name}" type="number" step="any" placeholder="To mm" required aria-label="${name} destination in millimetres">
          <button type="submit" aria-label="Go to ${name} destination">Go</button>
        </form>`,
        )
        .join("")}
    </div>
    <div class="pilotTitle"><strong>Gripper <span id="pilotJaw"></span></strong><span id="pilotContact"></span></div>
    <div class="fieldPair"><button data-grip="open">Open</button><button data-grip="close">Close</button></div>
    <button id="pilotStop" class="wide demoStop">Pause · Esc</button>`;
  panel.querySelector("#demoControlBody").before(root);
  const steps = root.querySelectorAll("[data-mm]");
  const commands = root.querySelectorAll("[data-axis],[data-grip]");
  const controls = root.querySelectorAll("button:not(#pilotStop),input");
  const outputs = root.querySelectorAll("output");
  let commandCount = 0,
    startedAt = null,
    endedAt = null;
  let distance = 10,
    motion = null;
  for (const button of steps)
    button.onclick = () => {
      distance = Number(button.dataset.mm);
      for (const item of steps)
        item.setAttribute("aria-pressed", String(item === button));
    };
  function refresh() {
    if (root.hidden || panel.hidden) return;
    const robot = env();
    const position = robot.tcp().toArray();
    outputs.forEach(
      (out, i) =>
        (out.value = (Math.round(position[i] * 10000) / 10).toFixed(1)),
    );
    root.querySelector("#pilotJaw").textContent =
      robot.model.jawType === "revolute"
        ? robot.q[robot.n].toFixed(2) + " rad"
        : (robot.q[robot.n] * 1000).toFixed(1) + " mm";
    root.querySelector("#pilotContact").textContent = robot.grasped
      ? "Both fingers in contact"
      : "No bilateral grasp";
    const current = state();
    const blocked =
      getPilotLab()?.closed ||
      current.training ||
      current.replay ||
      robot.terminated ||
      robot.truncated;
    const status =
      robot.terminated || robot.truncated
        ? "Finished"
        : blocked
          ? "Unavailable"
          : current.running
            ? "Moving"
            : "Paused";
    if (getPilotLab()?.closed || robot.terminated || robot.truncated)
      endedAt ??= performance.now();
    const seconds = ((endedAt ?? performance.now()) - startedAt) / 1000;
    root.querySelector("#pilotState").textContent = commandCount
      ? `${commandCount} cmd · ${seconds.toFixed(1)} s · ${status}`
      : status;
    for (const button of controls)
      button.disabled = Boolean(
        blocked || (current.running && button !== quick),
      );
  }
  for (const button of commands)
    button.onclick = () => {
      const { axis, sign, grip: jaw } = button.dataset;
      move(Number(axis), jaw ? 0 : Number(sign) * distance, jaw, "button");
    };
  root.querySelectorAll(".pilotRow").forEach((form, axis) => {
    form.onsubmit = (event) => {
      event.preventDefault();
      const field = form.querySelector("input");
      const delta = field.valueAsNumber - env().tcp().toArray()[axis] * 1000;
      if (move(axis, delta, null, "destination")) field.value = "";
    };
  });
  const quick = root.querySelector("#pilotXYZ");
  const rate = root.querySelector("#pilotRate");
  quick.title =
    "Absolute X Y Z in mm · Y is up · C closes · O opens · Enter to move";
  root.querySelector("#pilotQuick").onsubmit = (event) => {
    event.preventDefault();
    if (motion || state().running) return;
    const text = quick.value.trim().toLowerCase();
    const point = env()
      .tcp()
      .toArray()
      .map((v) => v * 1000);
    const single = text.match(/^([xyz])\s*([+-]?(?:\d+\.?\d*|\.\d+))$/);
    const jaw = /^(c|close)$/.test(text)
      ? "close"
      : /^(o|open)$/.test(text)
        ? "open"
        : null;
    let accepted;
    if (jaw) accepted = move(null, 0, jaw, "quick");
    else if (single) {
      const axis = "xyz".indexOf(single[1]);
      accepted = move(axis, Number(single[2]) - point[axis], null, "quick");
    } else {
      const fields = text.split(/\s*,\s*|\s+/);
      if (
        fields.length !== 3 ||
        !fields.every((v) => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v))
      ) {
        message(
          "Enter X Y Z in mm, one axis like Y80, C to close or O to open.",
        );
        return;
      }
      const offset = fields.map((v, i) => Number(v) - point[i]);
      accepted = move(null, Math.hypot(...offset), null, "quick", offset);
    }
    if (accepted) quick.value = "";
    else quick.select();
    quick.focus({ preventScroll: true });
  };
  function move(axis, delta, jaw, source, offset) {
    if (
      getPilotLab()?.closed ||
      motion ||
      state().running ||
      panel.hidden ||
      root.hidden
    )
      return false;
    if (!Number.isFinite(delta) || Math.abs(delta) > 400) {
      message("Choose a destination within 400 mm of the current position.");
      return false;
    }
    if (!jaw && Math.abs(delta) < 0.05) {
      message("Already at that position.");
      return false;
    }
    try {
      start();
      startedAt ??= performance.now();
      commandCount++;
      const origin = env().tcp().clone();
      motion = {
        origin,
        axis,
        direction: offset
          ? offset.map((v) => v / delta)
          : [0, 1, 2].map((i) => (axis === i ? Math.sign(delta) : 0)),
        jaw,
        carrying: env().grasped,
        ramp:
          env().config.pilotChallenge === "peg" && env().grasped
            ? Math.max(
                12,
                Math.ceil(
                  Math.abs(delta) /
                    ((offset ? offset[1] < 0 : axis === 1 && delta < 0)
                      ? 1
                      : 2),
                ),
              )
            : 0,
        distance: Math.abs(delta),
        remaining: Math.abs(delta),
        ticks: 0,
      };
      getPilotLab()?.begin({
        source,
        simulationRate: Number(rate.value),
        kind: jaw || "move",
        ...(jaw
          ? {}
          : offset
            ? {
                axis: "XYZ",
                deltaMm: offset,
                targetMm: offset.map((v, i) => origin.toArray()[i] * 1000 + v),
              }
            : {
                axis: "XYZ"[axis],
                deltaMm: delta,
                targetMm: origin.toArray()[axis] * 1000 + delta,
              }),
      });
      if (jaw) grip(jaw === "open");
      message(
        jaw
          ? "Adjusting gripper…"
          : offset
            ? "Moving straight to XYZ…"
            : `Moving ${"XYZ"[axis]} to ${(origin.toArray()[axis] * 1000 + delta).toFixed(1)} mm…`,
      );
      refresh();
      return true;
    } catch (error) {
      pause(error.message);
      return false;
    }
  }
  root.querySelector("#pilotStop").onclick = () =>
    pause("Paused. Choose a new move.");
  function input() {
    const translation = [0, 0, 0];
    if (motion?.remaining) {
      // Use a slower approach and preserve the original speed while carrying.
      let step =
        !motion.carrying && motion.remaining > 20
          ? 4
          : Math.min(2, motion.remaining);
      if (motion.ramp) {
        const f = Math.min(1, (motion.ticks + 1) / motion.ramp);
        step =
          motion.remaining - motion.distance * (1 - f) * (1 - f) * (1 + 2 * f);
      }
      motion.direction.forEach((v, i) => (translation[i] = (v * step) / 4));
      motion.remaining -= step;
    }
    return {
      device: "pilot",
      enabled: true,
      fine: false,
      translation,
      rotation: [0, 0, 0],
    };
  }
  function afterStep(error) {
    if (!motion) return;
    const robot = env();
    const { origin, axis, jaw, remaining } = motion;
    const settled = robot.q.every(
      (v, i) => Math.abs(v - robot.target[i]) < 0.0001,
    );
    if (
      ++motion.ticks < (jaw ? 48 : Math.max(225, motion.ramp + 20)) &&
      !error &&
      !robot.terminated &&
      !robot.truncated &&
      (remaining ||
        !settled ||
        motion.ticks < 3 ||
        (robot.stable > 0 && robot.stable < 15))
    )
      return;
    const delta = robot.tcp().clone().sub(origin).toArray();
    const result = jaw
      ? "Gripper command finished"
      : axis === null
        ? `XYZ moved ${(Math.hypot(...delta) * 1000).toFixed(1)} mm`
        : `${"XYZ"[axis]} moved ${(delta[axis] * 1000).toFixed(1)} mm`;
    motion = null;
    getPilotLab()?.endCommand(error || (settled ? "done" : "step limit"));
    if (robot.config.pilotTransfer && robot.terminated) {
      pause(
        "Transfer complete. Cube settled in the zone with the gripper open.",
      );
    } else if (robot.truncated) {
      pause("Trial ended. Reset to retry.");
    } else if (getPilotLab()?.closed) {
      pause("Attempt ended. Open the report or reset to try again.");
    } else if (jaw === "close" && !robot.grasped && !error) {
      pause(
        "No two-finger contact. Open the gripper and check alignment and height.",
      );
    } else {
      pause(
        error || result + (settled ? ". Paused." : ". Step limit reached."),
      );
    }
    refresh();
  }
  return {
    root,
    refresh,
    input,
    afterStep,
    reset() {
      motion = null;
      commandCount = 0;
      startedAt = endedAt = null;
      for (const field of root.querySelectorAll("input")) field.value = "";
    },
    cancel() {
      if (motion) getPilotLab()?.endCommand("interrupted");
      motion = null;
    },
    get rate() {
      return Number(rate.value);
    },
    get moving() {
      return !!motion;
    },
  };
}
