# Contributing

Issues and pull requests are welcome. Include Firefox version, operating system, the relevant URL pattern, and a minimal reproduction. Redact private URLs, exports, device identifiers, and hardware labels. State whether the player is in an iframe or uses Web Audio if known.

Use Node.js 20.19+, run `npm ci`, then `npx playwright install chromium` once. Before opening a PR, run `npm run check`. Run `npm run test:firefox` if you change browser permissions, messaging, content scripts, or registration; its environment requirements are in the README.

The shipped extension is plain JavaScript/HTML/CSS with no runtime dependencies or build transform. Keep device authorization tied to a real user click. Do not request microphone access, silently grant site access, match devices by label, add remote code, or add telemetry. Keep imported settings validated and exports free of device identifiers.

New routing behaviors should include regression tests for restoration and concurrent/asynchronous switches. Public-facing behavior must be documented, especially Firefox permission limitations.
