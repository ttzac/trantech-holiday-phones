import { describe, expect, it } from "vitest";
import { PermissionError } from "@/lib/auth/staff";
import { sql, withStaffTx } from "@/lib/db";
import { resolveSession, submitRequest } from "@/lib/portal/service";
import { emptyDraft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, deleteCampaign, launchCampaign, revealInvitationLink, type CampaignInput } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, startSession, tech, tokenFromLink, viewer } from "../support/fixtures";

const { start, end, year } = futurePeriod();

async function newCampaign(name: string, clients: string[] = [CLIENT_A, CLIENT_B]) {
  const [holiday] = await sql()<{ id: string }[]>`select id from app.holidays order by holiday_date desc limit 1`;
  const input: CampaignInput = {
    name, kind: "shutdown", periodStart: start, periodEnd: end, responseDeadline: null, invitationExpiresOn: `${year + 1}-01-20`, sendAt: null,
    reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "", defaultTemplateId: null, holidayIds: [holiday.id],
  };
  const id = await createCampaign(admin, input);
  if (clients.length) await addParticipants(admin, id, clients);
  return id;
}

const counts = async (id: string) =>
  (await sql()<{ campaigns: number; participants: number; holidays: number; invitations: number; requests: number }[]>`
    select (select count(*)::int from app.campaigns where id = ${id}) as campaigns,
           (select count(*)::int from app.campaign_participants where campaign_id = ${id}) as participants,
           (select count(*)::int from app.campaign_holidays where campaign_id = ${id}) as holidays,
           (select count(*)::int from app.invitations where campaign_id = ${id}) as invitations,
           (select count(*)::int from app.requests where campaign_id = ${id}) as requests`)[0];

const auditFor = async (id: string) =>
  sql()<{ action: string; actorId: string; metadata: Record<string, unknown> }[]>`select action, actor_id, metadata from app.audit_events where entity_type = 'campaign' and entity_id = ${id} and action = 'campaign.deleted'`;

describe("deleting a campaign", () => {
  it("is refused for technicians and read-only staff, in the service and in the database", async () => {
    const id = await newCampaign(`Delete perms ${year}`);
    await expect(deleteCampaign(tech, id, `Delete perms ${year}`)).rejects.toBeInstanceOf(PermissionError);
    await expect(deleteCampaign(viewer, id, `Delete perms ${year}`)).rejects.toBeInstanceOf(PermissionError);
    // Straight to the database as each role: RLS hides the row, so nothing is deleted.
    expect((await withStaffTx(tech.claims, (tx) => tx`delete from app.campaigns where id = ${id} returning id`)).length).toBe(0);
    expect((await withStaffTx(viewer.claims, (tx) => tx`delete from app.campaigns where id = ${id} returning id`)).length).toBe(0);
    // Invitations can't be removed directly by anyone, admins included: only with their campaign.
    expect((await withStaffTx(admin.claims, (tx) => tx`delete from app.invitations where campaign_id = ${id} returning id`)).length).toBe(0);
    expect((await counts(id)).campaigns).toBe(1);
    expect(await auditFor(id)).toHaveLength(0);
  });

  it("needs the campaign name typed exactly", async () => {
    const id = await newCampaign(`Delete confirm ${year}`);
    await expect(deleteCampaign(admin, id, "something else")).rejects.toThrow(/Type the campaign name/);
    expect((await counts(id)).campaigns).toBe(1);
  });

  it("lets an admin delete a draft campaign with its participants and holidays, and records it in the audit log", async () => {
    const name = `Delete draft ${year}`;
    const id = await newCampaign(name);
    expect(await counts(id)).toMatchObject({ campaigns: 1, participants: 2, holidays: 1 });
    expect(await deleteCampaign(admin, id, ` ${name} `)).toBe(name);
    expect(await counts(id)).toEqual({ campaigns: 0, participants: 0, holidays: 0, invitations: 0, requests: 0 });
    const [entry] = await auditFor(id);
    expect(entry).toMatchObject({ action: "campaign.deleted", actorId: admin.id, metadata: { name, status: "draft", participants: 2, invitations: 0 } });
  });

  it("removes a launched campaign's invitations and cancels its queued emails, keeping email history", async () => {
    const name = `Delete launched ${year}`;
    const id = await newCampaign(name);
    await launchCampaign(admin, id);
    const invitationIds = (await sql()<{ id: string }[]>`select id from app.invitations where campaign_id = ${id}`).map((r) => r.id);
    expect(invitationIds).toHaveLength(2);
    const outbox = await sql()<{ id: string }[]>`select id from app.email_outbox where campaign_id = ${id}`;
    expect(outbox.length).toBeGreaterThan(0);

    await deleteCampaign(admin, id, name);

    expect(await counts(id)).toMatchObject({ campaigns: 0, participants: 0, invitations: 0 });
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from app.invitation_events where invitation_id in ${sql()(invitationIds)}`)[0].n).toBe(0);
    const after = await sql()<{ status: string; campaignId: string | null; invitationId: string | null }[]>`
      select status, campaign_id, invitation_id from app.email_outbox where id in ${sql()(outbox.map((o) => o.id))}`;
    expect(after).toHaveLength(outbox.length);
    for (const row of after) {
      expect(row).toMatchObject({ campaignId: null, invitationId: null });
      expect(row.status).not.toBe("queued");
    }
    expect((await auditFor(id))[0].metadata).toMatchObject({ invitations: 2, status: "active" });
  });

  it("is blocked once a client has a request, in the service and in the database", async () => {
    const name = `Delete blocked ${year}`;
    const id = await newCampaign(name, [CLIENT_A]);
    await launchCampaign(admin, id);
    const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(id, CLIENT_A))!));
    const s = await startSession(token, meta);
    expect(s.ok).toBe(true);
    const session = (await resolveSession(s.ok ? s.sessionToken : ""))!;
    const draft = {
      ...emptyDraft(),
      operation: "normal" as const,
      contactName: "Jordan",
      contactEmail: "jordan@harbourside.example",
    };
    expect((await submitRequest(session, draft, crypto.randomUUID(), meta)).ok).toBe(true);
    const before = await counts(id);
    expect(before.requests).toBe(1);

    await expect(deleteCampaign(admin, id, name)).rejects.toThrow(/archive it instead/i);
    await expect(withStaffTx(admin.claims, (tx) => tx`delete from app.campaigns where id = ${id}`)).rejects.toThrow(/client requests/);
    expect(await counts(id)).toEqual(before);
    expect(await resolveSession(s.ok ? s.sessionToken : "")).not.toBeNull();
    expect(await auditFor(id)).toHaveLength(0);
  });
});
