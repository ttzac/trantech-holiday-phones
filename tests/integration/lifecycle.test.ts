import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { processOutbox } from "@/lib/email/dispatch";
import { loadPortal, previewInvitation, resolveSession, saveDraft, submitRequest } from "@/lib/portal/service";
import { emptyDraft, type Draft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink, revokeInvitation, rotateInvitation } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, startSession, tokenFromLink } from "../support/fixtures";

const { start, end, year } = futurePeriod();
let campaignId: string;
let tokenA: string;
let tokenB: string;

const request = async (clientId: string) =>
  (await sql()<{ id: string; responseStatus: string; implementationStatus: string; revisionCount: number; draftVersion: number }[]>`
    select id, response_status, implementation_status, revision_count, draft_version from app.requests where campaign_id = ${campaignId} and client_id = ${clientId}`)[0];

const goodDraft = (): Draft => ({
  ...emptyDraft(),
  operation: "closed",
  periods: [{ id: "p1", kind: "closed", label: "Christmas", holidayId: null, startDate: `${year}-12-23`, startTime: "17:00", endDate: `${year + 1}-01-05`, endTime: "08:30", dailyOpen: "", dailyClose: "" }],
  callOption: "greeting_voicemail",
  greetingMode: "template",
  greetingText: "Thank you for calling. We are closed for Christmas and reopen on 5 January.",
  contactName: "Jordan Lee",
  contactEmail: "jordan@harbourside.example",
  step: 4,
});

beforeAll(async () => {
  campaignId = await createCampaign(admin, {
    name: `Christmas ${year}`,
    kind: "christmas",
    periodStart: start,
    periodEnd: end,
    responseDeadline: `${year}-12-10`,
    invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null,
    reminderIntervalDays: 3,
    maxReminders: 2,
    introMessage: "",
    holidayPhrase: "the Christmas break",
    defaultTemplateId: null,
    holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A, CLIENT_B]);
  const launched = await launchCampaign(admin, campaignId);
  expect(launched.invited).toBe(2);
  tokenA = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_A))!));
  tokenB = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_B))!));
});

describe("invitations", () => {
  it("are stored only as a keyed hash and an encrypted copy", async () => {
    const rows = await sql()<{ tokenHash: Buffer; tokenCiphertext: string }[]>`select token_hash, token_ciphertext from app.invitations where campaign_id = ${campaignId}`;
    for (const r of rows) {
      expect(r.tokenCiphertext).not.toContain(tokenA);
      expect(r.tokenHash.toString("utf8")).not.toContain(tokenA);
    }
    const outbox = await sql()<{ params: unknown }[]>`select params from app.email_outbox where campaign_id = ${campaignId}`;
    expect(JSON.stringify(outbox)).not.toContain(tokenA);
  });

  it("are queued for email on launch, and never reported as sent when email isn't configured", async () => {
    const stats = await processOutbox(50);
    expect(stats.sent).toBe(0);
    expect(stats.notConfigured).toBeGreaterThanOrEqual(2);
    const inv = await sql()<{ status: string }[]>`select status from app.invitations where campaign_id = ${campaignId} and status <> 'revoked'`;
    expect(inv.every((i) => i.status === "not_sent")).toBe(true);
  });

  it("opening the link (passively, like an email scanner) changes nothing", async () => {
    for (let i = 0; i < 3; i++) {
      const p = await previewInvitation(tokenA, meta);
      expect(p.state).toBe("ok");
    }
    expect(await request(CLIENT_A)).toBeUndefined(); // no request row, no status
    const [inv] = await sql()<{ passiveAccessCount: number; firstInteractionAt: Date | null }[]>`
      select passive_access_count, first_interaction_at from app.invitations where campaign_id = ${campaignId} and client_id = ${CLIENT_A} and status <> 'revoked'`;
    expect(inv.passiveAccessCount).toBe(3);
    expect(inv.firstInteractionAt).toBeNull();
  });

  it("rejects invalid tokens without revealing anything", async () => {
    expect((await previewInvitation("not-a-token", meta)).state).toBe("invalid");
    expect((await previewInvitation("A".repeat(43), meta)).state).toBe("invalid");
    const r = await startSession("A".repeat(43), meta);
    expect(r.ok).toBe(false);
  });
});

