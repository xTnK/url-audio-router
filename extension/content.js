/* global UARCore, UARMediaRouter, UARInputAccess */
(() => {
  "use strict";
  if (globalThis.__uarController) return;
  globalThis.__uarController = true;
  const controllerVersion =
    browser.runtime.getManifest?.().version || "development";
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
    refreshPromise = null,
    refreshAgain = false,
    refreshCount = 0,
    phase = "starting",
    needsActivation = false,
    restoring = null,
    restoreError = null,
    resumeHost = null,
    pickerRequest = null;
  const exposedIds = new Set();
  const restoreAttempts = new Set();
  function withTimeout(promise, milliseconds, message) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(Object.assign(new Error(message), { name: "TimeoutError" })),
          milliseconds,
        );
      }),
    ]).finally(() => clearTimeout(timer));
  }
  function selectOutput(options) {
    if (pickerRequest)
      throw new Error(
        "Firefox already has a speaker request pending. Finish it in the address bar, or reload this tab to cancel it.",
      );
    // Retain the native-request lock even after a timeout: the browser operation
    // cannot be cancelled, so another request must not be stacked behind it.
    const request = Promise.resolve(
      navigator.mediaDevices.selectAudioOutput(options),
    );
    pickerRequest = request;
    request.then(
      () => {
        if (pickerRequest === request) pickerRequest = null;
      },
      () => {
        if (pickerRequest === request) pickerRequest = null;
      },
    );
    return withTimeout(
      request,
      12000,
      "Firefox has not completed the speaker request. Check the speaker icon in the address bar. If no chooser is visible, reload this tab before trying again.",
    );
  }
  const supported =
    typeof HTMLMediaElement.prototype.setSinkId === "function" &&
    typeof navigator.mediaDevices?.selectAudioOutput === "function";
  const router = new UARMediaRouter((result) => {
    if (result.ok) successes++;
    else routeError = result;
  });
  const inputAccess = new UARInputAccess(
    navigator.mediaDevices,
    navigator.permissions,
    () => requestRefresh(),
    4000,
    () => {
      const rule = UARCore.ruleFor(state, location.href);
      return (
        document.visibilityState === "visible" &&
        accessGranted &&
        rule?.micUnlock === true &&
        rule.outputId !== "default"
      );
    },
  );
  const roots = new Set([document]);
  function observeRoot(root) {
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src"],
    });
  }
  function pruneRoots() {
    let removed = false;
    for (const root of roots)
      if (root !== document && !root.host.isConnected) {
        roots.delete(root);
        removed = true;
      }
    if (removed) {
      observer.disconnect();
      for (const root of roots) observeRoot(root);
    }
  }
  const additions = new Set();
  let mediaChanged = false;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        if (record.target instanceof HTMLMediaElement) {
          router.track(record.target);
          mediaChanged = true;
        }
      } else {
        for (const node of record.addedNodes)
          if (node.nodeType === Node.ELEMENT_NODE) additions.add(node);
        for (const node of record.removedNodes)
          if (
            node instanceof HTMLMediaElement ||
            node.querySelector?.("audio,video")
          )
            mediaChanged = true;
      }
    }
    if (!additions.size && !mediaChanged) return;
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      const before = router.entries.size;
      for (const node of additions) {
        if (!node.isConnected) continue;
        let parent = node.parentElement;
        while (parent && !additions.has(parent)) parent = parent.parentElement;
        // A parent scan already includes its descendants in this mutation batch.
        if (!parent) discover(node);
      }
      additions.clear();
      if (mediaChanged || before !== router.entries.size) requestRefresh();
      mediaChanged = false;
    }, 120);
  });
  function discover(root = document) {
    if (
      root instanceof HTMLMediaElement &&
      typeof root.setSinkId === "function"
    )
      router.track(root);
    if (root.shadowRoot && !roots.has(root.shadowRoot)) {
      roots.add(root.shadowRoot);
      observeRoot(root.shadowRoot);
      discover(root.shadowRoot);
    }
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
        observeRoot(element.shadowRoot);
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
          "Firefox audio output selection is unavailable on this page. Use Firefox 142+ on HTTPS.",
        count,
      };
    if (selected.needsAuthorization)
      return {
        kind: "authorization",
        message: "Choose this output on this website once to authorize it.",
        count,
      };
    if (restoring)
      return {
        kind: "restoring",
        message: "Restoring this tab's saved speaker permission…",
        count,
      };
    if (needsActivation && !restoreError)
      return {
        kind:
          selected.rule.micUnlock && inputAccess.state === "permission-needed"
            ? "input-permission"
            : "activation",
        message:
          selected.rule.micUnlock && inputAccess.state === "permission-needed"
            ? "Allow microphone for automatic routing on this site, remembering the permission for future tabs. Until then, a page click can still restore the speaker."
            : selected.rule.micUnlock && inputAccess.error
              ? `Automatic routing could not open its temporary input: ${inputAccess.error.message} A page click can still restore the speaker.`
              : "Firefox needs a page interaction to restore the saved speaker in this new tab. Click the page or press a key. Autoplay uses the default output until then.",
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
        TimeoutError:
          "Firefox is still switching a media output. Other players continue routing; this player will be retried when its request finishes.",
      };
      return {
        kind: "error",
        message:
          messages[routeError.name] ||
          "The page could not switch audio output. Choose the output again.",
        count,
      };
    }
    if (router.diagnostics().waitingForMedia)
      return {
        kind: "checking",
        message:
          "Waiting for the media player to initialize before applying the saved speaker.",
        count,
      };
    return {
      kind: "routed",
      message: count
        ? `Output applied to ${successes} media element${successes === 1 ? "" : "s"}.`
        : "Rule ready. Waiting for audio or video.",
      count,
    };
  }
  async function refresh() {
    refreshCount++;
    phase = "checking rule";
    selected = UARCore.resolve(
      accessGranted ? state : { ...state, enabled: false },
      location.href,
    );
    routeError = null;
    successes = 0;
    needsActivation = false;
    const routeKey = () =>
      JSON.stringify(
        UARCore.resolve(
          accessGranted ? state : { ...state, enabled: false },
          location.href,
        ),
      );
    const startingKey = routeKey();
    if (supported) {
      const target =
        selected.rule && !selected.needsAuthorization ? selected.sinkId : null;
      let missing = false;
      if (target) {
        if (
          selected.rule.micUnlock &&
          !exposedIds.has(target) &&
          document.visibilityState === "visible"
        ) {
          phase = "opening temporary microphone input";
          await inputAccess.ensure();
        }
        phase = "enumerating devices";
        // enumerateDevices may remain pending while a document is hidden.
        // Keep its existing route instead of blocking status/picker messages.
        let devices = [];
        if (document.visibilityState === "visible") {
          try {
            devices = await withTimeout(
              navigator.mediaDevices.enumerateDevices(),
              2000,
              "Device enumeration is waiting for Firefox.",
            );
          } catch {
            devices = [...exposedIds].map((deviceId) => ({
              kind: "audiooutput",
              deviceId,
            }));
          }
        } else
          devices = [...exposedIds].map((deviceId) => ({
            kind: "audiooutput",
            deviceId,
          }));
        for (const device of devices)
          if (device.kind === "audiooutput") exposedIds.add(device.deviceId);
        missing = !devices.some(
          (device) =>
            device.kind === "audiooutput" && device.deviceId === target,
        );
        needsActivation =
          missing &&
          !exposedIds.has(target) &&
          !(selected.rule.micUnlock && inputAccess.state === "ready");
      }
      if (startingKey !== routeKey()) {
        refreshAgain = true;
        return;
      }
      phase = "switching media";
      await router.route(missing ? "" : target, {
        waitForMedia: selected.rule?.micUnlock === true,
      });
      if (missing && !needsActivation) routeError = { name: "NotFoundError" };
      if (needsActivation && restoreError) routeError = restoreError;
    }
    status = describe();
    phase = status.kind;
    updateResumeButton();
  }
  function updateResumeButton() {
    if (status.kind !== "activation" || panel) {
      resumeHost?.remove();
      resumeHost = null;
      return;
    }
    if (resumeHost) return;
    const output = state.outputs.find(
      (item) => item.id === selected.rule.outputId,
    );
    resumeHost = document.createElement("div");
    resumeHost.id = "url-audio-router-resume";
    resumeHost.style.cssText =
      "all:initial!important;position:fixed!important;right:24px!important;bottom:24px!important;z-index:2147483647!important;display:block!important";
    const shadow = resumeHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent =
      "button{max-width:320px;padding:12px 16px;border:1px solid #60816b;border-radius:12px;background:#182925;color:#b4edbd;box-shadow:0 8px 30px #0006;font:600 14px/1.4 system-ui,sans-serif;cursor:pointer}button:focus-visible{outline:2px solid #b4edbd;outline-offset:3px}";
    const button = document.createElement("button");
    button.textContent = `Use ${output?.name || "saved speaker"} in this tab`;
    button.onclick = restoreSavedOutput;
    shadow.append(style, button);
    document.documentElement.append(resumeHost);
  }
  function restoreSavedOutput() {
    if (
      !supported ||
      !accessGranted ||
      restoring ||
      pickerRequest ||
      panel ||
      navigator.userActivation?.isActive === false
    )
      return;
    const target = UARCore.resolve(state, location.href);
    if (!target.rule || !target.sinkId || exposedIds.has(target.sinkId)) return;
    const key = `${target.rule.outputId}:${target.sinkId}`;
    if (restoreAttempts.has(key)) return;
    restoreAttempts.add(key);
    restoreError = null;
    let selection;
    try {
      // Must run synchronously in a trusted page gesture, before any await.
      // Firefox reuses its persisted permission when this exact device remains allowed.
      selection = selectOutput({
        deviceId: target.sinkId,
      });
    } catch (error) {
      restoreError = error;
      requestRefresh();
      return;
    }
    const operation = Promise.resolve(selection)
      .then(async (device) => {
        if (!device.deviceId || device.deviceId === "default")
          throw new Error("Choose a specific speaker to restore this route.");
        const current = UARCore.resolve(state, location.href);
        if (
          current.rule?.id !== target.rule.id ||
          current.rule?.outputId !== target.rule.outputId
        )
          return;
        exposedIds.add(device.deviceId);
        const previous = state.grants[location.origin]?.[target.rule.outputId];
        if (
          device.deviceId !== previous?.deviceId ||
          device.label !== previous?.label
        )
          state = await browser.runtime.sendMessage({
            type: "grant-output",
            outputId: target.rule.outputId,
            deviceId: device.deviceId,
            label: device.label,
          });
      })
      .catch((error) => {
        restoreError = error;
        if (error.name === "InvalidStateError") restoreAttempts.delete(key);
      })
      .finally(() => {
        if (restoring === operation) restoring = null;
        requestRefresh();
      });
    restoring = operation;
    requestRefresh();
  }
  function requestRefresh() {
    if (refreshPromise) {
      refreshAgain = true;
      return refreshPromise;
    }
    refreshAgain = false;
    refreshPromise = Promise.resolve()
      .then(refresh)
      .catch(() => {
        status = {
          kind: "error",
          message:
            "Routing failed. Reload this page to reconnect the extension.",
          count: 0,
        };
        phase = "error";
      })
      .finally(() => {
        refreshPromise = null;
        if (refreshAgain) requestRefresh();
      });
    return refreshPromise;
  }
  function snapshot() {
    const current = UARCore.resolve(
      accessGranted ? state : { ...state, enabled: false },
      location.href,
    );
    const known =
      current.rule?.id === selected?.rule?.id &&
      current.sinkId === selected?.sinkId;
    const currentStatus =
      known && !(current.rule && status.kind === "idle")
        ? status
        : {
            kind: "checking",
            message: "Checking this tab's saved audio route…",
            count: router.entries.size,
          };
    return {
      ...currentStatus,
      rule: current.rule,
      origin: location.origin,
      outputName:
        state.outputs.find((output) => output.id === current.rule?.outputId)
          ?.name || "System default",
      diagnostics: {
        version: controllerVersion,
        inputAccess: selected?.rule?.micUnlock ? inputAccess.state : "disabled",
        phase,
        refreshes: refreshCount,
        refreshPending: !!refreshPromise,
        followUpPending: refreshAgain,
        observedRoots: roots.size,
        ...router.diagnostics(),
      },
    };
  }
  async function load() {
    [state, accessGranted] = await Promise.all([
      browser.runtime.sendMessage({ type: "get-config" }),
      browser.runtime.sendMessage({ type: "site-access" }),
    ]);
    discover();
    requestRefresh();
  }
  function showPicker() {
    if (!accessGranted)
      throw new Error(
        "Allow this website in Manage rules before choosing an output.",
      );
    const current = UARCore.resolve(state, location.href);
    if (!current.rule || current.rule.outputId === "default")
      throw new Error("Add a rule for a named output first.");
    if (panel) panel.remove();
    const rule = current.rule;
    const output = state.outputs.find((item) => item.id === rule.outputId);
    panel = document.createElement("div");
    panel.style.cssText =
      "all:initial!important;position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important;display:block!important";
    const shadow = panel.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent =
      ":host{color-scheme:dark}*{box-sizing:border-box}.card{width:min(340px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:22px;background:#182925;color:#f2f6ef;border:1px solid #60816b;border-radius:16px;box-shadow:0 16px 64px #0008;font:14px/1.5 system-ui,sans-serif}h2{font-size:18px;margin:6px 0 12px}p{overflow-wrap:anywhere}button{font:inherit;cursor:pointer;border:0;border-radius:8px;padding:10px 14px;background:#a9efbd;color:#14221a;font-weight:650;max-width:100%}button:focus-visible{outline:2px solid #b4edbd;outline-offset:3px}.close{float:right;background:transparent;color:#ddd;padding:0 6px;font-size:24px}.muted{color:#bacbbe;font-size:12px}button:disabled{opacity:.6;cursor:wait}";
    const card = document.createElement("section");
    card.className = "card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Choose audio output");
    const close = document.createElement("button");
    close.className = "close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close output selector");
    const previousFocus = document.activeElement;
    const closePanel = () => {
      panel.remove();
      panel = null;
      if (previousFocus?.isConnected) previousFocus.focus();
      requestRefresh();
    };
    close.onclick = closePanel;
    shadow.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closePanel();
      }
    });
    const heading = document.createElement("h2");
    heading.textContent = "Choose audio output";
    const text = document.createElement("p");
    text.textContent = `Select the device to use for “${output.name}” on ${location.hostname}.`;
    const button = document.createElement("button");
    button.textContent = "Choose device in Firefox";
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = rule.micUnlock
      ? "Click-free routing is enabled for this rule. Its optional microphone permission must be granted on each website once."
      : "Select the actual speaker to assign to this name. It must already be connected to this PC. No microphone access is requested for this rule.";
    button.onclick = async () => {
      try {
        if (!supported)
          throw new Error(
            "Audio output selection is unavailable. Check Firefox version and this site's speaker-selection policy.",
          );
        // Invoke synchronously in a real page click; popup messages do not carry activation.
        // An explicit choice must open the picker. Passing the saved deviceId
        // here can silently reuse it and prevents choosing another speaker.
        const selection = selectOutput({});
        button.disabled = true;
        button.textContent = "Waiting for Firefox…";
        note.textContent =
          "Choose a speaker in Firefox's address-bar popup. Keep this tab in the foreground.";
        const device = await selection;
        if (!device.deviceId || device.deviceId === "default")
          throw new Error(
            "Select a specific speaker or headset. Use the System default output in your rule to follow Windows.",
          );
        exposedIds.add(device.deviceId);
        restoreError = null;
        state = await browser.runtime.sendMessage({
          type: "grant-output",
          outputId: rule.outputId,
          deviceId: device.deviceId,
          label: device.label,
        });
        await withTimeout(
          requestRefresh(),
          4000,
          "The device is saved, but Firefox has not finished routing audio. Reload this tab to retry.",
        );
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
        if (button.textContent === "Waiting for Firefox…")
          button.textContent = "Choose device in Firefox";
      }
    };
    card.append(close, heading, text, button, note);
    if (rule.micUnlock) {
      const inputDescription = document.createElement("p");
      inputDescription.className = "muted";
      inputDescription.textContent =
        "This briefly opens a microphone stream on each new page and immediately stops it. The website also gains microphone permission. Remember the permission in Firefox for future tabs.";
      const inputButton = document.createElement("button");
      inputButton.textContent = "Allow microphone for automatic routing";
      inputButton.onclick = async () => {
        inputButton.disabled = true;
        try {
          const fresh = UARCore.ruleFor(state, location.href);
          if (!fresh?.micUnlock || fresh.id !== rule.id || !accessGranted)
            throw new Error(
              "This rule's microphone workaround is no longer enabled.",
            );
          const opened = await inputAccess.ensure(true);
          if (!opened)
            throw (
              inputAccess.error ||
              new Error("Microphone access was not granted.")
            );
          await requestRefresh();
          inputDescription.textContent =
            "The temporary input was stopped. With a remembered microphone permission, new tabs can restore the saved speaker without a click. Select your speaker above if it is not assigned yet.";
        } catch (error) {
          inputDescription.textContent = error.message;
        } finally {
          inputButton.disabled = false;
        }
      };
      card.append(inputDescription, inputButton);
    }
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
          requestRefresh();
          return true;
        });
    if (message.type === "status") return ready.then(snapshot);
    if (message.type === "choose-output") {
      return ready.then(showPicker);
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
  document.addEventListener(
    "loadedmetadata",
    (event) => {
      if (event.target instanceof HTMLMediaElement)
        router.invalidate(event.target);
      requestRefresh();
    },
    true,
  );
  for (const event of ["loadeddata", "canplay", "playing"])
    document.addEventListener(event, () => requestRefresh(), true);
  for (const type of ["pointerdown", "pointerup", "keydown", "click"])
    document.addEventListener(
      type,
      (event) => {
        if (event.isTrusted) restoreSavedOutput();
      },
      true,
    );
  observeRoot(document);
  navigator.mediaDevices?.addEventListener("devicechange", () =>
    requestRefresh(),
  );
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      discover();
      requestRefresh();
    }
  });
  window.addEventListener("popstate", () => requestRefresh());
  window.addEventListener("hashchange", () => requestRefresh());
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      requestRefresh();
    }
  }, 1000);
  setInterval(() => {
    pruneRoots();
    if (selected?.rule) {
      // Mutations still discover new players in background tabs. Reserve the
      // fallback whole-page scan for visible documents, where it can catch
      // shadow roots attached later to an existing host.
      if (document.visibilityState === "visible") discover();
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
