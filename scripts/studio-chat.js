// Chat lives in the same shadow root as the existing review and approval controls.
// Only static markup goes into this template. Treat every server string as text.
const template = `
<style>
section.chat{width:min(372px,calc(100vw - 32px));overscroll-behavior:contain;scrollbar-width:thin;padding:15px}
.chat header{padding-bottom:10px}
.chat #provider{margin-left:auto}
.chat button:disabled{opacity:.5;cursor:default;border-color:transparent}
.chat :focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.chat #status{padding-top:0;overflow-wrap:anywhere}
.chat #status::before{content:"";display:inline-block;border-radius:50%;background:#a6b3bb;width:7px;height:7px;margin-right:7px}
.chat[data-state=ready] #status::before{background:var(--accent)}
.chat[data-state=busy] #status::before{background:#7ed1ed}
.chat[data-state=offline] #status::before,.chat[data-state=signedOut] #status::before{background:#ffbf7d}
#chatConnection{padding:10px 0 8px}
#chatLimits,#chatKeys{font-size:11px;color:#a1b5bf;overflow-wrap:anywhere}
#chatLimits{margin-top:4px}
#chatSignIn{margin:8px 0 2px}
#chatHistory{max-height:min(35dvh,350px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.56;border-top:1px solid #2f4047;padding:2px 3px 3px 0}
#chatHistory:empty{display:none}
#chatHistory div{margin:10px 0}
#chatHistory .user{padding:9px 12px;margin-left:26px;background:#2a383f;border-radius:12px 12px 3px 12px}
#chatHistory .assistant{padding:0 6px 0 2px;color:#e7edf1}
#chatHistory .assistant::before{display:block;content:'Codex';color:var(--accent);font:600 11px system-ui;margin-bottom:4px}
#chatHistory .activity{font:11px/1.5 ui-monospace,monospace;color:#a1b9c2;border-left:2px solid #526d77;padding-left:8px;margin:5px 0}
#chatHistory .error,#chatError{color:#ffbf8b;overflow-wrap:anywhere}
#chatPermission{margin:10px 0;background:#312c24;border:1px solid #745c40;padding:12px;border-radius:11px}
#chatPermission small{color:#ffd7a0}
#chatPermission p{white-space:pre-wrap;max-height:22dvh;overflow:auto;color:#f9e1c8}
.chat #start{margin-top:8px}
.chat #hint{margin:6px 0 8px}
.chat #example{flex:none;background:transparent;color:#c6d8df;font-weight:500;padding:6px 10px}
#chatComposer{padding:9px 10px 8px;border-radius:12px;border:1px solid #40565e;background:#0c1419;margin:11px 0 0}
#chatComposer:focus-within{border-color:var(--accent)}
#chatInput{margin:0;padding:1px;outline:none;border:none;min-height:48px;max-height:22dvh}
#chatInput::placeholder{color:#889da7}
#chatActions button{flex:none;margin-left:auto}
#chatCancel{color:#ffcfa6}
#chatError:not(:empty){margin-top:8px}
.chat #proposal,.chat #accepted{padding-top:10px;border-top:1px solid #435159}
.chat #accepted p{margin:4px 0 8px}
.chat:has(#proposal:not([hidden])) #chatHistory{max-height:16dvh}
@media(max-width:600px),(max-height:550px){
  section.chat{padding:12px}
  #chatHistory{max-height:27dvh}
  #chatInput{font-size:16px}
  #chatKeys{display:none}
}
</style>
<div id="chatConnection">
  <div class="row"><div id="chatState"></div><button id="chatReconnect" hidden>Reconnect</button></div>
  <div id="chatLimits" hidden></div>
  <p id="chatSignIn" hidden>Run <code>npm run studio:login</code> in another terminal, then reconnect here.</p>
</div>
<div id="chatHistory" role="log" aria-label="Conversation" tabindex="0" aria-live="polite" aria-relevant="additions"></div>
<div id="chatPermission" role="group" aria-label="Permission request" hidden>
  <small>Permission requested</small>
  <p id="chatPermissionText"></p>
  <div class="row"><button id="chatDeny">Deny</button><button id="chatAllow">Allow once</button></div>
</div>`;

const composer = `
<div id="chatComposer">
  <textarea id="chatInput" rows="2" maxlength="8000" aria-label="Message Codex" placeholder="Describe a scene or a task…" aria-describedby="chatKeys"></textarea>
  <div class="row" id="chatActions">
    <span id="chatKeys">Shift + Enter for a new line</span>
    <button id="chatCancel" hidden>Stop</button>
    <button class="primary" id="chatSend">Send ↑</button>
  </div>
</div>
<div id="chatError" role="alert"></div>`;

