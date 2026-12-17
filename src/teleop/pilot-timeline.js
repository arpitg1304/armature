const byId = (id) => document.getElementById(id);
export function installTimeline(toggle) {
  const panel = document.createElement("section");
  panel.id = "pilotTimeline";
  panel.hidden = true;
  panel.innerHTML =
    '<div class="pilotTop"><strong>Event timeline</strong><button id="pilotPlay">Pause</button></div><p>Jump to an event · elapsed time</p><div id="pilotEvents"></div>';
  byId("pilot").after(panel);
  byId("pilotPlay").onclick = toggle;
  let rows = [];
  return {
    show(events) {
      panel.hidden = false;
      rows = events.map((event) => {
        const button = document.createElement("button");
        button.dataset.event = event.type;
        button.textContent = (event.elapsedMs / 1000).toFixed(1) + " s";
        const label = document.createElement("strong");
        label.textContent =
          event.type +
          (event.part === null ? "" : " · Part " + (event.part + 1));
        button.append(label);
        button.title = "Command " + event.command + " · Tick " + event.tick;
        button.onclick = () => {
          const scrub = byId("scrub");
          scrub.value = event.tick;
          scrub.dispatchEvent(new Event("input"));
        };
        return { tick: event.tick, button };
      });
      byId("pilotEvents").replaceChildren(...rows.map((r) => r.button));
      if (!rows.length)
        byId("pilotEvents").textContent = "No grasp events recorded.";
    },
    update(tick, playing) {
      const current = rows.findLastIndex((row) => row.tick <= tick);
      rows.forEach(({ button }, i) => {
        if (button.ariaCurrent !== String(i === current))
          button.setAttribute("aria-current", String(i === current));
      });
      byId("pilotPlay").textContent = playing ? "Pause" : "Play";
    },
    hide() {
      panel.hidden = true;
      rows = [];
      byId("pilotEvents").replaceChildren();
    },
  };
}
