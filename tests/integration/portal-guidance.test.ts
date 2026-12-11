import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { loadGuidancePreference, resolveSession, saveGuidancePreference } from "@/lib/portal/service";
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
    name: `Guidance ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A, CLIENT_B]);
  await launchCampaign(admin, campaignId);
  a = await open(CLIENT_A);
  b = await open(CLIENT_B);
});

describe("portal hint preference", () => {
  it("is on by default, so new customers see hints", async () => {
    expect(await loadGuidancePreference(a)).toEqual({ hintsEnabled: true });
  });

  it("persists a choice and can be switched back on", async () => {
    expect(await saveGuidancePreference(a, false)).toEqual({ ok: true });
    expect(await loadGuidancePreference(a)).toEqual({ hintsEnabled: false });
    await saveGuidancePreference(a, true);
    expect(await loadGuidancePreference(a)).toEqual({ hintsEnabled: true });
  });

  it("is scoped to the person and business, never shared", async () => {
    await saveGuidancePreference(a, false);
    expect(await loadGuidancePreference(b)).toEqual({ hintsEnabled: true });
    await saveGuidancePreference(b, false);
    await saveGuidancePreference(a, true);
    expect(await loadGuidancePreference(b)).toEqual({ hintsEnabled: false });
  });

  it("never touches the request, its draft or the tour state", async () => {
    const q = () => sql()`select response_status, implementation_status, draft_version, draft from app.requests where client_id = ${CLIENT_A} and campaign_id = ${campaignId}`;
    const before = await q();
    await saveGuidancePreference(a, false);
    expect(await q()).toEqual(before);
  });

  it("is unreachable to the API roles", async () => {
    const rows = await sql()<{ n: number }[]>`
      select count(*)::int as n from information_schema.role_table_grants
       where table_schema = 'app' and table_name = 'portal_guidance_preferences' and grantee in ('authenticated', 'anon')`;
    expect(rows[0].n).toBe(0);
  });
});
