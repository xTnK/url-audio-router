/* Serializes asynchronous setSinkId calls and restores the original sink on release. */
(function (root) {
  "use strict";
  class MediaRouter {
    constructor(onResult = () => {}, timeoutMs = 2000) {
      this.entries = new Map();
      this.target = null;
      this.revision = 0;
      this.running = null;
      this.onResult = onResult;
      this.timeoutMs = timeoutMs;
      this.waitForMedia = false;
    }
    track(media) {
      if (!this.entries.has(media))
        this.entries.set(media, {
          original: media.sinkId || "",
          applied: false,
          pending: null,
          rebind: 0,
          bound: 0,
        });
    }
    invalidate(media) {
      this.track(media);
      this.entries.get(media).rebind++;
    }
    switchSink(media, entry, target) {
      // Keep one native request per element. A timeout frees the scheduler,
      // but cannot cancel Firefox's underlying operation.
      if (entry.pending) return entry.pending.wait;
      const native = Promise.resolve(media.setSinkId(target));
      const pending = {
        target,
        native,
        expired: false,
        timer: null,
        wait: null,
      };
      entry.pending = pending;
      pending.wait = Promise.race([
        native,
        new Promise((_, reject) => {
          pending.timer = setTimeout(() => {
            pending.expired = true;
            reject(
              Object.assign(
                new Error(
                  "Firefox is still switching one media player's output.",
                ),
                { name: "TimeoutError" },
              ),
            );
          }, this.timeoutMs);
        }),
      ]).finally(() => clearTimeout(pending.timer));
      const settled = () => {
        if (entry.pending === pending) entry.pending = null;
        if (this.entries.get(media) !== entry) return;
        if (pending.expired) this.route(this.target);
      };
      native.then(settled, settled);
      return pending.wait;
    }
    async apply(media) {
      const entry = this.entries.get(media);
      const managed = this.target !== null;
      const target = managed ? this.target : entry.original;
      if (
        managed &&
        target &&
        this.waitForMedia &&
        media.readyState < 2 &&
        !media.srcObject
      ) {
        entry.deferred = true;
        return;
      }
      entry.deferred = false;
      const needsRebind =
        managed && target && entry.applied && entry.rebind !== entry.bound;
      const rebind = entry.rebind;
      if (this.target === null && !entry.applied) return;
      if (managed) entry.applied = true;
      try {
        if (entry.pending) {
          await entry.pending.wait;
          // A successful old switch can finish after a new target was chosen.
          if (entry.pending) return;
        }
        // Firefox can retain sinkId while rebuilding a decoder on the default
        // device. Rebind once after metadata changes, never on routine polling.
        if (needsRebind && media.sinkId === target)
          await this.switchSink(media, entry, "");
        if (media.sinkId !== target)
          await this.switchSink(media, entry, target);
        entry.bound = rebind;
        entry.applied = managed;
        this.onResult({ ok: true });
      } catch (error) {
        if (managed && target && error.name === "NotFoundError") {
          try {
            await this.switchSink(media, entry, "");
            entry.applied = true;
          } catch {
            /* Report the original failure. */
          }
        }
        this.onResult({ ok: false, name: error.name, message: error.message });
      }
    }
    route(target, options) {
      if (options) this.waitForMedia = options.waitForMedia === true;
      this.target = target;
      this.revision++;
      if (!this.running)
        this.running = this.drain().finally(() => {
          this.running = null;
        });
      return this.running;
    }
    async drain() {
      let revision;
      do {
        revision = this.revision;
        await Promise.all(
          [...this.entries].map(async ([media, entry]) => {
            // Release discarded, paused players; keep detached players that play.
            if (!media.isConnected && (media.paused || !entry.applied)) {
              if (entry.applied && media.sinkId !== entry.original) {
                try {
                  await this.switchSink(media, entry, entry.original);
                } catch {
                  /* A discarded player may no longer accept output changes. */
                }
              }
              if (!entry.pending) this.entries.delete(media);
            } else await this.apply(media);
          }),
        );
      } while (revision !== this.revision);
    }
    diagnostics() {
      return {
        media: this.entries.size,
        switching: [...this.entries.values()].filter(
          (entry) => entry.pending && !entry.pending.expired,
        ).length,
        stalled: [...this.entries.values()].filter(
          (entry) => entry.pending?.expired,
        ).length,
        waitingForMedia: [...this.entries.values()].filter(
          (entry) => entry.deferred,
        ).length,
        switchingToDefault: [...this.entries.values()].filter(
          (entry) => entry.pending && entry.pending.target === "",
        ).length,
      };
    }
  }
  root.UARMediaRouter = MediaRouter;
  if (typeof module !== "undefined") module.exports = MediaRouter;
})(globalThis);
