import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { resolveSession, saveDraft, submitRequest } from "@/lib/portal/service";
import { emptyDraft, type Draft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, futurePeriod, invitationForClient, meta, startSession, tokenFromLink } from "../support/fixtures";

const { start, end, year } = futurePeriod();
let campaignId: string;
let session: NonNullable<Awaited<ReturnType<typeof resolveSession>>>;

const version = async () =>
  (await sql()<{ draftVersion: number }[]>`select draft_version from app.requests where campaign_id = ${campaignId} and client_id = ${CLIENT_A}`)[0].draftVersion;

const goodDraft = (notes = ""): Draft => ({
  ...emptyDraft(),
  operation: "closed",
  periods: [{ id: "p1", kind: "closed", label: "Christmas", holidayId: null, startDate: `${year}-12-23`, startTime: "17:00", endDate: `${year + 1}-01-05`, endTime: "08:30", dailyOpen: "", dailyClose: "" }],
  callOption: "greeting_voicemail",
  greetingMode: "template",
  greetingText: "Thank you for calling. We are closed for Christmas and reopen on 5 January.",
  contactName: "Jordan Lee",
  contactEmail: "jordan@harbourside.example",
  notes,
  step: 4,
});

beforeAll(async () => {
  campaignId = await createCampaign(admin, {
    name: `Draft reliability ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A]);
  await launchCampaign(admin, campaignId);
  const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_A))!));
  const s = await startSession(token, meta);
  session = (await resolveSession(s.ok ? s.sessionToken : ""))!;
});

describe("draft save reliability", () => {
  it("acknowledges a retried identical write whose first response was lost", async () => {
    const v0 = await version();
    const first = await saveDraft(session, goodDraft("a"), v0, meta);
    expect(first.ok).toBe(true);
    // Response lost: the client retries with the OLD version and the same content.
    const retry = await saveDraft(session, goodDraft("a"), v0, meta);
    expect(retry.ok).toBe(true);
    expect(retry.ok && retry.version).toBe(v0 + 1);
    expect(await version()).toBe(v0 + 1); // no second write
  });

  it("still conflicts when the stale write has different content", async () => {
    const v = await version();
    const r = await saveDraft(session, goodDraft("different"), v - 1, meta);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toBe("conflict");
    expect(!r.ok && r.reason === "conflict" && r.draft.notes).toBe("a");
    // A base version from the future is never acknowledged.
    expect((await saveDraft(session, goodDraft("a"), v + 5, meta)).ok).toBe(false);
  });

  it("submit reports the new draft version, also for a duplicate, and a save with it succeeds", async () => {
    const key = crypto.randomUUID();
    const sub = await submitRequest(session, goodDraft("a"), key, meta);
    expect(sub.ok).toBe(true);
    const vAfter = await version();
    expect(sub.ok && sub.draftVersion).toBe(vAfter);
    const dup = await submitRequest(session, goodDraft("a"), key, meta);
    expect(dup.ok && dup.duplicate).toBe(true);
    expect(dup.ok && dup.draftVersion).toBe(vAfter);
    const next = await saveDraft(session, goodDraft("edited after submit"), vAfter, meta);
    expect(next.ok).toBe(true);
    expect(next.ok && next.version).toBe(vAfter + 1);
  });
});
