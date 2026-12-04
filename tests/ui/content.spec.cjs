const { test, expect } = require("@playwright/test");
const path = require("node:path");
test("opt-in mode routes a fresh tab without activation and immediately stops its temporary input", async ({
  page,
}) => {
  await setup(page, {
    freshPermission: true,
    micUnlock: true,
    microphonePermission: "granted",
  });
  const result = await page.evaluate(async () => ({
    activation: navigator.userActivation.isActive,
    requests: fixture.inputRequests,
    stopped: fixture.stoppedTracks,
    picker: fixture.selectionRequests.length,
    status: await fixture.status(),
  }));
  expect(result.activation).toBe(false);
  expect(result.requests).toBe(1);
  expect(result.stopped).toBe(1);
  expect(result.picker).toBe(0);
  expect(result.status.kind).toBe("routed");
  expect(result.status.diagnostics.inputAccess).toBe("ready");
});
test("a stored microphone permission does not capture when the workaround is off", async ({
  page,
}) => {
  await setup(page, { freshPermission: true, microphonePermission: "granted" });
  expect(await page.evaluate(() => fixture.inputRequests)).toBe(0);
});
test("an opted-in rule does not silently prompt for a missing microphone permission", async ({
  page,
}) => {
  await setup(page, { freshPermission: true, micUnlock: true });
  expect(await page.evaluate(() => fixture.inputRequests)).toBe(0);
  await page.evaluate(async () => {
    await fixture.messages[0]({ type: "choose-output" });
    fixture.microphonePermission = "granted";
  });
  await page
    .getByRole("button", {
      name: "Allow microphone for automatic routing",
      exact: true,
    })
    .click();
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("routed");
  expect(await page.evaluate(() => fixture.stoppedTracks)).toBe(1);
});
async function setup(
  page,
  {
    freshPermission = false,
    rotateId = false,
    micUnlock = false,
    microphonePermission = "prompt",
  } = {},
) {
  await page.route("https://router.test/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html><head><title>Routing fixture</title></head><body><video id="player"></video></body></html>',
    }),
  );
  await page.addInitScript(
    ({ freshPermission, rotateId, micUnlock, microphonePermission }) => {
      // Playwright injection can carry activation in Chromium. Model a fresh
      // inactive Firefox document explicitly; native Firefox tests also assert it.
      if (micUnlock && microphonePermission === "granted")
        Object.defineProperty(navigator, "userActivation", {
          configurable: true,
          value: { isActive: false, hasBeenActive: false },
        });
      // Expose only test-created shadow UI to accessibility locators.
      // Production keeps its panels closed; real Firefox tests cover that form.
      const attachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (options) {
        return attachShadow.call(this, { ...options, mode: "open" });
      };
      const sinks = new WeakMap();
      Object.defineProperty(HTMLMediaElement.prototype, "readyState", {
        configurable: true,
        get: () => 4,
      });
      window.fixture = {
        allowed: true,
        available: true,
        exposed: !freshPermission,
        rotateId,
        selectionRequests: [],
        stallSelection: false,
        blocked: false,
        microphonePermission,
        inputRequests: 0,
        stoppedTracks: 0,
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
              micUnlock,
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
        if (id && (!fixture.available || !fixture.exposed))
          throw new DOMException("Unavailable", "NotFoundError");
        sinks.set(this, id);
      };
      Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
        configurable: true,
        value: async () =>
          fixture.available && fixture.exposed
            ? [
                {
                  kind: "audiooutput",
                  deviceId: fixture.rotateId
                    ? "rotated-origin-id"
                    : "bluetooth-origin-id",
                  label: "Speaker",
                },
              ]
            : [],
      });
      Object.defineProperty(navigator.mediaDevices, "selectAudioOutput", {
        configurable: true,
        value: async (options) => {
          fixture.selectionRequests.push({
            deviceId: options?.deviceId,
            activated: navigator.userActivation.isActive,
          });
          if (fixture.stallSelection) return new Promise(() => {});
          if (!navigator.userActivation.isActive)
            throw new DOMException(
              "A page gesture is required",
              "InvalidStateError",
            );
          fixture.exposed = true;
          return {
            kind: "audiooutput",
            deviceId: fixture.rotateId
              ? "rotated-origin-id"
              : "bluetooth-origin-id",
            label: "Speaker",
          };
        },
      });
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: async () => {
          fixture.inputRequests++;
          if (fixture.microphonePermission !== "granted")
            throw new DOMException("Denied", "NotAllowedError");
          fixture.exposed = true;
          return {
            getTracks: () => [
              {
                stop() {
                  fixture.stoppedTracks++;
                },
              },
            ],
          };
        },
      });
      navigator.permissions.query = async () => ({
        state: fixture.microphonePermission,
      });
      window.browser = {
        runtime: {
          sendMessage: async (message) => {
            if (message.type === "site-access") return fixture.allowed;
            if (message.type === "grant-output")
              fixture.config.grants[location.origin][message.outputId] = {
                deviceId: message.deviceId,
                label: message.label,
              };
            return structuredClone(fixture.config);
          },
          onMessage: { addListener: (fn) => fixture.messages.push(fn) },
        },
        storage: {
          onChanged: { addListener: (fn) => fixture.storageListeners.push(fn) },
        },
      };
      fixture.status = () => fixture.messages[0]({ type: "status" });
      fixture.change = () =>
        fixture.storageListeners.forEach((fn) =>
          fn(
            { config: { newValue: structuredClone(fixture.config) } },
            "local",
          ),
        );
    },
    { freshPermission, rotateId, micUnlock, microphonePermission },
  );
  await page.goto("https://router.test/music/song");
  for (const file of ["core.js", "router.js", "input-access.js", "content.js"])
    await page.addScriptTag({
      path: path.resolve(__dirname, "../../extension", file),
    });
  await expect.poll(() => page.evaluate(() => fixture.messages.length)).toBe(1);
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe(
      freshPermission
        ? micUnlock
          ? microphonePermission === "granted"
            ? "routed"
            : "input-permission"
          : "activation"
        : "routed",
    );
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
test("a new same-origin tab restores its saved speaker on a normal page click", async ({
  page,
  context,
}) => {
  await setup(page);
  const newTab = await context.newPage();
  await setup(newTab, { freshPermission: true });
  expect(await newTab.evaluate(() => fixture.selectionRequests)).toEqual([]);
  await expect(newTab.locator("#url-audio-router-resume")).toBeVisible();
  await newTab.locator("#player").click();
  await expect
    .poll(() => newTab.evaluate(async () => (await fixture.status()).kind))
    .toBe("routed");
  expect(
    await newTab.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("bluetooth-origin-id");
  expect(await newTab.evaluate(() => fixture.selectionRequests)).toEqual([
    { deviceId: "bluetooth-origin-id", activated: true },
  ]);
  await expect(newTab.locator("#url-audio-router-resume")).toHaveCount(0);
});
test("restoration saves a rotated device ID and the autoplay button uses a real gesture", async ({
  page,
}) => {
  await setup(page, { freshPermission: true, rotateId: true });
  await page.locator("#url-audio-router-resume").click();
  await expect
    .poll(() => page.evaluate(async () => (await fixture.status()).kind))
    .toBe("routed");
  expect(
    await page.evaluate(
      () => fixture.config.grants[location.origin].speaker.deviceId,
    ),
  ).toBe("rotated-origin-id");
  expect(
    await page.locator("#player").evaluate((player) => player.sinkId),
  ).toBe("rotated-origin-id");
});
test("manual choice opens the picker once and recovers from an unanswered Firefox request", async ({
  page,
}) => {
  await setup(page, { freshPermission: true });
  await page.clock.install();
  await page.evaluate(async () => {
    fixture.stallSelection = true;
    await fixture.messages[0]({ type: "choose-output" });
  });
  const choose = page.getByRole("button", {
    name: "Choose device in Firefox",
    exact: true,
  });
  await choose.click();
  expect(await page.evaluate(() => fixture.selectionRequests.length)).toBe(1);
  expect(
    await page.evaluate(() => fixture.selectionRequests[0].deviceId),
  ).toBeUndefined();
  await page.clock.fastForward(13000);
  await expect(
    page.getByText("Firefox has not completed the speaker request.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(choose).toBeEnabled();
  await choose.click();
  await expect(
    page.getByText("Firefox already has a speaker request pending.", {
      exact: false,
    }),
  ).toBeVisible();
  expect(await page.evaluate(() => fixture.selectionRequests.length)).toBe(1);
});
test("a hidden tab does not wait indefinitely for device enumeration", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      configurable: true,
      value: () => new Promise(() => {}),
    });
  });
  expect(await page.evaluate(async () => (await fixture.status()).kind)).toBe(
    "routed",
  );
});

