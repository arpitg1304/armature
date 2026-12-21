import { workcellPreview } from "../scenes/workcell-parts.js";
import { filterLibrary, libraryIndex } from "./library-catalog.js";
import { LIBRARY } from "./library.js";

const millimetres = (n) => Math.round(n * 10000) / 10;
const dimensions = (spec) => spec.dims.map(millimetres).join(" × ") + " mm";
const initialAngle = Math.PI / 5;

// Orthographic thumbnails share the catalogue's collision geometry. Using
// Canvas2D here avoids allocating a GPU context for each item in a long list.
function drawProxy(canvas, spec, angle = initialAngle) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width,
    h = canvas.height;
  const [x, y, z] = spec.dims;
  const sin = Math.sin(angle),
    cos = Math.cos(angle);
  const up = 0.51,
    front = Math.sqrt(1 - up * up);
  const rounded = spec.radius != null;
  const width = rounded ? x : Math.abs(x * cos) + Math.abs(z * sin);
  const depth = rounded ? z : Math.abs(x * sin) + Math.abs(z * cos);
  const height = spec.kind === "sphere" ? y : front * y + up * depth;
  const scale = Math.min((w * 0.78) / width, (h * 0.76) / height);
  const project = (x, y, z) => [
    x * cos - z * sin,
    (x * sin + z * cos) * up - y * front,
  ];
  const shade = (color, value) => {
    const rgb = parseInt(color.slice(1), 16);
    return (
      "rgb(" +
      [16, 8, 0]
        .map((shift) => {
          const c = (rgb >> shift) & 255;
          return Math.round(
            value > 0 ? c + (255 - c) * value : c * (1 + value),
          );
        })
        .join(",") +
      ")"
    );
  };
  const ramp = (gradient, color, stops) => {
    for (const [at, amount] of stops)
      gradient.addColorStop(at, shade(color, amount));
    return gradient;
  };
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(scale, scale);
  ctx.lineWidth = 1.2 / scale;
  ctx.lineJoin = "round";

  ctx.save();
  ctx.translate(0, height * 0.43);
  ctx.scale(Math.max(width * 0.69, height * 0.28), height * 0.22);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, "#02080dd0");
  shadow.addColorStop(1, "#02080d00");
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();

  const r = spec.radius;
  if (spec.kind === "sphere") {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.fillStyle = ramp(
      ctx.createRadialGradient(
        -r * 0.36,
        -r * 0.52,
        0,
        -r * 0.15,
        -r * 0.17,
        r * 1.23,
      ),
      spec.color,
      [
        [0, 0.56],
        [0.29, 0.18],
        [0.5, -0.04],
        [0.86, -0.53],
        [1, -0.25],
      ],
    );
    ctx.fill();
  } else if (spec.kind === "cylinder") {
    const top = (front * y) / 2;
    ctx.beginPath();
    ctx.ellipse(0, top, r, r * up, 0, 0, Math.PI);
    ctx.lineTo(-r, -top);
    ctx.lineTo(r, -top);
    ctx.closePath();
    ctx.fillStyle = ramp(ctx.createLinearGradient(-r, 0, r, 0), spec.color, [
      [0, -0.22],
      [0.2, 0.2],
      [0.5, -0.07],
      [0.85, -0.45],
      [1, -0.28],
    ]);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -top, r, r * up, 0, 0, 2 * Math.PI);
    ctx.fillStyle = ramp(
      ctx.createLinearGradient(0, -top - r * up, 0, -top + r * up),
      spec.color,
      [
        [0, 0.4],
        [1, 0.08],
      ],
    );
    ctx.fill();
    ctx.strokeStyle = "#ffffff66";
    ctx.stroke();
  } else {
    const direction = [Math.sign(sin) || 1, 1, Math.sign(cos) || 1];
    const boxes = spec.parts ?? [{ size: spec.dims, offset: [0, 0, 0] }];
    // Draw the most distant components first. A simple centre-depth sort
    // would cover the insides of long trays with their rear wall.
    const pending = new Set(boxes);
    function paint(box) {
      if (!pending.delete(box)) return;
      const { size, offset, color = spec.color } = box;
      for (const other of pending) {
        const separation = direction.map(
          (d, i) => (offset[i] - other.offset[i]) * d,
        );
        const extent = size.map((s, i) => (s + other.size[i]) / 2 - 1e-8);
        if (
          separation.some((n, i) => n >= extent[i]) &&
          !separation.some((n, i) => n <= -extent[i])
        )
          paint(other);
      }
      function face(axis, light) {
        const points = [
          [-1, -1],
          [-1, 1],
          [1, 1],
          [1, -1],
        ].map(([a, b]) => {
          const k = [];
          k[axis] = direction[axis];
          k[(axis + 1) % 3] = a;
          k[(axis + 2) % 3] = b;
          return project(...k.map((n, i) => offset[i] + (n * size[i]) / 2));
        });
        const ys = points.map((p) => p[1]);
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const p of points.slice(1)) ctx.lineTo(...p);
        ctx.closePath();
        ctx.fillStyle = ramp(
          ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys)),
          color,
          [
            [0, light + 0.075],
            [1, light - 0.09],
          ],
        );
        ctx.fill();
        ctx.strokeStyle = axis === 1 ? "#ffffff4d" : "#0c1a243d";
        ctx.stroke();
      }
      face(0, sin * cos > 0 ? -0.36 : -0.08);
      face(2, sin * cos > 0 ? -0.08 : -0.36);
      face(1, 0.22);
    }
    for (const box of boxes) paint(box);
  }
  ctx.restore();
}

