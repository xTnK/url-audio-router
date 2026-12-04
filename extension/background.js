/* global UARCore */
"use strict";
const CONFIG_KEY = "config";
const FILES = ["core.js", "router.js", "input-access.js", "content.js"];
let operations = Promise.resolve();
function queue(operation) {
  const result = operations.then(operation);
  operations = result.catch((error) =>
    console.error("URL Audio Router:", error.message),
  );
  return result;
}
async function config() {
  return UARCore.validate(
    (await browser.storage.local.get(CONFIG_KEY)).config || UARCore.fresh(),
  );
}
async function inject(tabId) {
  try {
    const response = await bounded(
      browser.tabs.sendMessage(tabId, { type: "status" }, { frameId: 0 }),
      500,
    );
    if (
      response?.diagnostics?.version ===
      (browser.runtime.getManifest?.().version || "development")
    )
      return;
  } catch {
    /* First injection or an older controller. */
  }
  await browser.scripting.executeScript({ target: { tabId }, files: FILES });
}
function bounded(promise, milliseconds) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("A tab did not reply in time.")),
        milliseconds,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}
async function reconcile() {
  const state = await config(),
    permissions = [];
  if (state.enabled)
    for (const rule of state.rules.filter((item) => item.enabled)) {
      const origin = UARCore.parsePattern(rule.pattern).permission;
      if (
        !permissions.includes(origin) &&
        (await browser.permissions.contains({ origins: [origin] }))
      )
        permissions.push(origin);
    }
  const current = await browser.scripting.getRegisteredContentScripts();
  const ours = current.filter((item) => item.id.startsWith("uar-"));
  const desired = permissions.sort();
  const registration = ours[0];
  // Registrations survive extension upgrades. Matching hosts alone can leave
  // an old dependency list installed when a new helper is added to the package.
  if (
    JSON.stringify(registration?.matches?.slice().sort() || []) !==
      JSON.stringify(desired) ||
    ours.length > 1 ||
    (registration &&
      (!desired.length ||
        registration.id !== "uar-sites" ||
        JSON.stringify(registration.js) !== JSON.stringify(FILES) ||
        registration.runAt !== "document_start" ||
        registration.allFrames !== false ||
        registration.persistAcrossSessions !== true))
  ) {
    if (ours.length)
      await browser.scripting.unregisterContentScripts({
        ids: ours.map((item) => item.id),
      });
    if (desired.length)
      await browser.scripting.registerContentScripts([
        {
          id: "uar-sites",
          matches: desired,
          js: FILES,
          runAt: "document_start",
          allFrames: false,
          persistAcrossSessions: true,
        },
      ]);
  }
  await Promise.allSettled(
    (await browser.tabs.query({})).map(async (tab) => {
      try {
        await bounded(
          browser.tabs.sendMessage(
            tab.id,
            { type: "access-changed" },
            { frameId: 0 },
          ),
          1000,
        );
      } catch {
        /* No controller in this tab. */
      }
      // Existing controllers receive storage changes even when their rule was removed.
      if (
        tab.id &&
        tab.url &&
        desired.some((pattern) => UARCore.matches(pattern, tab.url))
      ) {
        try {
          await bounded(inject(tab.id), 1500);
        } catch {
          /* Restricted pages cannot be injected. */
        }
      }
    }),
  );
}
browser.runtime.onMessage.addListener((message, sender) => {
  if (!message || typeof message.type !== "string") return;
  const privileged =
    typeof sender.url === "string" &&
    sender.url.startsWith(browser.runtime.getURL(""));
  if (message.type === "get-config") return config();
  if (
    message.type === "site-access" &&
    sender.tab &&
    sender.url?.startsWith("https://")
  )
    return browser.permissions.contains({
      origins: [`https://${new URL(sender.url).hostname}/*`],
    });
  if (message.type === "save-config" && privileged)
    return queue(async () => {
      const input = {
        ...message.config,
        grants: message.resetGrants ? {} : (await config()).grants,
      };
      const next = UARCore.validate(input);
      await browser.storage.local.set({ config: next });
      await reconcile();
      return next;
    });
  if (
    message.type === "grant-output" &&
    !privileged &&
    sender.tab &&
    sender.frameId === 0 &&
    sender.url?.startsWith("https://")
  )
    return queue(async () => {
      const current = await config();
      const url = sender.url,
        origin = new URL(url).origin;
      if (
        !(await browser.permissions.contains({
          origins: [`https://${new URL(url).hostname}/*`],
        }))
      )
        throw new Error(
          "Website access was revoked. Allow this website again in Manage rules.",
        );
      const rule = UARCore.ruleFor(current, url);
      if (
        !rule ||
        rule.outputId !== message.outputId ||
        !current.outputs.some((item) => item.id === message.outputId)
      )
        throw new Error("The rule changed. Reopen the output selector.");
      current.grants[origin] ||= {};
      current.grants[origin][message.outputId] = {
        deviceId: message.deviceId,
        label: message.label || "Selected audio output",
      };
      const clean = UARCore.validate(current);
      await browser.storage.local.set({ config: clean });
      return clean;
    });
  if (message.type === "prepare-tab" && privileged)
    return inject(message.tabId).then(() => true);
});
browser.runtime.onInstalled.addListener(() => queue(reconcile));
browser.runtime.onStartup.addListener(() => queue(reconcile));
browser.permissions.onAdded.addListener(() => queue(reconcile));
browser.permissions.onRemoved.addListener(() => queue(reconcile));
queue(reconcile);
