# Releasing

The GitHub release ZIP is an **unsigned development package**. Publishing source code or attaching an unsigned XPI does not make it permanently installable in standard Firefox.

## Prepare a release

1. Update matching versions in `package.json`, `package-lock.json`, and `extension/manifest.json`.
2. Run `npm ci`, install Playwright Chromium if needed, and run `npm run check`.
3. Run `npm run test:firefox` in a compatible environment. Test YouTube and your real output hardware manually, including disconnection/reconnection and Firefox restart.
4. Confirm `PRIVACY.md` and the add-on's `data_collection_permissions` accurately describe behavior.
5. Add user-facing notes in `docs/releases/vVERSION.md` and update `CHANGELOG.md`.
6. Tag the reviewed commit (`v0.2.2`, for example) and push the tag. The **Build development package** workflow installs development dependencies, builds the ZIP, verifies its checksum, and verifies that the manifest version matches the tag before publishing an **unsigned prerelease** with `SHA256SUMS.txt`. It uses the checked-in notes when present and generated notes otherwise. Branch pushes and pull requests trigger no automated checks or releases. A manual workflow run builds an artifact without publishing a release.

Every build creates `dist/url_audio_router-VERSION.zip` and a SHA-256 checksum file. The packaging workflow runs on Linux and publishes the same package it built, without downloading an intermediate artifact. ZIP timestamps can differ between builds, so compare downloads against the checksum attached to that same release. Downloads are not Mozilla-signed.

The packaging job receives contents-write permission so tagged runs can publish a release through GitHub's scoped workflow token. Never add signing credentials or a personal access token for this workflow. Unit/UI/lint checks remain available locally through `npm run check` and should be run before tagging a release.

## Obtain a permanently installable Firefox XPI

For everyday use, [install the published extension from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/url-audio-router/). The repository includes a prepared listing and publisher for maintainers: see [amo/README.md](../amo/README.md). Version 0.2.2 was submitted on December 6, 2026 and verified public on December 9, 2026.

1. Create a developer account at [addons.mozilla.org](https://addons.mozilla.org/developers/).
2. Choose a **listed** add-on for an AMO store page, or **unlisted/self-distributed** if you want to distribute the signed file through GitHub.
3. Submit the ZIP from `dist/`, using the stable add-on ID from the manifest. Complete Mozilla's metadata, permissions, and review requirements. The source uses no build transform; ship the readable files and provide the source repository if requested.
4. After Mozilla signs it, download the signed XPI and attach it to the corresponding release. Mark it clearly as the signed installation artifact.
5. For self-distribution, configure and maintain Mozilla's documented update mechanism if automatic updates are wanted. Listed AMO installations use AMO's update distribution.

Signing credentials are not configured in this repository. Do not commit API secrets or Firefox profiles. The stable add-on ID is `url-audio-router@xtnk.github.io`; if that ID is already owned in AMO, choose your own permanent ID before the first signing submission and keep it stable thereafter.

See [Mozilla's signing and distribution overview](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/) and [self-distribution documentation](https://extensionworkshop.com/documentation/publish/self-distribution/).
