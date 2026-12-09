# Mozilla Add-ons submission

The extension is submitted as a **listed Firefox Desktop add-on**. Mozilla approval, a signed installer, and installation into Firefox are separate steps. A successful upload alone does not make the extension permanent.

**Published:** version 0.2.2 is now public on [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/), verified December 9, 2026. Install from that listing for permanent use and Firefox-managed updates. The initial review receipts below are historical.

## Prepare

Run `npm run check`, then `npm run prepare:amo`. The latter writes the unsigned ZIP/checksum and `dist/amo/metadata.json`, a 128px icon, two screenshots, privacy policy, and reviewer notes. Screenshots render the actual options UI using fictional settings and mock browser permissions. Credentials and personal Firefox data are not included.

The public listing source lives in this directory. Reviewer notes must fit Mozilla's 3,000-character limit. The store targets Firefox Desktop 142+; it does not advertise untested Android compatibility. The stable extension ID is retained.

## Submit under your account

1. Sign in at [Mozilla Add-ons](https://addons.mozilla.org/developers/) and accept its developer agreement yourself.
2. Generate [Mozilla API credentials](https://addons.mozilla.org/developers/addon/api/key/).
3. From this repository, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Submit-ToMozilla.ps1`. The process-only execution policy option applies to this invocation; it does not change Windows' saved policy. Both credential prompts hide input. Nothing saves the credentials to this repository or a credential file.

Alternatively, provide `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` in the process environment and run `npm run submit:amo`. Never put credentials in command-line arguments, commit them, or paste them into issues/chat.

The publisher uses Mozilla's web-ext signing client for upload/validation/submission, then updates the listing, privacy policy, icon, and screenshots through Mozilla's authenticated API. Account credentials go only to `addons.mozilla.org`; signed public downloads do not receive the authorization header. Downloaded installers are checked against Mozilla's file checksum.

`dist/amo/submission-status.json` records the submission ID, version, dashboard link, review stage, and signed installer path when available. It contains no API credentials. The publisher checks for an existing submitted version before uploading, allowing a later invocation to resume after approval rather than submit the version twice.

If Mozilla has not approved the version, the result remains **awaiting-mozilla-review** and `permanentInstallReady` stays false. After approval, rerun the prompt/publisher to download the signed XPI. The Windows helper opens it in Firefox; accept Firefox's installation prompt. The extension then persists through browser and PC restarts. No signature checks are disabled and no enterprise install policy is added.

After a credential was exposed, revoke/regenerate it on Mozilla's API key page. That does not remove or invalidate already signed add-ons.

## Interim direct installer

While a first store submission is pending, `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Submit-ToMozilla.ps1 -SelfDistributed` requests Mozilla signing on its supported unlisted channel. This does not disable signature checks or grant approval locally. Mozilla can require review on that channel too.

For the initial store version 0.2.2, the interim build is numbered **0.2.1.1**, between the previous 0.2.1 release and the pending 0.2.2 store release. Its routing code is identical; only the copied manifest version differs. The published source manifest remains 0.2.2. The stable extension ID is unchanged, preserving the path to installing a later store version. An independent receipt is stored in `dist/amo/self-distributed-status.json`.

## Initial submission receipt

Version 0.2.2 was submitted on December 6, 2026: add-on ID **3155363**, version ID **6816005**. The initial response was **unreviewed**; the version is now public at the [store URL](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/). Check the [developer dashboard](https://addons.mozilla.org/developers/addon/url-audio-router/versions/) for future submission status.

An interim unlisted version 0.2.1.1 was also submitted, version ID **6816015**, and initially returned **unreviewed**. Neither receipt alone proves that a signed XPI has been issued or that the extension is installed.

Add `-StatusOnly` to the PowerShell command to inspect an existing submission without uploading a version or changing the listing. If already approved, this also downloads the checksum-verified signed installer. `-SelfDistributed -StatusOnly` checks the interim unlisted version. On the initial verification, Mozilla explicitly reported `mozillaSigned: false`; Firefox's installed extension registry also contained no copy of this add-on.
