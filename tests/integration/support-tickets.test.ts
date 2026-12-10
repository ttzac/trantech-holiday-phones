import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { processOutbox } from "@/lib/email/dispatch";
import { resolveSession, submitRequest } from "@/lib/portal/service";
import { emptyDraft, type Draft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { getRequest } from "@/lib/staff/requests";
import { queueHolidayNotices } from "@/lib/jobs/tick";
import { queueDueTickets } from "@/lib/tickets/service";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, startSession, tokenFromLink } from "../support/fixtures";

const { start, end, year } = futurePeriod();
const SUPPORT = "helpdesk@example.test";
const HOUR = 3_600_000;
let campaignId: string;
let session: NonNullable<Awaited<ReturnType<typeof resolveSession>>>;
let requestId: string;

const draft = (startDate: string, endDate: string): Draft => ({
  ...emptyDraft(),
  operation: "closed",
  periods: [{ id: "p1", kind: "closed", label: "Christmas", holidayId: null, startDate, startTime: "17:00", endDate, endTime: "08:30", dailyOpen: "", dailyClose: "" }],
  callOption: "greeting_voicemail",
  greetingMode: "template",
  greetingText: "Thank you for calling. We are closed for Christmas and reopen in the new year.",
  contactName: "Sam Ridgeway",
  contactEmail: "sam@ridgeway.example",
  step: 4,
});

const tickets = () =>
  sql()<{ id: string; subject: string; status: string; dedupeKey: string; toEmail: string; params: Record<string, unknown> }[]>`
    select id, subject, status, dedupe_key, to_email, params from app.email_outbox where request_id = ${requestId} and kind = 'support_ticket' order by created_at, id`;
/** Runs the job at a given time and returns how many tickets it raised for this test's request. */
const raise = async (now: Date) => {
  const before = (await tickets()).length;
  const r = await queueDueTickets(now);
  if (r === "disabled") return r;
  return (await tickets()).length - before;
};
const periods = () => sql()<{ startsAt: Date; endsAt: Date }[]>`select p.starts_at, p.ends_at from app.closure_periods p join app.requests r on r.current_revision_id = p.revision_id where r.id = ${requestId}`;

