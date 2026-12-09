import type { Draft } from "@/lib/portal/schema";

export type SaveState = "idle" | "saving" | "saved" | "error" | "offline" | "conflict";
/** `draft`/`version` are the server's copy; `mine` is the local copy that was NOT saved (never discarded silently). */
export type DraftConflict = { version: number; draft: Draft; mine: Draft };

export type DraftSyncOptions = {
  endpoint: string;
  fetchFn?: typeof fetch;
  isOnline?: () => boolean;
  debounceMs?: number;
  retryMs?: number;
  /** How long after `hold()` saving stays paused if the submit never reports back. */
  holdMs?: number;
  onSaveState?: (s: SaveState) => void;
  onConflict?: (c: DraftConflict | null) => void;
  /** The local draft changed (edit, silent edit or load-latest). */
  onDraft?: (d: Draft) => void;
  onUnauthorized?: () => void;
};

/** Key-sorted JSON so a draft and the server's parsed copy of it compare equal regardless of key order. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/**
 * Framework-free autosave engine behind `usePortalDraft`.
 *
 * - Single flight: at most one save request at a time, and each request carries the LATEST draft
 *   with the LATEST known version.
 * - A write whose response was lost (network error / 5xx) may still have committed. The next
 *   attempt then sees a newer server version; if the server's draft is exactly something we
 *   sent, it is ours, so we adopt its version and carry on instead of reporting a conflict.
 *   (The server also acknowledges an identical retried write outright.)
 * - A genuine conflict (server holds content we never sent) keeps the local copy in `conflict.mine`.
 * - `hold()` pauses saving around a submit, which bumps the draft version itself. Assigning
 *   `versionRef.current` (what the submit response does) releases it.
 */
export class DraftSyncEngine {
  draft: Draft;
  private _version: number;
  state: SaveState = "idle";
  conflict: DraftConflict | null = null;

  private dirty = false;
  private inFlight = false;
  private held = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** Canonical forms of writes whose outcome we never learned. */
  private ambiguous = new Set<string>();
  private readonly o: Required<Pick<DraftSyncOptions, "debounceMs" | "retryMs" | "holdMs">> & DraftSyncOptions;

  constructor(initialDraft: Draft, initialVersion: number, options: DraftSyncOptions) {
    this.draft = initialDraft;
    this._version = initialVersion;
    this.o = { debounceMs: 700, retryMs: 5000, holdMs: 10_000, ...options };
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.draftRef = {
      get current() {
        return self.draft;
      },
    };
    this.versionRef = {
      get current() {
        return self._version;
      },
      set current(v: number) {
        self.adoptVersion(v);
      },
    };
  }

  get version() {
    return this._version;
  }

  /** `{ current }` views so existing call sites (`draftRef.current`, `versionRef.current = n`) keep working. */
  readonly draftRef: { readonly current: Draft };
  readonly versionRef: { current: number };

  private setState(s: SaveState) {
    if (this.state === s) return;
    this.state = s;
    this.o.onSaveState?.(s);
  }

  private setConflict(c: DraftConflict | null) {
    this.conflict = c;
    this.o.onConflict?.(c);
  }

  /** Every user change: updates the draft and schedules an autosave. */
  edit(update: (d: Draft) => Draft) {
    this.draft = update(this.draft);
    this.o.onDraft?.(this.draft);
    if (this.conflict) {
      this.setConflict({ ...this.conflict, mine: this.draft });
      return;
    }
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.save();
    }, this.o.debounceMs);
    if (this.state === "saved") this.setState("idle");
  }

  /** Derived values (e.g. the rendered greeting): replaces the draft without scheduling a save. */
  editSilent(update: (d: Draft) => Draft) {
    this.draft = update(this.draft);
    this.o.onDraft?.(this.draft);
  }

  /** Cancels the debounce and pauses saving (call before submitting). */
  cancelPendingSave() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.held = true;
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.release(), this.o.holdMs);
  }

  private release() {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    if (!this.held) return;
    this.held = false;
    if (this.dirty && !this.conflict) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.save();
      }, this.o.debounceMs);
    }
  }

  /** The server told us the current version (e.g. after submit). Also ends a submit hold. */
  adoptVersion(v: number) {
    this._version = v;
    this.release();
  }

  hasUnsavedWork() {
    return this.inFlight || this.timer !== null || this.dirty || this.state === "error" || this.state === "offline";
  }

  /** Back online, or a manual retry. */
  retryNow() {
    if (this.state === "offline" || this.state === "error") void this.save();
  }

  dispose() {
    for (const t of [this.timer, this.retryTimer, this.holdTimer]) if (t) clearTimeout(t);
    this.timer = this.retryTimer = this.holdTimer = null;
  }

  /** Discard the local copy and take the server's. */
  loadLatest() {
    const c = this.conflict;
    if (!c) return;
    this._version = c.version;
    this.draft = c.draft;
    this.dirty = false;
    this.ambiguous.clear();
    this.setConflict(null);
    this.o.onDraft?.(this.draft);
    this.setState("saved");
  }

  /** Explicit user choice: overwrite the server's copy with the local one. */
  keepMine() {
    const c = this.conflict;
    if (!c) return;
    this._version = c.version;
    // keep the latest local edits (made while the conflict was showing)
    this.ambiguous.clear();
    this.setConflict(null);
    this.o.onDraft?.(this.draft);
    this.dirty = true;
    void this.save();
  }

  async save(): Promise<void> {
    if (this.conflict) return;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.inFlight || this.held) {
      this.dirty = true;
      return;
    }
    if (this.o.isOnline && !this.o.isOnline()) {
      this.setState("offline");
      return;
    }
    this.inFlight = true;
    this.dirty = false;
    this.setState("saving");
    const sent = this.draft;
    const sentKey = canonical(sent);
    const fetchFn = this.o.fetchFn ?? fetch;
    try {
      const res = await fetchFn(this.o.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: sent, baseVersion: this._version }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.reason === "conflict") {
        this.onConflict(body.version, body.draft, sentKey);
      } else if (res.status === 401) {
        this.setState("error");
        this.o.onUnauthorized?.();
      } else if (!res.ok) {
        if (res.status >= 500) this.ambiguous.add(sentKey);
        this.setState("error");
      } else {
        this._version = Math.max(this._version, Number(body.version));
        this.ambiguous.clear();
        this.setState(this.dirty ? "saving" : "saved");
      }
    } catch {
      this.ambiguous.add(sentKey);
      this.setState(this.o.isOnline && !this.o.isOnline() ? "offline" : "error");
    } finally {
      this.inFlight = false;
      if (this.state === "error") {
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.save();
        }, this.o.retryMs);
      }
      if (this.dirty && !this.conflict && !this.held && this.state !== "offline") {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        void this.save();
      }
    }
  }

  private onConflict(serverVersion: number, serverDraft: Draft, sentKey: string) {
    // A submit made while this save was on the wire bumped the version first. The submit response
    // (or the hold expiring) reconciles; this is not another window.
    if (this.held) {
      this.dirty = true;
      this.setState("saving");
      return;
    }
    const serverKey = canonical(serverDraft);
    if (serverKey === sentKey || this.ambiguous.has(serverKey)) {
      // The server holds a write of ours whose response we never saw: adopt it and carry on.
      this._version = Math.max(this._version, serverVersion);
      this.ambiguous.clear();
      if (serverKey === canonical(this.draft)) {
        this.dirty = false;
        this.setState("saved");
      } else {
        this.dirty = true;
        this.setState("saving");
      }
      return;
    }
    this.setConflict({ version: serverVersion, draft: serverDraft, mine: this.draft });
    this.setState("conflict");
  }
}
