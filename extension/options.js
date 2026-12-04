/* global UARCore */
"use strict";
const $ = (id) => document.getElementById(id);
let state = UARCore.fresh();
let renderRevision = 0;
function notice(message, error = false) {
  $("notice").textContent = message;
  $("notice").classList.toggle("error", error);
}
function button(label, action, className = "") {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.className = className;
  element.addEventListener("click", () =>
    Promise.resolve()
      .then(action)
      .catch((error) => notice(error.message, true)),
  );
  return element;
}
// Preserve the direct user gesture for permissions.request (do not await first).
function permissionButton(label, pattern, after) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.onclick = () => {
    const request = browser.permissions.request({
      origins: [UARCore.parsePattern(pattern).permission],
    });
    request.then(after).catch((error) => notice(error.message, true));
  };
  return element;
}
async function save(next, resetGrants = false) {
  state = await browser.runtime.sendMessage({
    type: "save-config",
    config: UARCore.validate(next),
    resetGrants,
  });
  await render();
}
function resetForm() {
  $("rule-form").reset();
  $("rule-id").value = "";
  $("form-title").textContent = "Add a rule";
  $("cancel-edit").hidden = true;
}
async function render() {
  const revision = ++renderRevision;
  const permissions = await Promise.all(
    state.rules.map((rule) =>
      browser.permissions.contains({
        origins: [UARCore.parsePattern(rule.pattern).permission],
      }),
    ),
  );
  if (revision !== renderRevision) return;
  $("enabled").checked = state.enabled;
  const chosen = $("rule-output").value;
  $("rule-output").replaceChildren();
  for (const output of [
    { id: "default", name: "System default (follow Windows)" },
    ...state.outputs,
  ]) {
    const option = document.createElement("option");
    option.value = output.id;
    option.textContent = output.name;
    $("rule-output").append(option);
  }
  if ([...$("rule-output").options].some((option) => option.value === chosen))
    $("rule-output").value = chosen;
  $("outputs").replaceChildren();
  for (const output of state.outputs) {
    const row = document.createElement("div");
    row.className = "row between rule";
    const name = document.createElement("strong");
    name.textContent = output.name;
    row.append(
      name,
      button(
        "Remove",
        async () => {
          if (state.rules.some((rule) => rule.outputId === output.id))
            throw new Error("Remove or edit rules using this output first.");
          await save({
            ...state,
            outputs: state.outputs.filter((item) => item.id !== output.id),
          });
          notice("Output removed.");
        },
        "danger",
      ),
    );
    $("outputs").append(row);
  }
  $("rules").replaceChildren();
  $("rule-count").textContent =
    `${state.rules.length} rule${state.rules.length === 1 ? "" : "s"}`;
  if (!state.rules.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No rules yet. Start with YouTube → your speaker.";
    $("rules").append(empty);
  }
  for (const [index, rule] of state.rules.entries()) {
    const row = document.createElement("article");
    row.className = "rule stack";
    const info = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = `${index + 1}. ${rule.name || rule.pattern}`;
    const path = document.createElement("div");
    path.className = "pattern";
    path.textContent = rule.pattern;
    const destination = document.createElement("p");
    destination.className = "muted subtle";
    destination.textContent = `→ ${state.outputs.find((item) => item.id === rule.outputId)?.name || "System default"}${rule.enabled ? "" : " · Disabled"}`;
    info.append(title, path, destination);
    const controls = document.createElement("div");
    controls.className = "row";
    controls.append(
      button("Edit", () => {
        $("rule-id").value = rule.id;
        $("rule-name").value = rule.name;
        $("rule-pattern").value = rule.pattern;
        $("rule-output").value = rule.outputId;
        $("form-title").textContent = "Edit rule";
        $("cancel-edit").hidden = false;
        $("rule-name").focus();
      }),
    );
    controls.append(
      button(rule.enabled ? "Disable" : "Enable", async () => {
        await save({
          ...state,
          rules: state.rules.map((item) =>
            item.id === rule.id ? { ...item, enabled: !item.enabled } : item,
          ),
        });
        notice("Rule updated.");
      }),
    );
    for (const [label, offset] of [
      ["Move up", -1],
      ["Move down", 1],
    ]) {
      const move = button(label, async () => {
        const rules = [...state.rules];
        [rules[index], rules[index + offset]] = [
          rules[index + offset],
          rules[index],
        ];
        await save({ ...state, rules });
      });
      move.disabled =
        index + offset < 0 || index + offset >= state.rules.length;
      controls.append(move);
    }
    controls.append(
      button(
        "Delete",
        async () => {
          await save({
            ...state,
            rules: state.rules.filter((item) => item.id !== rule.id),
          });
          if ($("rule-id").value === rule.id) resetForm();
          notice("Rule deleted.");
        },
        "danger",
      ),
    );
    if (!permissions[index])
      controls.append(
        permissionButton("Allow website", rule.pattern, async (allowed) => {
          await save(state);
          notice(
            allowed
              ? "Website allowed. Open the site to authorize its output device."
              : "Website access was not granted.",
            !allowed,
          );
        }),
      );
    row.append(info, controls);
    $("rules").append(row);
  }
}
$("output-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const name = $("output-name").value.trim();
    if (!name) throw new Error("Enter an output name.");
    if (
      state.outputs.some(
        (item) => item.name.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new Error("An output with that name already exists.");
    const output = { id: crypto.randomUUID(), name };
    await save({ ...state, outputs: [...state.outputs, output] });
    $("output-form").reset();
    $("rule-output").value = output.id;
    notice(
      "Output added. Create a URL rule, then select the device on that website.",
    );
  } catch (error) {
    notice(error.message, true);
  }
});
$("rule-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const pattern = $("rule-pattern").value.trim(),
      parsed = UARCore.parsePattern(pattern);
    const permissionRequest = browser.permissions.request({
      origins: [parsed.permission],
    });
    const existing = state.rules.find((item) => item.id === $("rule-id").value);
    const rule = {
      id: existing?.id || crypto.randomUUID(),
      name: $("rule-name").value.trim(),
      pattern,
      outputId: $("rule-output").value,
      enabled: existing?.enabled ?? true,
    };
    const rules = state.rules.some((item) => item.id === rule.id)
      ? state.rules.map((item) => (item.id === rule.id ? rule : item))
      : [...state.rules, rule];
    const allowed = await permissionRequest;
    await save({ ...state, rules });
    resetForm();
    notice(
      allowed
        ? "Rule saved. Open the website and use the extension icon to choose its output."
        : "Rule saved, but website access was denied. Click Allow website beside the rule to activate it.",
      !allowed,
    );
  } catch (error) {
    notice(error.message, true);
  }
});
$("cancel-edit").onclick = resetForm;
$("enabled").onchange = async () => {
  try {
    await save({ ...state, enabled: $("enabled").checked });
    notice(
      state.enabled
        ? "Routing resumed."
        : "Routing paused. Previously managed players return to their original output.",
    );
  } catch (error) {
    notice(error.message, true);
  }
};
$("test-form").onsubmit = (event) => {
  event.preventDefault();
  const rule = UARCore.ruleFor(state, $("test-url").value);
  $("test-result").textContent = rule
    ? `${rule.name || rule.pattern} → ${state.outputs.find((item) => item.id === rule.outputId)?.name || "System default"}`
    : "No active matching rule. Website audio is unchanged.";
};
$("export").onclick = () => {
  const blob = new Blob(
    [JSON.stringify(UARCore.portable(state), null, 2) + "\n"],
    { type: "application/json" },
  );
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = "url-audio-router-rules.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice(
    "Exported rules and output names. Private device identifiers were excluded.",
  );
};
$("import").onclick = () => {
  if (!$("replace-confirm").checked) {
    notice("Check Replace current settings before importing.", true);
    return;
  }
  $("import-file").click();
};
$("import-file").onchange = async () => {
  try {
    const file = $("import-file").files[0];
    if (!file) return;
    if (file.size > 1024 * 1024)
      throw new Error("The settings file must be smaller than 1 MB.");
    const imported = UARCore.portable(JSON.parse(await file.text()));
    await save(imported, true);
    resetForm();
    $("replace-confirm").checked = false;
    notice(
      "Rules imported. Allow website access for each rule, then choose its device on the website.",
    );
  } catch (error) {
    notice(`Import failed: ${error.message}`, true);
  } finally {
    $("import-file").value = "";
  }
};
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.config) {
    state = changes.config.newValue || UARCore.fresh();
    render().catch((error) => notice(error.message, true));
  }
});
browser.runtime
  .sendMessage({ type: "get-config" })
  .then(async (value) => {
    state = value;
    await render();
    const prefill = new URLSearchParams(location.search).get("site");
    if (prefill) {
      try {
        const url = new URL(prefill);
        if (url.protocol === "https:") {
          $("rule-pattern").value = `https://${url.hostname}/*`;
          $("rule-name").value = url.hostname;
        }
      } catch {
        /* Ignore invalid hints. */
      }
    }
  })
  .catch((error) => notice(error.message, true));
