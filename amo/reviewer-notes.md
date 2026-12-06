Firefox Desktop MV3 extension; plain readable JS/HTML/CSS/SVG. No build transform, minification, remote code, native messaging, telemetry, or runtime dependencies. Development tools/tests are excluded from the ZIP. Source: https://github.com/xTnK/url-audio-router

Purpose: match user-defined HTTPS URL rules and route top-level HTML audio/video using Firefox's selectAudioOutput/setSinkId APIs. Grants/device IDs are per origin. No desktop-app routing or network casting.

Review steps (no site account needed):

1. Connect a system speaker/headset. In options, create an output label and an enabled https://_.youtube.com/_ rule using it; grant optional host access.
2. Open a public YouTube video. Toolbar popup -> Choose output on this site -> Choose device in Firefox in the on-page panel. Select real hardware in Firefox's native picker.
3. Default mode restores the saved output after a real page gesture in a new document. selectAudioOutput is never called without activation. Disabling routing restores original outputs.

Optional microphone workaround: OFF by default, explicit per-rule opt-in. Firefox needs per-document device exposure even with a saved speaker grant. With an existing site microphone permission, getUserMedia({audio:true,video:false}) briefly opens input; every returned track is immediately stopped before continuing, including late results after timeouts. The extension never reads samples, records, saves, or transmits input audio. Missing permission is requested only through the labelled Allow microphone for automatic routing button. The UI, description, and privacy policy explain that the website itself also gains microphone permission. No browser preferences or permissions are silently changed. Ordinary page-gesture routing remains available. Imports force microphone opt-in off.

Permissions: storage for local rules/grants; scripting for permitted sites; activeTab for the popup; optional https://_/_ requested only for rule hosts. SPA monitoring runs on allowed hosts but routing requires a matching rule.

Data declaration: none. URLs/device IDs stay in local Firefox storage; nothing is sent to a service. Privacy policy supplied separately. Screenshots show fictional settings in the real options UI with mocked browser permissions. Tests cover unit/UI behavior and isolated Firefox/physical SONOS output; microphone tests use simulated input.

Stable ID: url-audio-router@xtnk.github.io. Firefox Desktop 142+ only; Android is not advertised. Iframes, closed shadow roots, Web Audio and private browsing are unsupported.
