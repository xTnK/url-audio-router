const { test } = require("node:test");
const assert = require("node:assert/strict");
const MediaRouter = require("../extension/router.js");
test("click-free mode waits for decoded media before starting a native switch", async () => {
  const router = new MediaRouter(),
    a = media();
  a.readyState = 0;
  router.track(a);
  await router.route("speaker", { waitForMedia: true });
  assert.deepEqual(a.calls, []);
  assert.equal(router.diagnostics().waitingForMedia, 1);
  a.readyState = 2;
  await router.route("speaker", { waitForMedia: true });
  assert.equal(a.sinkId, "speaker");
  assert.equal(router.diagnostics().waitingForMedia, 0);
});
function media(original = "") {
  return {
    sinkId: original,
    isConnected: true,
    calls: [],
    async setSinkId(id) {
      this.calls.push(id);
      this.sinkId = id;
    },
  };
}
test("routes existing and newly discovered media and restores their individual original outputs", async () => {
  const router = new MediaRouter(),
    a = media(),
    b = media("site-selected");
  router.track(a);
  await router.route("speaker");
  router.track(b);
  await router.route("speaker");
  assert.equal(a.sinkId, "speaker");
  assert.equal(b.sinkId, "speaker");
  await router.route(null);
  assert.equal(a.sinkId, "");
  assert.equal(b.sinkId, "site-selected");
});
test("unmanaged pages retain their own routing and managed pages reapply resets", async () => {
  const router = new MediaRouter(),
    a = media("website-device");
  router.track(a);
  await router.route(null);
  assert.deepEqual(a.calls, []);
  await router.route("speaker");
  a.sinkId = "";
  await router.route("speaker");
  assert.equal(a.sinkId, "speaker");
});
test("disconnect falls back to default and reconnection restores saved target", async () => {
  const results = [],
    router = new MediaRouter((result) => results.push(result)),
    a = media();
  let available = true;
  a.setSinkId = async function (id) {
    if (id === "bluetooth" && !available)
      throw Object.assign(new Error("Disconnected"), { name: "NotFoundError" });
    this.calls.push(id);
    this.sinkId = id;
  };
  router.track(a);
  await router.route("bluetooth");
  available = false;
  a.sinkId = "";
  await router.route("bluetooth");
  assert.equal(a.sinkId, "");
  assert.equal(results.at(-1).name, "NotFoundError");
  available = true;
  await router.route("bluetooth");
  assert.equal(a.sinkId, "bluetooth");
});
test("a newer rule wins when an old setSinkId finishes late", async () => {
  const router = new MediaRouter(),
    a = media();
  let complete;
  a.setSinkId = function (id) {
    if (id === "slow")
      return new Promise((resolve) => {
        complete = () => {
          this.sinkId = id;
          resolve();
        };
      });
    this.sinkId = id;
    return Promise.resolve();
  };
  router.track(a);
  const pending = router.route("slow");
  router.route("new-device");
  complete();
  await pending;
  assert.equal(a.sinkId, "new-device");
});
test("pausing while a switch is in flight still restores the original output", async () => {
  const router = new MediaRouter(),
    a = media("original");
  let complete;
  a.setSinkId = function (id) {
    if (id === "slow")
      return new Promise((resolve) => {
        complete = () => {
          this.sinkId = id;
          resolve();
        };
      });
    this.sinkId = id;
    return Promise.resolve();
  };
  router.track(a);
  const pending = router.route("slow");
  router.route(null);
  complete();
  await pending;
  assert.equal(a.sinkId, "original");
});
test("permission failure reports the failure and does not silently choose another named device", async () => {
  const results = [],
    router = new MediaRouter((result) => results.push(result)),
    a = media();
  a.setSinkId = async () => {
    throw Object.assign(new Error("Permission"), { name: "NotAllowedError" });
  };
  router.track(a);
  await router.route("private-device");
  assert.equal(results.at(-1).name, "NotAllowedError");
  assert.equal(a.sinkId, "");
});
test("a stalled player is bounded, independent of others, and a late completion respects pause", async () => {
  const results = [],
    router = new MediaRouter((result) => results.push(result), 10),
    a = media(),
    b = media();
  let complete;
  a.setSinkId = function (id) {
    if (id === "speaker")
      return new Promise((resolve) => {
        complete = () => {
          this.sinkId = id;
          resolve();
        };
      });
    this.sinkId = id;
    return Promise.resolve();
  };
  router.track(a);
  router.track(b);
  await router.route("speaker");
  assert.equal(b.sinkId, "speaker");
  assert.equal(
    results.some((result) => result.name === "TimeoutError"),
    true,
  );
  await router.route(null);
  assert.equal(b.sinkId, "");
  complete();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(a.sinkId, "");
});
test("metadata changes rebind a retained sink ID once, without resetting routine playback", async () => {
  const router = new MediaRouter(),
    a = media();
  router.track(a);
  await router.route("speaker");
  router.invalidate(a);
  await router.route("speaker");
  assert.deepEqual(a.calls, ["speaker", "", "speaker"]);
  await router.route("speaker");
  assert.deepEqual(a.calls, ["speaker", "", "speaker"]);
});
