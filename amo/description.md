Send selected websites to your speakers while keeping the rest of Firefox on your usual output.

For example, route YouTube to a Bluetooth speaker and leave other websites on your headphones. URL Audio Router applies ordered URL rules to HTML audio and video players in the main page, including players in open shadow roots.

## Set up a route

1. Connect your speaker or headphones to your computer.
2. Add an output label, such as Living room speaker.
3. Add a URL rule, such as `https://*.youtube.com/*`, and allow access to that website.
4. On the website, use Choose output on this site, then Choose device in Firefox to select the actual hardware. An output label alone does not connect a device.

The first enabled matching rule wins. Use System default for exceptions. Rules can be reordered, paused, tested against a URL, and exported. Device authorizations are saved separately for each website origin.

## Fresh pages and the optional microphone workaround

Default mode restores a saved speaker after a real click or keypress inside a fresh page. It does not request microphone access.

An optional per-rule setting, Click-free routing using microphone permission, can restore a saved speaker in new active pages without that interaction. It briefly opens an input stream and immediately stops every returned track. The extension does not read, record, save, or transmit microphone audio. This setting is off by default and requires an explicit setup action and Firefox's microphone permission.

Granting this permission also allows the website itself to request the microphone. Enable it only on websites where you accept that permission. Disabling the option prevents future extension input requests; revoke the website's permission separately in Firefox if needed. Importing rules always resets this option to off.

## Privacy and limitations

No accounts, analytics, cloud sync, remote code, or runtime dependencies. Rules and device selections stay in Firefox's local extension storage. Website access is requested only for the hosts used by your rules.

Firefox Desktop 142 or newer is required. Embedded iframe players, closed shadow roots, Web Audio (AudioContext), private browsing, and restricted browser pages are not supported. A switch can take a moment, so the first sound may use the previous/default device. A website's Permissions Policy may block device selection.

The speaker must be available as an output on this computer. The extension cannot cast to a speaker available only in Spotify's device menu, take a Bluetooth connection away from another device, or route desktop applications. Bluetooth reconnection can restore a saved device ID; clearing permissions or re-pairing hardware may require selecting it again.

Experimental, open source, and MIT licensed. Source, privacy policy, troubleshooting, and issue reporting are available at the linked project homepage.
