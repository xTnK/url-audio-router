# Contributing

Issues and pull requests are welcome. Include Firefox version, operating system, the relevant URL pattern, and a minimal reproduction. Redact private URLs, exports, device identifiers, and hardware labels. State whether the player is in an iframe or uses Web Audio if known.

Use Node.js 20.19+, run `npm ci`, then `npx playwright install chromium` once. Before opening a PR, run `npm run check`. Run `npm run test:firefox` if you change browser permissions, messaging, content scripts, or registration; its environment requirements are in the README.

The shipped extension is plain JavaScript/HTML/CSS with no runtime dependencies or build transform. Keep explicit device authorization tied to a real user click. Microphone access is permitted only through the documented per-rule opt-in workaround and its native permission flow; default mode must never request it. Stop every returned input track immediately, including late browser results. Do not silently grant site access, match devices by label, add remote code, or add telemetry. Keep imported settings validated, reset microphone-workaround consent on imports, and keep exports free of device identifiers.

New routing behaviors should include regression tests for restoration and concurrent/asynchronous switches. Public-facing behavior must be documented, especially Firefox permission limitations.

Normal pushes and pull requests do not run automated GitHub checks. Run the ordinary suite locally before proposing changes; native device tests remain optional and isolated because they need suitable hardware. Builds include a checksum file. Monthly Dependabot proposals cover development tools and Actions; review their compatibility and browser implications before merging. Keep release notes in `CHANGELOG.md` and `docs/releases/` aligned with the shipped behavior.
