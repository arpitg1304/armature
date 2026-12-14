const byId = (id) => document.getElementById(id);
const icons = {
  scene: "M3 7l9-5 9 5-9 5z M3 7v10l9 5 9-5V7 M12 12v10",
  demo: "M5 4v16l14-8z",
  cameras: "M2 6h13v12H2z M15 10l7-4v12l-7-4",
  lights:
    "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  experiment: "M4 4h16v12H4z M7 20h10 M10 8l3 2-3 2z",
  advanced: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
};
function icon(path) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}
export function syncContacts() {
  const label = byId("activeContacts");
  if (!label) return;
  const select = byId("contactModel");
  label.dataset.active = select.value;
  label.textContent = select.selectedOptions[0].textContent.split(" · ")[0];
  label.removeAttribute("data-pending");
}
function reveal(target) {
  if (document.body.classList.contains("sidebarHidden"))
    byId("sidebarToggle").click();
  const panel = target.closest("[role=tabpanel]");
  byId(panel.getAttribute("aria-labelledby")).click();
  for (
    let parent = target.parentElement;
    parent !== panel;
    parent = parent.parentElement
  ) {
    if (parent.tagName === "DETAILS") parent.open = true;
  }
  target.focus({ preventScroll: true });
  target.classList.add("foundSetting");
  target.addEventListener(
    "blur",
    () => target.classList.remove("foundSetting"),
    { once: true },
  );
  target.scrollIntoView({ block: "center", inline: "nearest" });
}
function settings() {
  const entries = new Map();
  for (const node of document.querySelectorAll(
    "#controlPanel [role=tabpanel] :is(summary,label,[aria-label][id]:is(textarea,input,select))",
  )) {
    const target = node.tagName === "LABEL" ? node.control : node;
    if (
      !target ||
      target.matches(":disabled") ||
      target.type === "hidden" ||
      target.closest("[hidden]:not([role=tabpanel])") ||
      node.closest("[hidden]:not([role=tabpanel])")
    )
      continue;
    const title = (node.getAttribute("aria-label") || node.textContent)
      .trim()
      .replace(/\s+/g, " ");
    if (!title) continue;
    const tab = byId(
      target.closest("[role=tabpanel]").getAttribute("aria-labelledby"),
    ).textContent.trim();
    const options = Array.from(target.options || [], (o) => o.textContent).join(
      " ",
    );
    entries.set(target, {
      title,
      tab,
      keywords: [title, tab, options, target.id].join(" ").toLowerCase(),
    });
  }
  return [...entries];
}
export function initializeSidebar() {
  for (const [tab, path] of Object.entries(icons))
    byId("tab-" + tab).insertAdjacentHTML("afterbegin", icon(path));
  byId("openPhysics").onclick = () => reveal(byId("contactModel"));
  byId("contactModel").addEventListener("change", (e) => {
    const label = byId("activeContacts");
    label.toggleAttribute(
      "data-pending",
      label.dataset.active !== e.target.value,
    );
  });
  const trigger = byId("findSettings");
  trigger.insertAdjacentHTML(
    "afterbegin",
    icon("M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0"),
  );
  if (!/Mac/.test(navigator.platform))
    trigger.querySelector("kbd").textContent = "Ctrl K";
  const dialog = document.createElement("dialog");
  dialog.id = "settingsSearch";
  dialog.setAttribute("aria-label", "Find settings");
  dialog.innerHTML =
    '<form method="dialog"><input type="search" aria-label="Find settings" placeholder="Search settings or options…" autofocus><button aria-label="Close search">×</button></form><div class="matches"></div>';
  document.body.append(dialog);
  const input = dialog.querySelector("input"),
    results = dialog.querySelector(".matches");
  let entries = [];
  function filter() {
    results.replaceChildren();
    const terms = input.value.toLowerCase().trim().split(/\s+/);
    for (const [target, { title, tab, keywords }] of entries) {
      if (!terms.every((term) => keywords.includes(term))) continue;
      const button = document.createElement("button");
      button.textContent = title;
      const category = document.createElement("small");
      category.textContent = tab;
      button.append(category);
      button.onclick = () => {
        dialog.close();
        reveal(target);
      };
      results.append(button);
    }
    if (!results.childElementCount)
      results.textContent = "No matching settings";
    results.scrollTop = 0;
  }
  trigger.onclick = () => {
    entries = settings();
    input.value = "";
    filter();
    dialog.showModal();
  };
  input.oninput = filter;
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      results.firstElementChild?.click();
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const buttons = [input, ...results.children];
      const index =
        buttons.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
      buttons[(index + buttons.length) % buttons.length].focus();
    }
  };
  document.addEventListener("keydown", (e) => {
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === "k" &&
      !document.querySelector("dialog[open]")
    ) {
      e.preventDefault();
      trigger.click();
    }
  });
}
