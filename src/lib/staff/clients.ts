import "server-only";
import { z } from "zod";
import { asStaff, audit, can, PermissionError, type Staff } from "../auth/staff";
import { JURISDICTION_TIMEZONE } from "../time";

export const JURISDICTION = z.enum(["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "NT", "WA"]);
const tz = z.string().regex(/^Australia\/[A-Za-z_]+$/, "Choose an Australian timezone");
const optText = (max: number) => z.string().trim().max(max).transform((v) => v || null);

export const clientSchema = z.object({
  businessName: z.string().trim().min(1, "Enter the business name").max(160),
  jurisdiction: JURISDICTION,
  holidayRegion: optText(80),
  timezone: tz,
  maxoReference: optText(120),
  preferredTemplateId: z.string().uuid().or(z.literal("")).transform((v) => v || null),
  internalNotes: z.string().max(5000).default(""),
  groupIds: z.array(z.string().uuid()).default([]),
});
export type ClientInput = z.infer<typeof clientSchema>;

export const contactSchema = z.object({
  fullName: z.string().trim().min(1, "Enter a name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email").or(z.literal("")).transform((v) => v || null),
  phone: optText(32),
  roleTitle: optText(80),
  isPrimary: z.boolean(),
  receivesInvitations: z.boolean(),
});

export async function listClients(staff: Staff, opts: { q?: string; groupId?: string; archived?: boolean; jurisdiction?: string }) {
  return asStaff(staff, (tx) => tx<{ id: string; businessName: string; jurisdiction: string; timezone: string; maxoReference: string | null; isArchived: boolean; primaryContact: string | null; primaryEmail: string | null; systems: number; lastRequest: string | null; groups: string[] }[]>`
    select cl.id, cl.business_name, cl.jurisdiction, cl.timezone, cl.maxo_reference, cl.is_archived,
           (select full_name from app.client_contacts c where c.client_id = cl.id order by is_primary desc, created_at limit 1) as primary_contact,
           (select email from app.client_contacts c where c.client_id = cl.id and email is not null order by is_primary desc, created_at limit 1) as primary_email,
           (select count(*)::int from app.phone_systems p where p.client_id = cl.id and not p.is_archived) as systems,
           (select c.name from app.requests r join app.campaigns c on c.id = r.campaign_id where r.client_id = cl.id and r.current_revision_id is not null order by r.last_submitted_at desc limit 1) as last_request,
           coalesce((select array_agg(g.name order by g.name) from app.client_group_members m join app.client_groups g on g.id = m.group_id where m.client_id = cl.id), '{}') as groups
      from app.clients cl
     where cl.is_archived = ${Boolean(opts.archived)}
       ${opts.q ? tx`and (cl.business_name ilike ${"%" + opts.q + "%"} or cl.maxo_reference ilike ${"%" + opts.q + "%"}
                       or exists (select 1 from app.client_contacts c where c.client_id = cl.id and (c.email ilike ${"%" + opts.q + "%"} or c.full_name ilike ${"%" + opts.q + "%"})))` : tx``}
       ${opts.groupId ? tx`and exists (select 1 from app.client_group_members m where m.client_id = cl.id and m.group_id = ${opts.groupId})` : tx``}
       ${opts.jurisdiction ? tx`and cl.jurisdiction = ${opts.jurisdiction}::app.jurisdiction` : tx``}
     order by cl.business_name
     limit 500`);
}

export async function getClient(staff: Staff, id: string) {
  return asStaff(staff, async (tx) => {
    const [client] = await tx<{ id: string; businessName: string; jurisdiction: string; holidayRegion: string | null; timezone: string; maxoReference: string | null; preferredTemplateId: string | null; internalNotes: string; isArchived: boolean; createdAt: Date }[]>`
      select id, business_name, jurisdiction, holiday_region, timezone, maxo_reference, preferred_template_id, internal_notes, is_archived, created_at from app.clients where id = ${id}`;
    if (!client) return null;
    const [contacts, locations, systems, hours, groups, memberOf, requests, templates, history] = await Promise.all([
      tx<{ id: string; fullName: string; email: string | null; phone: string | null; roleTitle: string | null; isPrimary: boolean; receivesInvitations: boolean }[]>`
        select id, full_name, email, phone, role_title, is_primary, receives_invitations from app.client_contacts where client_id = ${id} order by is_primary desc, full_name`,
      tx<{ id: string; name: string; address: string | null; jurisdiction: string; holidayRegion: string | null; timezone: string; isArchived: boolean }[]>`
        select id, name, address, jurisdiction, holiday_region, timezone, is_archived from app.client_locations where client_id = ${id} order by is_archived, name`,
      tx<{ id: string; name: string; locationId: string | null; maxoReference: string | null; phoneNumbers: string[]; currentArrangement: string; isArchived: boolean }[]>`
        select id, name, location_id, maxo_reference, phone_numbers, current_arrangement, is_archived from app.phone_systems where client_id = ${id} order by is_archived, name`,
      tx<{ weekday: number; isClosed: boolean; opens: string | null; closes: string | null }[]>`
        select weekday, is_closed, opens::text, closes::text from app.trading_hours where client_id = ${id} and location_id is null order by weekday`,
      tx<{ id: string; name: string }[]>`select id, name from app.client_groups order by name`,
      tx<{ groupId: string }[]>`select group_id from app.client_group_members where client_id = ${id}`,
      tx<{ id: string; reference: string; campaignName: string; responseStatus: string; implementationStatus: string; lastSubmittedAt: Date | null; periodStart: string }[]>`
        select r.id, r.reference, c.name as campaign_name, r.response_status, r.implementation_status, r.last_submitted_at, c.period_start
          from app.requests r join app.campaigns c on c.id = r.campaign_id where r.client_id = ${id} order by c.period_start desc`,
      tx<{ id: string; name: string }[]>`select id, name from app.greeting_templates where is_active order by sort_order`,
      tx<{ hasHistory: boolean }[]>`
        select (exists (select 1 from app.campaign_participants where client_id = ${id})
             or exists (select 1 from app.invitations where client_id = ${id})
             or exists (select 1 from app.requests where client_id = ${id})) as has_history`,
    ]);
    return { client, contacts, locations, systems, hours, groups, groupIds: memberOf.map((m) => m.groupId), requests, templates, hasHistory: history[0].hasHistory };
  });
}

async function setGroups(tx: Parameters<Parameters<typeof asStaff>[1]>[0], clientId: string, groupIds: string[]) {
  await tx`delete from app.client_group_members where client_id = ${clientId}`;
  for (const g of groupIds) await tx`insert into app.client_group_members (client_id, group_id) values (${clientId}, ${g}) on conflict do nothing`;
}

/**
 * Creates a client. `contacts` may include one primary. `directoryCompanyId` links the Autotask
 * directory entry it came from, so it shows as already added and can't be added twice.
 */
export async function createClient(staff: Staff, input: ClientInput, contacts: z.infer<typeof contactSchema>[] = [], directoryCompanyId?: string) {
  if (contacts.filter((c) => c.isPrimary).length > 1) throw new Error("Only one contact can be primary.");
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ id: string }[]>`
      insert into app.clients (business_name, jurisdiction, holiday_region, timezone, maxo_reference, preferred_template_id, internal_notes)
      values (${input.businessName}, ${input.jurisdiction}, ${input.holidayRegion}, ${input.timezone}, ${input.maxoReference}, ${input.preferredTemplateId}, ${input.internalNotes})
      returning id`;
    await setGroups(tx, c.id, input.groupIds);
    for (const contact of contacts) {
      await tx`insert into app.client_contacts (client_id, full_name, email, phone, role_title, is_primary, receives_invitations)
               values (${c.id}, ${contact.fullName}, ${contact.email}, ${contact.phone}, ${contact.roleTitle}, ${contact.isPrimary}, ${contact.receivesInvitations})`;
    }
    if (directoryCompanyId) {
      const linked = await tx`update app.directory_companies set linked_client_id = ${c.id} where id = ${directoryCompanyId} and linked_client_id is null`;
      if (linked.count !== 1) throw new DirectoryAlreadyAdded();
    }
    // Default weekday hours, editable on the client record.
    await tx`insert into app.trading_hours (client_id, weekday, is_closed, opens, closes)
             select ${c.id}, d, d >= 5, case when d < 5 then time '08:30' end, case when d < 5 then time '17:00' end from generate_series(0, 6) d`;
    await audit(tx, "client.created", { type: "client", id: c.id, clientId: c.id }, `Created client ${input.businessName}${directoryCompanyId ? " from the Autotask directory" : ""}`, {
      contacts: contacts.length,
      fromDirectory: Boolean(directoryCompanyId),
    });
    return c.id;
  });
}

