const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "./tests/ui",
  use: {
    browserName: "chromium",
    headless: true,
    viewport: { width: 1200, height: 1000 },
  },
  reporter: "list",
});
