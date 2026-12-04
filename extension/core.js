/* Shared pure logic. No browser APIs or dependencies. */
(function (root) {
  "use strict";
  const SCHEMA = 1;
  const MAX_RULES = 250;
  const fresh = () => ({
    schema: SCHEMA,
    enabled: true,
    outputs: [],
    rules: [],
    grants: {},
  });
  function parsePattern(value) {
    if (typeof value !== "string" || value.length > 2048)
      throw new Error("Enter an HTTPS URL pattern (up to 2,048 characters).");
    const match = /^https:\/\/(\*\.)?([^/]+)(\/[^#]*)$/.exec(value.trim());
    if (!match || /[\s*:@?]/.test(match[2]))
      throw new Error(
        "Use https://example.com/* or https://*.example.com/path*. Ports and credentials are not supported.",
      );
    let host;
    try {
      host = new URL(`https://${match[2]}`).hostname;
    } catch {
      throw new Error("The hostname is invalid.");
    }
    if (!host || host.includes("[") || host.endsWith("."))
      throw new Error("Use a normal hostname, such as www.youtube.com.");
    const path = match[3];
    return {
      host,
      subdomains: !!match[1],
      path,
      permission: `https://${match[1] || ""}${host}/*`,
    };
  }
  // Glob matching without a generated RegExp: imported patterns cannot trigger
  // exponential regex backtracking with a long sequence of wildcards.
  function globMatches(pattern, value) {
    let p = 0,
      v = 0,
      star = -1,
      retry = 0;
    while (v < value.length) {
      if (pattern[p] === "*") {
        star = p++;
        retry = v;
      } else if (pattern[p] === value[v]) {
        p++;
        v++;
      } else if (star !== -1) {
        p = star + 1;
        v = ++retry;
      } else return false;
    }
    while (pattern[p] === "*") p++;
    return p === pattern.length;
  }
  function matches(pattern, value) {
    try {
      const p = parsePattern(pattern),
        url = new URL(value);
      return (
        url.protocol === "https:" &&
        !url.port &&
        (url.hostname === p.host ||
          (p.subdomains && url.hostname.endsWith(`.${p.host}`))) &&
        globMatches(p.path, url.pathname + url.search)
      );
    } catch {
      return false;
    }
  }
  function ruleFor(config, url) {
    return config.enabled
      ? config.rules.find(
          (rule) => rule.enabled && matches(rule.pattern, url),
        ) || null
      : null;
  }
  function validate(input) {
    if (
      !input ||
      input.schema !== SCHEMA ||
      typeof input.enabled !== "boolean" ||
      !Array.isArray(input.rules) ||
      !Array.isArray(input.outputs)
    )
      throw new Error(
        "This is not a supported URL Audio Router settings file.",
      );
    if (input.rules.length > MAX_RULES || input.outputs.length > 100)
      throw new Error("Too many rules or outputs.");
    const clean = fresh(),
      ids = new Set();
    clean.enabled = input.enabled;
    for (const item of input.outputs) {
      if (
        !item ||
        typeof item.id !== "string" ||
        !item.id ||
        item.id.length > 100 ||
        ids.has(item.id) ||
        item.id === "default" ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        item.name.length > 100
      )
        throw new Error("Invalid or duplicate output.");
      ids.add(item.id);
      clean.outputs.push({ id: item.id, name: item.name.trim() });
    }
    const ruleIds = new Set();
    for (const rule of input.rules) {
      if (
        !rule ||
        typeof rule.id !== "string" ||
        !rule.id ||
        rule.id.length > 100 ||
        ruleIds.has(rule.id) ||
        typeof rule.enabled !== "boolean" ||
        typeof rule.name !== "string" ||
        rule.name.length > 100 ||
        (rule.micUnlock !== undefined && typeof rule.micUnlock !== "boolean") ||
        (rule.outputId !== "default" && !ids.has(rule.outputId))
      )
        throw new Error("Invalid rule or missing output.");
      parsePattern(rule.pattern);
      ruleIds.add(rule.id);
      clean.rules.push({
        id: rule.id,
        name: rule.name.trim(),
        pattern: rule.pattern.trim(),
        outputId: rule.outputId,
        enabled: rule.enabled,
        micUnlock: rule.micUnlock === true && rule.outputId !== "default",
      });
    }
    // Origin-specific device IDs are local only. Never infer one from a device name.
    for (const [origin, entries] of Object.entries(input.grants || {})) {
      try {
        if (new URL(origin).origin !== origin || !origin.startsWith("https://"))
          continue;
      } catch {
        continue;
      }
      if (!entries || typeof entries !== "object" || Array.isArray(entries))
        continue;
      const valid = {};
      for (const [outputId, grant] of Object.entries(entries)) {
        if (
          ids.has(outputId) &&
          grant &&
          typeof grant.deviceId === "string" &&
          grant.deviceId.length <= 1024 &&
          typeof grant.label === "string" &&
          grant.label.length <= 256
        )
          valid[outputId] = { deviceId: grant.deviceId, label: grant.label };
      }
      clean.grants[origin] = valid;
    }
    return clean;
  }
  function resolve(config, url) {
    const rule = ruleFor(config, url);
    if (!rule) return { rule: null, sinkId: "", needsAuthorization: false };
    if (rule.outputId === "default")
      return { rule, sinkId: "", needsAuthorization: false };
    const grant = config.grants[new URL(url).origin]?.[rule.outputId];
    return {
      rule,
      sinkId: grant?.deviceId || null,
      needsAuthorization: !grant?.deviceId,
    };
  }
  function portable(config) {
    const copy = validate(config);
    copy.grants = {};
    for (const rule of copy.rules) rule.micUnlock = false;
    return copy;
  }
  const api = {
    SCHEMA,
    MAX_RULES,
    fresh,
    parsePattern,
    matches,
    ruleFor,
    validate,
    resolve,
    portable,
  };
  root.UARCore = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
