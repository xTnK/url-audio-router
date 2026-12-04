# URL Audio Router

Send website audio to the right speakers or headphones using ordered URL rules. A small, open-source Firefox extension with no runtime dependencies, accounts, analytics, or microphone permission.

For example: keep Windows and Firefox on your headphones, then send only `https://*.youtube.com/*` to your Bluetooth speaker. Spotify's separate Windows routing is unaffected.

**Status: first release / experimental.** Automated checks cover routing behavior, the editor, and a real Firefox integration. Physical Bluetooth switching and individual websites still need testing on your hardware. This is not yet a Mozilla-signed add-on.

## Try it in Firefox

Requires **Firefox Desktop 140 or newer**. No Windows service or native companion is needed.

1. Download and extract the [latest release](https://github.com/xTnK/url-audio-router/releases), or clone this repository.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select `extension/manifest.json` in the repository (or `manifest.json` in an extracted extension package).
4. Open the extension's toolbar menu and choose **Manage rules**. If the icon is hidden, find it under Firefox's Extensions puzzle-piece menu and pin it.
5. Add an output name, such as **Living room speaker**. This is a label; it is not yet assigned to a physical device. It will show **Awaiting device selection**.
6. Add a rule: name **YouTube**, pattern `https://*.youtube.com/*`, output **Living room speaker**. Click **Save rule & allow website**, and grant Firefox's website-access request.
7. Open or reload YouTube. Return to Manage rules and click **Select real device** beside your rule. It takes you to the matching open website and shows the picker panel. Alternatively, click the extension icon on YouTube → **Choose output on this site**.
8. Click **Choose device in Firefox** in the panel on the page. Select your speaker in Firefox's native dialog, using its remember option if offered.

The extension saves the selected device for that website and reapplies it to matching media. Leave Firefox's Windows output on your usual device so unmatched sites such as X continue to use it.

**New tabs need a page interaction.** Firefox remembers the device permission but requires `selectAudioOutput({ deviceId })` again in each document, during a user gesture. On a new matching tab, the extension reuses your saved choice when you click the page or press a key. You should not need to reopen the device list while that permission remains valid. Autoplay that starts before any page interaction can use the default output; click the on-page **Use … in this tab** button to restore the speaker. Clicking a browser tab or address bar is not a page interaction.

If **Choose device in Firefox** appears to wait without showing a dialog, check the speaker icon in Firefox's address bar and keep the page in the foreground. After 12 seconds the panel explains recovery and releases its busy cursor. If the native request remains unanswered, reload the website before trying again; Firefox does not provide an API to cancel that request safely. The extension prevents overlapping native picker requests.

Typing **SONOS** does not discover or connect a speaker. Connect the speaker to this PC first and confirm it is available under **Windows Settings → System → Sound → Output**. Then select it in Firefox's device picker. A Sonos speaker available only through Spotify's direct-control device menu is a different connection method; this extension cannot cast browser audio to it over that connection. The editor shows saved hardware selections separately from the label you typed; a saved selection does not prove the device is currently connected.

**A temporary add-on unloads when Firefox closes.** Use **Export rules** before removing or reloading a temporary installation; development reloads can reset temporary-extension storage. For a permanent installation in standard Firefox, obtain a Mozilla-signed XPI. A public GitHub repository or unsigned ZIP alone does not provide a permanent Firefox installation. See [docs/RELEASING.md](docs/RELEASING.md).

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
- When an authorized output disappears, temporarily uses the system default and keeps the saved preference. It retries the exact saved device ID when it becomes available; it never guesses a device from its name.
- Pausing routing, disabling/removing a rule, or navigating out of a match restores the original output of players the extension managed.
- Output names are shared across rules, but device authorizations are **per origin**. For example, www.youtube.com and music.youtube.com must each be authorized separately. Firefox device IDs cannot safely be reused across unrelated sites.
- Each new document must reopen its saved output permission through a real page interaction; the extension does this on a trusted page click or keypress. Firefox may require a fresh device choice after permission changes, clearing site data, or removing and re-pairing a Bluetooth device. Use **Choose output on this site** again in that case. The extension cannot bypass these requirements.
- Firefox or a website's `speaker-selection` Permissions Policy may block output selection. No microphone permission or `about:config` change is requested by this project.
- Embedded iframe players, closed shadow roots, detached players that never enter the document, and Web Audio (`AudioContext`) are outside version 0.1's scope. Browser-internal/restricted pages and private browsing are not supported in this release. A route can apply after a brief sound from the previous/default device; this is not a guarantee of silent switching.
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

```sh
npm ci
npm test
npm run lint
npx playwright install chromium
npm run test:ui
npm run build
```

`npm run build` creates an unsigned ZIP in `dist/`. Only `extension/` is packaged: tests, screenshots, dependencies, and repository files are excluded.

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

The test needs Firefox, OpenSSL, free loopback port **443**, and network access on the first run so Selenium Manager can obtain geckodriver. On Windows it defaults to Git for Windows' OpenSSL. Set `OPENSSL` or `FIREFOX_BINARY` when needed. On Linux, binding port 443 may require an environment specifically configured to permit it; do not run the browser as root just to run this optional test. The regular unit/UI checks use no privileged ports. Selenium's Firefox integration is development-only.

### Layout

```text
extension/
  core.js          URL rules, config validation, and portable exports
  router.js        Serialized media switching and original-output restoration
  background.js    Permissions, persistent injection, and serialized storage updates
  content.js       Per-page media discovery, device authorization, and retries
  options.*        Rule/output editor and import/export
  popup.*          Current-tab status and setup shortcut
tests/             Unit, DOM/UI, and isolated real-Firefox checks
docs/              Release and architecture notes
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Licensed under [MIT](LICENSE).
