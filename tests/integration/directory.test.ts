import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "@/lib/db";
import { directoryPublicKey, DirectoryFileError } from "@/lib/directory/crypto";
import { directoryFileSchema, guessJurisdiction } from "@/lib/directory/schema";
import { createClient, DirectoryAlreadyAdded } from "@/lib/staff/clients";
import { applyDirectoryEmails, directoryContactsForClient, getDirectoryCompany, importDirectory, proposeMissingEmails, searchDirectory } from "@/lib/staff/directory";
import { autotaskClient, exportDirectory, sealDirectory } from "../../tools/autotask-export/export.mjs";
import { admin, tech, viewer } from "../support/fixtures";

// Fictional Autotask data. Two pages of companies to exercise nextPageUrl paging.
const companiesPage1 = [
  // Company 0 is the Autotask account's own company; the tool must never export it.
  { id: 0, companyName: "Our Own MSP", companyType: 1, isActive: true, city: "Brisbane", state: "QLD", postalCode: "4000" },
  { id: 101, companyName: "Kestrel Plumbing Services", companyNumber: "KP-01", companyType: 1, isActive: true, phone: "07 5555 0101", address1: "1 Test St", city: "Toowoomba", state: "Queensland", postalCode: "4350", webAddress: null },
  { id: 102, companyName: "Wattle Grove Physio", companyNumber: null, companyType: 3, isActive: true, phone: null, city: "Fremantle", state: "", postalCode: "6160" },
];
const companiesPage2 = [{ id: 103, companyName: "Brightwater Legal", companyType: 1, isActive: true, city: "Hobart", state: "TAS", postalCode: "7000" }];
const contacts = [
  { id: 9000, companyID: 0, firstName: "Staff", lastName: "Member", emailAddress: "staff@msp.example", isActive: 1, primaryContact: true },
  { id: 9001, companyID: 101, firstName: "Ava", lastName: "Nguyen", emailAddress: "Ava@Kestrel.example", phone: "0400 000 001", title: "Office manager", isActive: 1, primaryContact: true },
  { id: 9002, companyID: 101, firstName: "Liam", lastName: "Brooks", emailAddress: "liam@kestrel.example", mobilePhone: "0400 000 002", isActive: 1, primaryContact: false },
  { id: 9003, companyID: 101, firstName: "Old", lastName: "Contact", emailAddress: "not-an-email", isActive: 1, primaryContact: false },
  { id: 9004, companyID: 102, firstName: "Mia", lastName: "Chen", emailAddress: "mia@wattle.example", isActive: 1, primaryContact: true },
];

function stubFetch() {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
  const impl = async (url: string, init: RequestInit) => {
    calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
    expect((init.headers as Record<string, string>).Secret).toBe("s3cret");
    if (url.endsWith("/Companies/entityInformation/fields")) return json({ fields: [{ name: "companyType", picklistValues: [{ value: "1", label: "Customer" }, { value: "3", label: "Prospect" }] }] });
    if (url.endsWith("/Companies/query")) return json({ items: companiesPage1, pageDetails: { nextPageUrl: "https://ws.example.test/ATServicesRest/V1.0/Companies/query/next?paging=page2" } });
    // Like Autotask: the next-page URL of a POST query rejects GET and needs the original body.
    if (url.includes("/query/next")) {
      if (init.method !== "POST") return new Response('{"Message":"The requested resource does not support http method \'GET\'."}', { status: 405 });
      expect(JSON.parse(String(init.body))).toEqual(calls.find((c) => c.url.endsWith("/Companies/query"))?.body);
      return json({ items: companiesPage2, pageDetails: { nextPageUrl: null } });
    }
    if (url.endsWith("/Contacts/query")) return json({ items: contacts, pageDetails: { nextPageUrl: null } });
    return new Response("not found", { status: 404 });
  };
  return { impl: impl as unknown as typeof fetch, calls };
}

