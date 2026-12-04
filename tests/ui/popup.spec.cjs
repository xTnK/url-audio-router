const { test, expect } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs");
test("popup status stays responsive and updates without reinjecting the controller", async ({
  page,
}) => {
  await setup(page);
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

test("popup clears a transient tab error when routing responds again", async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator("#choose")).toBeVisible();
  await page.evaluate(() => {
    popupFixture.fail = true;
  });
  await expect(page.locator("#notice")).toContainText(
    "Temporarily unavailable",
  );
  await expect(page.locator("#status-kind")).toHaveText("Needs attention");
  await page.evaluate(() => {
    popupFixture.fail = false;
    popupFixture.kind = "routed";
  });
  await expect(page.locator("#status-kind")).toHaveText("Rule active");
  await expect(page.locator("#notice")).toBeEmpty();
  await expect(page.locator("#reload-tab")).toBeHidden();
});

test("pause hides stale device controls and a late poll cannot restore them", async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator("#choose")).toBeVisible();
  await page.evaluate(() => {
    popupFixture.hold = true;
  });
  await expect
    .poll(() => page.evaluate(() => !!popupFixture.complete))
    .toBe(true);
  await page
    .getByRole("button", { name: "Pause routing", exact: true })
    .click();
  await expect(page.locator("#status-kind")).toHaveText("Paused");
  await page.evaluate(() => {
    popupFixture.complete();
  });
  await expect(page.locator("#choose")).toBeHidden();
  await expect(page.locator("#routing-details")).toBeHidden();
  await expect(page.locator("#status-message")).toContainText(
    "Routing is paused",
  );
});

test("popup shows add-rule guidance after navigating outside a rule", async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator("#choose")).toBeVisible();
  await page.evaluate(() => {
    popupFixture.noRule = true;
  });
  await expect(page.locator("#route-name")).toHaveText("No matching rule");
  await expect(page.locator("#choose")).toBeHidden();
  await expect(page.locator("#add-rule")).toBeVisible();
});

async function setup(page) {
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
    window.popupFixture = {
      kind: "checking",
      injected: 0,
      reads: 0,
      enabled: true,
      fail: false,
      hold: false,
      noRule: false,
    };
    window.browser = {
      runtime: {
        sendMessage: async (message) => {
          if (message.type === "prepare-tab") {
            popupFixture.injected++;
            return true;
          }
          if (message.type === "save-config") {
            popupFixture.enabled = message.config.enabled;
            return message.config;
          }
          return {
            schema: 1,
            enabled: popupFixture.enabled,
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
          if (popupFixture.fail) throw new Error("Temporarily unavailable");
          if (popupFixture.hold)
            await new Promise((resolve) => {
              popupFixture.complete = resolve;
            });
          return {
            kind: popupFixture.noRule ? "idle" : popupFixture.kind,
            message:
              popupFixture.kind === "routed"
                ? "Output applied."
                : "Checking this tab's saved audio route…",
            rule: popupFixture.noRule ? null : rule,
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
}
