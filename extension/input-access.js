/* Optional per-document output exposure through Firefox's microphone path.
 * This helper never reads audio samples; every returned track is stopped first,
 * including when a browser request resolves after our UI deadline. */
(function (root) {
  "use strict";
  class InputAccess {
    constructor(
      mediaDevices,
      permissions,
      onChange = () => {},
      timeoutMs = 4000,
      canOpen = () => true,
    ) {
      this.mediaDevices = mediaDevices;
      this.permissions = permissions;
      this.onChange = onChange;
      this.timeoutMs = timeoutMs;
      this.canOpen = canOpen;
      this.state = "idle";
      this.error = null;
      this.pending = null;
      this.native = null;
      this.attempted = false;
    }
    ensure(interactive = false) {
      if (this.state === "ready") return Promise.resolve(true);
      if (this.pending) return this.pending;
      if (this.native || (this.attempted && !interactive))
        return Promise.resolve(false);
      this.pending = Promise.resolve()
        .then(() => this.open(interactive))
        .catch((error) => {
          this.attempted = true;
          this.state = "error";
          this.error = error;
          this.onChange();
          return false;
        })
        .finally(() => {
          this.pending = null;
        });
      return this.pending;
    }
    async open(interactive) {
      if (!interactive) {
        let permissionTimer;
        let permission;
        try {
          permission = await Promise.race([
            this.permissions.query({ name: "microphone" }),
            new Promise((_, reject) => {
              permissionTimer = setTimeout(
                () =>
                  reject(
                    new Error(
                      "Firefox did not return the microphone permission state.",
                    ),
                  ),
                this.timeoutMs,
              );
            }),
          ]);
        } finally {
          clearTimeout(permissionTimer);
        }
        if (permission.state !== "granted") {
          this.state = "permission-needed";
          return false;
        }
      }
      if (!this.canOpen()) return false;
      this.attempted = true;
      this.state = "opening-input";
      this.error = null;
      let timer;
      const native = Promise.resolve()
        .then(() => {
          if (!this.canOpen())
            throw new Error(
              "The microphone workaround is no longer enabled for this page.",
            );
          return this.mediaDevices.getUserMedia({ audio: true, video: false });
        })
        .then((stream) => {
          const tracks = stream.getTracks();
          const failures = [];
          for (const track of tracks) {
            try {
              track.stop();
            } catch (error) {
              failures.push(error);
            }
          }
          if (failures.length) throw failures[0];
          this.state = "ready";
          this.onChange();
          return true;
        })
        .finally(() => {
          if (this.native === native) this.native = null;
        });
      this.native = native;
      return Promise.race([
        native,
        new Promise((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                Object.assign(
                  new Error(
                    "Firefox did not finish opening the temporary input. Reload this tab to retry.",
                  ),
                  { name: "TimeoutError" },
                ),
              ),
            this.timeoutMs,
          );
        }),
      ]).finally(() => clearTimeout(timer));
    }
  }
  root.UARInputAccess = InputAccess;
  if (typeof module !== "undefined") module.exports = InputAccess;
})(globalThis);