async function exportFile(companyFilter?: (id: number) => boolean) {
  const { impl, calls } = stubFetch();
  const client = autotaskClient({ baseUrl: "https://ws.example.test/ATServicesRest/", username: "api@example.test", secret: "s3cret", integrationCode: "CODE", fetchImpl: impl });
  const payload = await exportDirectory(client);
  if (companyFilter) payload.companies = payload.companies.filter((c: { id: number }) => companyFilter(c.id));
  return { payload, calls, file: sealDirectory(payload, directoryPublicKey()) };
}

describe("Autotask export tool", () => {
  it("pages through companies, nests contacts and labels company types", async () => {
    const { payload, calls } = await exportFile();
    expect(payload.companies.map((c: { name: string }) => c.name)).toEqual(["Kestrel Plumbing Services", "Wattle Grove Physio", "Brightwater Legal"]);
    const kestrel = payload.companies[0];
    expect(kestrel.type).toBe("Customer");
    expect(kestrel.contacts).toHaveLength(3);
    expect(payload.companies[2].contacts).toEqual([]);
    expect(calls.find((c) => c.url.endsWith("/Companies/query"))?.body).toMatchObject({ MaxRecords: 500, Filter: [{ op: "gt", field: "id", value: 0 }, { op: "eq", field: "isActive", value: true }] });
    expect(calls.find((c) => c.url.endsWith("/Contacts/query"))?.body).toMatchObject({ MaxRecords: 500, Filter: [{ op: "gt", field: "companyID", value: 0 }, { op: "eq", field: "isActive", value: 1 }] });
  });

  it("never exports the Autotask account's own company (id 0), even if Autotask returns it", async () => {
    const { payload } = await exportFile();
    expect(payload.companies.some((c: { id: number }) => c.id === 0)).toBe(false);
    expect(JSON.stringify(payload)).not.toContain("staff@msp.example");
    expect(() => directoryFileSchema.parse(payload)).not.toThrow();
  });

  it("writes a file with no readable client details", async () => {
    const { file } = await exportFile();
    const text = file.toString("latin1");
    for (const s of ["Kestrel", "kestrel.example", "Nguyen", "0400", "Toowoomba"]) expect(text).not.toContain(s);
  });
});