test("a burst of media events cannot put popup status behind an enumeration backlog", async ({
  page,
}) => {
  await setup(page);
  await page.clock.install();
  await page.evaluate(() => {
    fixture.enumerations = 0;
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      configurable: true,
      value: () => {
        fixture.enumerations++;
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve([
                {
                  kind: "audiooutput",
                  deviceId: "bluetooth-origin-id",
                  label: "Speaker",
                },
              ]),
            300,
          ),
        );
      },
    });
    for (let index = 0; index < 200; index++)
      document
        .getElementById("player")
        .dispatchEvent(new Event("loadedmetadata"));
    fixture.status().then((result) => {
      fixture.lastStatus = result;
    });
  });
  await page.clock.runFor(4500);
  const result = await page.evaluate(() => ({
    status: fixture.lastStatus,
    enumerations: fixture.enumerations,
  }));
  expect(result.status?.kind).not.toBe("error");
  expect(result.enumerations).toBeLessThan(8);
});

test("one stalled player does not freeze routing or status for newly added players", async ({
  page,
}) => {
  await setup(page);
  await page.clock.install();
  await page.evaluate(() => {
    const stalled = document.getElementById("player");
    Object.defineProperty(stalled, "sinkId", { configurable: true, value: "" });
    stalled.setSinkId = () => new Promise(() => {});
    const healthy = document.createElement("audio");
    healthy.id = "healthy";
    document.body.append(healthy);
    healthy.dispatchEvent(new Event("loadedmetadata"));
    fixture.status().then((result) => {
      fixture.lastStatus = result;
    });
  });
  await page.clock.runFor(4500);
  expect(
    await page.locator("#healthy").evaluate((player) => player.sinkId),
  ).toBe("bluetooth-origin-id");
  expect(await page.evaluate(() => fixture.lastStatus?.message)).not.toContain(
    "taking too long to update",
  );
});
test("unrelated page updates do not trigger audio-routing work", async ({
  page,
}) => {
  await setup(page);
  await page.clock.install();
  await page.clock.runFor(500);
  const before = await page.evaluate(
    async () => (await fixture.status()).diagnostics.refreshes,
  );
  await page.evaluate(() => {
    for (let index = 0; index < 500; index++) {
      const tile = document.createElement("span");
      tile.textContent = "Comment or recommendation update";
      document.body.append(tile);
      tile.remove();
    }
  });
  await page.clock.runFor(500);
  expect(
    await page.evaluate(
      async () => (await fixture.status()).diagnostics.refreshes,
    ),
  ).toBe(before);
});

