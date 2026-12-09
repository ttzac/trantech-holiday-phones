import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftSyncEngine, canonical } from "@/app/portal/draft-sync";
import { emptyDraft, type Draft } from "@/lib/portal/schema";

/** A fake server with the same contract as /api/portal/draft (and the same idempotent-retry rule). */
class FakeServer {
  draft: Draft = emptyDraft();
  version = 0;
  requests: { draft: Draft; baseVersion: number }[] = [];
  /** Commit the write but fail the response (network drop). */
  dropResponses = 0;
  serverIdempotent = false;
  latency = 0;

  fetch = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const { draft, baseVersion } = JSON.parse(String(init?.body));
    this.requests.push({ draft, baseVersion });
    if (this.latency) await new Promise((r) => setTimeout(r, this.latency));
    let res: Response;
    if (baseVersion !== this.version) {
      if (this.serverIdempotent && baseVersion < this.version && canonical(this.draft) === canonical(draft)) {
        res = Response.json({ ok: true, version: this.version });
      } else {
        res = Response.json({ ok: false, reason: "conflict", version: this.version, draft: this.draft }, { status: 409 });
      }
    } else {
      this.draft = draft;
      this.version += 1;
      res = Response.json({ ok: true, version: this.version });
    }
    if (this.dropResponses > 0) {
      this.dropResponses -= 1;
      throw new TypeError("network error");
    }
    return res;
  };
}

function make(server: FakeServer, initialVersion = 0) {
  const states: string[] = [];
  const engine = new DraftSyncEngine(emptyDraft(), initialVersion, {
    endpoint: "/x",
    fetchFn: server.fetch as typeof fetch,
    isOnline: () => true,
    onSaveState: (s) => states.push(s),
  });
  return { engine, states };
}
const set = (engine: DraftSyncEngine, notes: string) => engine.edit((d) => ({ ...d, notes }));
const settle = () => vi.advanceTimersByTimeAsync(1000);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("draft autosave engine", () => {
  it("(a) a lost response whose write landed is retried without a false conflict", async () => {
    const server = new FakeServer();
    const { engine } = make(server);
    server.dropResponses = 1;
    set(engine, "first");
    await settle();
    expect(server.version).toBe(1); // committed, but the client never heard
    expect(engine.state).toBe("error");
    await vi.advanceTimersByTimeAsync(5000); // the retry
    expect(engine.conflict).toBeNull();
    expect(engine.state).toBe("saved");
    expect(engine.versionRef.current).toBe(1);
  });

  it("(a2) a lost response followed by further edits still does not conflict", async () => {
    const server = new FakeServer();
    const { engine } = make(server);
    server.dropResponses = 1;
    set(engine, "one");
    await settle();
    set(engine, "two"); // user keeps typing; base version is stale and server holds "one"
    await settle();
    expect(engine.conflict).toBeNull();
    expect(server.draft.notes).toBe("two");
    expect(engine.state).toBe("saved");
  });

  it("(a3) works with the server-side idempotent acknowledgement too", async () => {
    const server = new FakeServer();
    server.serverIdempotent = true;
    const { engine } = make(server);
    server.dropResponses = 1;
    set(engine, "first");
    await settle();
    await vi.advanceTimersByTimeAsync(5000);
    expect(engine.conflict).toBeNull();
    expect(engine.versionRef.current).toBe(1);
  });

  it("(b) rapid concurrent edits end with exactly the final draft saved, one request at a time", async () => {
    const server = new FakeServer();
    server.latency = 300;
    const { engine } = make(server);
    let overlap = 0;
    let max = 0;
    const orig = server.fetch;
    server.fetch = async (...a) => {
      overlap++;
      max = Math.max(max, overlap);
      try {
        return await orig(...a);
      } finally {
        overlap--;
      }
    };
    (engine as unknown as { o: { fetchFn: typeof fetch } }).o.fetchFn = server.fetch as typeof fetch;
    set(engine, "a");
    await vi.advanceTimersByTimeAsync(750); // first save in flight
    set(engine, "ab");
    await vi.advanceTimersByTimeAsync(100);
    set(engine, "abc");
    await vi.advanceTimersByTimeAsync(5000);
    expect(max).toBe(1);
    expect(server.draft.notes).toBe("abc");
    expect(engine.state).toBe("saved");
    expect(engine.conflict).toBeNull();
    expect(server.requests.at(-1)!.draft.notes).toBe("abc");
  });

  it("(c) a genuinely stale tab conflicts and keeps its local copy recoverable", async () => {
    const server = new FakeServer();
    const { engine } = make(server);
    server.draft = { ...emptyDraft(), notes: "from another tab" };
    server.version = 3;
    set(engine, "mine");
    await settle();
    expect(engine.state).toBe("conflict");
    expect(engine.conflict?.draft.notes).toBe("from another tab");
    expect(engine.conflict?.mine.notes).toBe("mine");
    expect(server.draft.notes).toBe("from another tab"); // never overwritten silently
    // Edits while in conflict do not save.
    set(engine, "mine, more");
    await settle();
    expect(server.requests).toHaveLength(1);
    // "Keep mine" is an explicit overwrite.
    engine.keepMine();
    await settle();
    expect(server.draft.notes).toBe("mine, more");
    expect(engine.state).toBe("saved");
  });

  it("(c2) load latest adopts the server copy", async () => {
    const server = new FakeServer();
    const { engine } = make(server);
    server.draft = { ...emptyDraft(), notes: "theirs" };
    server.version = 2;
    set(engine, "mine");
    await settle();
    engine.loadLatest();
    expect(engine.draft.notes).toBe("theirs");
    expect(engine.versionRef.current).toBe(2);
    expect(engine.conflict).toBeNull();
  });

  it("(e) a save after a submit uses the submit's version and does not conflict", async () => {
    const server = new FakeServer();
    const { engine } = make(server);
    set(engine, "x");
    await settle();
    // Submit: pause saving, server bumps the version and stores a slightly different draft.
    engine.cancelPendingSave();
    server.version += 1;
    server.draft = { ...server.draft, contactName: "Verified Name", step: 4 };
    engine.versionRef.current = server.version;
    set(engine, "x after submit");
    await settle();
    expect(engine.conflict).toBeNull();
    expect(engine.state).toBe("saved");
    expect(server.draft.notes).toBe("x after submit");
  });

  it("(e2) a save already on the wire when the submit lands is not reported as another window", async () => {
    const server = new FakeServer();
    server.latency = 500;
    const { engine } = make(server);
    set(engine, "typed");
    await vi.advanceTimersByTimeAsync(750); // save in flight (base 0)
    // Submit wins the row lock first.
    engine.cancelPendingSave();
    server.version += 1;
    server.draft = { ...server.draft, contactName: "Verified Name", step: 4 };
    await vi.advanceTimersByTimeAsync(600); // the save returns 409 while held
    expect(engine.conflict).toBeNull();
    engine.versionRef.current = server.version; // submit response
    await vi.advanceTimersByTimeAsync(2000);
    expect(engine.conflict).toBeNull();
    expect(engine.state).not.toBe("conflict");
  });

  it("silent edits never schedule a save", async () => {
    const server = new FakeServer();
    const { engine } = make(server);
    engine.editSilent((d) => ({ ...d, greetingText: "derived" }));
    await settle();
    expect(server.requests).toHaveLength(0);
    expect(engine.draft.greetingText).toBe("derived");
    set(engine, "n");
    await settle();
    expect(server.draft.greetingText).toBe("derived"); // carried with the next change
  });
});
