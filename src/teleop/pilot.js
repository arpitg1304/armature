// One command at a time. The regular Teach controller still owns IK and limits.
export function createPilot({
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
    <div class="pilotPose">${["X", "Y", "Z"].map((axis) => `<div>${axis} <output></output></div>`).join("")}</div>
    <div class="pilotSteps" role="group" aria-label="Step distance">
      ${[1, 5, 10].map((mm) => `<button data-mm="${mm}" aria-pressed="${mm === 10}">${mm} mm</button>`).join("")}
    </div>
    <div class="pilotPad" role="group" aria-label="Move the tool">
      <button data-axis="0" data-sign="-1">−X</button>
      <button data-axis="1" data-sign="1">↑ +Y</button>
      <button data-axis="2" data-sign="-1">−Z</button>
      <button data-axis="0" data-sign="1">+X</button>
      <button data-axis="1" data-sign="-1">↓ −Y</button>
      <button data-axis="2" data-sign="1">+Z</button>
    </div>
    <div class="pilotTitle"><strong>Gripper <span id="pilotJaw"></span></strong><span id="pilotContact"></span></div>
    <div class="fieldPair"><button data-grip="open">Open</button><button data-grip="close">Close</button></div>
    <button id="pilotStop" class="wide demoStop">Pause · Esc</button>`;
  panel.querySelector("#demoControlBody").before(root);
  const steps = root.querySelectorAll("[data-mm]");
  const commands = root.querySelectorAll("[data-axis],[data-grip]");
  const outputs = root.querySelectorAll("output");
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
      current.training || current.replay || robot.terminated || robot.truncated;
    root.querySelector("#pilotState").textContent =
      robot.terminated || robot.truncated
        ? "Finished"
        : blocked
          ? "Unavailable"
          : current.running
            ? "Moving"
            : "Paused";
    for (const button of commands)
      button.disabled = Boolean(blocked || current.running);
  }
  for (const button of commands)
    button.onclick = () => {
      if (motion || state().running || panel.hidden || root.hidden) return;
      const { axis, sign, grip: jaw } = button.dataset;
      try {
        start();
        const origin = env().tcp().clone();
        motion = {
          origin,
          axis,
          sign,
          jaw,
          remaining: jaw ? 0 : distance,
          ticks: 0,
        };
        if (jaw) grip(jaw === "open");
        message(
          jaw
            ? "Adjusting gripper…"
            : `Moving ${distance} mm along ${"XYZ"[axis]}…`,
        );
        refresh();
      } catch (error) {
        message(error.message);
      }
    };
  root.querySelector("#pilotStop").onclick = () =>
    pause("Paused. Choose a new move.");
  function input() {
    const translation = [0, 0, 0];
    if (motion?.remaining) {
      const step = Math.min(2, motion.remaining);
      translation[motion.axis] = (motion.sign * step) / 2;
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
      ++motion.ticks < (jaw ? 48 : 30) &&
      !error &&
      !robot.terminated &&
      !robot.truncated &&
      (remaining ||
        !settled ||
        motion.ticks < 3 ||
        (jaw === "open" && robot.stable > 0))
    )
      return;
    const delta = robot.tcp().clone().sub(origin).toArray();
    const result = jaw
      ? "Gripper command finished"
      : `${"XYZ"[axis]} moved ${(delta[axis] * 1000).toFixed(1)} mm`;
    if (robot.config.pilotTransfer && robot.terminated) {
      pause(
        "Transfer complete. Cube settled in the zone with the gripper open.",
      );
    } else if (robot.truncated) {
      pause("Trial ended. Reset to retry.");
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
    cancel() {
      motion = null;
    },
    get moving() {
      return !!motion;
    },
  };
}
