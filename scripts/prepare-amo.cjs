"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const directory = path.join(root, "dist", "amo");
fs.mkdirSync(directory, { recursive: true });
const metadata = JSON.parse(
  fs.readFileSync(path.join(root, "amo/listing.json"), "utf8"),
);
metadata.description = {
  "en-US": fs.readFileSync(path.join(root, "amo/description.md"), "utf8"),
};
metadata.version.approval_notes = fs.readFileSync(
  path.join(root, "amo/reviewer-notes.md"),
  "utf8",
);
if (metadata.version.approval_notes.length > 3000)
  throw new Error("Mozilla reviewer notes must not exceed 3,000 characters.");
metadata.version.release_notes = {
  "en-US":
    "Prepared for the first Mozilla Add-ons submission: desktop compatibility and permanent signed installation. Existing audio routing behavior is unchanged.",
};
fs.writeFileSync(
  path.join(directory, "metadata.json"),
  JSON.stringify(metadata, null, 2) + "\n",
);
fs.copyFileSync(
  path.join(root, "PRIVACY.md"),
  path.join(directory, "privacy-policy.md"),
);
fs.copyFileSync(
  path.join(root, "amo/reviewer-notes.md"),
  path.join(directory, "reviewer-notes.md"),
);
console.log(
  "Mozilla listing metadata, privacy policy, and reviewer notes prepared in dist/amo/.",
);
