import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { loadPortal, resolveSession, saveDraft, submitRequest } from "@/lib/portal/service";
import { draftSchema, emptyDraft, type Draft, type Period } from "@/lib/portal/schema";
import { checklistFor } from "@/lib/requests/checklist";
import { buildBrief } from "@/lib/requests/brief";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, futurePeriod, invitationForClient, meta, startSession, tokenFromLink } from "../support/fixtures";

const { start, end, year } = futurePeriod();
let campaignId: string;
let session: NonNullable<Awaited<ReturnType<typeof resolveSession>>>;

const closure = (id: string, startDate: string, endDate: string, calls: NonNullable<Period["calls"]>): Period => ({ id, kind: "closed", label: "Holiday closure", holidayId: null, startDate, startTime: "00:00", endDate, endTime: "00:00", dailyOpen: "", dailyClose: "", calls });

const christmas = closure("c1", `${year}-12-24`, `${year + 1}-01-03`, { option: "greeting_voicemail", forwardNumber: "", instructions: "", greetingText: "Merry Christmas from Harbourside. We reopen on 3 January." });
const easter = closure("c2", `${year + 1}-04-14`, `${year + 1}-04-18`, { option: "forward", forwardNumber: "0412 345 678", instructions: "", greetingText: "Thanks for calling Harbourside. Your call is being forwarded." });
const winter = closure("c3", `${year + 1}-07-01`, `${year + 1}-07-02`, { option: "greeting_only", forwardNumber: "", instructions: "", greetingText: "Harbourside is closed for a staff day. We are back tomorrow." });

const draftOf = (periods: Period[], over: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(),
  operation: "closed",
  periods,
  callOption: periods[0].calls!.option,
  forwardNumber: periods[0].calls!.forwardNumber,
  greetingMode: "custom",
  greetingEdited: true,
  greetingText: periods[0].calls!.greetingText ?? "",
  contactName: "Jordan Lee",
  contactEmail: "jordan@harbourside.example",
  step: 4,
  ...over,
});

const revisions = async () =>
  sql()<{ revisionNumber: number; payload: unknown; isMaterialChange: boolean }[]>`
    select rr.revision_number, rr.payload, rr.is_material_change from app.request_revisions rr
    join app.requests r on r.id = rr.request_id where r.campaign_id = ${campaignId} and r.client_id = ${CLIENT_A} order by rr.revision_number`;

beforeAll(async () => {
  campaignId = await createCampaign(admin, {
    name: `Multi closure ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-08-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A]);
  await launchCampaign(admin, campaignId);
  const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_A))!));
  const s = await startSession(token, meta);
  session = (await resolveSession(s.ok ? s.sessionToken : ""))!;
});

describe("several closures in one request", () => {
  it("keeps each closure's calls and greeting through autosave and submission", async () => {
    const draft = draftOf([christmas, easter, winter]);
    const saved = await saveDraft(session, draft, 0, meta);
    expect(saved.ok).toBe(true);

    const sub = await submitRequest(session, draft, crypto.randomUUID(), meta);
    expect(sub.ok).toBe(true);

    const [first] = await revisions();
    const payload = draftSchema.parse(first.payload);
    expect(payload.periods.map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
    expect(payload.periods.map((p) => p.calls?.option)).toEqual(["greeting_voicemail", "forward", "greeting_only"]);
    expect(payload.periods.map((p) => p.calls?.forwardNumber)).toEqual(["", "0412 345 678", ""]);
    expect(payload.periods.map((p) => p.calls?.greetingText)).toEqual([christmas.calls!.greetingText, easter.calls!.greetingText, winter.calls!.greetingText]);

    // One schedule row per closure, so the calendar and reminders see all three.
    const rows = await sql()<{ n: number }[]>`select count(*)::int as n from app.closure_periods cp join app.request_revisions rr on rr.id = cp.revision_id where rr.request_id = (select id from app.requests where campaign_id = ${campaignId} and client_id = ${CLIENT_A}) and rr.revision_number = 1`;
    expect(rows[0].n).toBe(3);
  });

  it("gives technicians an item per need and a brief that lists every closure separately", async () => {
    const [first] = await revisions();
    const payload = draftSchema.parse(first.payload);
    const items = checklistFor(payload);
    expect(items.find((i) => i.key === "forwarding_configured")?.applicable).toBe(true);
    expect(items.find((i) => i.key === "voicemail_configured")?.applicable).toBe(true);
    expect(items.find((i) => i.key === "greeting_updated")?.applicable).toBe(true);
    const brief = buildBrief({ businessName: "Harbourside", campaignName: "Break", reference: "R", clientMaxo: null, timezone: "Australia/Sydney", revisionNumber: 1, greetingText: payload.greetingText, draft: payload, locations: [], phoneSystems: [] });
    for (const p of [christmas, easter, winter]) expect(brief).toContain(p.calls!.greetingText!);
    expect(brief.match(/Forward to:/g)).toHaveLength(1);
  });

  it("changing one closure makes a new material revision and never rewrites the old one", async () => {
    const changed = draftOf([christmas, { ...easter, calls: { ...easter.calls!, forwardNumber: "0498 765 432" } }, winter]);
    const sub = await submitRequest(session, changed, crypto.randomUUID(), meta);
    expect(sub.ok).toBe(true);
    const revs = await revisions();
    expect(revs).toHaveLength(2);
    expect(revs[1].isMaterialChange).toBe(true);
    expect(draftSchema.parse(revs[0].payload).periods[1].calls?.forwardNumber).toBe("0412 345 678");
    expect(draftSchema.parse(revs[1].payload).periods[1].calls?.forwardNumber).toBe("0498 765 432");
    // The other two closures are exactly as they were.
    expect(draftSchema.parse(revs[1].payload).periods[0]).toEqual(draftSchema.parse(revs[0].payload).periods[0]);
    expect(draftSchema.parse(revs[1].payload).periods[2]).toEqual(draftSchema.parse(revs[0].payload).periods[2]);
  });

  it("removing a closure is a new revision too, and the server still refuses overlaps and unfinished greetings", async () => {
    const removed = await submitRequest(session, draftOf([christmas, easter]), crypto.randomUUID(), meta);
    expect(removed.ok).toBe(true);
    expect((await revisions()).at(-1)?.revisionNumber).toBe(3);

    const overlapping = await submitRequest(session, draftOf([christmas, { ...easter, startDate: `${year + 1}-01-02` }]), crypto.randomUUID(), meta);
    expect(!overlapping.ok && overlapping.reason).toBe("invalid");

    const noWords = await submitRequest(session, draftOf([christmas, { ...easter, calls: { ...easter.calls!, greetingText: "short" } }]), crypto.randomUUID(), meta);
    expect(!noWords.ok && noWords.reason).toBe("invalid");
    expect((await revisions()).length).toBe(3);
  });

  it("opening the request and reading it never changes its status", async () => {
    const before = await sql()<{ responseStatus: string; implementationStatus: string }[]>`select response_status, implementation_status from app.requests where campaign_id = ${campaignId} and client_id = ${CLIENT_A}`;
    await loadPortal(session);
    await loadPortal(session);
    const after = await sql()<{ responseStatus: string; implementationStatus: string }[]>`select response_status, implementation_status from app.requests where campaign_id = ${campaignId} and client_id = ${CLIENT_A}`;
    expect(after[0]).toEqual(before[0]);
  });
});