describe("Autotask directory", () => {
  it("imports an export without creating clients, and stores only ciphertext", async () => {
    const before = (await sql()<{ n: number }[]>`select count(*)::int as n from app.clients`)[0].n;
    const { file } = await exportFile();
    const result = await importDirectory(admin, file);
    expect(result).toMatchObject({ companies: 3, contacts: 4, added: 3, updated: 0, removed: 0 });
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from app.clients`)[0].n).toBe(before);

    const raw = JSON.stringify(await sql()`select * from app.directory_companies`);
    for (const s of ["Kestrel", "kestrel.example", "Ava", "Toowoomba", "KP-01", "\"101\""]) expect(raw).not.toContain(s);
  });

  it("rejects files for another key, altered files and other uploads", async () => {
    const other = "ttdk1_" + Buffer.from(generateKeyPairSync("x25519").publicKey.export({ format: "jwk" }).x as string, "base64url").toString("base64url");
    const { payload, file } = await exportFile();
    await expect(importDirectory(admin, sealDirectory(payload, other))).rejects.toThrow(/different key/);
    const tampered = Buffer.from(file);
    tampered[tampered.length - 5] ^= 0xff;
    await expect(importDirectory(admin, tampered)).rejects.toThrow(/damaged or altered/);
    await expect(importDirectory(admin, Buffer.from("business_name\nAcme\n"))).rejects.toBeInstanceOf(DirectoryFileError);
  });

  it("is searchable by administrators only", async () => {
    expect((await searchDirectory(admin, "kestrel"))[0]?.name).toBe("Kestrel Plumbing Services");
    expect((await searchDirectory(admin, "grove physio")).map((r) => r.name)).toEqual(["Wattle Grove Physio"]);
    expect(await searchDirectory(admin, "zzz-nothing")).toEqual([]);
    expect(await searchDirectory(tech, "kestrel")).toEqual([]);
    expect(await searchDirectory(viewer, "kestrel")).toEqual([]);
  });

  it("suggests state and timezone and lists contacts, primary first", async () => {
    const [match] = await searchDirectory(admin, "kestrel");
    const pick = (await getDirectoryCompany(admin, match.id))!;
    expect(pick).toMatchObject({ name: "Kestrel Plumbing Services", jurisdiction: "QLD", timezone: "Australia/Brisbane", linkedClientId: null });
    expect(pick.contacts.map((c) => [c.name, c.email, c.emailValid])).toEqual([
      ["Ava Nguyen", "ava@kestrel.example", true],
      ["Liam Brooks", "liam@kestrel.example", true],
      ["Old Contact", "not-an-email", false],
    ]);
    expect(guessJurisdiction("", "6160")).toBe("WA");
    expect(guessJurisdiction("Australian Capital Territory", null)).toBe("ACT");
    expect(guessJurisdiction(null, "2600")).toBe("ACT");
  });

  it("adds a client with the confirmed email, links it, and won't add it twice", async () => {
    const [match] = await searchDirectory(admin, "kestrel");
    const built = await directoryContactsForClient(admin, match.id, { contactIds: [9002, 9003], primaryContactId: 9001, primaryEmail: "accounts@kestrel.example" });
    if ("error" in built) throw new Error(built.error);
    expect(built.map((c) => [c.fullName, c.email, c.isPrimary, c.receivesInvitations])).toEqual([
      ["Ava Nguyen", "accounts@kestrel.example", true, true],
      ["Liam Brooks", "liam@kestrel.example", false, false],
      ["Old Contact", null, false, false],
    ]);
    const input = { businessName: "Kestrel Plumbing Services", jurisdiction: "QLD" as const, holidayRegion: null, timezone: "Australia/Brisbane", maxoReference: null, preferredTemplateId: null, internalNotes: "", groupIds: [] };
    const clientId = await createClient(admin, input, built, match.id);
    const saved = await sql()<{ fullName: string; email: string | null; isPrimary: boolean }[]>`select full_name, email, is_primary from app.client_contacts where client_id = ${clientId} order by is_primary desc, full_name`;
    expect(saved[0]).toMatchObject({ fullName: "Ava Nguyen", email: "accounts@kestrel.example", isPrimary: true });
    expect(saved).toHaveLength(3);

    const [again] = await searchDirectory(admin, "kestrel");
    expect(again.linkedClientId).toBe(clientId);
    await expect(createClient(admin, input, [], match.id)).rejects.toBeInstanceOf(DirectoryAlreadyAdded);
    expect(await directoryContactsForClient(admin, match.id, { contactIds: [], primaryContactId: null, primaryEmail: null })).toEqual({ error: expect.stringMatching(/already been added/) });
  });

  it("rejects an invalid invitation email", async () => {
    const [match] = await searchDirectory(admin, "wattle");
    expect(await directoryContactsForClient(admin, match.id, { contactIds: [], primaryContactId: 9004, primaryEmail: "nope" })).toEqual({ error: expect.stringMatching(/valid invitation email/) });
  });

  it("lists every Autotask contact for matching companies and fills the one staff choose", async () => {
    const base = { jurisdiction: "QLD" as const, holidayRegion: null, timezone: "Australia/Brisbane", maxoReference: null, preferredTemplateId: null, internalNotes: "", groupIds: [] };
    const noEmail = (fullName: string) => [{ fullName, email: null, phone: null, roleTitle: null, isPrimary: true, receivesInvitations: true }];
    const wattle = await createClient(admin, { ...base, businessName: "Wattle  Grove Physio" }, noEmail("Mia C"));
    const bright = await createClient(admin, { ...base, businessName: "Brightwater Legal Pty Ltd" }, noEmail("B Owner"));
    const kestrel = await createClient(admin, { ...base, businessName: "Kestrel Plumbing Services Pty" }, noEmail("Liam Brooks"));
    const none = await createClient(admin, { ...base, businessName: "Zephyr Unmatched Traders" }, noEmail("Z Person"));

    const { proposals, unmatched } = await proposeMissingEmails(admin);
    const wattleProposal = proposals.find((p) => p.clientId === wattle)!;
    expect(wattleProposal.candidates).toMatchObject([{ companyName: "Wattle Grove Physio", match: "exact", active: true, contacts: [{ name: "Mia Chen", email: "mia@wattle.example", primary: true }] }]);
    expect(wattleProposal.suggested).toEqual({ directoryId: wattleProposal.candidates[0].directoryId, contactId: 9004 }); // primary, since no one shares our contact's name

    // Not just the primary: every contact is listed, and the same person as ours is pre-selected.
    const kestrelProposal = proposals.find((p) => p.clientId === kestrel)!;
    expect(kestrelProposal.candidates[0]).toMatchObject({ companyName: "Kestrel Plumbing Services", match: "similar" });
    expect(kestrelProposal.candidates[0].contacts.map((c) => [c.name, c.email, c.primary])).toEqual([
      ["Ava Nguyen", "ava@kestrel.example", true],
      ["Liam Brooks", "liam@kestrel.example", false],
      ["Old Contact", null, false],
    ]);
    expect(kestrelProposal.suggested?.contactId).toBe(9002);

    const brightProposal = proposals.find((p) => p.clientId === bright)!;
    expect(brightProposal.candidates[0]).toMatchObject({ companyName: "Brightwater Legal", match: "similar", contacts: [] });
    expect(brightProposal.suggested).toBeNull(); // nobody to suggest
    expect(unmatched.map((u) => u.clientId)).toContain(none);
    expect((await proposeMissingEmails(tech)).proposals).toEqual([]); // the directory is admin-only

    // The email comes from the stored record; the browser only names the company and contact.
    const w = { clientId: wattle, directoryId: wattleProposal.candidates[0].directoryId, contactId: 9004 };
    const k = { clientId: kestrel, directoryId: kestrelProposal.candidates[0].directoryId, contactId: 9002 };
    expect(await applyDirectoryEmails(tech, [w])).toEqual({ updated: 0, skipped: 1 });
    expect(await applyDirectoryEmails(admin, [w, k, { ...k, clientId: bright, contactId: 9003 }])).toEqual({ updated: 2, skipped: 1 }); // 9003 has no valid email
    const emails = await sql()<{ clientId: string; email: string | null }[]>`select client_id, email from app.client_contacts where client_id in ${sql()([wattle, bright, kestrel, none])} and is_primary`;
    expect(Object.fromEntries(emails.map((e) => [e.clientId, e.email]))).toEqual({ [wattle]: "mia@wattle.example", [kestrel]: "liam@kestrel.example", [bright]: null, [none]: null });

    // Never overwrites an email someone already has, and the client drops off the list.
    expect(await applyDirectoryEmails(admin, [{ ...w, contactId: 9004 }])).toEqual({ updated: 0, skipped: 1 });
    expect((await proposeMissingEmails(admin)).proposals.some((p) => p.clientId === wattle)).toBe(false);
    expect((await sql()`select 1 from app.audit_events where client_id = ${wattle} and summary like '%Autotask directory%'`).length).toBe(1);
  });

  it("re-importing updates companies, drops ones gone from Autotask and keeps linked ones", async () => {
    const { file } = await exportFile((id) => id === 102);
    const result = await importDirectory(admin, file);
    expect(result).toMatchObject({ companies: 1, added: 0, updated: 1, removed: 1 }); // Brightwater removed; Kestrel kept (linked)
    expect(await searchDirectory(admin, "brightwater")).toEqual([]);
    expect((await searchDirectory(admin, "kestrel"))[0]?.linkedClientId).toBeTruthy();
  });

  it("only administrators can import", async () => {
    const { file } = await exportFile();
    await expect(importDirectory(tech, file)).rejects.toThrow();
  });
});
