"use strict";
const { readFileSync, writeFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const { version } = require("../package.json");
const manifest = require("../extension/manifest.json");
if (version !== manifest.version)
  throw new Error(
    "Package and extension versions must match before packaging.",
  );
const filename = `url_audio_router-${version}.zip`;
const digest = createHash("sha256")
  .update(readFileSync(path.join(root, "dist", filename)))
  .digest("hex");
writeFileSync(
  path.join(root, "dist", "SHA256SUMS.txt"),
  `${digest}  ${filename}\n`,
);
console.log(`SHA256SUMS.txt written for ${filename}`);
