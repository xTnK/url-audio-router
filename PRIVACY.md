# Privacy policy

Effective December 4, 2026.

URL Audio Router does not collect or transmit personal information. It has no analytics, telemetry, advertising, account system, cloud sync, or external service.

The extension reads the URL of a permitted page to match your rules, discovers audio/video players, and uses Firefox's native audio-output APIs to select and apply a device. The default mode does not request microphone access. It does not record audio, read audio samples, or send page content elsewhere.

An optional **Click-free routing using microphone permission** setting is off by default and must be enabled for each rule. It uses an already-granted website microphone permission to briefly open an input stream on each new matching active page, then immediately stops every returned track. The extension does not process, store, record, or transmit that stream's audio. If a browser request finishes after a timeout, its returned tracks are also stopped. A rule disabled before the stream starts prevents the request. Firefox may show a microphone indicator during the brief access.

The initial microphone permission is requested only through the clearly labelled on-page button after you opt in. Granting it also allows the website itself to request microphone access. Firefox controls that permission; disabling the rule option does not revoke the website's permission. Revoke it separately in Firefox's site controls if desired. Imports reset the workaround to off, and the extension never enables it through imported settings.

Settings remain in Firefox's local extension storage: rule names and URL patterns, output names, and device IDs/labels scoped to each website origin. Device IDs are browser-provided identifiers, not recordings. You can remove rules/outputs, replace settings through import, or uninstall the extension to remove its local storage. Firefox separately manages website-access and output-device permissions.

Exported settings contain rules and output names. They omit device IDs and hardware labels. Exported URL rules can still contain information you consider private, so review them before sharing.

The development tools and automated tests are not included in the installed extension. Their downloads are separate from extension behavior.

For questions or privacy issues, use the repository's issue tracker or the private reporting process described in [SECURITY.md](SECURITY.md).