describe("client session and drafts", () => {
  let session: NonNullable<Awaited<ReturnType<typeof resolveSession>>>;

  it("starting a session records an interaction but not a response", async () => {
    const s = await startSession(tokenA, meta);
    expect(s.ok).toBe(true);
    session = (await resolveSession(s.ok ? s.sessionToken : ""))!;
    expect(session.clientId).toBe(CLIENT_A);
    const r = await request(CLIENT_A);
    expect(r.responseStatus).toBe("awaiting_response");
    expect(r.implementationStatus).toBe("not_started");
  });

  it("loading the portal (a refresh) never changes status", async () => {
    for (let i = 0; i < 3; i++) await loadPortal(session);
    expect((await request(CLIENT_A)).responseStatus).toBe("awaiting_response");
  });

  it("only exposes the session's own client data", async () => {
    const ctx = await loadPortal(session);
    expect(ctx.client.businessName).toMatch(/Harbourside/);
    expect(ctx.locations.length).toBe(2);
    expect(JSON.stringify(ctx)).not.toMatch(/Ridgeway/);
  });

  it("autosaves drafts without submitting, and detects stale tabs", async () => {
    const v0 = (await request(CLIENT_A)).draftVersion;
    const first = await saveDraft(session, { ...emptyDraft(), operation: "closed" }, v0, meta);
    expect(first.ok).toBe(true);
    const r = await request(CLIENT_A);
    expect(r.responseStatus).toBe("in_progress");
    expect(r.revisionCount).toBe(0);
    // A second tab still on the old version is refused rather than overwriting.
    const stale = await saveDraft(session, { ...emptyDraft(), operation: "normal" }, v0, meta);
    expect(stale.ok).toBe(false);
    expect(!stale.ok && stale.reason).toBe("conflict");
    // The draft is there when the client comes back later.
    expect((await loadPortal(session)).draft.operation).toBe("closed");
  });

  it("rejects invalid submissions server-side", async () => {
    const r = await submitRequest(session, { ...emptyDraft(), operation: "closed" }, crypto.randomUUID(), meta);
    expect(r.ok).toBe(false);
    expect((await request(CLIENT_A)).revisionCount).toBe(0);
  });

  it("submits exactly once, even with double clicks and retries", async () => {
    const key = crypto.randomUUID();
    const results = await Promise.all([submitRequest(session, goodDraft(), key, meta), submitRequest(session, goodDraft(), key, meta), submitRequest(session, goodDraft(), key, meta)]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && !r.duplicate).length).toBe(1);
    const retry = await submitRequest(session, goodDraft(), key, meta);
    expect(retry.ok && retry.duplicate).toBe(true);
    const r = await request(CLIENT_A);
    expect(r.responseStatus).toBe("submitted");
    expect(r.implementationStatus).toBe("awaiting_review");
    expect(r.revisionCount).toBe(1);
    const [n] = await sql()<{ n: number }[]>`select count(*)::int as n from app.request_revisions where request_id = ${r.id}`;
    expect(n.n).toBe(1);
    const periods = await sql()<{ startsAt: Date; timezone: string }[]>`select starts_at, timezone from app.closure_periods where request_id = ${r.id}`;
    expect(periods[0].startsAt.toISOString()).toBe(`${year}-12-23T07:00:00.000Z`); // 5 pm Brisbane
  });

  it("queues a confirmation email once per revision", async () => {
    const r = await request(CLIENT_A);
    const [n] = await sql()<{ n: number }[]>`select count(*)::int as n from app.email_outbox where request_id = ${r.id} and kind = 'submission_confirmation'`;
    expect(n.n).toBe(1);
  });

  it("an unchanged resubmission is refused; a real change is recorded as an amendment", async () => {
    const same = await submitRequest(session, goodDraft(), crypto.randomUUID(), meta);
    expect(!same.ok && same.reason).toBe("unchanged");
    const changed = { ...goodDraft(), greetingText: "Thanks for calling. We're closed until Monday 5 January." };
    const r = await submitRequest(session, changed, crypto.randomUUID(), meta);
    expect(r.ok && r.revisionNumber).toBe(2);
    expect((await request(CLIENT_A)).responseStatus).toBe("amended");
  });

  it("revoking or rotating a link ends existing sessions immediately", async () => {
    const sB = await startSession(tokenB, meta);
    expect(sB.ok).toBe(true);
    const cookie = sB.ok ? sB.sessionToken : "";
    expect(await resolveSession(cookie)).not.toBeNull();
    const invB = (await invitationForClient(campaignId, CLIENT_B))!;
    const newId = await rotateInvitation(admin, invB, { send: false });
    expect(await resolveSession(cookie)).toBeNull();
    expect((await previewInvitation(tokenB, meta)).state).toBe("revoked");
    const fresh = tokenFromLink(await revealInvitationLink(admin, newId));
    expect((await previewInvitation(fresh, meta)).state).toBe("ok");
    await revokeInvitation(admin, newId, "test");
    expect((await previewInvitation(fresh, meta)).state).toBe("revoked");
  });

  it("expired links are rejected", async () => {
    await sql()`update app.invitations set expires_at = now() - interval '1 minute' where campaign_id = ${campaignId} and client_id = ${CLIENT_A} and status <> 'revoked'`;
    expect((await previewInvitation(tokenA, meta)).state).toBe("expired");
    expect(await resolveSession("x".repeat(43))).toBeNull();
    await sql()`update app.invitations set expires_at = now() + interval '30 days' where campaign_id = ${campaignId} and client_id = ${CLIENT_A} and status <> 'revoked'`;
  });
});
