/* global UARCore */
"use strict";
const $ = (id) => document.getElementById(id);
let tab = null,
  state = null,
  pollTimer = null,
  initialization = 0,
  statusError = false;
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
async function readStatus(revision = initialization) {
  const result = await bounded(
    browser.tabs.sendMessage(tab.id, { type: "status" }, { frameId: 0 }),
  );
  if (revision !== initialization) return;
  if (statusError) {
    $("notice").textContent = "";
    $("notice").classList.remove("error");
    statusError = false;
  }
  $("status-kind").textContent = labels[result.kind] || "Status";
  $("route-name").textContent = result.rule
    ? `${result.rule.name || result.rule.pattern} → ${result.outputName}`
    : "No matching rule";
  $("add-rule").hidden = !!result.rule;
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
function pollStatus(revision = initialization) {
  if (revision !== initialization) return;
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try {
      await readStatus(revision);
    } catch (error) {
      if (revision !== initialization) return;
      $("status-kind").textContent = "Needs attention";
      showError(error, true);
      $("reload-tab").hidden = false;
    }
    pollStatus(revision);
  }, 750);
}
function showError(error, fromStatus = false) {
  statusError = fromStatus;
  $("notice").textContent = error.message;
  $("notice").classList.add("error");
}
async function initialize() {
  const revision = ++initialization;
  clearTimeout(pollTimer);
  $("choose").hidden = true;
  $("reload-tab").hidden = true;
  $("routing-details").hidden = true;
  $("diagnostics").textContent = "";
  $("notice").textContent = "";
  $("notice").classList.remove("error");
  statusError = false;
  $("add-rule").disabled = false;
  $("status-kind").textContent = "Checking route";
  $("status-message").textContent = "Checking this tab's audio route…";
  const [tabs, config] = await Promise.all([
    browser.tabs.query({ active: true, currentWindow: true }),
    bounded(browser.runtime.sendMessage({ type: "get-config" })),
  ]);
  if (revision !== initialization) return;
  [tab] = tabs;
  state = config;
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
    if (revision !== initialization) return;
    $("status-kind").textContent = "Allow website";
    $("status-message").textContent =
      "Website access is missing. Allow this website beside its rule in Manage rules.";
    return;
  }
  if (revision !== initialization) return;
  try {
    await readStatus(revision);
  } catch {
    if (revision !== initialization) return;
    await bounded(
      browser.runtime.sendMessage({ type: "prepare-tab", tabId: tab.id }),
    );
    await readStatus(revision);
  }
  pollStatus(revision);
}
$("choose").onclick = async () => {
  try {
    await bounded(
      browser.tabs.sendMessage(
        tab.id,
        { type: "choose-output" },
        { frameId: 0 },
      ),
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
  $("toggle").disabled = true;
  try {
    state = await browser.runtime.sendMessage({ type: "get-config" });
    await browser.runtime.sendMessage({
      type: "save-config",
      config: { ...state, enabled: !state.enabled },
    });
    await initialize();
  } catch (error) {
    showError(error);
  } finally {
    $("toggle").disabled = false;
  }
};
window.addEventListener("pagehide", () => {
  initialization++;
  clearTimeout(pollTimer);
});
initialize().catch((error) => {
  $("status-kind").textContent = "Needs attention";
  $("reload-tab").hidden = false;
  $("status-message").textContent =
    "This page could not be reached. Reload it and check website access in Manage rules.";
  showError(error);
});
