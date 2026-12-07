import { describe, expect, it } from "vitest";
import { PermissionError } from "@/lib/auth/staff";
import { sql, withStaffTx } from "@/lib/db";
import { addParticipants, createCampaign, type CampaignInput } from "@/lib/staff/campaigns";
import { ClientHasHistory, createClient, deleteClient, getClient, saveLocation, type ClientInput } from "@/lib/staff/clients";
import { admin, futurePeriod, tech, viewer } from "../support/fixtures";

const { start, end, year } = futurePeriod();

const input = (businessName: string): ClientInput => ({
  businessName, jurisdiction: "QLD", holidayRegion: null, timezone: "Australia/Brisbane", maxoReference: null, preferredTemplateId: null, internalNotes: "", groupIds: [],
});

async function newClient(name: string) {
  const id = await createClient(admin, input(name), [{ fullName: "Sam Owner", email: "sam@delete-test.example", phone: null, roleTitle: null, isPrimary: true, receivesInvitations: true }]);
  await saveLocation(admin, id, null, { name: "Second site", address: null, jurisdiction: "QLD", timezone: "Australia/Brisbane", holidayRegion: null });
  return id;
}

const counts = async (id: string) =>
  (await sql()<{ clients: number; contacts: number; locations: number; hours: number }[]>`
    select (select count(*)::int from app.clients where id = ${id}) as clients,
           (select count(*)::int from app.client_contacts where client_id = ${id}) as contacts,
           (select count(*)::int from app.client_locations where client_id = ${id}) as locations,
           (select count(*)::int from app.trading_hours where client_id = ${id}) as hours`)[0];

const auditFor = async (id: string) =>
  sql()<{ action: string; actorId: string; metadata: Record<string, unknown> }[]>`select action, actor_id, metadata from app.audit_events where entity_type = 'client' and entity_id = ${id} and action = 'client.deleted'`;

describe("deleting a client", () => {
  it("is refused for technicians and read-only staff, in the service and in the database", async () => {
    const name = `Delete perms client ${year}`;
    const id = await newClient(name);
    await expect(deleteClient(tech, id, name)).rejects.toBeInstanceOf(PermissionError);
    await expect(deleteClient(viewer, id, name)).rejects.toBeInstanceOf(PermissionError);
    expect((await withStaffTx(tech.claims, (tx) => tx`delete from app.clients where id = ${id} returning id`)).length).toBe(0);
    expect((await withStaffTx(viewer.claims, (tx) => tx`delete from app.clients where id = ${id} returning id`)).length).toBe(0);
    expect((await counts(id)).clients).toBe(1);
    expect(await auditFor(id)).toHaveLength(0);
  });

  it("needs the client name typed exactly", async () => {
    const id = await newClient(`Delete confirm client ${year}`);
    await expect(deleteClient(admin, id, "something else")).rejects.toThrow(/Type the client name/);
    expect((await counts(id)).clients).toBe(1);
  });

  it("lets an admin delete a client with no history along with its contacts, locations and hours, and audits it", async () => {
    const name = `Delete clean client ${year}`;
    const id = await newClient(name);
    expect(await counts(id)).toMatchObject({ clients: 1, contacts: 1, locations: 1, hours: 7 });
    expect(await deleteClient(admin, id, ` ${name} `)).toBe(name);
    expect(await counts(id)).toEqual({ clients: 0, contacts: 0, locations: 0, hours: 0 });
    const [entry] = await auditFor(id);
    expect(entry).toMatchObject({ action: "client.deleted", actorId: admin.id, metadata: { name, contacts: 1, locations: 1 } });
  });

  it("is blocked once the client is in a campaign, in the service and in the database", async () => {
    const name = `Delete blocked client ${year}`;
    const id = await newClient(name);
    expect((await getClient(admin, id))?.hasHistory).toBe(false);
    const [holiday] = await sql()<{ id: string }[]>`select id from app.holidays order by holiday_date desc limit 1`;
    const campaign: CampaignInput = {
      name: `Client delete campaign ${year}`, kind: "shutdown", periodStart: start, periodEnd: end, responseDeadline: null, invitationExpiresOn: `${year + 1}-01-20`, sendAt: null,
      reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "", defaultTemplateId: null, holidayIds: [holiday.id],
    };
    await addParticipants(admin, await createCampaign(admin, campaign), [id]);
    expect((await getClient(admin, id))?.hasHistory).toBe(true);
    const before = await counts(id);

    await expect(deleteClient(admin, id, name)).rejects.toBeInstanceOf(ClientHasHistory);
    await expect(withStaffTx(admin.claims, (tx) => tx`delete from app.clients where id = ${id}`)).rejects.toThrow(/campaign history/);
    expect(await counts(id)).toEqual(before);
    expect(await auditFor(id)).toHaveLength(0);
  });
});
