/* global UARCore */
"use strict";
const $ = (id) => document.getElementById(id);
let tab = null,
  state = null;
const labels = {
  idle: "No route",
  authorization: "Choose device",
  activation: "Click page to restore",
  restoring: "Restoring speaker",
  routed: "Rule active",
  unsupported: "Unavailable",
  error: "Needs attention",
};
function showError(error) {
  $("notice").textContent = error.message;
  $("notice").classList.add("error");
}
async function initialize() {
  [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  state = await browser.runtime.sendMessage({ type: "get-config" });
  $("page-url").textContent = tab?.url
    ? new URL(tab.url).hostname || tab.url
    : "No active website";
  $("toggle").textContent = state.enabled ? "Pause routing" : "Resume routing";
  const rule = UARCore.ruleFor(state, tab?.url || "");
  $("route-name").textContent = rule
    ? rule.name || rule.pattern
    : "No matching rule";
  $("status-kind").textContent = state.enabled ? "No route" : "Paused";
  if (!tab?.url?.startsWith("https://")) {
    $("status-message").textContent =
      "Open an HTTPS website to configure audio routing.";
    $("add-rule").disabled = true;
    return;
  }
  if (!state.enabled) {
    $("status-message").textContent =
      "Routing is paused. Resume to apply your saved rules.";
    return;
  }
  if (!rule) {
    $("status-message").textContent =
      "Add a URL rule to choose where this website plays.";
    return;
  }
  if (
    !(await browser.permissions.contains({
      origins: [UARCore.parsePattern(rule.pattern).permission],
    }))
  ) {
    $("status-message").textContent =
      "Website access is missing. Allow this website beside its rule in Manage rules.";
    return;
  }
  await browser.runtime.sendMessage({ type: "prepare-tab", tabId: tab.id });
  const result = await browser.tabs.sendMessage(
    tab.id,
    { type: "status" },
    { frameId: 0 },
  );
  $("status-kind").textContent = labels[result.kind] || "Status";
  $("route-name").textContent = `${rule.name || "Rule"} → ${result.outputName}`;
  $("status-message").textContent = result.message;
  $("choose").hidden =
    rule.outputId === "default" || result.kind === "unsupported";
}
$("choose").onclick = async () => {
  try {
    await browser.tabs.sendMessage(
      tab.id,
      { type: "choose-output" },
      { frameId: 0 },
    );
    window.close();
  } catch (error) {
    showError(error);
  }
};
$("manage").onclick = () => browser.runtime.openOptionsPage().catch(showError);
$("add-rule").onclick = () =>
  browser.tabs
    .create({
      url: browser.runtime.getURL(
        `options.html?site=${encodeURIComponent(tab?.url || "")}`,
      ),
    })
    .catch(showError);
$("toggle").onclick = async () => {
  try {
    state = await browser.runtime.sendMessage({ type: "get-config" });
    await browser.runtime.sendMessage({
      type: "save-config",
      config: { ...state, enabled: !state.enabled },
    });
    await initialize();
  } catch (error) {
    showError(error);
  }
};
initialize().catch((error) => {
  $("status-message").textContent =
    "This page could not be reached. Reload it and check website access in Manage rules.";
  showError(error);
});