beforeAll(async () => {
  await sql()`update app.settings set support_tickets_enabled = true, support_ticket_email = ${SUPPORT}, ticket_on_submission = true, ticket_activation_lead_hours = 24, ticket_restore_lead_hours = 12 where id = 1`;
  campaignId = await createCampaign(admin, {
    name: `Tickets ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 0, introMessage: "", holidayPhrase: "the Christmas break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_B]);
  await launchCampaign(admin, campaignId);
  const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_B))!));
  const s = await startSession(token, meta);
  session = (await resolveSession(s.ok ? s.sessionToken : ""))!;
});

afterAll(async () => {
  await sql()`update app.settings set support_tickets_enabled = false where id = 1`;
});

describe("support tickets", () => {
  it("raise a set-up ticket in the support mailbox when a client submits", async () => {
    const r = await submitRequest(session, draft(`${year}-12-23`, `${year + 1}-01-05`), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    [{ id: requestId }] = await sql()<{ id: string }[]>`select id from app.requests where campaign_id = ${campaignId} and client_id = ${CLIENT_B}`;
    const t = await tickets();
    expect(t).toHaveLength(1);
    expect(t[0].toEmail).toBe(SUPPORT);
    expect(t[0].params.ticketType).toBe("new");
    expect(t[0].subject).toMatch(/set up holiday phones/);
    expect(String(t[0].params.brief)).toMatch(/call handling/i);
    expect((t[0].params.schedule as string[]).length).toBe(2); // activate and restore to follow
  });

  it("raise the activate ticket in its window, exactly once", async () => {
    const [p] = await periods();
    expect(await raise(new Date(p.startsAt.getTime() - 25 * HOUR))).toBe(0);
    const inWindow = new Date(p.startsAt.getTime() - 23 * HOUR);
    expect(await raise(inWindow)).toBe(1);
    expect(await raise(inWindow)).toBe(0);
    const t = (await tickets()).filter((x) => x.params.ticketType === "activate");
    expect(t).toHaveLength(1);
    expect(t[0].subject).toMatch(/activate in Maxo by/);
    expect(t[0].params.notConfigured).toBe(true);
  });

  it("render and are never reported as sent without an email provider", async () => {
    await processOutbox(50);
    const t = await tickets();
    expect(t.every((x) => x.status === "not_configured")).toBe(true);
  });

  it("raise the restore ticket before phones return to normal", async () => {
    const [p] = await periods();
    expect(await raise(new Date(p.endsAt.getTime() - 6 * HOUR))).toBe(1);
    expect((await tickets()).some((x) => x.params.ticketType === "restore")).toBe(true);
  });

  it("a date change raises a CHANGED ticket and lets the new times be ticketed", async () => {
    const r = await submitRequest(session, draft(`${year}-12-22`, `${year + 1}-01-06`), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    const changed = (await tickets()).filter((x) => x.params.ticketType === "amended");
    expect(changed).toHaveLength(1);
    expect(changed[0].subject).toMatch(/CHANGED/);
    // The earlier activate ticket was never sent (no provider), so it isn't listed as one to close.
    expect(changed[0].params.obsolete).toEqual([]);
    const [p] = await periods();
    expect(await raise(new Date(p.startsAt.getTime() - 2 * HOUR))).toBe(1);
  });

  it("show on the request page as a timeline", async () => {
    const data = (await getRequest(admin, requestId))!;
    expect(data.ticketing.enabled).toBe(true);
    expect(data.ticketing.timeline.map((e) => e.type)).toEqual(["activate", "restore"]);
    expect(data.ticketing.timeline[0].ticket).not.toBeNull();
  });

  it("stop when turned off", async () => {
    await sql()`update app.settings set support_tickets_enabled = false where id = 1`;
    const [p] = await periods();
    expect(await raise(new Date(p.endsAt.getTime() - 1 * HOUR))).toBe("disabled");
  });
});

describe("waiting for the lead window", () => {
  it("raises no ticket when a client submits well ahead, and none when they change their dates", async () => {
    await sql()`update app.settings set support_tickets_enabled = true, ticket_on_submission = false, ticket_activation_lead_hours = 168 where id = 1`;
    await sql()`delete from app.email_outbox where request_id = ${requestId} and kind = 'support_ticket'`;
    const r = await submitRequest(session, draft(`${year}-12-21`, `${year + 1}-01-07`), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    expect(await tickets()).toHaveLength(0);
  });

  it("raises the activate ticket a week ahead, with the latest dates, and a CHANGED ticket for later edits", async () => {
    const [p] = await periods();
    expect(await raise(new Date(p.startsAt.getTime() - 8 * 24 * HOUR))).toBe(0);
    expect(await raise(new Date(p.startsAt.getTime() - 6 * 24 * HOUR))).toBe(1);
    const [t] = await tickets();
    expect(t.params.ticketType).toBe("activate");
    // The helpdesk has it (pretend the provider accepted it), so a later change must be flagged.
    await sql()`update app.email_outbox set status = 'sent' where id = ${t.id}`;
    const r = await submitRequest(session, draft(`${year}-12-21`, `${year + 1}-01-09`), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    expect((await tickets()).filter((x) => x.params.ticketType === "amended")).toHaveLength(1);
  });

  it("emails clients who haven't answered once the holidays are inside the notice window, exactly once", async () => {
    await sql()`update app.settings set client_notice_enabled = true, client_notice_lead_days = 42 where id = 1`;
    // Ridgeway has already submitted, so they are not nagged; Harbourside hasn't answered.
    await addParticipants(admin, campaignId, [CLIENT_A]);
    const inv = { id: (await invitationForClient(campaignId, CLIENT_A))! };
    await sql()`update app.invitations set status = 'sent', sent_at = now() - interval '10 days', last_reminder_at = null where id = ${inv.id}`;
    await sql()`update app.invitations set status = 'sent', sent_at = now() - interval '10 days', last_reminder_at = null where campaign_id = ${campaignId} and client_id = ${CLIENT_B}`;
    const tooEarly = new Date(`${year}-10-01T01:00:00Z`);
    expect(await queueHolidayNotices(tooEarly)).toBe(0);
    // 11 am in Brisbane on the first weekday of December.
    let when = new Date(`${year}-12-01T01:00:00Z`);
    while ([0, 6].includes(new Date(when.getTime() + 10 * HOUR).getUTCDay())) when = new Date(when.getTime() + 24 * HOUR);
    expect(await queueHolidayNotices(when)).toBe(1);
    expect(await queueHolidayNotices(when)).toBe(0);
    const n = await sql()<{ subject: string; params: Record<string, unknown> }[]>`select subject, params from app.email_outbox where invitation_id = ${inv.id} and kind = 'holiday_notice'`;
    expect(n).toHaveLength(1);
    expect(n[0].subject).toMatch(/coming up/);
    expect(n[0].params.daysAway).toBeGreaterThan(0);
  });
});