const template = `
<style>
#sceneLibrary{--line:#30414e;--muted:#a9becb;--lime:#c3ef74;border:1px solid #435865;border-radius:17px;padding:0;width:min(1100px,95vw);height:min(770px,92dvh);max-width:none;max-height:none;background:#101920;color:#edf4f6;box-shadow:0 26px 100px #000a;overflow:hidden;font:13px/1.45 system-ui,sans-serif;color-scheme:dark}
#sceneLibrary[open]{display:flex;flex-direction:column}
#sceneLibrary::backdrop{background:#060e15bf;backdrop-filter:blur(6px)}
#sceneLibrary button,#sceneLibrary select,#librarySearch{border:1px solid #3d505c;border-radius:8px;min-height:38px;padding:8px 12px;color:inherit;background:#1f2e39;font:600 13px system-ui}
#sceneLibrary button:hover{background:#293e4c;border-color:#7794a4}
#sceneLibrary button:focus-visible,#sceneLibrary select:focus-visible,#librarySearch:focus-visible{outline:2px solid var(--lime);outline-offset:2px}
#sceneLibrary .libTop,#sceneLibrary .libFilters{display:flex;align-items:center;gap:14px;padding:18px 22px}
#sceneLibrary .libTop{background:#17242d;border-bottom:1px solid var(--line)}
#sceneLibrary h2{margin:0;color:inherit;font:650 21px/1.3 system-ui;letter-spacing:-.4px;text-transform:none}
#sceneLibrary .libKicker{font:650 10px ui-monospace,monospace;letter-spacing:.13em;text-transform:uppercase;color:var(--lime);margin-bottom:5px}
#sceneLibrary #libraryClose{margin-left:auto;font-size:19px;line-height:1;padding:0;width:38px}
#sceneLibrary .libFilters{border-bottom:1px solid var(--line)}
#sceneLibrary .libFind{position:relative;flex:1;margin:0;min-width:0}
#sceneLibrary .libFind svg{position:absolute;top:12px;left:12px;color:var(--muted);pointer-events:none}
#sceneLibrary #librarySearch{width:100%;height:42px;background:#0c141a;padding-left:38px;font-weight:400}
#sceneLibrary #librarySearch::placeholder{color:#99aeba}
#sceneLibrary #libraryCategory{width:auto;max-width:26%;height:42px}
#sceneLibrary .libRoles{display:flex;gap:3px;border:1px solid var(--line);padding:3px;border-radius:10px;background:#0c141a}
#sceneLibrary .libRoles button{min-height:34px;padding:6px 14px;border-color:transparent;background:none;color:#adc0cc}
#sceneLibrary .libRoles button:hover{background:#23313c}
#sceneLibrary .libRoles button[aria-pressed=true]{background:#2c4137;color:var(--lime);border-color:#496553}
#sceneLibrary .libBody{display:grid;grid-template-columns:minmax(0,1fr) 310px;flex:1;min-height:0}
#sceneLibrary .libResults{display:flex;flex-direction:column;min-height:0;min-width:0}
#sceneLibrary .libSummary{display:flex;justify-content:space-between;padding:14px 22px 3px;gap:8px;align-items:center;color:var(--muted);font-size:12px}
#sceneLibrary #libraryCount{color:#d3e0e8;font-weight:600}
#sceneLibrary #libraryGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(156px,1fr));grid-auto-rows:max-content;align-content:start;gap:12px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#425563 transparent;padding:12px 20px 20px;scroll-padding:10px}
#sceneLibrary [data-library-id]{display:flex;align-items:flex-start;flex-direction:column;padding:0 12px 11px;text-align:left;background:#18252e;border:1px solid #2b3b46;border-radius:11px;min-width:0;position:relative}
#sceneLibrary [data-library-id]:hover{background:#213341;border-color:#6c8696}
#sceneLibrary [data-library-id][aria-pressed=true]{background:#1b302d;border-color:var(--lime);box-shadow:inset 0 0 0 .5px var(--lime)}
#sceneLibrary [data-library-id][aria-pressed=true]::after{content:"✓";position:absolute;top:8px;right:8px;width:18px;line-height:18px;text-align:center;border-radius:50%;color:#172510;background:var(--lime)}
#sceneLibrary [data-library-id] canvas{width:100%;height:auto;aspect-ratio:1.52;align-self:center}
#sceneLibrary [data-library-id] strong{font-size:13px;font-weight:600;overflow-wrap:anywhere}
#sceneLibrary [data-library-id] small{font-size:11px;font-weight:400;color:var(--muted);margin-top:4px;font-variant-numeric:tabular-nums}
#sceneLibrary .libInspect{background:#17242d;border-left:1px solid var(--line);display:flex;flex-direction:column;padding:20px;min-height:0;overflow:auto;overscroll-behavior:contain}
#sceneLibrary .libStage{border:1px solid #324854;background:radial-gradient(#8ab0c51f .8px,transparent 1px) center/14px 14px,radial-gradient(ellipse at 50% 50%,#253c4b,#11202a);border-radius:12px;position:relative;padding:12px;margin:0 0 18px}
#sceneLibrary #libraryPreview{display:block;width:100%;height:auto;touch-action:none;cursor:grab;outline-offset:3px}
#sceneLibrary #libraryPreview:active{cursor:grabbing}
#sceneLibrary .libHint{font-size:11px;text-align:center;color:var(--muted)}
#sceneLibrary #libraryName{font-size:20px;font-weight:650;line-height:1.2;margin:4px 0}
#sceneLibrary #libraryId{font:12px/1.6 ui-monospace,monospace;color:var(--muted);overflow-wrap:anywhere;user-select:all}
#sceneLibrary dl{margin:14px 0 18px}
#sceneLibrary dl div{display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid var(--line);padding:9px 0}
#sceneLibrary #librarySpecs:has(div:nth-child(5)){margin:8px 0 12px}
#sceneLibrary #librarySpecs:has(div:nth-child(5)) div{padding:5px 0}
#sceneLibrary dt{font-size:12px;color:var(--muted)}
#sceneLibrary dd{font-size:12px;margin:0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
#sceneLibrary #libraryAdd{background:var(--lime);color:#15220b;border:none;min-height:44px;margin-top:auto;width:100%;font-size:14px}
#sceneLibrary #libraryAdd:hover{background:#d5fa94}
#sceneLibrary #libraryEmpty{margin:auto;padding:25px;color:var(--muted);text-align:center}
#sceneLibrary #libraryClear{display:block;margin:12px auto}
#sceneLibrary #libraryError{color:#ffb295;grid-column:1/-1;margin-bottom:8px}
#sceneLibrary [hidden]{display:none!important}
@media(min-width:721px) and (max-height:825px){
#sceneLibrary .libTop,#sceneLibrary .libFilters{padding-block:11px}
#sceneLibrary .libInspect{padding-block:14px}
#sceneLibrary .libStage{padding:6px;margin-bottom:12px}
#sceneLibrary #libraryPreview{max-height:clamp(75px,calc(92dvh - 485px),192px);width:auto;max-width:100%;margin:auto}
#sceneLibrary dl{margin:8px 0 12px}
#sceneLibrary dl div{padding:6px 0}
}
@media(max-width:940px){
#sceneLibrary .libBody{grid-template-columns:minmax(0,1fr) 266px}
#sceneLibrary #libraryGrid{grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:9px;padding:10px 14px}
#sceneLibrary .libInspect{padding:14px}
#sceneLibrary .libFilters{gap:8px;padding:12px 14px}
#sceneLibrary .libRoles button{padding:5px 9px}
}
@media(max-width:720px){
#sceneLibrary{width:97vw;height:96dvh;border-radius:12px}
#sceneLibrary .libTop{padding:12px 14px}
#sceneLibrary .libFilters{display:grid;grid-template-columns:auto minmax(0,1fr);padding:10px}
#sceneLibrary .libFind{grid-column:1/-1}
#sceneLibrary #librarySearch{font-size:16px}
#sceneLibrary #libraryCategory{max-width:100%;width:100%;padding-inline:6px;font-size:12px}
#sceneLibrary .libRoles button{font-size:12px;padding:5px 7px}
#sceneLibrary .libBody{display:flex;flex-direction:column}
#sceneLibrary .libResults{flex:1}
#sceneLibrary .libSummary{padding:8px 12px 0;font-size:11px}
#sceneLibrary #libraryGrid{padding:9px;grid-template-columns:repeat(auto-fill,minmax(128px,1fr))}
#sceneLibrary [data-library-id]{padding:0 9px 9px}
#sceneLibrary .libInspect{border-left:none;border-top:1px solid var(--line);padding:11px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 8px;max-height:35dvh;align-items:center}
#sceneLibrary .libStage,#sceneLibrary #libraryId{display:none}
#sceneLibrary .libInspect .libKicker{font-size:9px;margin:0}
#sceneLibrary #libraryName{font-size:15px;margin:0;grid-column:1}
#sceneLibrary #libraryAdd{grid-column:2;grid-row:1/3;width:auto;margin:0;font-size:13px}
#sceneLibrary dl{margin:4px 0 0;display:flex;flex-wrap:wrap;gap:4px 12px;grid-column:1/-1}
#sceneLibrary dl div{padding:0;border:0;gap:4px}
#sceneLibrary dt,#sceneLibrary dd{font-size:11px}
}
@media(max-height:510px){
#sceneLibrary .libTop{padding:6px 12px}
#sceneLibrary .libTop .libKicker,#sceneLibrary .libHint{display:none}
#sceneLibrary .libFilters{display:flex;flex-wrap:nowrap;padding:8px;gap:5px}
#sceneLibrary #libraryCategory{max-width:30%}
#sceneLibrary .libSummary{padding:4px 12px 0}
#sceneLibrary #libraryGrid{padding:6px 10px}
#sceneLibrary .libInspect dl{display:none}
}
</style>
<div class="libTop"><div><div class="libKicker">Scene composer</div><h2 id="libraryTitle">Object library</h2></div>
  <button id="libraryClose" aria-label="Close library">×</button></div>
<div class="libFilters">
  <label class="libFind"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg><input type="search" id="librarySearch" maxlength="100" placeholder="Search name, shape or size…" aria-label="Search objects" autocomplete="off"></label>
  <div class="libRoles" role="group" aria-label="Object role">
    <button data-library-role="all" aria-pressed="true">All</button>
    <button data-library-role="part" aria-pressed="false">Parts</button>
    <button data-library-role="fixture" aria-pressed="false">Fixtures</button>
  </div>
  <select id="libraryCategory" aria-label="Category"><option value="">All categories</option></select>
</div>
<div class="libBody">
  <div class="libResults">
    <div class="libSummary"><span id="libraryCount" role="status"></span><span>Dimensions in mm · X × Y × Z</span></div>
    <div id="libraryGrid" role="group" aria-label="Objects"></div>
    <div id="libraryEmpty" hidden>No objects match these filters.<button id="libraryClear">Clear filters</button></div>
  </div>
  <div class="libInspect" id="libraryDetails">
    <div class="libStage"><canvas id="libraryPreview" tabindex="0" width="600" height="440" aria-label="Preview. Drag or use left and right arrow keys to rotate."></canvas>
      <div class="libHint">Drag to rotate</div></div>
    <div class="libKicker" id="libraryFamily"></div>
    <div id="libraryName"></div>
    <code id="libraryId"></code>
    <dl id="librarySpecs"></dl>
    <div id="libraryError" role="alert" hidden></div>
    <button id="libraryAdd">+ Add to scene</button>
  </div>
</div>`;

