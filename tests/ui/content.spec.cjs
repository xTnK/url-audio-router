const { test, expect } = require("@playwright/test");
const path = require("node:path");
async function setup(page) {
  await page.route("https://router.test/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html><head><title>Routing fixture</title></head><body><video id="player"></video></body></html>',
    }),
  );
  await page.addInitScript(() => {
    const sinks = new WeakMap();
    window.fixture = {
      allowed: true,
      available: true,
      blocked: false,
      messages: [],
      storageListeners: [],
      calls: [],
      config: {
        schema: 1,
        enabled: true,
        outputs: [{ id: "speaker", name: "Bluetooth speaker" }],
        rules: [
          {
            id: "r",
            name: "Music",
            pattern: "https://router.test/music/*",
            outputId: "speaker",
            enabled: true,
          },
        ],
        grants: {
          "https://router.test": {
            speaker: { deviceId: "bluetooth-origin-id", label: "Speaker" },
          },
        },
      },
    };
    Object.defineProperty(HTMLMediaElement.prototype, "sinkId", {
      configurable: true,
      get() {
        return sinks.get(this) || "";
      },
    });
    HTMLMediaElement.prototype.setSinkId = async function (id) {
      fixture.calls.push(id);
      if (id && fixture.blocked)
        throw new DOMException("Blocked", "NotAllowedError");
      if (id && !fixture.available)
        throw new DOMException("Unavailable", "NotFoundError");
      sinks.set(this, id);
    };
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      configurable: true,
      value: async () =>
        fixture.available
          ? [
              {
                kind: "audiooutput",
                deviceId: "bluetooth-origin-id",
                label: "Speaker",
              },
            ]
          : [],
    });
    Object.defineProperty(navigator.mediaDevices, "selectAudioOutput", {
      configurable: true,
      value: async () => ({
        kind: "audiooutput",
        deviceId: "bluetooth-origin-id",
        label: "Speaker",
      }),
    });
    window.browser = {
      runtime: {
        sendMessage: async (message) =>
          message.type === "site-access"
            ? fixture.allowed
            : structuredClone(fixture.config),
        onMessage: { addListener: (fn) => fixture.messages.push(fn) },
      },
      storage: {
        onChanged: { addListener: (fn) => fixture.storageListeners.push(fn) },
      },
    };
    fixture.status = () => fixture.messages[0]({ type: "status" });
    fixture.change = () =>
      fixture.storageListeners.forEach((fn) =>
        fn({ config: { newValue: structuredClone(fixture.config) } }, "local"),
      );
  });
  await page.goto("https://router.test/music/song");
  for (const file of ["core.js", "router.js", "content.js"])
    await page.addScriptTag({
      path: path.resolve(__dirname, "../../extension", file),
    });
  await expect.poll(() => page.evaluate(() => fixture.messages.length)).toBe(1);
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("routed");
}
test("Bluetooth loss with an unchanged sink ID falls back and reconnects", async ({
  page,
}) => {
  await setup(page);
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("bluetooth-origin-id");
  await page.evaluate(() => {
    fixture.available = false;
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("error");
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("");
  await page.evaluate(() => {
    fixture.available = true;
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("routed");
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("bluetooth-origin-id");
});
test("navigation out of a matching URL and global pause restore original sinks", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    history.pushState({}, "", "/other");
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("idle");
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("");
  await page.evaluate(() => {
    history.pushState({}, "", "/music/next");
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("routed");
  await page.evaluate(() => {
    fixture.config.enabled = false;
    fixture.change();
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("idle");
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("");
});
test("new media in open shadow roots is discovered and routed", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "shadow-player";
    host.attachShadow({ mode: "open" }).append(document.createElement("audio"));
    document.body.append(host);
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).count))
    .toBe(2);
  expect(
    await page
      .locator("#shadow-player audio")
      .evaluate((player) => player.sinkId),
  ).toBe("bluetooth-origin-id");
});
test("renewed permission is requested explicitly, with no automatic selector prompt", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    fixture.blocked = true;
    fixture.config.grants = {};
    fixture.change();
  });
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("authorization");
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("");
});
test("revoking website access releases players in an already open page", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    fixture.allowed = false;
    await fixture.messages[0]({ type: "access-changed" });
  });
  expect(await page.evaluate(async () => (await fixture.status()).kind)).toBe(
    "idle",
  );
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("");
});
