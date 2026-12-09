# Troubleshooting

Start with the extension popup on the affected website. Its status describes the current document; expand **Routing details** to see the controller version and any waiting or stalled players.

## Find the right fix

| Symptom or status                                       | What to do                                                                                                                                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A label such as SONOS exists, but sound does not move   | Labels do not connect hardware. Connect the speaker to Windows, save a URL rule, then use **Select real device** beside that rule and **Choose device in Firefox** on the website. |
| No route                                                | Check **Routing enabled**, the rule's enabled state, and the URL in **Test a URL**. The first enabled matching rule wins. A broad rule above yours can take priority.              |
| Allow website                                           | Use **Allow website** beside the rule in Manage rules. A saved rule does not itself grant host access.                                                                             |
| Choose device                                           | Select the physical output on that exact website. `www.youtube.com` and `music.youtube.com` have separate permissions and device IDs.                                              |
| Click page to restore                                   | Default mode needs one real click or keypress inside each fresh page. For automatic restoration, enable the optional mode below.                                                   |
| Allow automatic routing                                 | The microphone workaround is enabled but the website has no remembered microphone grant. Complete the explicit permission step below.                                              |
| Waiting for the media player to initialize              | Start or allow the video to load. The extension waits for decoded media before switching in click-free mode to avoid a Firefox startup stall.                                      |
| Saved output is unavailable                             | Reconnect the speaker to this PC. If Firefox changed its device ID after re-pairing or clearing permissions, select it again.                                                      |
| Firefox is still switching a media output               | One native player operation has stalled. Other players can continue. Reload the website if it does not recover.                                                                    |
| The speaker picker waits without a visible dialog       | Keep the website active and inspect the speaker icon in the address bar. Complete or dismiss that request. If it remains stuck, reload the website before trying again.            |
| Controller version differs from the installed extension | Reload the affected website. An existing document can retain code from before the extension update.                                                                                |

## New tabs without a page click

1. Edit the matching rule, select a **named output**, enable **Click-free routing using microphone permission**, and save.
2. On the matching website, open the extension popup → **Choose output on this site**.
3. Click **Allow microphone for automatic routing** in the panel on the page. Allow an input device in Firefox and remember the permission for future tabs.
4. Ensure your physical speaker is assigned through **Choose device in Firefox**.

The extension briefly opens an input stream on each fresh matching active page and immediately stops every track. It does not record, read, store, or transmit microphone audio. **The website also gains microphone permission.** A stored permission alone does not expose speakers in a fresh Firefox document; the brief stream is required.

If you choose a one-time grant, future tabs may need setup again. If Firefox cannot open an input because no microphone is available or access is blocked, ordinary click-to-restore remains available. Background tabs may wait until activated. Switching can take a moment, so the first sound may use the previous/default output.

Disabling the option prevents future extension input requests. To remove the website's microphone permission as well, revoke it in Firefox's site controls. Importing rules always leaves this option off.

## Bluetooth disconnects and reconnects

The extension keeps the saved device preference when a speaker disappears. An active permitted page retries on device changes and every five seconds while a rule matches. If Firefox exposes the same device ID again, routing can resume without reselecting the speaker.

The extension cannot take a Bluetooth connection away from another phone/computer. Connect the speaker back to Windows first. Removing and pairing hardware again, clearing website data, or revoking permissions can change device IDs; use the explicit device picker again if needed. A saved selection is not proof that the speaker is connected right now.

Spotify's own device menu can use a direct-control/casting connection. That does not automatically make the speaker a Windows output available to Firefox.

## Updating the temporary add-on

For a local checkout, update the source and click **Reload** beside URL Audio Router in `about:debugging#/runtime/this-firefox`. Reload existing website tabs to use the new controller. If you use a downloaded ZIP, extract the new package before loading its `manifest.json`.

Export rules before replacing or removing a temporary installation. Exports preserve rules and output labels, but exclude hardware selections and leave the microphone workaround off when imported. Reauthorize devices and opt in again after restoring a backup.

A temporary installation unloads when Firefox closes. For everyday use, [install URL Audio Router from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/) to keep it through browser and PC restarts. GitHub ZIPs remain unsigned development packages. See [releasing and signing](RELEASING.md).

## Unsupported players

Routing covers HTML audio/video in the main document and open shadow roots. Embedded iframe players, closed shadow roots, Web Audio (`AudioContext`), private browsing, and Firefox's restricted internal pages are not supported. Website Permissions Policy can also prevent device selection.

## Reporting a problem

Use the [bug report form](https://github.com/xTnK/url-audio-router/issues/new?template=bug_report.yml). Include the installed extension version, Firefox version, operating system, popup status, and reproducible steps. A public sample URL helps. Routing details omit page URLs, device IDs, and hardware names; review other text and screenshots before sharing them. Do not post personal rule exports or microphone recordings.
