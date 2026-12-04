# Architecture

## Why an extension

Windows routes application audio sessions. An extension can see the page URL and apply `HTMLMediaElement.setSinkId()` to the matching webpage's players. This avoids a native service, virtual audio driver, or rerouting all Firefox audio. It does not provide system-wide routing for desktop apps.

## Configuration

Schema version 1 contains `enabled`, ordered `rules`, named `outputs`, and local `grants`. Rules refer to output IDs. A grant maps **origin → output ID → device ID/label**. Firefox may rotate IDs and scope them per origin; a hardware label is never used as a replacement identifier.

The first enabled URL match wins. A named output without an origin grant enters the authorization state; a `default` output explicitly chooses `setSinkId("")`. No matching rule releases any previously managed players and leaves unrelated media alone. Imported settings are normalized and validated. Portable exports omit grants entirely.

## Background

The Firefox Manifest V3 event background serializes writes, so an output grant is not accidentally overwritten by a stale options-page snapshot. Options pages and the popup are identified by their extension URL, including options pages opened in tabs; the presence of `sender.tab` alone is not a privilege check.

The background reconciles persistent content-script registration against enabled rules, currently granted host access, and the packaged script dependency list and execution options. Registrations can outlive extension upgrades, so checking hosts alone is insufficient. It runs on install, update, browser startup, background startup, and permission changes. Existing controllers receive storage updates directly; website reloads pick up new code. There is no network or native messaging layer.

## Content controller

One controller runs per top-level document on an allowed host. It discovers connected HTML media and open shadow roots, listens for media/device changes, and polls the URL once a second for history changes. A mutation batch scans added element subtrees and requests routing only when media was added, removed, or changed; unrelated comments, recommendations, and text changes do not trigger audio work. It rechecks routing every five seconds while a rule matches. The controller uses the live document URL for SPA navigation.

Nested additions in one mutation batch are scanned through their topmost added ancestor. Full-document fallback discovery runs only for visible matching pages, and visibility restoration triggers discovery immediately. Hidden pages continue incremental mutation discovery and routing. A periodic sweep removes detached shadow roots and rebuilds observer targets only when needed, preventing long-lived SPAs from retaining discarded page trees.

Refresh requests are coalesced into one active pass and at most one follow-up. A request received during an active pass does not append another Promise to an unbounded chain. A pass checks whether its resolved rule/grant changed before applying asynchronous results.

Before applying a named sink, the controller checks permitted output devices. It remembers IDs exposed in the current document separately from persisted origin grants. In default mode, a saved ID that has not yet been exposed in a fresh document enters the activation state; a real page click/keypress calls `selectAudioOutput({ deviceId })` synchronously. Firefox can reuse its persistent permission without another device chooser. Returned/rotated IDs are saved. An on-page button explains activation for autoplaying tabs. The opt-in input exposure path below can expose a saved output without that interaction; `selectAudioOutput` itself is never called without activation.

A previously exposed output that disappears temporarily falls back to `""`, without replacing its grant. Reconnection restores routing. Enumeration is skipped in hidden documents, where Firefox may leave its promise pending; existing exposed IDs preserve their route. Visible enumeration has a two-second deadline. Status replies read a cached snapshot and never enqueue or await routing work. The popup polls that snapshot while open; opening the manual picker is also independent of routing. Local routing details expose controller version, phase, refresh counts, and pending/stalled player counts, without URLs or device IDs.

Only one native output-selection request is active at a time. Restoration is suppressed while the explicit picker panel is open, preventing a pointer event and its button click from starting two requests. Manual selection passes no saved ID, so it actually allows choosing another device. A twelve-second deadline releases the UI's busy state; the native request lock remains until Firefox settles it, because the API provides no cancellation mechanism. The UI recommends reloading the page if the native chooser cannot be completed. Automatic requests are attempted once per saved ID per document unless activation itself was missing.

The media router serializes `setSinkId()` calls **per player**, and processes players concurrently. Each native call has a two-second scheduler deadline. Its native lock remains until Firefox settles it, so a stalled player does not accumulate competing calls and cannot hold up another player. A late completion triggers reconciliation against the latest target, including pause/restoration. Metadata changes invalidate an already-applied sink and rebind it once through the default sink to handle decoder replacement; routine polling does not reset working streams. Each player keeps its original sink for restoration. There is no promise of gapless or leak-free switching.

Background reconciliation broadcasts to tabs concurrently with deadlines. A tab that never acknowledges a permission update cannot hold the serialized configuration-write queue indefinitely. A responsive, current-version controller is reused when the popup opens, avoiding repeated injection.

## Output authorization

The popup sends a message to display a small panel on the page. The panel's actual click handler calls `navigator.mediaDevices.selectAudioOutput()` synchronously, preserving the transient user activation required by Firefox. A popup-to-content message is not assumed to carry that activation. The background derives the grant origin from the content-script sender, not from caller-provided data.

Ordinary routing does not request a microphone. Firefox's device picker and the website's `speaker-selection` policy remain in control. Embedding/iframes and AudioContext routing remain outside the implementation.

## Optional click-free input exposure

`rule.micUnlock` defaults to false. When opted in, a saved named output can be exposed without page activation by briefly opening `getUserMedia({ audio: true, video: false })`. Firefox's microphone permission alone does not expose the saved speaker in a fresh document. The helper stops every returned track before reporting success, reads no audio samples, shares concurrent requests, and stops tracks even from a result delivered after its deadline. It rechecks the live opt-in rule immediately before requesting input.

Automatic access requires the Permissions API to report an existing microphone grant. Missing permission is never requested automatically; the explicitly labelled panel button performs initial authorization. A successful helper runs once per document. The input permission is a website permission, so the UI discloses that the website itself gains access. Disabling opt-in prevents future input requests but does not revoke Firefox's permission. Portable settings strip opt-in so importing a file cannot enable microphone use.

## References

- [MDN: selectAudioOutput](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/selectAudioOutput)
- [MDN: setSinkId](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/setSinkId)
- [MDN: optional host permissions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/optional_host_permissions)
- [MDN: registerContentScripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/registerContentScripts)
- [Mozilla: signing and distribution](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)
