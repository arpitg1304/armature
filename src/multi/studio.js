import { createWorkcell, pairSequence } from "./workcell.js";
import { createView } from "./view.js";
import styles from "./studio.css";

export function openDualPanda(T) {
  document.title = "Dual Panda · Armature";
  const host = document.createElement("div");
  document.body.replaceChildren(
    host,
    document.getElementById("third-party-notices"),
  );
  const root = host.attachShadow({ mode: "open" });
  const axes = ["X", "Y", "Z"];
  root.innerHTML = `<style>${styles}</style>
 <header><strong>ARMATURE</strong><b>/</b> Dual Panda <a href="?">← Studio</a></header>
 <main>
 <section>
 <canvas aria-label="Two Panda robots on the industrial workbench"></canvas>
 <div class="toolbar"><select aria-label="Display quality"><option value="photoreal">Photoreal</option><option value="studio">Studio</option><option value="performance">Performance</option></select><button id="fit">Fit view</button></div>
 <small>Drag to orbit · Scroll to zoom</small>
 </section>
 <footer><div><span id="phase" role="status">Ready for motion</span><output id="distance"></output></div><button id="run" class="primary">▶ Run paired demo</button><button id="stop" title="Stop both arms (Esc)" disabled>■ Stop</button></footer>
 </main>
 <aside>
 <div class="caption">MANUAL CONTROL</div>
 <div class="row"><button id="left">●　Left arm</button><button id="right">●　Right arm</button></div>
 <h2>Tool position <span>mm</span></h2>
 <p>World coordinates · Y is up</p>
 <form>
 ${axes.map((a, i) => `<label>${a}<input type="number" step="any" required aria-label="${a} millimeters"><button type="button" data-axis="${i}" data-step="-25" aria-label="Decrease ${a}">−</button><button type="button" data-axis="${i}" data-step="25" aria-label="Increase ${a}">+</button></label>`).join("")}
 <p>Jog by 25 mm or enter a target.</p>
 <button class="primary">Move to target</button></form>
 <h2>Gripper <output id="width"></output></h2>
 <div class="row"><button id="open">Open</button><button id="close">Close</button></div>
 <hr>
 <button id="home">Home selected arm</button><button id="reset">Home both arms</button>
 <p>Kinematic preview only. Checks tool height and separation. No link collisions, object contacts or grasp physics.</p>
 </aside>`;
  const $ = (s) => root.querySelector(s);
  const inputs = [...root.querySelectorAll("input")];
  const cell = createWorkcell(T);
  let active = "left",
    queue = [],
    frame = null,
    last = 0;
  const view = createView(T, cell, $("canvas"), drawSoon);
  function drawSoon() {
    frame ??= requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = null;
    if (cell.moving) {
      cell.advance(Math.min(0.1, (now - last) / 1000));
      last = now;
      if (!cell.moving) {
        if (queue.length) next();
        else status("Motion complete");
      }
      sync();
      if (cell.moving) drawSoon();
    }
    view.draw();
  }
  function status(message, error = false) {
    $("#phase").textContent = message;
    $("#phase").classList.toggle("error", error);
  }
  function sync() {
    const { position, width } = cell.read(active);
    inputs.forEach(
      (input, i) => (input.value = Math.round(position[i] * 1000)),
    );
    $("#width").textContent = Math.round(width * 1000) + " mm";
    const left = cell.read("left").position,
      right = cell.read("right").position;
    $("#distance").textContent =
      Math.round(Math.hypot(...left.map((x, i) => x - right[i])) * 1000) +
      " mm between tools";
    for (const element of root.querySelectorAll("aside button,input,#run"))
      element.disabled = cell.moving;
    $("#stop").disabled = !cell.moving;
    for (const id of cell.arms.keys())
      $("#" + id).setAttribute("aria-pressed", id === active);
    $("aside").className = active;
  }
  function next() {
    const [label, commands] = queue.shift();
    try {
      cell.move(commands);
      status(label);
      last = performance.now();
      drawSoon();
    } catch (error) {
      queue = [];
      status(error.message, true);
    }
    sync();
  }
  function start(steps) {
    queue = steps;
    next();
  }
  function manual(command) {
    start([
      [
        active === "left" ? "Moving left arm" : "Moving right arm",
        [{ id: active, ...command }],
      ],
    ]);
  }
  for (const id of cell.arms.keys())
    $("#" + id).onclick = () => {
      active = id;
      sync();
    };
  for (const button of root.querySelectorAll("[data-axis]"))
    button.onclick = () => {
      const position = cell.read(active).position;
      position[button.dataset.axis] += Number(button.dataset.step) / 1000;
      manual({ position });
    };
  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (!cell.moving)
      manual({ position: inputs.map((input) => input.valueAsNumber / 1000) });
  };
  $("#home").onclick = () => manual({ home: true });
  $("#reset").onclick = () =>
    start([
      [
        "Returning home",
        [...cell.arms.keys()].map((id) => ({ id, home: true })),
      ],
    ]);
  $("#open").onclick = () => manual({ width: 0.08 });
  $("#close").onclick = () => manual({ width: 0 });
  $("#fit").onclick = view.fit;
  $("#run").onclick = () => {
    const steps = pairSequence();
    start(
      steps.map(([label, commands], i) => [
        i + 1 + " / " + steps.length + " · " + label,
        commands,
      ]),
    );
  };
  $("#stop").onclick = () => {
    queue = [];
    cell.stop();
    status("Stopped at current pose");
    sync();
  };
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") $("#stop").click();
  });
  const quality = $("select");
  quality.onchange = () => (quality.value = view.quality(quality.value));
  quality.onchange();
  sync();
}
