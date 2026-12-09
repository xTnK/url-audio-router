# Changelog

Install the Mozilla-signed extension from [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/). GitHub release ZIPs remain unsigned development packages. See [installation](README.md#try-it-in-firefox) and [signing](docs/RELEASING.md).

## 0.2.2 — 2026-12-06

- Submit the first listed Mozilla Add-ons version, with listing assets, privacy policy, and reviewer notes. Initially awaiting review; verified public on Firefox Add-ons on December 9, 2026.
- Add process-only credential entry and a resumable submission/download helper; verify signed installer checksums.
- Remove untested Android compatibility and require Firefox Desktop 142+ for the store package. Existing audio routing behavior is unchanged.

## 0.2.1 — 2026-12-04

- Refresh persistent content-script dependencies after updates, even when allowed website patterns stay the same.
- Skip repeated full-document scans in background tabs while continuing event-driven discovery and routing.
- Release disconnected shadow roots and avoid rescanning nested additions in the same mutation batch.
- Clear popup errors after recovery, hide stale controls when paused, and ignore late status responses from an earlier initialization.
- Disable the optional microphone setting for System default, clarify import/export behavior, and improve wrapping and keyboard access in the output panel.
- Add troubleshooting, structured GitHub issue forms, monthly dependency update checks, and release notes.
- Run automated checks on Windows and Linux; build SHA-256 checksums and publish unsigned tag previews after checks pass.
- Update the development-only Firefox tooling to web-ext 10.8.0, resolving all dependency advisories reported by the audit at release time.

## 0.2.0 — 2026-12-04

- Add an optional per-rule microphone workaround for click-free speaker restoration in new active pages. It is off by default and resets to off on import.
- Stop every returned input track immediately, including late browser results. Never read, record, save, or transmit input audio.
- Wait for media initialization before automatic output switching to avoid a Firefox decoder startup stall.

## 0.1.3 — 2026-12-04

- Coalesce page refresh requests, keep status independent of routing, and bound native switching per player.
- Restore a saved output in fresh pages through a trusted page gesture.
- Add routing diagnostics and regressions for busy pages, new media, and stalled browser requests.

Earlier previews established URL rules, named outputs, native device selection, and per-origin grants.
