const { test, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs");
test("popup status stays responsive and updates without reinjecting the controller", async ({
  page,
}) => {
  await page.route("https://popup.test/**", (route) => {
    const filename = new URL(route.request().url()).pathname.slice(1);
    const types = {
      ".js": "text/javascript",
      ".html": "text/html",
      ".css": "text/css",
      ".svg": "image/svg+xml",
    };
    return route.fulfill({
      body: fs.readFileSync(
        path.resolve(__dirname, "../../extension", filename),
      ),
      contentType: types[path.extname(filename)],
    });
  });
  await page.addInitScript(() => {
    const rule = {
      id: "yt",
      name: "YouTube on speakers",
      pattern: "https://*.youtube.com/*",
      outputId: "sonos",
      enabled: true,
    };
    window.popupFixture = { kind: "checking", injected: 0, reads: 0 };
    window.browser = {
      runtime: {
        sendMessage: async (message) => {
          if (message.type === "prepare-tab") {
            popupFixture.injected++;
            return true;
          }
          return {
            schema: 1,
            enabled: true,
            outputs: [{ id: "sonos", name: "SONOS" }],
            rules: [rule],
            grants: {},
          };
        },
        openOptionsPage: async () => {},
      },
      permissions: { contains: async () => true },
      tabs: {
        query: async () => [
          { id: 5, url: "https://www.youtube.com/watch?v=test" },
        ],
        sendMessage: async () => {
          popupFixture.reads++;
          return {
            kind: popupFixture.kind,
            message:
              popupFixture.kind === "routed"
                ? "Output applied."
                : "Checking this tab's saved audio route…",
            rule,
            outputName: "SONOS",
            diagnostics: {
              phase: popupFixture.kind,
              version: "0.1.3",
              refreshPending: false,
            },
          };
        },
      },
    };
  });
  await page.goto("https://popup.test/popup.html");
  await expect(page.locator("#status-kind")).toHaveText("Checking route");
  await expect(page.locator("#add-rule")).toBeHidden();
  await page.evaluate(() => {
    popupFixture.kind = "routed";
  });
  await expect(page.locator("#status-kind")).toHaveText("Rule active");
  expect(await page.evaluate(() => popupFixture.injected)).toBe(0);
  await expect(page.locator("#route-name")).toHaveText(
    "YouTube on speakers → SONOS",
  );
});
