/* global UARCore, UARMediaRouter */
(() => {
  "use strict";
  if (globalThis.__uarController) return;
  globalThis.__uarController = true;
  let state = UARCore.fresh(),
    selected = null,
    lastUrl = location.href,
    accessGranted = false;
  let status = {
    kind: "idle",
    message: "No matching rule. Website audio is unchanged.",
    count: 0,
  };
  let panel = null,
    scanTimer = null,
    routeError = null,
    successes = 0,
    refreshChain = Promise.resolve();
  const supported =
    typeof HTMLMediaElement.prototype.setSinkId === "function" &&
    typeof navigator.mediaDevices?.selectAudioOutput === "function";
  const router = new UARMediaRouter((result) => {
    if (result.ok) successes++;
    else routeError = result;
  });
  const roots = new Set([document]);
  const observer = new MutationObserver(() => {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      discover();
      requestRefresh();
    }, 120);
  });
  function discover(root = document) {
    for (const element of root.querySelectorAll("*")) {
      if (
        element instanceof HTMLMediaElement &&
        typeof element.setSinkId === "function"
      )
        router.track(element);
      if (
        element.shadowRoot &&
        !roots.has(element.shadowRoot) &&
        element !== panel
      ) {
        roots.add(element.shadowRoot);
        observer.observe(element.shadowRoot, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["src"],
        });
        discover(element.shadowRoot);
      }
    }
  }
  function describe() {
    const count = [...router.entries.keys()].filter(
      (element) => element.isConnected,
    ).length;
    if (!accessGranted)
      return {
        kind: "idle",
        message: "Website access is not granted. Routing is inactive.",
        count,
      };
    if (!selected?.rule)
      return {
        kind: "idle",
        message: state.enabled
          ? "No matching rule. Website audio is unchanged."
          : "Routing is paused.",
        count,
      };
    if (!supported)
      return {
        kind: "unsupported",
        message:
          "Firefox audio output selection is unavailable on this page. Use Firefox 140+ on HTTPS.",
        count,
      };
    if (selected.needsAuthorization)
      return {
        kind: "authorization",
        message: "Choose this output on this website once to authorize it.",
        count,
      };
    if (routeError) {
      const messages = {
        NotAllowedError:
          "Firefox needs permission for this output. Choose it again on this website.",
        NotFoundError:
          "The saved output is unavailable. Using the system default and retrying. If it is connected, choose it again to renew Firefox's permission.",
        AbortError:
          "Firefox could not switch the output. Retrying automatically.",
      };
      return {
        kind: "error",
        message:
          messages[routeError.name] ||
          "The page could not switch audio output. Choose the output again.",
        count,
      };
    }
    return {
      kind: "routed",
      message: count
        ? `Output applied to ${successes} media element${successes === 1 ? "" : "s"}.`
        : "Rule ready. Waiting for audio or video.",
      count,
    };
  }
  async function refresh() {
    selected = UARCore.resolve(
      accessGranted ? state : { ...state, enabled: false },
      location.href,
    );
    routeError = null;
    successes = 0;
    if (supported) {
      const target =
        selected.rule && !selected.needsAuthorization ? selected.sinkId : null;
      let missing = false;
      if (target) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        missing = !devices.some(
          (device) =>
            device.kind === "audiooutput" && device.deviceId === target,
        );
      }
      await router.route(missing ? "" : target);
      if (missing) routeError = { name: "NotFoundError" };
    }
    status = describe();
  }
  function requestRefresh() {
    refreshChain = refreshChain.then(refresh).catch(() => {
      status = {
        kind: "error",
        message: "Routing failed. Reload this page to reconnect the extension.",
        count: 0,
      };
    });
    return refreshChain;
  }
  async function load() {
    [state, accessGranted] = await Promise.all([
      browser.runtime.sendMessage({ type: "get-config" }),
      browser.runtime.sendMessage({ type: "site-access" }),
    ]);
    discover();
    await requestRefresh();
  }
  function showPicker() {
    if (!accessGranted)
      throw new Error(
        "Allow this website in Manage rules before choosing an output.",
      );
    if (!selected?.rule || selected.rule.outputId === "default")
      throw new Error("Add a rule for a named output first.");
    if (panel) panel.remove();
    const rule = selected.rule;
    const output = state.outputs.find((item) => item.id === rule.outputId);
    panel = document.createElement("div");
    panel.style.cssText =
      "all:initial!important;position:fixed!important;right:24px!important;bottom:24px!important;z-index:2147483647!important;display:block!important";
    const shadow = panel.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent =
      ":host{color-scheme:dark}*{box-sizing:border-box}.card{width:340px;padding:22px;background:#182925;color:#f2f6ef;border:1px solid #60816b;border-radius:16px;box-shadow:0 16px 64px #0008;font:14px/1.5 system-ui,sans-serif}h2{font-size:18px;margin:6px 0 12px}p{overflow-wrap:anywhere}button{font:inherit;cursor:pointer;border:0;border-radius:8px;padding:10px 14px;background:#a9efbd;color:#14221a;font-weight:650}.close{float:right;background:transparent;color:#ddd;padding:0 6px;font-size:24px}.muted{color:#bacbbe;font-size:12px}button:disabled{opacity:.6;cursor:wait}";
    const card = document.createElement("section");
    card.className = "card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Choose audio output");
    const close = document.createElement("button");
    close.className = "close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close output selector");
    close.onclick = () => {
      panel.remove();
      panel = null;
    };
    const heading = document.createElement("h2");
    heading.textContent = "Choose audio output";
    const text = document.createElement("p");
    text.textContent = `Select the device to use for “${output.name}” on ${location.hostname}.`;
    const button = document.createElement("button");
    button.textContent = "Choose device in Firefox";
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent =
      "The output name is a label. Select your actual speaker below; it must already be connected to this PC. No microphone access is requested.";
    button.onclick = async () => {
      try {
        if (!supported)
          throw new Error(
            "Audio output selection is unavailable. Check Firefox version and this site's speaker-selection policy.",
          );
        // Invoke synchronously in a real page click; popup messages do not carry activation.
        const previous = state.grants[location.origin]?.[rule.outputId];
        const selection = navigator.mediaDevices.selectAudioOutput(
          previous?.deviceId ? { deviceId: previous.deviceId } : {},
        );
        button.disabled = true;
        const device = await selection;
        if (!device.deviceId || device.deviceId === "default")
          throw new Error(
            "Select a specific speaker or headset. Use the System default output in your rule to follow Windows.",
          );
        state = await browser.runtime.sendMessage({
          type: "grant-output",
          outputId: rule.outputId,
          deviceId: device.deviceId,
          label: device.label,
        });
        await requestRefresh();
        note.textContent =
          status.kind === "routed"
            ? `Saved: “${output.name}” uses ${device.label || "the selected device"} on ${location.hostname}.`
            : status.message;
        button.textContent = "Choose another device";
      } catch (error) {
        note.textContent =
          error.name === "NotAllowedError"
            ? "Selection cancelled or blocked by the website. You can try again."
            : error.message;
      } finally {
        button.disabled = false;
      }
    };
    card.append(close, heading, text, button, note);
    shadow.append(style, card);
    document.documentElement.append(panel);
    button.focus();
    return true;
  }
  browser.runtime.onMessage.addListener((message) => {
    if (message.type === "access-changed")
      return browser.runtime
        .sendMessage({ type: "site-access" })
        .then((allowed) => {
          accessGranted = allowed;
          return requestRefresh().then(() => true);
        });
    if (message.type === "status")
      return ready.then(requestRefresh).then(() => ({
        ...status,
        rule: selected?.rule || null,
        origin: location.origin,
        outputName:
          state.outputs.find((output) => output.id === selected?.rule?.outputId)
            ?.name || "System default",
      }));
    if (message.type === "choose-output") {
      return ready.then(requestRefresh).then(showPicker);
    }
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.config) {
      state = changes.config.newValue || UARCore.fresh();
      requestRefresh();
    }
  });
  document.addEventListener(
    "play",
    (event) => {
      if (event.target instanceof HTMLMediaElement) {
        router.track(event.target);
        requestRefresh();
      }
    },
    true,
  );
  document.addEventListener("loadedmetadata", () => requestRefresh(), true);
  observer.observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"],
  });
  navigator.mediaDevices?.addEventListener("devicechange", () =>
    requestRefresh(),
  );
  window.addEventListener("popstate", () => requestRefresh());
  window.addEventListener("hashchange", () => requestRefresh());
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      requestRefresh();
    }
  }, 1000);
  setInterval(() => {
    if (selected?.rule) {
      discover();
      requestRefresh();
    }
  }, 5000);
  const ready = load().catch(() => {
    status = {
      kind: "error",
      message: "Unable to load settings. Reload this page.",
      count: 0,
    };
  });
})();
