// Older Pilot traces contain only a bilateral contact flag. Infer the nearest
// part at contact onset and keep its identity until the fingers lose contact.
function nearest(frame) {
  const p = frame["observation.object_positions"];
  const [x, y, z] = frame["observation.tcp"];
  let index = -1,
    best = Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const d = Math.hypot(p[i] - x, p[i + 1] - y, p[i + 2] - z);
    if (d < best) {
      best = d;
      index = i / 3;
    }
  }
  return index;
}

export function analyzePilot(run) {
  const { frames, commands, elapsedMs } = run;
  const events = [],
    pending = new Set();
  const height = (i, part) =>
    frames[i]["observation.object_positions"][part * 3 + 1];
  let held = -1,
    startHeight = 0,
    command = 0,
    drops = 0,
    recoveries = 0;
  for (let i = 1; i < frames.length; i++) {
    while (command + 1 < commands.length && commands[command + 1].tick < i)
      command++;
    const c = commands[command];
    const frame = frames[i];
    const next = frame["observation.grasped"][0]
      ? (frame.graspIndex ?? (held >= 0 ? held : nearest(frame)))
      : -1;
    function mark(type, part) {
      const fraction = (i - c.tick) / Math.max(1, c.endTick - c.tick);
      events.push({
        type,
        part,
        tick: i,
        command: command + 1,
        elapsedMs: Math.round(c.elapsedMs + fraction * (c.endMs - c.elapsedMs)),
      });
    }
    if (held !== next && held >= 0) {
      // Require a measured fall after loss. Opening on a later command
      // cannot turn an earlier loss into an intentional release.
      let type = c.kind === "open" ? "release" : "contact loss";
      if (type === "contact loss") {
        for (let j = i; j < Math.min(i + 12, frames.length); j++) {
          if (frames[j]["observation.grasped"][0]) break;
          if (height(i - 1, held) - height(j, held) >= 0.008) {
            type = "drop";
            drops++;
            pending.add(held);
            break;
          }
        }
      }
      mark(type, held);
    }
    if (next >= 0 && next !== held) {
      startHeight = height(i, next);
      mark(pending.has(next) ? "regrasp" : "grasp", next);
    }
    held = next;
    if (
      held >= 0 &&
      pending.has(held) &&
      height(i, held) - startHeight >= 0.01
    ) {
      mark("recovery", held);
      pending.delete(held);
      recoveries++;
    }
    if (
      i === c.endTick &&
      c.kind === "close" &&
      !c.contact &&
      c.reason === "done"
    )
      mark("missed grasp", null);
  }
  const activeMs = commands.reduce((sum, c) => sum + c.endMs - c.elapsedMs, 0);
  const errors = run.grade.errorsMm;
  return {
    events,
    submissions: commands.filter(
      (c) => c.source !== "console" || c.batchStep === 1,
    ).length,
    drops,
    recoveries,
    recoveryRate: drops ? recoveries / drops : null,
    activeMs,
    betweenMs: Math.max(0, elapsedMs - activeMs),
    activeFraction: elapsedMs ? activeMs / elapsedMs : null,
    commandsPerPart:
      run.outcome === "passed" ? commands.length / errors.length : null,
    meanErrorMm: errors.reduce((a, b) => a + b, 0) / errors.length,
    interventionsPer100Commands: commands.length
      ? (100 * run.interventions) / commands.length
      : null,
  };
}
