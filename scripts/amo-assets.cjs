"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");
const root = path.resolve(__dirname, "..");
const directory = path.join(root, "dist", "amo");
async function main() {
  fs.mkdirSync(directory, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    });
    await page.setContent(
      `<style>html,body{margin:0;width:128px;height:128px;background:transparent}svg{display:block;width:128px;height:128px}</style>${fs.readFileSync(path.join(root, "extension/icons/router.svg"), "utf8")}`,
    );
    await page
      .locator("svg")
      .screenshot({
        path: path.join(directory, "icon-128.png"),
        omitBackground: true,
      });
    await page.route("https://router.test/**", (route) => {
      const filename =
        new URL(route.request().url()).pathname.slice(1) || "options.html";
      const types = {
        ".js": "text/javascript",
        ".css": "text/css",
        ".html": "text/html",
        ".svg": "image/svg+xml",
      };
      return route.fulfill({
        body: fs.readFileSync(path.join(root, "extension", filename)),
        contentType: types[path.extname(filename)] || "text/plain",
      });
    });
    await page.addInitScript(() => {
      const config = {
        schema: 1,
        enabled: true,
        outputs: [{ id: "speakers", name: "Living room speaker" }],
        rules: [
          {
            id: "youtube",
            name: "YouTube on speakers",
            pattern: "https://*.youtube.com/*",
            outputId: "speakers",
            enabled: true,
            micUnlock: false,
          },
          {
            id: "other",
            name: "Example site uses my usual output",
            pattern: "https://example.com/*",
            outputId: "default",
            enabled: true,
            micUnlock: false,
          },
        ],
        grants: {
          "https://www.youtube.com": {
            speakers: {
              deviceId: "fictional-demo-device",
              label: "Bluetooth speaker (example)",
            },
          },
        },
      };
      window.browser = {
        runtime: {
          sendMessage: async (message) =>
            message.type === "get-config" ? structuredClone(config) : true,
        },
        permissions: { contains: async () => true },
        storage: { onChanged: { addListener() {} } },
      };
    });
    await page.goto("https://router.test/options.html");
    await page
      .getByRole("heading", { name: "1. YouTube on speakers", exact: true })
      .waitFor();
    await page.evaluate(() =>
      document
        .getElementById("rules")
        .closest("section")
        .scrollIntoView({ block: "start" }),
    );
    await page.screenshot({ path: path.join(directory, "routing-rules.png") });
    await page
      .locator("#rules article")
      .first()
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    await page.evaluate(() =>
      document
        .getElementById("rule-form")
        .closest("section")
        .scrollIntoView({ block: "start" }),
    );
    await page.screenshot({ path: path.join(directory, "rule-editor.png") });
    console.log(
      "Store icon and two screenshots of the actual options UI prepared with fictional settings.",
    );
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
