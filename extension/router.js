/* Serializes asynchronous setSinkId calls and restores the original sink on release. */
(function (root) {
  "use strict";
  class MediaRouter {
    constructor(onResult = () => {}) {
      this.entries = new Map();
      this.target = null;
      this.revision = 0;
      this.running = null;
      this.onResult = onResult;
    }
    track(media) {
      if (!this.entries.has(media))
        this.entries.set(media, {
          original: media.sinkId || "",
          applied: false,
        });
    }
    async apply(media) {
      const entry = this.entries.get(media);
      const managed = this.target !== null;
      const target = managed ? this.target : entry.original;
      if (this.target === null && !entry.applied) return;
      try {
        if (media.sinkId !== target) await media.setSinkId(target);
        entry.applied = managed;
        this.onResult({ ok: true });
      } catch (error) {
        if (managed && target && error.name === "NotFoundError") {
          try {
            await media.setSinkId("");
            entry.applied = true;
          } catch {
            /* Report the original failure. */
          }
        }
        this.onResult({ ok: false, name: error.name, message: error.message });
      }
    }
    route(target) {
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
        for (const [media, entry] of this.entries) {
          // Release discarded, paused players; keep detached players that play.
          if (!media.isConnected && (media.paused || !entry.applied)) {
            if (entry.applied && media.sinkId !== entry.original) {
              try {
                await media.setSinkId(entry.original);
              } catch {
                /* A discarded player may no longer accept output changes. */
              }
            }
            this.entries.delete(media);
          } else await this.apply(media);
        }
      } while (revision !== this.revision);
    }
  }
  root.UARMediaRouter = MediaRouter;
  if (typeof module !== "undefined") module.exports = MediaRouter;
})(globalThis);
