import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { loadOnboarding, resolveSession, saveOnboarding } from "@/lib/portal/service";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, startSession, tokenFromLink } from "../support/fixtures";

const { start, end, year } = futurePeriod();
type Session = NonNullable<Awaited<ReturnType<typeof resolveSession>>>;
let a: Session;
let b: Session;
let campaignId: string;

async function open(clientId: string): Promise<Session> {
  const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, clientId))!));
  const s = await startSession(token, meta);
  return (await resolveSession(s.ok ? s.sessionToken : ""))!;
}

beforeAll(async () => {
  campaignId = await createCampaign(admin, {
    name: `Onboarding ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A, CLIENT_B]);
  await launchCampaign(admin, campaignId);
  a = await open(CLIENT_A);
  b = await open(CLIENT_B);
});

describe("portal tour state", () => {
  it("starts empty, so a new customer is offered the tour", async () => {
    expect(await loadOnboarding(a)).toBeNull();
  });

  it("remembers progress, completion and dismissal for that client only", async () => {
    await saveOnboarding(a, { version: 1, status: "in_progress", step: 2, lastCompletedStep: 1 });
    expect(await loadOnboarding(a)).toEqual({ version: 1, status: "in_progress", step: 2, lastCompletedStep: 1 });
    await saveOnboarding(a, { version: 1, status: "completed", step: 3, lastCompletedStep: 3 });
    expect((await loadOnboarding(a))?.status).toBe("completed");
    // Another business's tour is untouched.
    expect(await loadOnboarding(b)).toBeNull();
    await saveOnboarding(b, { version: 1, status: "dismissed", step: 0, lastCompletedStep: -1 });
    expect((await loadOnboarding(a))?.status).toBe("completed");
    expect((await loadOnboarding(b))?.status).toBe("dismissed");
  });

  it("never touches the request or its draft", async () => {
    const before = await sql()`select response_status, implementation_status, draft_version from app.requests where client_id = ${CLIENT_A} and campaign_id = ${campaignId}`;
    await saveOnboarding(a, { version: 1, status: "in_progress", step: 0, lastCompletedStep: -1 });
    const after = await sql()`select response_status, implementation_status, draft_version from app.requests where client_id = ${CLIENT_A} and campaign_id = ${campaignId}`;
    expect(after).toEqual(before);
  });

  it("is unreachable to the API roles", async () => {
    const rows = await sql()<{ n: number }[]>`
      select count(*)::int as n from information_schema.role_table_grants
       where table_schema = 'app' and table_name = 'portal_onboarding' and grantee in ('authenticated', 'anon')`;
    expect(rows[0].n).toBe(0);
  });

  it("refuses values outside the allowed range", async () => {
    await expect(saveOnboarding(a, { version: 1, status: "in_progress", step: 99, lastCompletedStep: 0 })).rejects.toThrow();
  });
});