// Lead with a mix of shapes rather than eight near-identical cube thumbnails.
const featured = [
  "lib_wc_bearing_32_12_10",
  "lib_wc_socket_2x4",
  "lib_wc_angle_48_30",
  "lib_cross_medium",
  "lib_tote_small",
  "lib_cell_18650",
  "lib_arch_medium",
  "lib_ball_45",
  "lib_pallet_small",
  "lib_frame_medium",
  "lib_parcel_small",
];

export function openLibrary({ onAdd }) {
  if (document.getElementById("sceneLibrary")?.open) return;
  const dialog = document.createElement("dialog");
  dialog.id = "sceneLibrary";
  dialog.setAttribute("aria-labelledby", "libraryTitle");
  dialog.innerHTML = template;
  const el = (id) => dialog.querySelector("#library" + id);
  const search = el("Search"),
    category = el("Category"),
    grid = el("Grid"),
    preview = el("Preview");
  const roles = dialog.querySelectorAll("[data-library-role]");
  let role = "all",
    selected,
    angle = initialAngle;
  let workcell;
  function draw(canvas, spec, angle = initialAngle) {
    if (spec.workcell) {
      workcell ??= workcellPreview(window.THREE);
      workcell.draw(canvas, spec, angle);
    } else drawProxy(canvas, spec, angle);
  }
  const categories = [...libraryIndex.categories].sort();
  for (const label of categories) category.add(new Option(label, label));
  const observer = new window.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !grid.contains(entry.target)) continue;
        const card = entry.target;
        draw(card.firstElementChild, LIBRARY[card.dataset.libraryId]);
        observer.unobserve(card);
      }
    },
    { root: grid, rootMargin: "180px" },
  );

  function rotate(next) {
    angle = next;
    draw(preview, LIBRARY[selected.dataset.libraryId], angle);
  }
  preview.onpointerdown = (e) => {
    preview.setPointerCapture(e.pointerId);
    let start = e.clientX,
      initial = angle;
    preview.onpointermove = (move) => {
      if (preview.hasPointerCapture(move.pointerId))
        rotate(initial + (move.clientX - start) * 0.022);
    };
  };
  preview.onkeydown = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      rotate(angle + ((e.key === "ArrowLeft" ? -1 : 1) * Math.PI) / 8);
    }
  };
  function select(card) {
    if (selected) {
      selected.setAttribute("aria-pressed", "false");
      selected.tabIndex = -1;
    }
    selected = card;
    el("Error").hidden = true;
    el("Details").hidden = !card;
    if (!card) return;
    card.tabIndex = 0;
    card.setAttribute("aria-pressed", "true");
    const id = card.dataset.libraryId;
    const spec = LIBRARY[id];
    el("Family").textContent =
      spec.category +
      " · " +
      (spec.role === "part" ? "Movable part" : "Fixed fixture");
    el("Name").textContent = spec.label;
    el("Id").textContent = id;
    el("Specs").replaceChildren();
    const properties = [
      ["Size", dimensions(spec)],
      [
        "Mass",
        spec.role === "fixture" ? "Fixed" : Math.round(spec.mass * 1000) + " g",
      ],
      ["Friction", spec.friction],
      ["Collider", spec.parts ? spec.parts.length + " boxes" : spec.kind],
    ];
    if (spec.workcell) {
      const { features, grasp } = spec.workcell;
      properties.push(
        features.bore_m
          ? [
              "Grip / bore",
              millimetres(grasp.span) +
                " / " +
                millimetres(features.bore_m) +
                " mm",
            ]
          : ["Grip span", millimetres(grasp.span) + " mm"],
      );
    }
    for (const [key, value] of properties) {
      const row = document.createElement("div");
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = key;
      dd.textContent = value;
      row.append(dt, dd);
      el("Specs").append(row);
    }
    rotate(initialAngle);
  }
  function focus(card) {
    if (!card) return;
    select(card);
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest" });
  }
  grid.onkeydown = (e) => {
    const index = Array.prototype.indexOf.call(grid.children, e.target);
    if (index < 0) return;
    const columns = window
      .getComputedStyle(grid)
      .gridTemplateColumns.split(" ").length;
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowDown: index + columns,
      ArrowUp: index - columns,
      Home: 0,
      End: grid.childElementCount - 1,
    }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      focus(grid.children[next]);
    }
  };
  search.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      focus(grid.firstElementChild);
    }
  };
  function filter() {
    for (const button of roles)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.libraryRole === role),
      );
    const choices = filterLibrary({
      query: search.value,
      role: role === "all" ? undefined : role,
    }).filter((s) => !category.value || category.value === s.category);
    if (!category.value && !search.value.trim()) {
      const rank = ({ type: id }) =>
        featured.includes(id) ? featured.indexOf(id) : featured.length;
      choices.sort((a, b) => rank(a) - rank(b));
    }
    observer.disconnect();
    grid.replaceChildren();
    grid.scrollTop = 0;
    el("Count").textContent =
      choices.length + (choices.length === 1 ? " object" : " objects");
    el("Empty").hidden = choices.length > 0;
    for (const { type: id } of choices) {
      const spec = LIBRARY[id];
      const card = document.createElement("button");
      card.dataset.libraryId = id;
      card.tabIndex = -1;
      card.setAttribute("aria-pressed", "false");
      card.setAttribute("aria-controls", "libraryDetails");
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 210;
      canvas.setAttribute("aria-hidden", "true");
      const title = document.createElement("strong"),
        size = document.createElement("small");
      title.textContent = spec.label;
      size.textContent = dimensions(spec);
      card.append(canvas, title, size);
      card.onclick = () => select(card);
      grid.append(card);
      observer.observe(card);
    }
    select(grid.firstElementChild);
  }
  for (const button of roles)
    button.onclick = () => {
      role = button.dataset.libraryRole;
      filter();
    };
  category.onchange = search.oninput = filter;
  el("Clear").onclick = () => {
    role = "all";
    category.value = search.value = "";
    filter();
    search.focus();
  };
  el("Add").onclick = () => {
    if (!selected) return;
    const id = selected.dataset.libraryId;
    try {
      onAdd(id);
      dialog.close();
    } catch (error) {
      el("Error").textContent = error.message;
      el("Error").hidden = false;
      el("Error").scrollIntoView({ block: "nearest" });
    }
  };
  el("Close").onclick = () => dialog.close();
  dialog.onkeydown = (e) => e.stopPropagation();
  dialog.onclose = () => {
    workcell?.dispose();
    observer.disconnect();
    dialog.remove();
  };
  document.body.append(dialog);
  filter();
  (window.matchMedia("(pointer: coarse)").matches
    ? el("Close")
    : search
  ).autofocus = true;
  dialog.showModal();
}
