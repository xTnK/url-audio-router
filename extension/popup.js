/* global UARCore */
"use strict";
const $ = (id) => document.getElementById(id);
let tab = null,
  state = null,
  pollTimer = null;
const labels = {
  idle: "No route",
  authorization: "Choose device",
  activation: "Click page to restore",
  restoring: "Restoring speaker",
  routed: "Rule active",
  unsupported: "Unavailable",
  error: "Needs attention",
  checking: "Checking route",
  "input-permission": "Allow automatic routing",
};
function bounded(promise, timeoutMs = 2000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(
              "The tab's audio controller did not respond. Reload this website to reconnect it.",
            ),
          ),
        timeoutMs,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}
async function readStatus() {
  const result = await bounded(
    browser.tabs.sendMessage(tab.id, { type: "status" }, { frameId: 0 }),
  );
  $("status-kind").textContent = labels[result.kind] || "Status";
  $("route-name").textContent =
    `${result.rule?.name || "Rule"} → ${result.outputName}`;
  $("status-message").textContent = result.message;
  $("choose").hidden =
    !result.rule ||
    result.rule.outputId === "default" ||
    result.kind === "unsupported";
  $("reload-tab").hidden = result.kind !== "error";
  $("routing-details").hidden = !result.diagnostics;
  $("diagnostics").textContent = result.diagnostics
    ? JSON.stringify(result.diagnostics, null, 2)
    : "";
  return result;
}
function pollStatus() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try {
      await readStatus();
    } catch (error) {
      showError(error);
      $("reload-tab").hidden = false;
    }
    pollStatus();
  }, 750);
}
function showError(error) {
  $("notice").textContent = error.message;
  $("notice").classList.add("error");
}
async function initialize() {
  clearTimeout(pollTimer);
  $("status-kind").textContent = "Checking route";
  $("status-message").textContent = "Checking this tab's audio route…";
  [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  state = await bounded(browser.runtime.sendMessage({ type: "get-config" }));
  $("page-url").textContent = tab?.url
    ? new URL(tab.url).hostname || tab.url
    : "No active website";
  $("toggle").textContent = state.enabled ? "Pause routing" : "Resume routing";
  const rule = UARCore.ruleFor(state, tab?.url || "");
  $("route-name").textContent = rule
    ? rule.name || rule.pattern
    : "No matching rule";
  $("status-kind").textContent = state.enabled ? "Checking route" : "Paused";
  $("add-rule").hidden = !!rule;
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
    $("status-kind").textContent = "No route";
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
  try {
    await readStatus();
  } catch {
    await bounded(
      browser.runtime.sendMessage({ type: "prepare-tab", tabId: tab.id }),
    );
    await readStatus();
  }
  pollStatus();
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
$("reload-tab").onclick = async () => {
  try {
    await browser.tabs.reload(tab.id);
    window.close();
  } catch (error) {
    showError(error);
  }
};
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
  $("status-kind").textContent = "Needs attention";
  $("reload-tab").hidden = false;
  $("status-message").textContent =
    "This page could not be reached. Reload it and check website access in Manage rules.";
  showError(error);
});
