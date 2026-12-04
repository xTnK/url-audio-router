const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../extension/core.js");
test("microphone workaround defaults off and is never enabled through exports/imports", () => {
  const c = config();
  assert.equal(core.validate(c).rules[0].micUnlock, false);
  c.rules[0].micUnlock = true;
  assert.equal(core.validate(c).rules[0].micUnlock, true);
  assert.equal(core.portable(c).rules[0].micUnlock, false);
  c.rules[0].micUnlock = "yes";
  assert.throws(() => core.validate(c));
});
const config = () => ({
  ...core.fresh(),
  outputs: [{ id: "speaker", name: "Speaker" }],
  rules: [
    {
      id: "music",
      name: "Music",
      pattern: "https://*.youtube.com/music/*",
      outputId: "speaker",
      enabled: true,
    },
    {
      id: "other",
      name: "Other YouTube",
      pattern: "https://*.youtube.com/*",
      outputId: "default",
      enabled: true,
    },
  ],
});
test("host boundaries exclude lookalike and malicious URLs", () => {
  const pattern = "https://*.youtube.com/*";
  for (const url of [
    "https://youtube.com/",
    "https://www.youtube.com/watch?v=x",
    "https://music.youtube.com/",
  ])
    assert.equal(core.matches(pattern, url), true, url);
  for (const url of [
    "https://youtube.com.attacker.test/",
    "https://notyoutube.com/",
    "https://youtube.com@attacker.test/",
    "http://youtube.com/",
    "https://youtube.com:8443/",
    "garbage",
  ])
    assert.equal(core.matches(pattern, url), false, url);
});
test("exact host, normalized casing, query glob, literal punctuation, and fragments", () => {
  assert.equal(
    core.matches(
      "https://WWW.YouTube.com/watch?v=*",
      "https://www.youtube.com/watch?v=abc#chapter",
    ),
    true,
  );
  assert.equal(
    core.matches(
      "https://youtube.com/watch?v=*",
      "https://www.youtube.com/watch?v=a",
    ),
    false,
  );
  assert.equal(
    core.matches("https://example.com/a.b*", "https://example.com/axb"),
    false,
  );
  assert.equal(
    core.matches("https://example.com/a.b*", "https://example.com/a.b?x=1"),
    true,
  );
});
test("invalid patterns are rejected before permissions are requested", () => {
  for (const pattern of [
    "*://youtube.com/*",
    "https://*/*",
    "https://you*tube.com/*",
    "https://example.com",
    "https://user@example.com/*",
    "https://example.com:443/*",
    "https://example.com/#bad",
    "https://example.com./*",
  ])
    assert.throws(() => core.parsePattern(pattern), undefined, pattern);
});
test("first enabled match wins, reorder changes priority, global pause skips all rules", () => {
  const c = config();
  assert.equal(
    core.ruleFor(c, "https://www.youtube.com/music/album").id,
    "music",
  );
  c.rules.reverse();
  assert.equal(
    core.ruleFor(c, "https://www.youtube.com/music/album").id,
    "other",
  );
  c.rules[0].enabled = false;
  assert.equal(
    core.ruleFor(c, "https://www.youtube.com/music/album").id,
    "music",
  );
  c.enabled = false;
  assert.equal(core.ruleFor(c, "https://www.youtube.com/music/album"), null);
});
test("authorization IDs are scoped to the exact origin, including subdomains", () => {
  const c = config();
  c.grants["https://www.youtube.com"] = {
    speaker: { deviceId: "origin-specific-id", label: "Bluetooth speaker" },
  };
  assert.equal(
    core.resolve(c, "https://www.youtube.com/music/song").sinkId,
    "origin-specific-id",
  );
  assert.equal(
    core.resolve(c, "https://music.youtube.com/music/song").needsAuthorization,
    true,
  );
  assert.equal(core.resolve(c, "https://www.youtube.com/watch").sinkId, "");
  assert.equal(core.resolve(c, "https://x.com/").rule, null);
});
test("portable export contains no device IDs and is independent of the original", () => {
  const c = config();
  c.grants["https://www.youtube.com"] = {
    speaker: { deviceId: "private-id", label: "My real hardware" },
  };
  const exported = core.portable(c);
  assert.deepEqual(exported.grants, {});
  assert.equal(JSON.stringify(exported).includes("private-id"), false);
  exported.rules[0].name = "Changed";
  assert.equal(c.rules[0].name, "Music");
});
test("imports reject malformed settings, duplicate IDs, missing outputs, and oversized lists", () => {
  assert.throws(() => core.validate({ schema: 99 }));
  const c = config();
  c.rules[0].outputId = "missing";
  assert.throws(() => core.validate(c));
  const d = config();
  d.rules[1].id = d.rules[0].id;
  assert.throws(() => core.validate(d));
  const e = config();
  e.outputs.push(e.outputs[0]);
  assert.throws(() => core.validate(e));
  const f = config();
  f.rules = Array(251).fill(f.rules[0]);
  assert.throws(() => core.validate(f));
});
test("validation drops orphaned grants and unknown fields", () => {
  const c = config();
  c.grants["https://example.com"] = {
    missing: { deviceId: "orphan", label: "Orphan" },
    speaker: { deviceId: "retained", label: "Known" },
  };
  c.unexpected = "ignored";
  const clean = core.validate(c);
  assert.equal(clean.unexpected, undefined);
  assert.equal(clean.grants["https://example.com"].missing, undefined);
  assert.equal(
    clean.grants["https://example.com"].speaker.deviceId,
    "retained",
  );
});
