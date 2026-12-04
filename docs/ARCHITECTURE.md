# Architecture

## Why an extension

Windows routes application audio sessions. An extension can see the page URL and apply `HTMLMediaElement.setSinkId()` to the matching webpage's players. This avoids a native service, virtual audio driver, or rerouting all Firefox audio. It does not provide system-wide routing for desktop apps.

## Configuration

Schema version 1 contains `enabled`, ordered `rules`, named `outputs`, and local `grants`. Rules refer to output IDs. A grant maps **origin → output ID → device ID/label**. Firefox may rotate IDs and scope them per origin; a hardware label is never used as a replacement identifier.

The first enabled URL match wins. A named output without an origin grant enters the authorization state; a `default` output explicitly chooses `setSinkId("")`. No matching rule releases any previously managed players and leaves unrelated media alone. Imported settings are normalized and validated. Portable exports omit grants entirely.

## Background

The Firefox Manifest V3 event background serializes writes, so an output grant is not accidentally overwritten by a stale options-page snapshot. Options pages and the popup are identified by their extension URL, including options pages opened in tabs; the presence of `sender.tab` alone is not a privilege check.

The background reconciles persistent content-script registration against enabled rules and currently granted host access. It runs on install, update, browser startup, background startup, and permission changes. Existing controllers receive storage updates directly. There is no network or native messaging layer.

## Content controller

One controller runs per top-level document on an allowed host. It discovers connected HTML media and open shadow roots, listens for DOM/media/device changes, and polls the URL once a second for history changes. It rechecks routing every five seconds while a rule matches. The controller uses the live document URL, not cached tab metadata, for SPA navigation.

Before applying a named sink, the controller checks permitted output devices. It remembers IDs exposed in the current document separately from persisted origin grants. A saved ID that has not yet been exposed in a fresh document enters the activation state; a real page click/keypress calls `selectAudioOutput({ deviceId })` synchronously. Firefox can reuse its persistent permission without another device chooser. Returned/rotated IDs are saved. An on-page button explains activation for autoplaying tabs. No gesture means no attempt to bypass Firefox's activation requirement.

A previously exposed output that disappears temporarily falls back to `""`, without replacing its grant. Reconnection restores routing. Enumeration is skipped in hidden documents, where Firefox may leave its promise pending; existing exposed IDs preserve their route. Visible enumeration has a two-second deadline. Status replies also have a deadline, and displaying the manual picker does not wait behind a stalled routing update.

Only one native output-selection request is active at a time. Restoration is suppressed while the explicit picker panel is open, preventing a pointer event and its button click from starting two requests. Manual selection passes no saved ID, so it actually allows choosing another device. A twelve-second deadline releases the UI's busy state; the native request lock remains until Firefox settles it, because the API provides no cancellation mechanism. The UI recommends reloading the page if the native chooser cannot be completed. Automatic requests are attempted once per saved ID per document unless activation itself was missing.

The media router serializes `setSinkId()` promises and repeats its work when a newer request supersedes an older asynchronous switch. Each player keeps its original sink for restoration. There is no promise of gapless or leak-free switching before a controller applies its output.

## Output authorization

The popup sends a message to display a small panel on the page. The panel's actual click handler calls `navigator.mediaDevices.selectAudioOutput()` synchronously, preserving the transient user activation required by Firefox. A popup-to-content message is not assumed to carry that activation. The background derives the grant origin from the content-script sender, not from caller-provided data.

The panel does not request a microphone. Firefox's device picker and the website's `speaker-selection` policy remain in control. Embedding/iframes and AudioContext routing are intentionally outside the initial implementation.

## References

- [MDN: selectAudioOutput](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/selectAudioOutput)
- [MDN: setSinkId](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/setSinkId)
- [MDN: optional host permissions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/optional_host_permissions)
- [MDN: registerContentScripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/registerContentScripts)
- [Mozilla: signing and distribution](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)
