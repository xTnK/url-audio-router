const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const core = require("../extension/core.js");
async function setup() {
  let state = core.fresh(),
    handler,
    registrations = [];
  const granted = new Set();
  const tabs = [];
  const event = () => ({ addListener() {} });
  const browser = {
    runtime: {
      getURL: (file) => `moz-extension://test-id/${file}`,
      onMessage: {
        addListener(fn) {
          handler = fn;
        },
      },
      onInstalled: event(),
      onStartup: event(),
    },
    storage: {
      local: {
        get: async () => ({ config: structuredClone(state) }),
        set: async (input) => {
          state = structuredClone(input.config);
        },
      },
    },
    permissions: {
      contains: async ({ origins }) =>
        origins.every((item) => granted.has(item)),
      onAdded: event(),
      onRemoved: event(),
    },
    scripting: {
      getRegisteredContentScripts: async () => registrations,
      unregisterContentScripts: async () => {
        registrations = [];
      },
      registerContentScripts: async (scripts) => {
        registrations = scripts;
      },
      executeScript: async () => [],
    },
    tabs: {
      query: async () => tabs,
      sendMessage: async () => (tabs.length ? new Promise(() => {}) : true),
    },
  };
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../extension/background.js"), "utf8"),
    { browser, UARCore: core, console, URL, setTimeout, clearTimeout },
  );
  await new Promise((resolve) => setImmediate(resolve));
  return {
    send: (
      message,
      sender = { url: "moz-extension://test-id/options.html", tab: { id: 5 } },
    ) => handler(message, sender),
    granted,
    state: () => state,
    registrations: () => registrations,
    tabs,
  };
}
test("saving registers only permitted websites and pausing unregisters them", async () => {
  const app = await setup(),
    c = core.fresh();
  c.rules.push({
    id: "r",
    name: "YouTube",
    pattern: "https://*.youtube.com/*",
    outputId: "default",
    enabled: true,
  });
  await app.send({ type: "save-config", config: c });
  assert.equal(app.registrations().length, 0);
  app.granted.add("https://*.youtube.com/*");
  await app.send({ type: "save-config", config: c });
  assert.equal(app.registrations()[0].matches[0], "https://*.youtube.com/*");
  await app.send({ type: "save-config", config: { ...c, enabled: false } });
  assert.equal(app.registrations().length, 0);
});

test("an upgrade replaces stale persistent script dependencies even when hosts are unchanged", async () => {
  const app = await setup(),
    c = core.fresh();
  c.rules.push({
    id: "r",
    name: "YouTube",
    pattern: "https://*.youtube.com/*",
    outputId: "default",
    enabled: true,
  });
  app.granted.add("https://*.youtube.com/*");
  await app.send({ type: "save-config", config: c });
  // Model Firefox retaining the previous version's registered script list.
  app.registrations()[0].js = ["core.js", "router.js", "content.js"];
  await app.send({ type: "save-config", config: c });
  assert.deepEqual(Array.from(app.registrations()[0].js), [
    "core.js",
    "router.js",
    "input-access.js",
    "content.js",
  ]);
  assert.equal(app.registrations()[0].runAt, "document_start");
});
test("device grants use sender origin, require a matching rule, and survive stale editor saves", async () => {
  const app = await setup(),
    c = core.fresh();
  c.outputs.push({ id: "s", name: "Speaker" });
  c.rules.push({
    id: "r",
    name: "Music",
    pattern: "https://*.youtube.com/*",
    outputId: "s",
    enabled: true,
  });
  await app.send({ type: "save-config", config: c });
  app.granted.add("https://www.youtube.com/*");
  const sender = {
    tab: { id: 1 },
    frameId: 0,
    url: "https://www.youtube.com/watch?v=x",
  };
  await app.send(
    {
      type: "grant-output",
      outputId: "s",
      deviceId: "device-one",
      label: "Speaker",
      origin: "https://attacker.test",
    },
    sender,
  );
  assert.equal(
    app.state().grants["https://www.youtube.com"].s.deviceId,
    "device-one",
  );
  assert.equal(app.state().grants["https://attacker.test"], undefined);
  await app.send({ type: "save-config", config: c });
  assert.equal(
    app.state().grants["https://www.youtube.com"].s.deviceId,
    "device-one",
  );
  await assert.rejects(
    app.send(
      { type: "grant-output", outputId: "s", deviceId: "bad", label: "" },
      { ...sender, url: "https://x.com/" },
    ),
  );
});
test("a content script cannot save extension settings or inject scripts into other tabs", async () => {
  const app = await setup(),
    sender = { tab: { id: 1 }, frameId: 0, url: "https://example.com/" };
  assert.equal(
    app.send({ type: "save-config", config: core.fresh() }, sender),
    undefined,
  );
  assert.equal(app.send({ type: "prepare-tab", tabId: 2 }, sender), undefined);
});
test("a nonresponsive open tab cannot indefinitely hold a settings save", async () => {
  const app = await setup(),
    c = core.fresh();
  c.rules.push({
    id: "r",
    name: "YouTube",
    pattern: "https://*.youtube.com/*",
    outputId: "default",
    enabled: true,
  });
  app.granted.add("https://*.youtube.com/*");
  app.tabs.push({ id: 20, url: "https://www.youtube.com/watch?v=test" });
  const start = Date.now();
  await app.send({ type: "save-config", config: c });
  assert.equal(app.state().rules[0].id, "r");
  assert.ok(Date.now() - start < 3500);
});
