const { test, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs");
const extension = path.resolve(__dirname, "../../extension");
test("click-free microphone mode requires an explicit per-rule checkbox", async ({
  page,
}) => {
  await setup(page);
  await expect(
    page.getByLabel("Click-free routing using microphone permission", {
      exact: true,
    }),
  ).not.toBeChecked();
  await expect(page.locator("#rule-mic-unlock")).toBeDisabled();
  await page.getByLabel("Output name").fill("SONOS");
  await page.getByRole("button", { name: "Add output", exact: true }).click();
  await page
    .getByLabel("Click-free routing using microphone permission", {
      exact: true,
    })
    .check();
  await addRule(page, "Automatic YouTube", "https://*.youtube.com/*", "SONOS");
  await expect(page.locator("#rules")).toContainText(
    "Click-free microphone workaround enabled",
  );
  await page
    .locator("#rules article")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await expect(
    page.getByLabel("Click-free routing using microphone permission", {
      exact: true,
    }),
  ).toBeChecked();
  await page.getByLabel("Output", { exact: true }).selectOption("default");
  await expect(page.locator("#rule-mic-unlock")).toBeDisabled();
  await expect(page.locator("#rule-mic-unlock")).not.toBeChecked();
  await expect(page.locator("#mic-default-hint")).toBeVisible();
});
async function setup(page) {
  await page.route("https://router.test/**", (route) => {
    const filename =
      new URL(route.request().url()).pathname.slice(1).split("?")[0] ||
      "options.html";
    const file = path.join(extension, filename);
    const types = {
      ".js": "text/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".svg": "image/svg+xml",
    };
    return route.fulfill({
      body: fs.readFileSync(file),
      contentType: types[path.extname(file)] || "text/plain",
    });
  });
  await page.addInitScript(() => {
    let config = {
      schema: 1,
      enabled: true,
      outputs: [],
      rules: [],
      grants: {},
    };
    const listeners = [],
      allowed = new Set();
    window.mockRouting = { tabs: [], actions: [] };
    window.browser = {
      runtime: {
        sendMessage: async (message) => {
          if (message.type === "get-config") return structuredClone(config);
          if (message.type === "prepare-tab") {
            mockRouting.actions.push({
              action: "prepare",
              tabId: message.tabId,
            });
            return true;
          }
          if (message.type === "save-config") {
            config = structuredClone(message.config);
            listeners.forEach((fn) =>
              fn({ config: { newValue: structuredClone(config) } }, "local"),
            );
            return structuredClone(config);
          }
        },
      },
      storage: { onChanged: { addListener: (fn) => listeners.push(fn) } },
      tabs: {
        query: async () => structuredClone(mockRouting.tabs),
        sendMessage: async (tabId, message) => {
          mockRouting.actions.push({ action: message.type, tabId });
          return true;
        },
        update: async (tabId) => {
          mockRouting.actions.push({ action: "activate", tabId });
          return true;
        },
      },
      windows: {
        update: async (windowId) => {
          mockRouting.actions.push({ action: "focus", windowId });
          return true;
        },
      },
      permissions: {
        contains: async ({ origins }) =>
          origins.every((origin) => allowed.has(origin)),
        request: async ({ origins }) => {
          origins.forEach((origin) => allowed.add(origin));
          return true;
        },
      },
    };
  });
  await page.goto("https://router.test/options.html");
}
async function addRule(page, name, pattern, output = "Living room speaker") {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("URL pattern", { exact: true }).fill(pattern);
  await page
    .getByLabel("Output", { exact: true })
    .selectOption({ label: output });
  await page.getByRole("button", { name: "Save rule & allow website" }).click();
  await expect(page.locator("#notice")).toContainText("Rule saved");
}
test("create, prioritize, test, disable, edit, and delete URL rules", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await setup(page);
  await page.getByLabel("Output name").fill("Living room speaker");
  await page.getByRole("button", { name: "Add output", exact: true }).click();
  await addRule(page, "YouTube music", "https://*.youtube.com/music/*");
  await addRule(
    page,
    "Other YouTube",
    "https://*.youtube.com/*",
    "System default (follow Windows)",
  );
  await page.getByLabel("Page URL").fill("https://www.youtube.com/music/album");
  await page.getByRole("button", { name: "Find matching rule" }).click();
  await expect(page.locator("#test-result")).toContainText(
    "YouTube music → Living room speaker",
  );
  await page
    .locator("#rules article")
    .nth(1)
    .getByRole("button", { name: "Move up" })
    .click();
  await page.getByRole("button", { name: "Find matching rule" }).click();
  await expect(page.locator("#test-result")).toContainText(
    "Other YouTube → System default",
  );
  await page
    .locator("#rules article")
    .first()
    .getByRole("button", { name: "Disable", exact: true })
    .click();
  await page.getByRole("button", { name: "Find matching rule" }).click();
  await expect(page.locator("#test-result")).toContainText("YouTube music");
  await page
    .locator("#rules article")
    .nth(1)
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill("Music only");
  await page.getByRole("button", { name: "Save rule & allow website" }).click();
  await expect(page.locator("#rules")).toContainText("Music only");
  await page
    .locator("#rules article")
    .first()
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page.locator("#rule-count")).toHaveText("1 rule");
  await page.screenshot({
    path: "test-results/rules-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/rules-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("invalid patterns and imports cannot replace good settings", async ({
  page,
}) => {
  await setup(page);
  await page.getByLabel("Name", { exact: true }).fill("Bad rule");
  await page
    .getByLabel("URL pattern", { exact: true })
    .fill("https://youtube.com.evil@attacker.test/*");
  await page.getByRole("button", { name: "Save rule & allow website" }).click();
  await expect(page.locator("#notice")).toHaveClass(/error/);
  await expect(page.locator("#rule-count")).toHaveText("0 rules");
  await page.getByRole("button", { name: "Import rules", exact: true }).click();
  await expect(page.locator("#notice")).toContainText("Check Replace");
  await page.locator("#replace-confirm").check();
  await page.locator("#import-file").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"schema":99}'),
  });
  await expect(page.locator("#notice")).toContainText("Import failed");
  await expect(page.locator("#rule-count")).toHaveText("0 rules");
});
test("a SONOS label stays unassigned until a real device is selected on its website", async ({
  page,
}) => {
  await setup(page);
  await page.getByLabel("Output name").fill("SONOS");
  await page.getByRole("button", { name: "Add output", exact: true }).click();
  await expect(page.locator("#outputs")).toContainText(
    "Awaiting device selection",
  );
  await addRule(page, "YouTube", "https://*.youtube.com/*", "SONOS");
  await expect(page.locator("#rules")).toContainText(
    "no saved device selection",
  );
  await page
    .getByRole("button", { name: "Select real device", exact: true })
    .click();
  await expect(page.locator("#notice")).toContainText(
    "Open a page matching this rule",
  );
  await page.evaluate(() => {
    mockRouting.tabs = [
      {
        id: 42,
        windowId: 7,
        url: "https://www.youtube.com/watch?v=demo",
        active: false,
      },
    ];
  });
  await page
    .getByRole("button", { name: "Select real device", exact: true })
    .click();
  await expect(page.locator("#notice")).toContainText(
    "Continue on the website",
  );
  expect(await page.evaluate(() => mockRouting.actions)).toEqual([
    { action: "prepare", tabId: 42 },
    { action: "choose-output", tabId: 42 },
    { action: "activate", tabId: 42 },
    { action: "focus", windowId: 7 },
  ]);
  await page.evaluate(async () => {
    const config = await browser.runtime.sendMessage({ type: "get-config" });
    config.grants["https://www.youtube.com"] = {
      [config.outputs[0].id]: {
        deviceId: "real-device-id",
        label: "SONOS Move Stereo",
      },
    };
    await browser.runtime.sendMessage({ type: "save-config", config });
  });
  await expect(page.locator("#outputs")).toContainText(
    "SONOS Move Stereo on www.youtube.com",
  );
  await expect(page.locator("#rules")).toContainText(
    "Saved selections: SONOS Move Stereo",
  );
});
