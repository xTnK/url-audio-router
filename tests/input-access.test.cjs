const { test } = require("node:test");
const assert = require("node:assert/strict");
const InputAccess = require("../extension/input-access.js");
test("a stalled permission query is bounded and never opens an input", async () => {
  let calls = 0;
  const access = new InputAccess(
    {
      getUserMedia: () => {
        calls++;
      },
    },
    { query: () => new Promise(() => {}) },
    () => {},
    5,
  );
  assert.equal(await access.ensure(), false);
  assert.equal(calls, 0);
  assert.equal(access.state, "error");
});
test("concurrent refreshes share one input request", async () => {
  let calls = 0,
    stopped = 0;
  const access = new InputAccess(
    {
      getUserMedia: async () => {
        calls++;
        return {
          getTracks: () => [
            {
              stop() {
                stopped++;
              },
            },
          ],
        };
      },
    },
    { query: async () => ({ state: "granted" }) },
  );
  await Promise.all([access.ensure(), access.ensure(), access.ensure()]);
  assert.equal(calls, 1);
  assert.equal(stopped, 1);
});
test("disabling the option while permission is queried prevents input access", async () => {
  let allowed = true,
    complete,
    calls = 0;
  const access = new InputAccess(
    {
      getUserMedia: () => {
        calls++;
      },
    },
    {
      query: () =>
        new Promise((resolve) => {
          complete = () => resolve({ state: "granted" });
        }),
    },
    () => {},
    4000,
    () => allowed,
  );
  const request = access.ensure();
  await new Promise((resolve) => setImmediate(resolve));
  allowed = false;
  complete();
  assert.equal(await request, false);
  assert.equal(calls, 0);
});
test("automatic mode never prompts when microphone permission is missing", async () => {
  let calls = 0;
  const access = new InputAccess(
    {
      getUserMedia: () => {
        calls++;
      },
    },
    { query: async () => ({ state: "prompt" }) },
  );
  assert.equal(await access.ensure(), false);
  assert.equal(calls, 0);
  assert.equal(access.state, "permission-needed");
});
test("granted access stops every track and is performed once per document", async () => {
  let calls = 0,
    stopped = 0;
  const access = new InputAccess(
    {
      getUserMedia: async (constraints) => {
        calls++;
        assert.deepEqual(constraints, { audio: true, video: false });
        return {
          getTracks: () => [
            {
              stop() {
                stopped++;
              },
            },
            {
              stop() {
                stopped++;
              },
            },
          ],
        };
      },
    },
    { query: async () => ({ state: "granted" }) },
  );
  assert.equal(await access.ensure(), true);
  assert.equal(stopped, 2);
  assert.equal(await access.ensure(), true);
  assert.equal(calls, 1);
});
test("tracks from a late browser result are stopped after a deadline", async () => {
  let complete,
    stopped = false;
  const access = new InputAccess(
    {
      getUserMedia: () =>
        new Promise((resolve) => {
          complete = () =>
            resolve({
              getTracks: () => [
                {
                  stop() {
                    stopped = true;
                  },
                },
              ],
            });
        }),
    },
    { query: async () => ({ state: "granted" }) },
    () => {},
    5,
  );
  assert.equal(await access.ensure(), false);
  assert.equal(access.state, "error");
  complete();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stopped, true);
  assert.equal(access.state, "ready");
});
test("a failed request is not repeatedly opened in the background", async () => {
  let calls = 0;
  const access = new InputAccess(
    {
      getUserMedia: async () => {
        calls++;
        throw new DOMException("Denied", "NotAllowedError");
      },
    },
    { query: async () => ({ state: "granted" }) },
  );
  assert.equal(await access.ensure(), false);
  assert.equal(await access.ensure(), false);
  assert.equal(calls, 1);
});
