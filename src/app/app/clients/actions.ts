"use server";

import { zodFail, type FormState } from "@/lib/forms";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { assertStaff, PermissionError } from "@/lib/auth/staff";
import { logError } from "@/lib/http";
import {
  archiveChild,
  clientSchema,
  commitImport,
  contactSchema,
  createClient,
  createGroup,
  ClientHasHistory,
  DirectoryAlreadyAdded,
  deleteClient,
  deleteContact,
  locationSchema,
  previewImport,
  saveContact,
  saveLocation,
  saveSystem,
  saveTradingHours,
  setArchived,
  systemSchema,
  updateClient,
  type ImportRow,
} from "@/lib/staff/clients";
import { directoryContactsForClient, getDirectoryCompany, searchDirectory, type DirectoryMatch, type DirectoryPick } from "@/lib/staff/directory";

export type ActionState = FormState;

function fail(e: unknown, scope: string): ActionState {
  if (e instanceof PermissionError) return { error: e.message };
  if (e instanceof Error && e.message.startsWith("Each open day")) return { error: e.message };
  if (typeof e === "object" && e && "code" in e && (e as { code: string }).code === "23505") return { error: "That already exists." };
  logError(scope, e);
  return { error: "Something went wrong and nothing was changed. Try again." };
}

function clientInput(form: FormData) {
  return clientSchema.safeParse({ ...Object.fromEntries(form), groupIds: form.getAll("groupIds") });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const contactIdList = (values: FormDataEntryValue[]) => values.map((v) => Number(v)).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 5000);

export async function createClientAction(_: ActionState, form: FormData): Promise<ActionState> {
  const c = clientInput(form);
  if (!c.success) return zodFail(c.error);
  const directoryId = String(form.get("directoryCompanyId") ?? "");
  let id: string;
  try {
    const staff = await assertStaff("admin");
    let contacts: z.infer<typeof contactSchema>[] = [];
    if (directoryId) {
      if (!UUID_RE.test(directoryId)) return { error: "Pick the company from the Autotask search again." };
      const primary = Number(form.get("primaryContactId") ?? "");
      const primaryContactId = Number.isSafeInteger(primary) && primary > 0 ? primary : null;
      const primaryEmail = String(form.get("primaryEmail") ?? "").trim().toLowerCase() || null;
      if (primaryContactId !== null && form.get("confirmEmail") !== "on") return { error: "Confirm the invitation email before saving.", fieldErrors: { confirmEmail: "Tick this to confirm the invitation email." } };
      const built = await directoryContactsForClient(staff, directoryId, { contactIds: contactIdList(form.getAll("contactIds")), primaryContactId, primaryEmail });
      if ("error" in built) return { error: built.error };
      for (const b of built) {
        const parsed = contactSchema.safeParse({ ...b, email: b.email ?? "", phone: b.phone ?? "", roleTitle: b.roleTitle ?? "" });
        if (!parsed.success) return { error: `${b.fullName}: ${parsed.error.issues[0].message}` };
        contacts.push(parsed.data);
      }
    } else if (form.get("contactName")) {
      const contact = contactSchema.safeParse({ fullName: form.get("contactName"), email: form.get("contactEmail") ?? "", phone: form.get("contactPhone") ?? "", roleTitle: "", isPrimary: true, receivesInvitations: true });
      if (!contact.success) return zodFail(contact.error);
      contacts = [contact.data];
    }
    id = await createClient(staff, c.data, contacts, directoryId || undefined);
  } catch (e) {
    if (e instanceof DirectoryAlreadyAdded) return { error: e.message };
    return fail(e, "client.create");
  }
  redirect(`/app/clients/${id}`);
}

export async function searchDirectoryAction(query: string): Promise<{ results: DirectoryMatch[] } | { error: string }> {
  try {
    if (typeof query !== "string") return { results: [] };
    return { results: await searchDirectory(await assertStaff("admin"), query) };
  } catch (e) {
    return { error: fail(e, "directory.search")?.error ?? "Search failed." };
  }
}

export async function pickDirectoryCompanyAction(id: string): Promise<{ company: DirectoryPick } | { error: string }> {
  try {
    if (typeof id !== "string" || !UUID_RE.test(id)) return { error: "That company couldn't be found." };
    const company = await getDirectoryCompany(await assertStaff("admin"), id);
    return company ? { company } : { error: "That company is no longer in the directory. Search again." };
  } catch (e) {
    return { error: fail(e, "directory.pick")?.error ?? "That company couldn't be loaded." };
  }
}

export async function updateClientAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  const c = clientInput(form);
  if (!c.success) return zodFail(c.error);
  try {
    await updateClient(await assertStaff("admin"), id, c.data);
    revalidatePath(`/app/clients/${id}`);
    return { ok: true, message: "Saved." };
  } catch (e) {
    return fail(e, "client.update");
  }
}