const statusLabels = {
  connecting: "Connecting to Codex…",
  ready: "Connected",
  busy: "Working…",
  offline: "Codex disconnected",
  signedOut: "Sign in required",
};

export function mountChat(root, post, hasProposal) {
  const el = (id) => root.getElementById(id);
  const section = root.querySelector("section");
  section.classList.add("chat");
  el("status").insertAdjacentHTML("afterend", template);
  el("chatState").append(el("status"));
  section.insertAdjacentHTML("beforeend", composer);
  el("provider").textContent = "Codex";
  el("hint").textContent =
    "Describe what to build. Review the proposed edits before applying them, then run the task yourself.";
  el("example").textContent = "Preview sorting example";
  const input = el("chatInput"),
    history = el("chatHistory");
  let chat,
    sending = false,
    disconnected = "";
  const controls = () => {
    const pending = hasProposal();
    const busy = chat.status === "busy";
    const available =
      chat.status === "ready" && !disconnected && !chat.permission && !pending;
    el("chatCancel").hidden = !busy || !!disconnected;
    el("chatCancel").disabled = sending;
    el("chatSend").hidden = busy;
    el("chatSend").disabled = !available || sending || !input.value.trim();
    el("chatReconnect").disabled = sending;
    el("chatAllow").disabled = el("chatDeny").disabled =
      sending || !!disconnected;
    el("example").disabled = busy || sending || !!chat.permission;
    el("start").hidden = pending || !!chat.messages.length || !!chat.permission;
    input.readOnly = sending;
    el("chatKeys").textContent = pending
      ? "Review the proposal first"
      : busy
        ? "Waiting for Codex…"
        : "Shift + Enter for a new line";
    el("toggle").textContent = chat.permission
      ? "Agent · Permission"
      : pending
        ? "Agent · Review"
        : busy
          ? "Agent · Working"
          : "Agent";
  };
  async function action(name) {
    if (sending) return;
    const data = { action: name };
    if (name === "send") {
      if (el("chatSend").disabled) return;
      data.text = input.value.trim();
    }
    if (name === "allow" || name === "deny") data.id = chat.permission.id;
    sending = true;
    el("chatError").textContent = "";
    controls();
    try {
      const response = await post("chat", data);
      const result = await response.json();
      if (!response.ok || !result.ok) {
        el("chatError").textContent =
          result.error || "Request failed. Please try again.";
      } else if (name === "send") {
        input.value = "";
        history.scrollTop = history.scrollHeight;
        input.focus({ preventScroll: true });
      }
    } catch {
      el("chatError").textContent =
        "Lost the Studio connection. Check the conversation before trying again.";
    } finally {
      sending = false;
      controls();
    }
  }
  for (const name of ["Send", "Cancel", "Reconnect", "Allow", "Deny"])
    el("chat" + name).onclick = () => action(name.toLowerCase());
  input.oninput = controls;
  input.onkeydown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!event.repeat) action("send");
    }
  };
  function update(next, error = "") {
    disconnected = error;
    const first = !chat;
    const follow =
      first ||
      history.scrollHeight - history.clientHeight - history.scrollTop < 32;
    chat = next;
    const state = error ? "offline" : chat.status;
    section.dataset.state = state;
    const status =
      error ||
      [
        chat.permission ? "Permission required" : statusLabels[state],
        chat.account,
      ]
        .filter(Boolean)
        .join(" · ");
    if (el("status").textContent !== status) el("status").textContent = status;
    el("chatReconnect").hidden = !["offline", "signedOut"].includes(state);
    el("chatSignIn").hidden = state !== "signedOut";
    el("chatLimits").hidden = !chat.limits;
    el("chatLimits").textContent = chat.limits || "";
    el("chatPermission").hidden = !chat.permission;
    el("chatPermissionText").textContent = chat.permission?.text || "";
    while (history.childElementCount > chat.messages.length)
      history.lastChild.remove();
    chat.messages.forEach(({ role, text }, index) => {
      const item = history.children[index] || document.createElement("div");
      if (item.className !== role) {
        item.className = role;
        item.setAttribute(
          "aria-label",
          role === "user" ? "You" : role === "assistant" ? "Codex" : role,
        );
      }
      if (item.textContent !== text) item.textContent = text;
      if (!item.parentNode) history.append(item);
    });
    controls();
    if (follow) history.scrollTop = history.scrollHeight;
  }
  return { update, controls };
}