export class DirectoryAlreadyAdded extends Error {
  constructor() {
    super("That Autotask company has already been added as a client.");
  }
}

export async function updateClient(staff: Staff, id: string, input: ClientInput) {
  return asStaff(staff, async (tx) => {
    await tx`update app.clients set business_name = ${input.businessName}, jurisdiction = ${input.jurisdiction}, holiday_region = ${input.holidayRegion},
               timezone = ${input.timezone}, maxo_reference = ${input.maxoReference}, preferred_template_id = ${input.preferredTemplateId}, internal_notes = ${input.internalNotes}
             where id = ${id}`;
    await setGroups(tx, id, input.groupIds);
    await audit(tx, "client.updated", { type: "client", id, clientId: id }, `Updated ${input.businessName}`);
  });
}

export async function setArchived(staff: Staff, id: string, archived: boolean) {
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ businessName: string }[]>`
      update app.clients set is_archived = ${archived}, archived_at = ${archived ? new Date() : null} where id = ${id} returning business_name`;
    if (archived) {
      // Live links for an archived client stop working; history stays intact.
      await tx`update app.invitations set status = 'revoked', revoked_at = now(), revoked_reason = 'Client archived' where client_id = ${id} and status <> 'revoked'`;
    }
    await audit(tx, archived ? "client.archived" : "client.restored", { type: "client", id, clientId: id }, `${archived ? "Archived" : "Restored"} ${c?.businessName}`);
  });
}

