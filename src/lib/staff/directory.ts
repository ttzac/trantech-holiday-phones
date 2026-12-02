import "server-only";
import { asStaff, audit, type Staff } from "../auth/staff";
import { DIRECTORY_KEY_VERSION, DirectoryFileError, directoryConfigured, directoryPublicKey, openDirectoryFile, openValue, sealValue, sourceHash } from "../directory/crypto";
import { contactName, directoryFileSchema, EMAIL_RE, guessJurisdiction, summarise, type DirectoryCompany, type DirectorySummary } from "../directory/schema";
import { JURISDICTION_TIMEZONE } from "../time";

/*
 * The Autotask directory: an encrypted, searchable copy of Autotask companies and contacts that staff
 * pick from when adding a client. Directory rows are never clients until a staff member adds one.
 */

const ctx = (hash: Buffer | string, field: "summary" | "detail") => `directory_companies:${typeof hash === "string" ? hash : hash.toString("hex")}:${field}`;

export async function directoryStatus(staff: Staff) {
  if (!directoryConfigured()) return { configured: false as const };
  const [counts, last] = await asStaff(staff, async (tx) => [
    (await tx<{ companies: number; linked: number }[]>`
      select count(*)::int as companies, count(linked_client_id)::int as linked from app.directory_companies`)[0],
    (await tx<{ createdAt: Date; exportedAt: Date; companyCount: number; contactCount: number; importedBy: string | null }[]>`
      select i.created_at, i.exported_at, i.company_count, i.contact_count, s.full_name as imported_by
        from app.directory_imports i left join app.staff_profiles s on s.id = i.imported_by
       order by i.created_at desc limit 1`)[0] ?? null,
  ]);
  return { configured: true as const, publicKey: directoryPublicKey(), ...counts, lastImport: last };
}

export type DirectoryImportResult = { companies: number; contacts: number; added: number; updated: number; removed: number; exportedAt: string };

/** Decrypts an export file, re-encrypts each company for storage and replaces the directory with it. */
export async function importDirectory(staff: Staff, file: Buffer): Promise<DirectoryImportResult> {
  if (!directoryConfigured()) throw new DirectoryFileError("The directory isn't set up on this server yet (DIRECTORY_ENCRYPTION_KEY is missing).");
  const parsed = directoryFileSchema.safeParse(openDirectoryFile(file));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new DirectoryFileError(`The file's contents don't match the expected format (${issue.path.join(".") || "file"}: ${issue.message}). Export it again with the current tool.`);
  }
  const unique = new Map<number, DirectoryCompany>();
  for (const c of parsed.data.companies) unique.set(c.id, c);
  const companies = [...unique.values()];
  const contacts = companies.reduce((n, c) => n + c.contacts.length, 0);

  return asStaff(staff, async (tx) => {
    const [imp] = await tx<{ id: string }[]>`
      insert into app.directory_imports (imported_by, exported_at, company_count, contact_count)
      values (${staff.id}, ${new Date(parsed.data.exportedAt)}, ${companies.length}, ${contacts}) returning id`;
    const existing = new Set((await tx<{ sourceHash: Buffer }[]>`select source_hash from app.directory_companies`).map((r) => r.sourceHash.toString("hex")));
    let added = 0;
    const rows = companies.map((c) => {
      const hash = sourceHash("autotask", "company", c.id);
      if (!existing.has(hash.toString("hex"))) added++;
      return {
        source_hash: hash,
        summary_ciphertext: sealValue(summarise(c), ctx(hash, "summary")),
        detail_ciphertext: sealValue(c, ctx(hash, "detail")),
        key_version: DIRECTORY_KEY_VERSION,
        import_id: imp.id,
      };
    });
    for (let i = 0; i < rows.length; i += 500) {
      await tx`
        insert into app.directory_companies ${tx(rows.slice(i, i + 500), "source_hash", "summary_ciphertext", "detail_ciphertext", "key_version", "import_id")}
        on conflict (source, source_hash) do update
          set summary_ciphertext = excluded.summary_ciphertext, detail_ciphertext = excluded.detail_ciphertext,
              key_version = excluded.key_version, import_id = excluded.import_id`;
    }
    // Companies no longer in Autotask's export drop out, unless they were already added as a client.
    const removed = await tx`delete from app.directory_companies where import_id <> ${imp.id} and linked_client_id is null`;
    const result = { companies: companies.length, contacts, added, updated: companies.length - added, removed: removed.count, exportedAt: parsed.data.exportedAt };
    await audit(tx, "directory.imported", { type: "directory_import", id: imp.id }, `Imported the Autotask directory (${companies.length} companies, ${contacts} contacts)`, result);
    return result;
  });
}

