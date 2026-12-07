"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertStaff, PermissionError } from "@/lib/auth/staff";
import { DirectoryFileError } from "@/lib/directory/crypto";
import { logError } from "@/lib/http";
import { applyDirectoryEmails, importDirectory, type DirectoryImportResult } from "@/lib/staff/directory";

export type FillEmailsState = { error?: string; done?: { updated: number; skipped: number } } | undefined;

const pickSchema = z.array(z.object({ clientId: z.uuid(), directoryId: z.uuid(), contactId: z.coerce.number().int().positive() })).min(1, "Choose an email for at least one client.").max(500);

/** Each client's radio group posts `pick:<clientId>` = `<directoryId>:<contactId>`, or `skip`. */
export async function fillEmailsAction(_: FillEmailsState, form: FormData): Promise<FillEmailsState> {
  try {
    const staff = await assertStaff("admin");
    const picks = pickSchema.safeParse(
      [...form.entries()]
        .filter(([k, v]) => k.startsWith("pick:") && typeof v === "string" && v !== "skip")
        .map(([k, v]) => {
          const [directoryId, contactId] = String(v).split(":");
          return { clientId: k.slice(5), directoryId, contactId };
        }),
    );
    if (!picks.success) return { error: picks.error.issues[0].message };
    const done = await applyDirectoryEmails(staff, picks.data);
    revalidatePath("/app/clients/directory/emails");
    revalidatePath("/app/clients");
    return { done };
  } catch (e) {
    if (e instanceof PermissionError) return { error: e.message };
    logError("directory.fill_emails", e);
    return { error: "Something went wrong and nothing was changed. Try again." };
  }
}

export type DirectoryImportState ={ error?: string; done?: DirectoryImportResult } | undefined;

/** Keep in step with experimental.serverActions.bodySizeLimit in next.config.ts. */
const MAX_FILE_BYTES = 4 * 1024 * 1024 - 64 * 1024;

export async function importDirectoryAction(_: DirectoryImportState, form: FormData): Promise<DirectoryImportState> {
  try {
    const staff = await assertStaff("admin");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Choose the .ttdir file the export tool created." };
    if (file.size > MAX_FILE_BYTES) return { error: "That file is too large to upload here." };
    const done = await importDirectory(staff, Buffer.from(await file.arrayBuffer()));
    revalidatePath("/app/clients/directory");
    return { done };
  } catch (e) {
    if (e instanceof DirectoryFileError || e instanceof PermissionError) return { error: e.message };
    logError("directory.import", e);
    return { error: "Something went wrong and nothing was changed. Try again." };
  }
}