/**
 * Permanently deletes a client with no history. Admin only, enforced by RLS and the
 * `clients_before_delete` trigger. A client that has campaign participation, invitations or requests
 * must be archived instead. Contacts, locations, phone systems, hours and group memberships go with it.
 */
export async function deleteClient(staff: Staff, clientId: string, confirmName: string) {
  if (!can(staff, "admin")) throw new PermissionError("Only administrators can delete clients.");
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ businessName: string; contacts: number; locations: number; systems: number; groups: number; participants: number; invitations: number; requests: number; directoryLinks: number }[]>`
      select c.business_name,
             (select count(*)::int from app.client_contacts x where x.client_id = c.id) as contacts,
             (select count(*)::int from app.client_locations x where x.client_id = c.id) as locations,
             (select count(*)::int from app.phone_systems x where x.client_id = c.id) as systems,
             (select count(*)::int from app.client_group_members x where x.client_id = c.id) as groups,
             (select count(*)::int from app.campaign_participants x where x.client_id = c.id) as participants,
             (select count(*)::int from app.invitations x where x.client_id = c.id) as invitations,
             (select count(*)::int from app.requests x where x.client_id = c.id) as requests,
             (select count(*)::int from app.directory_companies x where x.linked_client_id = c.id) as directory_links
        from app.clients c where c.id = ${clientId} for update`;
    if (!c) throw new Error("Client not found");
    if (c.participants > 0 || c.invitations > 0 || c.requests > 0) throw new ClientHasHistory();
    if (confirmName.trim() !== c.businessName.trim()) throw new Error("Type the client name exactly to confirm.");
    await audit(tx, "client.deleted", { type: "client", id: clientId, clientId }, `Deleted client ${c.businessName}`, {
      name: c.businessName,
      contacts: c.contacts,
      locations: c.locations,
      systems: c.systems,
      groups: c.groups,
      directoryLinks: c.directoryLinks,
    });
    const deleted = await tx`delete from app.clients where id = ${clientId} returning id`;
    // RLS hides the row from anyone who isn't an administrator, so nothing is deleted for them.
    if (deleted.length === 0) throw new PermissionError("Only administrators can delete clients.");
    return c.businessName;
  });
}

export class ClientHasHistory extends Error {
  constructor() {
    super("This client has been in a campaign, so it can't be deleted. Archive it instead.");
  }
}

export async function saveContact(staff: Staff, clientId: string, contactId: string | null, input: z.infer<typeof contactSchema>) {
  return asStaff(staff, async (tx) => {
    if (input.isPrimary) await tx`update app.client_contacts set is_primary = false where client_id = ${clientId} and is_primary and id is distinct from ${contactId}`;
    if (contactId) {
      await tx`update app.client_contacts set full_name = ${input.fullName}, email = ${input.email}, phone = ${input.phone}, role_title = ${input.roleTitle},
                 is_primary = ${input.isPrimary}, receives_invitations = ${input.receivesInvitations} where id = ${contactId} and client_id = ${clientId}`;
    } else {
      await tx`insert into app.client_contacts (client_id, full_name, email, phone, role_title, is_primary, receives_invitations)
               values (${clientId}, ${input.fullName}, ${input.email}, ${input.phone}, ${input.roleTitle}, ${input.isPrimary}, ${input.receivesInvitations})`;
    }
    await audit(tx, "client.contact_saved", { type: "client", id: clientId, clientId }, `${contactId ? "Updated" : "Added"} contact ${input.fullName}`);
  });
}

