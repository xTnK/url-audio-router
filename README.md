# URL Audio Router

[![Checks](https://github.com/xTnK/url-audio-router/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/xTnK/url-audio-router/actions/workflows/check.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Get the Firefox add-on](https://img.shields.io/badge/Firefox-Install%20add--on-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/)

Send website audio to the right speakers or headphones using ordered URL rules. A small, open-source Firefox extension with no runtime dependencies, accounts, or analytics. Microphone access is off by default; an explicit per-rule workaround can enable click-free routing.

For example: keep Windows and Firefox on your headphones, then send only `https://*.youtube.com/*` to your Bluetooth speaker. Spotify's separate Windows routing is unaffected.

**Status: experimental, published on Firefox Add-ons.** Automated checks cover routing behavior, the editor, and a real Firefox integration. Physical Bluetooth switching and individual websites still need testing on your hardware.

[Install for Firefox](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/) · [Development releases](https://github.com/xTnK/url-audio-router/releases) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Changes](CHANGELOG.md) · [Report a problem](https://github.com/xTnK/url-audio-router/issues/new?template=bug_report.yml)

## Try it in Firefox

Requires **Firefox Desktop 142 or newer**. No Windows service or native companion is needed.

1. Open [URL Audio Router on Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/) and click **Add to Firefox**. This installs the Mozilla-signed extension permanently, including across browser and PC restarts; Firefox handles store updates.
2. Open the extension's toolbar menu and choose **Manage rules**. If the icon is hidden, find it under Firefox's Extensions puzzle-piece menu and pin it.
3. Add an output name, such as **Living room speaker**. This is a label; it is not yet assigned to a physical device. It will show **Awaiting device selection**.
4. Add a rule: name **YouTube**, pattern `https://*.youtube.com/*`, output **Living room speaker**. Click **Save rule & allow website**, and grant Firefox's website-access request.
5. Open or reload YouTube. Return to Manage rules and click **Select real device** beside your rule. It takes you to the matching open website and shows the picker panel. Alternatively, click the extension icon on YouTube → **Choose output on this site**.
6. Click **Choose device in Firefox** in the panel on the page. Select your speaker in Firefox's native dialog, using its remember option if offered.

Switching from a temporary development install? Export your rules before removing it, then install from the store and import the backup if needed. Exports exclude device selections and reset the optional microphone workaround to off; select your real speaker and enable the option again after importing.

The extension saves the selected device for that website and reapplies it to matching media. Leave Firefox's Windows output on your usual device so unmatched sites such as X continue to use it.

**Default mode needs a page interaction in new tabs.** Firefox remembers the device permission but requires `selectAudioOutput({ deviceId })` again in each document, during a user gesture. The extension reuses your saved choice when you click the page or press a key. Autoplay before that interaction can use the default output. The opt-in click-free mode below uses Firefox's microphone path to expose outputs without that interaction.

## Click-free routing (optional microphone workaround)

1. Edit your YouTube rule and enable **Click-free routing using microphone permission**. Save the rule.
2. Open a matching website tab, then use **Select real device** beside the rule (or the toolbar popup's output button).
3. In the on-page panel, click **Allow microphone for automatic routing**. In Firefox's native prompt, allow a microphone and remember the decision for future tabs.
4. Select your speaker if it is not already assigned. New matching pages can then restore it without a page click when they become active.

This option briefly opens an audio input stream on each new matching page, then **immediately stops every returned track**. The extension does not read, process, save, or transmit input audio. Firefox may briefly display its microphone indicator. Granting this permission also allows the website itself to request microphone access: enable it only for sites where you accept that permission. Permission alone is insufficient; the brief stream open is what exposes the speakers in the new document.

Automatic requests run only for explicitly opted-in rules with a saved speaker, allowed website access, and an already-granted microphone permission. They do not silently prompt for missing permission. Background pages may wait until they become active. Device switching can still take a moment; this is not a guarantee that the first sound uses the target output.

To disable it, uncheck the rule option. Revoke the website's microphone permission separately through Firefox's site-permission controls if you also want to remove that website's access. Imports always reset the workaround to **off**, including files that try to enable it; enable it manually again after restoring a backup. Existing v0.1 rules remain off when upgraded.

If **Choose device in Firefox** appears to wait without showing a dialog, check the speaker icon in Firefox's address bar and keep the page in the foreground. After 12 seconds the panel explains recovery and releases its busy cursor. If the native request remains unanswered, reload the website before trying again; Firefox does not provide an API to cancel that request safely. The extension prevents overlapping native picker requests.

Typing **SONOS** does not discover or connect a speaker. Connect the speaker to this PC first and confirm it is available under **Windows Settings → System → Sound → Output**. Then select it in Firefox's device picker. A Sonos speaker available only through Spotify's direct-control device menu is a different connection method; this extension cannot cast browser audio to it over that connection. The editor shows saved hardware selections separately from the label you typed; a saved selection does not prove the device is currently connected.

For temporary development loading, see [Development](#development). GitHub ZIPs are unsigned development packages; use the [Firefox store](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/) for permanent installation.

## Rules

Rules are checked in list order. **The first enabled match wins.** Move more specific rules above broader ones. Choose **System default** for an explicit exception that should follow Firefox's default output; with no matching rule, the extension does not control the player's output.

| Pattern                            | Matches                                     |
| ---------------------------------- | ------------------------------------------- |
| `https://*.youtube.com/*`          | youtube.com and all of its subdomains       |
| `https://www.youtube.com/watch*`   | Watch-page URLs on exactly www.youtube.com  |
| `https://example.com/music/*`      | The /music/ section of a particular website |
| `https://example.com/watch?v=abc*` | A path and query-string prefix              |

Only HTTPS URLs are supported. Hostnames are case-insensitive; paths and query strings are case-sensitive. `*` is the only wildcard and matches zero or more characters. A leading `*.` also includes the hostname itself. Fragments beginning with `#` are ignored. Credentials, explicit ports, arbitrary hostname wildcards, and regular expressions are not supported. The **Test a URL** panel shows the matching saved rule without changing audio.

## What works and what to expect

- Routes HTML `<audio>` and `<video>` elements in the main document, including new players and open shadow roots.
- Rechecks on media playback, source changes, URL changes, and audio-device changes. A five-second retry also catches device reconnection and websites resetting their output.
- Repeated page/media events are merged instead of building a routing queue. Each player switches independently, and the popup reads status without waiting for device switching. Expand **Routing details** in the popup for local controller version, phase, and stalled-player counts.
- Background tabs skip repeated whole-page scans; mutation events still discover new media. Detached shadow roots are released, and reactivated tabs receive a fresh scan.
- When an authorized output disappears, temporarily uses the system default and keeps the saved preference. It retries the exact saved device ID when it becomes available; it never guesses a device from its name.
- Pausing routing, disabling/removing a rule, or navigating out of a match restores the original output of players the extension managed.
- Output names are shared across rules, but device authorizations are **per origin**. For example, www.youtube.com and music.youtube.com must each be authorized separately. Firefox device IDs cannot safely be reused across unrelated sites.
- Default mode restores each new document's saved output permission on a trusted page click or keypress. The optional microphone workaround above can expose the saved speaker without that interaction. Firefox may require a fresh device choice after permission changes, clearing site data, or removing and re-pairing a Bluetooth device. Use **Choose output on this site** again in that case.
- Firefox or a website's Permissions Policy may block speaker selection or the optional microphone workaround. No `about:config` change is needed. Ordinary click-to-restore routing does not request microphone access.
- Embedded iframe players, closed shadow roots, detached players that never enter the document, and Web Audio (`AudioContext`) are outside this release's scope. Browser-internal/restricted pages and private browsing are not supported in this release. A route can apply after a brief sound from the previous/default device; this is not a guarantee of silent switching.
- This extension controls browser content only. It does not route desktop applications or take over a Bluetooth speaker connected to another computer or phone.

## Privacy and permissions

Everything is stored in `browser.storage.local` on this computer. There are no remote requests, analytics, accounts, cloud sync, or bundled third-party runtime scripts.

| Permission                         | Why                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `storage`                          | Save rules, output names, and per-origin device IDs                                                           |
| `scripting`                        | Run the routing controller on websites you allow                                                              |
| `activeTab`                        | Read the current page URL when you open the toolbar popup                                                     |
| Optional `https://*/*` host access | Request individual hostnames/wildcard hostnames when you add rules; no blanket access is requested at install |

Scripts run on permitted hostnames (including their unmatched paths, so SPA navigation can be detected). They apply output changes only when a rule matches. Host permissions can be revoked in Firefox's extension settings. Disabling a rule removes its need for automatic injection; previously granted website access remains until you revoke it in Firefox. Changes to existing controllers take effect through storage events.

Exports contain output names and rules, **not device IDs or hardware labels**. Imports replace settings after you check the replacement box and validate the file. Devices must be authorized again. Rules may contain private URLs: review exports before sharing them.

See [PRIVACY.md](PRIVACY.md) for the policy suitable for an add-on listing.

## Development

Node.js 20.19+ and npm are required for development; loading the source extension itself needs neither.

To load a local source checkout, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `extension/manifest.json` (or `manifest.json` from an extracted development ZIP). Temporary add-ons unload when Firefox closes. Export rules before removing or reloading one, since temporary-extension storage can reset. Use the store installation above for everyday use.

```sh
npm ci
npm test
npm run lint
npx playwright install chromium
npm run test:ui
npm run build
```

Use `npm run check` to run the full unit/UI/lint/build suite. GitHub Actions runs it on both Windows and Linux. `npm run build` creates an unsigned ZIP and `SHA256SUMS.txt` in `dist/`. Only `extension/` is packaged: tests, screenshots, dependencies, and repository files are excluded. See [release automation](docs/RELEASING.md).

`npm start` launches a disposable development Firefox profile on Windows at the standard install path. On other systems or with a different Firefox binary:

```sh
npx web-ext run --source-dir extension --firefox /path/to/firefox
```

### Real Firefox smoke test

```sh
npm run test:firefox
```

This starts installed Firefox headlessly with a new temporary profile, temporarily installs a test copy of the add-on, and checks real registration, content-script messaging, dynamic media, authorization status, the selector panel, and pause behavior. It does not play sound or modify your personal Firefox profile. The fixture pregrants only `https://localhost/*`; production permissions remain optional.

Set `UAR_TEST_AUDIO_OUTPUT=1` to additionally exercise the real native speaker picker with an available output in the isolated profile, then open a fresh same-origin tab and verify a normal page click restores that exact device ID without reopening the picker. This optional check requires an available Windows/system audio device and still plays no sound.

Set `UAR_STRESS_TABS=20` with the physical-output check to retain 20 fresh tabs while testing silent decoded media, source replacement, continuous DOM updates, and bounded status response times. If a SONOS-named output is available, the test selects it. Set `UAR_TEST_YOUTUBE=1` to additionally test the public Big Buck Bunny YouTube page and new tabs opened from visible related-video links. The live-site check uses an isolated, unsigned test extension with YouTube host access, mutes the players, and does not use your personal Firefox profile. Network availability, consent pages, and YouTube's own access restrictions can affect that optional check; no sign-in or access-challenge bypass is performed.

Set `UAR_TEST_CLICK_FREE=1` with the physical-output check to test the opt-in path with a simulated input in the isolated test profile. It grants microphone permission only in that profile, asserts `navigator.userActivation.hasBeenActive === false` in fresh pages, and verifies routing to the selected physical speaker. `UAR_PROBE_AUTO=1` compares a saved output alone, a microphone permission alone, and a brief stopped simulated input. Test preferences that simulate input are never installed in the user's normal browser.

The test needs Firefox, OpenSSL, free loopback port **443**, and network access on the first run so Selenium Manager can obtain geckodriver. On Windows it defaults to Git for Windows' OpenSSL. Set `OPENSSL` or `FIREFOX_BINARY` when needed. On Linux, binding port 443 may require an environment specifically configured to permit it; do not run the browser as root just to run this optional test. The regular unit/UI checks use no privileged ports. Selenium's Firefox integration is development-only.

### Layout

```text
extension/
  core.js          URL rules, config validation, and portable exports
  router.js        Serialized media switching and original-output restoration
  input-access.js  Opt-in temporary input exposure, permission checks, and cleanup
  background.js    Permissions, persistent injection, and serialized storage updates
  content.js       Per-page media discovery, device authorization, and retries
  options.*        Rule/output editor and import/export
  popup.*          Current-tab status and setup shortcut
tests/             Unit, DOM/UI, and isolated real-Firefox checks
docs/              Release and architecture notes
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Licensed under [MIT](LICENSE).
