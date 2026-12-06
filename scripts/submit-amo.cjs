"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const root = path.resolve(__dirname, "..");
const directory = path.join(root, "dist", "amo");
const selfDistributed = process.argv.includes("--unlisted");
const statusOnly = process.argv.includes("--status-only");
const channel = selfDistributed ? "unlisted" : "listed";
const receiptPath = path.join(
  directory,
  selfDistributed ? "self-distributed-status.json" : "submission-status.json",
);
const manifest = structuredClone(require("../extension/manifest.json"));
const sourceDirectory = selfDistributed
  ? path.join(directory, "self-distributed-extension")
  : path.join(root, "extension");
if (selfDistributed) {
  const parts = manifest.version.split(".").map(Number);
  if (
    parts.length !== 3 ||
    parts[2] < 1 ||
    parts.some((value) => !Number.isInteger(value))
  )
    throw new Error(
      "A numeric interim version below this release must be chosen explicitly.",
    );
  manifest.version = [parts[0], parts[1], parts[2] - 1, 1].join(".");
}
const apiKey = process.env.WEB_EXT_API_KEY?.trim();
const apiSecret = process.env.WEB_EXT_API_SECRET?.trim();
const base = "https://addons.mozilla.org/api/v5/addons/";
const guid = encodeURIComponent(manifest.browser_specific_settings.gecko.id);
const metadataPath = path.join(directory, "metadata.json");
function receipt(value) {
  fs.writeFileSync(
    receiptPath,
    JSON.stringify(
      {
        ...value,
        updated: new Date().toISOString(),
        version: manifest.version,
        channel,
      },
      null,
      2,
    ) + "\n",
  );
}
function redact(value) {
  let text = String(value);
  for (const secret of [apiKey, apiSecret])
    if (secret) text = text.split(secret).join("[redacted]");
  return text;
}
async function main() {
  for (const filename of [
    metadataPath,
    path.join(directory, "icon-128.png"),
    path.join(directory, "routing-rules.png"),
    path.join(directory, "rule-editor.png"),
  ])
    if (!fs.existsSync(filename))
      throw new Error(
        "Submission assets are missing. Run npm run prepare:amo first.",
      );
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  if (
    metadata.version.compatibility.firefox.min !==
    manifest.browser_specific_settings.gecko.strict_min_version
  )
    throw new Error("Listing and manifest minimum Firefox versions differ.");
  if (manifest.browser_specific_settings.gecko_android)
    throw new Error(
      "The store package must not advertise untested Android support.",
    );
  let submissionMetadataPath = metadataPath;
  if (selfDistributed) {
    fs.cpSync(path.join(root, "extension"), sourceDirectory, {
      recursive: true,
      filter: (filename) => !path.basename(filename).startsWith("."),
    });
    fs.writeFileSync(
      path.join(sourceDirectory, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    metadata.version.approval_notes =
      "Interim self-distributed build of the same source as listed version " +
      require("../extension/manifest.json").version +
      ", which is awaiting store review. Only the manifest prerelease version differs. The prerelease sorts below the pending listed release. " +
      metadata.version.approval_notes;
    submissionMetadataPath = path.join(
      directory,
      "self-distributed-metadata.json",
    );
    fs.writeFileSync(
      submissionMetadataPath,
      JSON.stringify(metadata, null, 2) + "\n",
    );
  }
  if (process.argv.includes("--check")) {
    console.log(
      JSON.stringify({
        ready: true,
        version: manifest.version,
        channel,
        credentialsAvailable: !!(apiKey && apiSecret),
      }),
    );
    return;
  }
  if (!apiKey || !apiSecret)
    throw new Error(
      "Mozilla API credentials are required. Use scripts/Submit-ToMozilla.ps1 to enter them privately; do not paste secrets into chat.",
    );
  receipt({ stage: "authenticating", permanentInstallReady: false });
  const [{ cmd }, { JwtApiAuth }] = await Promise.all([
    import("web-ext"),
    import("web-ext/util/submit-addon"),
  ]);
  const auth = new JwtApiAuth({ apiKey, apiSecret });
  async function api(method, relative, body, allowMissing = false) {
    const target = new URL(relative, base);
    if (
      target.origin !== "https://addons.mozilla.org" ||
      !target.pathname.startsWith("/api/v5/addons/")
    )
      throw new Error("Unexpected Mozilla API destination.");
    const headers = {
      Authorization: await auth.getAuthHeader(),
      Accept: "application/json",
      "User-Agent": "URL-Audio-Router-Publisher",
    };
    const form = body instanceof FormData;
    if (body && !form) headers["Content-Type"] = "application/json";
    const response = await fetch(target, {
      method,
      headers,
      body: body ? (form ? body : JSON.stringify(body)) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok)
      throw new Error(
        `Mozilla API ${response.status}: ${redact(await response.text())}`,
      );
    return response.status === 204 ? null : response.json();
  }
  async function findVersion() {
    const versions = await api(
      "GET",
      `addon/${guid}/versions/?filter=all_with_unlisted&page_size=50`,
      undefined,
      true,
    );
    return versions?.results?.find((item) => item.version === manifest.version);
  }
  let version = await findVersion();
  if (!version && statusOnly)
    throw new Error("This version has not been submitted; no upload was made.");
  if (!version) {
    receipt({ stage: "submitting", permanentInstallReady: false });
    await cmd.sign({
      sourceDir: sourceDirectory,
      artifactsDir: path.join(root, "dist", "signed"),
      apiKey,
      apiSecret,
      channel,
      amoMetadata: submissionMetadataPath,
      timeout: 60000,
      approvalTimeout: 0,
      webextVersion: "10.8.0",
    });
    version = await findVersion();
    if (!version)
      throw new Error(
        "Mozilla accepted the request but its version is not visible yet. Check the developer dashboard before retrying.",
      );
  }
  const addon = await api("GET", `addon/${guid}/`);
  const status = {
    addonId: addon.id,
    storeUrl: addon.url,
    developerUrl: `https://addons.mozilla.org/developers/addon/${addon.slug}/versions/`,
    versionId: version.id,
  };
  receipt({ ...status, stage: "submitted", permanentInstallReady: false });
  if (!selfDistributed && !statusOnly) {
    const { version: ignoredVersion, ...listing } = metadata;
    await api("PATCH", `addon/${guid}/`, listing);
    const privacy = fs.readFileSync(path.join(root, "PRIVACY.md"), "utf8");
    await api("PATCH", `addon/${guid}/eula_policy/`, {
      privacy_policy: { "en-US": privacy },
    });
    const icon = new FormData();
    icon.set(
      "icon",
      new Blob([fs.readFileSync(path.join(directory, "icon-128.png"))], {
        type: "image/png",
      }),
      "icon-128.png",
    );
    await api("PATCH", `addon/${guid}/`, icon);
    for (const [filename, caption] of [
      [
        "routing-rules.png",
        "Ordered URL rules with separate website device selections (example settings).",
      ],
      [
        "rule-editor.png",
        "Edit a URL rule; the optional microphone workaround is off by default.",
      ],
    ]) {
      if (
        addon.previews?.some((item) =>
          Object.values(item.caption || {}).includes(caption),
        )
      )
        continue;
      const image = new FormData();
      image.set(
        "image",
        new Blob([fs.readFileSync(path.join(directory, filename))], {
          type: "image/png",
        }),
        filename,
      );
      const preview = await api("POST", `addon/${guid}/previews/`, image);
      await api("PATCH", `addon/${guid}/previews/${preview.id}/`, {
        caption: { "en-US": caption },
      });
    }
  }
  console.log(
    statusOnly
      ? "Checking the existing Mozilla submission; no upload or listing edits were made."
      : "Submitted through your Mozilla developer account. Checking approval status for up to one minute.",
  );
  const approvalChecks = statusOnly ? 1 : 12;
  for (let attempt = 0; attempt < approvalChecks; attempt++) {
    version = await api("GET", `addon/${guid}/versions/${version.id}/`);
    if (version.file?.status === "public") {
      const download = new URL(version.file.url);
      if (
        download.protocol !== "https:" ||
        !(
          download.hostname === "addons.mozilla.org" ||
          download.hostname.endsWith(".mozilla.net")
        )
      )
        throw new Error("Unexpected signed-file download destination.");
      // Never forward account credentials to the public file/CDN download.
      const response = await fetch(download, {
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok)
        throw new Error(`Signed-file download failed: ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      const [algorithm, expected] = (version.file.hash || "").split(":");
      if (
        !["sha256", "sha512"].includes(algorithm) ||
        createHash(algorithm).update(bytes).digest("hex") !== expected
      )
        throw new Error("Signed-file checksum verification failed.");
      const signedFile = path.join(
        root,
        "dist",
        "signed",
        `url-audio-router-${manifest.version}-signed.xpi`,
      );
      fs.mkdirSync(path.dirname(signedFile), { recursive: true });
      fs.writeFileSync(signedFile, bytes);
      receipt({
        ...status,
        stage: "approved",
        permanentInstallReady: true,
        signedFile,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
      console.log(
        `Mozilla approved the version. Signed installer: ${signedFile}`,
      );
      return;
    }
    receipt({
      ...status,
      stage: "awaiting-mozilla-review",
      fileStatus: version.file?.status || null,
      mozillaSigned: version.file?.is_mozilla_signed_extension ?? null,
      permanentInstallReady: false,
    });
    if (attempt + 1 < approvalChecks)
      await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  console.log(
    `Submission is awaiting Mozilla approval. Status: ${status.developerUrl}`,
  );
  console.log(
    "The extension is not permanently installed yet. Rerun this command after approval to download the signed installer without creating another version.",
  );
}
main().catch((error) => {
  if (fs.existsSync(receiptPath)) {
    const previous = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
    receipt({
      ...previous,
      previousStage: previous.stage,
      stage: "failed",
      error: redact(error.message),
    });
  }
  console.error(redact(error.message));
  process.exitCode = 1;
});