export async function deleteContact(staff: Staff, clientId: string, contactId: string) {
  return asStaff(staff, async (tx) => {
    await tx`delete from app.client_contacts where id = ${contactId} and client_id = ${clientId}`;
    await audit(tx, "client.contact_removed", { type: "client", id: clientId, clientId }, "Removed a contact");
  });
}

export const locationSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  address: optText(300),
  jurisdiction: JURISDICTION,
  holidayRegion: optText(80),
  timezone: tz,
});
export async function saveLocation(staff: Staff, clientId: string, id: string | null, input: z.infer<typeof locationSchema>) {
  return asStaff(staff, async (tx) => {
    if (id) await tx`update app.client_locations set name = ${input.name}, address = ${input.address}, jurisdiction = ${input.jurisdiction}, holiday_region = ${input.holidayRegion}, timezone = ${input.timezone} where id = ${id} and client_id = ${clientId}`;
    else await tx`insert into app.client_locations (client_id, name, address, jurisdiction, holiday_region, timezone) values (${clientId}, ${input.name}, ${input.address}, ${input.jurisdiction}, ${input.holidayRegion}, ${input.timezone})`;
    await audit(tx, "client.location_saved", { type: "client", id: clientId, clientId }, `${id ? "Updated" : "Added"} location ${input.name}`);
  });
}

export const systemSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  locationId: z.string().uuid().or(z.literal("")).transform((v) => v || null),
  maxoReference: optText(120),
  phoneNumbers: z.string().max(1000).transform((v) => v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 50)),
  currentArrangement: z.string().max(2000).default(""),
});
export async function saveSystem(staff: Staff, clientId: string, id: string | null, input: z.infer<typeof systemSchema>) {
  return asStaff(staff, async (tx) => {
    if (id) await tx`update app.phone_systems set name = ${input.name}, location_id = ${input.locationId}, maxo_reference = ${input.maxoReference}, phone_numbers = ${input.phoneNumbers}, current_arrangement = ${input.currentArrangement} where id = ${id} and client_id = ${clientId}`;
    else await tx`insert into app.phone_systems (client_id, location_id, name, maxo_reference, phone_numbers, current_arrangement) values (${clientId}, ${input.locationId}, ${input.name}, ${input.maxoReference}, ${input.phoneNumbers}, ${input.currentArrangement})`;
    await audit(tx, "client.phone_system_saved", { type: "client", id: clientId, clientId }, `${id ? "Updated" : "Added"} phone system ${input.name}`);
  });
}

export async function archiveChild(staff: Staff, clientId: string, kind: "location" | "system", id: string, archived: boolean) {
  return asStaff(staff, async (tx) => {
    if (kind === "location") await tx`update app.client_locations set is_archived = ${archived} where id = ${id} and client_id = ${clientId}`;
    else await tx`update app.phone_systems set is_archived = ${archived} where id = ${id} and client_id = ${clientId}`;
    await audit(tx, `client.${kind === "location" ? "location" : "phone_system"}_${archived ? "archived" : "restored"}`, { type: "client", id: clientId, clientId }, `${archived ? "Archived" : "Restored"} a ${kind === "location" ? "location" : "phone system"}`);
  });
}

export async function saveTradingHours(staff: Staff, clientId: string, days: { weekday: number; isClosed: boolean; opens: string | null; closes: string | null }[]) {
  for (const d of days) if (!d.isClosed && (!d.opens || !d.closes || d.opens >= d.closes)) throw new Error("Each open day needs an opening time before its closing time.");
  return asStaff(staff, async (tx) => {
    await tx`delete from app.trading_hours where client_id = ${clientId} and location_id is null`;
    for (const d of days) {
      await tx`insert into app.trading_hours (client_id, weekday, is_closed, opens, closes) values (${clientId}, ${d.weekday}, ${d.isClosed}, ${d.isClosed ? null : d.opens}, ${d.isClosed ? null : d.closes})`;
    }
    await audit(tx, "client.hours_updated", { type: "client", id: clientId, clientId }, "Updated normal trading hours");
  });
}

export async function createGroup(staff: Staff, name: string) {
  return asStaff(staff, async (tx) => {
    await tx`insert into app.client_groups (name) values (${name.trim()}) on conflict (name) do nothing`;
    await audit(tx, "client.group_created", { type: "client_group" }, `Created group ${name.trim()}`);
  });
}

// ─── CSV import ───────────────────────────────────────────────────────────────

/** RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export const IMPORT_COLUMNS = ["business_name", "state", "timezone", "maxo_reference", "contact_name", "contact_email", "contact_phone", "region", "group"] as const;

export type ImportRow = {
  line: number;
  businessName: string;
  jurisdiction: string;
  timezone: string;
  maxoReference: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  region: string | null;
  group: string | null;
  errors: string[];
  duplicateOf: string | null;
};

export async function previewImport(staff: Staff, csv: string): Promise<{ rows: ImportRow[]; headerError: string | null }> {
  const table = parseCsv(csv);
  if (table.length < 2) return { rows: [], headerError: "The file needs a header row and at least one client." };
  if (table.length > 1001) return { rows: [], headerError: "Import up to 1,000 clients at a time." };
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  if (!header.includes("business_name")) return { rows: [], headerError: `Missing a business_name column. Expected columns: ${IMPORT_COLUMNS.join(", ")}.` };
  const col = (r: string[], name: string) => {
    const i = header.indexOf(name);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };
  const existing = await asStaff(staff, (tx) => tx<{ id: string; businessName: string; normalizedName: string }[]>`select id, business_name, normalized_name from app.clients`);
  const existingEmails = await asStaff(staff, (tx) => tx<{ email: string; businessName: string }[]>`
    select c.email, cl.business_name from app.client_contacts c join app.clients cl on cl.id = c.client_id where c.email is not null`);
  const seen = new Map<string, number>();
  const rows = table.slice(1).map((r, i): ImportRow => {
    const errors: string[] = [];
    const businessName = col(r, "business_name");
    const state = col(r, "state").toUpperCase() || "QLD";
    const timezone = col(r, "timezone") || JURISDICTION_TIMEZONE[state] || "";
    const email = col(r, "contact_email").toLowerCase() || null;
    if (!businessName) errors.push("Business name is empty");
    if (businessName.length > 160) errors.push("Business name is too long");
    if (!JURISDICTION.safeParse(state).success) errors.push(`Unknown state “${state}”`);
    if (!/^Australia\/[A-Za-z_]+$/.test(timezone)) errors.push(`Unknown timezone “${timezone}”`);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push("Contact email isn't valid");
    const norm = businessName.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const dupe = existing.find((e) => e.normalizedName === norm) ?? null;
    const emailDupe = email ? existingEmails.find((e) => e.email === email) : null;
    if (seen.has(norm)) errors.push(`Same business as line ${seen.get(norm)}`);
    seen.set(norm, i + 2);
    return {
      line: i + 2,
      businessName,
      jurisdiction: state,
      timezone,
      maxoReference: col(r, "maxo_reference") || null,
      contactName: col(r, "contact_name") || null,
      contactEmail: email,
      contactPhone: col(r, "contact_phone") || null,
      region: col(r, "region") || null,
      group: col(r, "group") || null,
      errors,
      duplicateOf: dupe ? dupe.businessName : emailDupe ? `${emailDupe.businessName} (same email)` : null,
    };
  });
  return { rows, headerError: null };
}

export async function commitImport(staff: Staff, csv: string, skipDuplicates: boolean) {
  const { rows, headerError } = await previewImport(staff, csv);
  if (headerError) throw new Error(headerError);
  const valid = rows.filter((r) => r.errors.length === 0 && (!skipDuplicates || !r.duplicateOf));
  return asStaff(staff, async (tx) => {
    const groupIds = new Map<string, string>();
    for (const r of valid) {
      const [c] = await tx<{ id: string }[]>`
        insert into app.clients (business_name, jurisdiction, holiday_region, timezone, maxo_reference)
        values (${r.businessName}, ${r.jurisdiction}, ${r.region}, ${r.timezone}, ${r.maxoReference}) returning id`;
      if (r.contactName || r.contactEmail) {
        await tx`insert into app.client_contacts (client_id, full_name, email, phone, is_primary) values (${c.id}, ${r.contactName ?? r.contactEmail ?? "Contact"}, ${r.contactEmail}, ${r.contactPhone}, true)`;
      }
      await tx`insert into app.trading_hours (client_id, weekday, is_closed, opens, closes)
               select ${c.id}, d, d >= 5, case when d < 5 then time '08:30' end, case when d < 5 then time '17:00' end from generate_series(0, 6) d`;
      if (r.group) {
        if (!groupIds.has(r.group)) {
          const [g] = await tx<{ id: string }[]>`insert into app.client_groups (name) values (${r.group}) on conflict (name) do update set name = excluded.name returning id`;
          groupIds.set(r.group, g.id);
        }
        await tx`insert into app.client_group_members (client_id, group_id) values (${c.id}, ${groupIds.get(r.group)!}) on conflict do nothing`;
      }
    }
    await audit(tx, "client.imported", { type: "client" }, `Imported ${valid.length} client(s) from CSV`, { imported: valid.length, skipped: rows.length - valid.length });
    return { imported: valid.length, skipped: rows.length - valid.length };
  });
}