test("removed shadow trees are released and reconnecting them discovers their players again", async ({
  page,
}) => {
  await page.clock.install();
  await setup(page);
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "temporary-shadow";
    host.attachShadow({ mode: "open" }).innerHTML =
      '<audio id="shadow-player"></audio>';
    document.body.append(host);
    fixture.shadowHost = host;
  });
  await page.clock.runFor(250);
  expect(
    await page.evaluate(
      () => fixture.shadowHost.shadowRoot.querySelector("audio").sinkId,
    ),
  ).toBe("bluetooth-origin-id");
  expect(
    await page.evaluate(
      async () => (await fixture.status()).diagnostics.observedRoots,
    ),
  ).toBe(2);
  await page.evaluate(() => fixture.shadowHost.remove());
  await page.clock.runFor(5500);
  expect(
    await page.evaluate(
      async () => (await fixture.status()).diagnostics.observedRoots,
    ),
  ).toBe(1);
  await page.evaluate(() => document.body.append(fixture.shadowHost));
  await page.clock.runFor(250);
  expect(
    await page.evaluate(
      () => fixture.shadowHost.shadowRoot.querySelector("audio").sinkId,
    ),
  ).toBe("bluetooth-origin-id");
  expect(
    await page.evaluate(
      async () => (await fixture.status()).diagnostics.observedRoots,
    ),
  ).toBe(2);
});

test("background tabs skip whole-document rescans while routing newly added media", async ({
  page,
}) => {
  await page.clock.install();
  await setup(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    fixture.fullScans = 0;
    const query = document.querySelectorAll.bind(document);
    document.querySelectorAll = (selector) => {
      if (selector === "*") fixture.fullScans++;
      return query(selector);
    };
    const audio = document.createElement("audio");
    audio.id = "background-player";
    document.body.append(audio);
  });
  await page.clock.runFor(11000);
  expect(
    await page
      .locator("#background-player")
      .evaluate((player) => player.sinkId),
  ).toBe("bluetooth-origin-id");
  expect(await page.evaluate(() => fixture.fullScans)).toBe(0);
});

test("the device panel fits a narrow window and Escape restores keyboard focus", async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 320, height: 480 });
  await page.evaluate(async () => {
    const player = document.getElementById("player");
    player.tabIndex = 0;
    player.focus();
    await fixture.messages[0]({ type: "choose-output" });
  });
  const panel = page.getByRole("dialog", { name: "Choose audio output" });
  await expect(panel).toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(480);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.locator("#player")).toBeFocused();
});