export async function archiveClientAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  try {
    await setArchived(await assertStaff("admin"), id, form.get("archived") === "1");
    revalidatePath(`/app/clients/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e, "client.archive");
  }
}

export async function deleteClientAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  if (!UUID_RE.test(id)) return { error: "Client not found" };
  try {
    await deleteClient(await assertStaff("admin"), id, String(form.get("confirmName") ?? ""));
  } catch (e) {
    if (e instanceof ClientHasHistory) return { error: e.message };
    if (e instanceof Error && !("code" in e) && !(e instanceof PermissionError)) return { error: e.message };
    // 23503 is the database refusing because the client has history (a race with the check above).
    if (typeof e === "object" && e && "code" in e && (e as { code: string }).code === "23503") return { error: new ClientHasHistory().message };
    return fail(e, "client.delete");
  }
  revalidatePath("/app/clients");
  redirect("/app/clients");
}

export async function contactAction(_: ActionState, form: FormData): Promise<ActionState> {
  const clientId = String(form.get("clientId"));
  const contactId = String(form.get("contactId") ?? "") || null;
  try {
    const staff = await assertStaff("admin");
    if (form.get("op") === "delete" && contactId) {
      await deleteContact(staff, clientId, contactId);
    } else {
      const c = contactSchema.safeParse({
        fullName: form.get("fullName"),
        email: form.get("email") ?? "",
        phone: form.get("phone") ?? "",
        roleTitle: form.get("roleTitle") ?? "",
        isPrimary: form.get("isPrimary") === "on",
        receivesInvitations: form.get("receivesInvitations") === "on",
      });
      if (!c.success) return zodFail(c.error);
      await saveContact(staff, clientId, contactId, c.data);
    }
    revalidatePath(`/app/clients/${clientId}`);
    return { ok: true };
  } catch (e) {
    return fail(e, "client.contact");
  }
}

export async function locationAction(_: ActionState, form: FormData): Promise<ActionState> {
  const clientId = String(form.get("clientId"));
  const id = String(form.get("locationId") ?? "") || null;
  try {
    const staff = await assertStaff("admin");
    if (form.get("op") === "archive" && id) await archiveChild(staff, clientId, "location", id, form.get("archived") === "1");
    else {
      const l = locationSchema.safeParse(Object.fromEntries(form));
      if (!l.success) return zodFail(l.error);
      await saveLocation(staff, clientId, id, l.data);
    }
    revalidatePath(`/app/clients/${clientId}`);
    return { ok: true };
  } catch (e) {
    return fail(e, "client.location");
  }
}

export async function systemAction(_: ActionState, form: FormData): Promise<ActionState> {
  const clientId = String(form.get("clientId"));
  const id = String(form.get("systemId") ?? "") || null;
  try {
    const staff = await assertStaff("admin");
    if (form.get("op") === "archive" && id) await archiveChild(staff, clientId, "system", id, form.get("archived") === "1");
    else {
      const s = systemSchema.safeParse(Object.fromEntries(form));
      if (!s.success) return zodFail(s.error);
      await saveSystem(staff, clientId, id, s.data);
    }
    revalidatePath(`/app/clients/${clientId}`);
    return { ok: true };
  } catch (e) {
    return fail(e, "client.system");
  }
}

export async function hoursAction(_: ActionState, form: FormData): Promise<ActionState> {
  const clientId = String(form.get("clientId"));
  const days = Array.from({ length: 7 }, (_, d) => ({
    weekday: d,
    isClosed: form.get(`closed_${d}`) === "on",
    opens: String(form.get(`opens_${d}`) ?? "") || null,
    closes: String(form.get(`closes_${d}`) ?? "") || null,
  }));
  try {
    await saveTradingHours(await assertStaff("admin"), clientId, days);
    revalidatePath(`/app/clients/${clientId}`);
    return { ok: true, message: "Hours saved." };
  } catch (e) {
    return fail(e, "client.hours");
  }
}

export async function groupAction(_: ActionState, form: FormData): Promise<ActionState> {
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Enter a group name." };
  try {
    await createGroup(await assertStaff("admin"), name);
    revalidatePath("/app/clients");
    return { ok: true, message: `Group “${name}” created.` };
  } catch (e) {
    return fail(e, "client.group");
  }
}

export type ImportState = { error?: string; rows?: ImportRow[]; csv?: string; done?: { imported: number; skipped: number } } | undefined;

export async function importAction(_: ImportState, form: FormData): Promise<ImportState> {
  try {
    const staff = await assertStaff("admin");
    const file = form.get("file");
    const csv = typeof file === "object" && file && "text" in file && (file as File).size > 0 ? await (file as File).text() : String(form.get("csv") ?? "");
    if (csv.length > 1_000_000) return { error: "That file is too large (1 MB maximum)." };
    if (form.get("op") === "commit") {
      const done = await commitImport(staff, csv, form.get("skipDuplicates") === "on");
      revalidatePath("/app/clients");
      return { done };
    }
    const { rows, headerError } = await previewImport(staff, csv);
    if (headerError) return { error: headerError };
    return { rows, csv };
  } catch (e) {
    const f = fail(e, "client.import");
    return { error: f?.error };
  }
}
