// Workspace view only: sensor camera calibration and recorded RGB are untouched.
export function createViewPresets({ read, write, getEnv }) {
  let previous = null;
  const restore = document.getElementById("restoreView");
  restore.disabled = true;
  const copy = (state) => ({ ...state, target: state.target.slice() });
  function apply(name) {
    const env = getEnv();
    const current = copy(read());
    const next = copy(current);
    next.cinema = false;
    const small = env.model.id === "so101";
    if (name === "fixture") {
      const project = env.config.composition;
      const block = project?.task.blocks?.find((b) => b.kind === "fasten");
      const fixture =
        project?.entities.find((e) => e.id === block?.target) ??
        project?.entities.find((e) => e.role === "fixture");
      const [x, y, z] = fixture?.position ?? env.tcp().toArray();
      next.target = [x + 0.025, y + 0.044, z + 0.025];
      next.azimuth = 1.12;
      next.inclination = 0.94;
      next.distance = fixture
        ? Math.max(0.56, 3.35 * Math.max(...fixture.dimensions) * fixture.scale)
        : 0.55;
    } else if (name === "gripper") {
      next.target = env.tcp().toArray();
      next.azimuth = 0.8;
      next.inclination = 1.08;
      next.distance = small ? 0.28 : 0.6;
    } else if (name === "product") {
      next.target = [-0.138, small ? 0.095 : 0.245, 0];
      next.azimuth = 1.175;
      next.inclination = 1.29;
      next.distance = small ? 0.92 : 1.62;
    } else if (name === "top") {
      next.target = [-0.08, 0, 0];
      next.azimuth = 0;
      next.inclination = 0.04;
      next.distance = small ? 1.15 : 2.7;
    } else {
      next.target = [-0.08, small ? 0.13 : 0.27, 0];
      next.azimuth = name === "front" ? Math.PI / 2 : 0.8;
      next.inclination = name === "front" ? 1.15 : 1.03;
      next.distance = name === "wide" ? 3.7 : env.model.cameraDistance;
    }
    previous ??= current; // Keep the view from before the first preset.
    write(next);
    restore.disabled = false;
  }
  const picker = document.getElementById("workspaceView");
  picker.onchange = () => {
    apply(picker.value);
    // This is a preset action, not an indicator of the current orbit position.
    // Reset so the same preset can be applied again after moving the camera.
    picker.value = "";
  };
  restore.onclick = () => {
    if (previous) write(previous);
    previous = null;
    restore.disabled = true;
  };
  return { apply };
}
