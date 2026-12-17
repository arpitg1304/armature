// The preview legend follows the rendered frame. Sensor pixels and recordings
// stay unchanged even with a custom camera mount or a rotated wrist.
function direction(matrix, offset) {
  const v = matrix.slice(offset, offset + 3);
  const axis = v.findIndex((component) => Math.abs(component) >= 0.92);
  return axis < 0 ? "angled" : (v[axis] < 0 ? "−" : "+") + "XYZ"[axis];
}

export function previewLegend(frame, tick, running) {
  const age = frame ? tick - frame.tick : Infinity;
  const stale = age < 0 || age > (running ? 6 : 0);
  if (stale) return { stale, text: "Stale frame" };
  const matrix = frame.orientation;
  return {
    stale,
    text: `→ ${direction(matrix, 0)}  ↑ ${direction(matrix, 4)}`,
  };
}

export function createPilotViews() {
  const cameras = ["overhead", "wrist"].map((id) => {
    const canvas = document.getElementById(id + "Feed");
    const legend = document.createElement("small");
    legend.className = "pilotLegend";
    canvas.parentElement.append(legend);
    return { canvas, legend };
  });
  return (frames, tick, running) => {
    for (const { canvas, legend } of cameras) {
      const frame = frames.get(canvas.id);
      const { stale, text } = previewLegend(frame, tick, running);
      const label = stale ? text : `${text} · t${frame.tick}`;
      if (legend.textContent !== label) legend.textContent = label;
      legend.classList.toggle("stale", stale);
    }
  };
}

export function transferFeedback(robot) {
  const gap = robot.distance() * 1000;
  if (robot.terminated)
    return ["Transfer complete", "Released and stable for 15 ticks"];
  if (robot.truncated) return ["Transfer ended", "Reset to try again"];
  if (robot.stable > 0)
    return ["Checking release", `Stable for ${robot.stable} / 15 ticks`];
  if (robot.grasped) {
    if (gap < 18)
      return ["Release the cube", "Open the gripper and let the cube settle"];
    const { x, y, z } = robot.objects[0].position;
    const [gx, , gz] = robot.goals[0];
    if (Math.hypot(x - gx, z - gz) < 0.018)
      return [
        "Lower the cube",
        "Over the square · Lower with −Y before release",
      ];
    if (y < 0.045)
      return ["Lift the cube", "Both fingers in contact · +Y raises the tool"];
    return [
      "Move to the square",
      "Both fingers in contact · Lower before release",
    ];
  }
  if (!robot.isOpen)
    return ["Check the grip", "No two-finger contact · Open and realign"];
  if (gap < 18)
    return ["Check placement", "Wait for the cube to settle in the square"];
  return ["Pick up the cube", "Align over the cube · Lower with −Y · Close"];
}