export type DirectoryMatch = DirectorySummary & { id: string; linkedClientId: string | null; linkedClientName: string | null };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/** Searches company names (and Autotask company numbers) by decrypting the small summary of each row. */
export async function searchDirectory(staff: Staff, query: string, limit = 12): Promise<DirectoryMatch[]> {
  const q = norm(query.slice(0, 100));
  if (!q || !directoryConfigured()) return [];
  const rows = await asStaff(staff, (tx) => tx<{ id: string; sourceHash: Buffer; summaryCiphertext: string; linkedClientId: string | null; linkedClientName: string | null }[]>`
    select d.id, d.source_hash, d.summary_ciphertext, d.linked_client_id, cl.business_name as linked_client_name
      from app.directory_companies d left join app.clients cl on cl.id = d.linked_client_id`);
  const compact = q.replace(/ /g, "");
  const scored: { score: number; match: DirectoryMatch }[] = [];
  for (const r of rows) {
    let s: DirectorySummary;
    try {
      s = openValue<DirectorySummary>(r.summaryCiphertext, ctx(r.sourceHash, "summary"));
    } catch {
      continue; // written under a different key; a fresh import replaces it
    }
    const name = norm(s.name);
    let score = -1;
    if (name === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (` ${name}`.includes(` ${q}`)) score = 2;
    else if (name.includes(q) || name.replace(/ /g, "").includes(compact)) score = 3;
    else if (s.number && norm(s.number) === q) score = 4;
    if (score < 0) continue;
    scored.push({ score: score + (s.active ? 0 : 5) + (r.linkedClientId ? 0.5 : 0), match: { ...s, id: r.id, linkedClientId: r.linkedClientId, linkedClientName: r.linkedClientName } });
  }
  scored.sort((a, b) => a.score - b.score || a.match.name.localeCompare(b.match.name));
  return scored.slice(0, limit).map((s) => s.match);
}

export type DirectoryPick = {
  id: string;
  name: string;
  number: string | null;
  type: string | null;
  location: string | null;
  jurisdiction: string | null;
  timezone: string | null;
  linkedClientId: string | null;
  sameNameClient: { id: string; name: string } | null;
  contacts: { id: number; name: string; email: string | null; emailValid: boolean; phone: string | null; title: string | null; primary: boolean; active: boolean }[];
};

async function loadDetail(staff: Staff, id: string) {
  const [row] = await asStaff(staff, (tx) => tx<{ id: string; sourceHash: Buffer; detailCiphertext: string; linkedClientId: string | null }[]>`
    select id, source_hash, detail_ciphertext, linked_client_id from app.directory_companies where id = ${id}`);
  if (!row) return null;
  return { row, company: openValue<DirectoryCompany>(row.detailCiphertext, ctx(row.sourceHash, "detail")) };
}

/** Decrypts one company for the "Add client" form, with suggested state, timezone and contacts. */
export async function getDirectoryCompany(staff: Staff, id: string): Promise<DirectoryPick | null> {
  const found = await loadDetail(staff, id);
  if (!found) return null;
  const { row, company: c } = found;
  const normalized = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const [same] = await asStaff(staff, (tx) => tx<{ id: string; businessName: string }[]>`
    select id, business_name from app.clients where normalized_name = ${normalized} and not is_archived limit 1`);
  const jurisdiction = guessJurisdiction(c.state, c.postcode);
  return {
    id: row.id,
    name: c.name,
    number: c.number,
    type: c.type,
    location: [c.city, c.state, c.postcode].filter(Boolean).join(" ") || null,
    jurisdiction,
    timezone: jurisdiction ? JURISDICTION_TIMEZONE[jurisdiction] : null,
    linkedClientId: row.linkedClientId,
    sameNameClient: same ? { id: same.id, name: same.businessName } : null,
    contacts: c.contacts
      .map((p) => {
        const email = p.email?.toLowerCase() ?? null;
        return { id: p.id, name: contactName(p), email, emailValid: Boolean(email && EMAIL_RE.test(email)), phone: p.phone ?? p.mobile, title: p.title, primary: p.primary, active: p.active };
      })
      .sort((a, b) => Number(b.primary) - Number(a.primary) || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
  };
}

export type NewClientContact = { fullName: string; email: string | null; phone: string | null; roleTitle: string | null; isPrimary: boolean; receivesInvitations: boolean };

/**
 * Builds the contacts for a client being added from the directory, from the stored (server-side)
 * Autotask record, so only the chosen contact ids and the confirmed invitation email come from the form.
 */
export async function directoryContactsForClient(
  staff: Staff,
  directoryId: string,
  pick: { contactIds: number[]; primaryContactId: number | null; primaryEmail: string | null },
): Promise<NewClientContact[] | { error: string }> {
  const found = await loadDetail(staff, directoryId);
  if (!found) return { error: "That Autotask company is no longer in the directory. Search again." };
  if (found.row.linkedClientId) return { error: "That Autotask company has already been added as a client." };
  const chosen = new Set(pick.contactIds);
  if (pick.primaryContactId !== null) chosen.add(pick.primaryContactId);
  const out: NewClientContact[] = [];
  for (const p of found.company.contacts) {
    if (!chosen.has(p.id)) continue;
    const isPrimary = p.id === pick.primaryContactId;
    let email = p.email?.toLowerCase() ?? null;
    if (isPrimary) {
      email = pick.primaryEmail;
      if (!email || !EMAIL_RE.test(email)) return { error: "Enter a valid invitation email for the primary contact." };
    } else if (email && !EMAIL_RE.test(email)) email = null;
    out.push({
      fullName: contactName(p).slice(0, 120),
      email,
      phone: (p.phone ?? p.mobile)?.slice(0, 32) ?? null,
      roleTitle: p.title?.slice(0, 80) ?? null,
      isPrimary,
      // Only the confirmed primary contact receives invitations; others can be switched on later.
      receivesInvitations: isPrimary,
    });
  }
  if (pick.primaryContactId !== null && !out.some((c) => c.isPrimary)) return { error: "The chosen primary contact isn't in this company any more. Pick again." };
  return out.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
}
