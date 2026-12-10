"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { asStaff, assertStaff, audit, PermissionError } from "@/lib/auth/staff";
import { CUSTOMIZABLE_KINDS, validateTemplate } from "@/lib/email/custom";
import { logError } from "@/lib/http";

export type TemplateActionResult = { ok: true; message: string; savedAt: string } | { ok: false; error: string; problems?: string[] };

const KEEP_VERSIONS = 15;
const saveSchema = z.object({
  kind: z.enum(CUSTOMIZABLE_KINDS),
  subject: z.string().max(300),
  html: z.string().max(200_000),
  enabled: z.boolean(),
});

/** Saves (or replaces) the custom template for one email and keeps the previous copy in the history. */
export async function saveEmailTemplate(input: { kind: string; subject: string; html: string; enabled: boolean }): Promise<TemplateActionResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That template couldn't be read. Reload the page and try again." };
  const { kind, subject, html, enabled } = parsed.data;
  const problems = validateTemplate(kind, subject, html);
  if (problems.length) return { ok: false, error: `Not saved: ${problems[0]}`, problems };
  try {
    const staff = await assertStaff("admin");
    const savedAt = await asStaff(staff, async (tx) => {
      const [row] = await tx<{ updatedAt: Date }[]>`
        insert into app.email_templates (kind, subject, html, enabled, updated_by)
        values (${kind}, ${subject.trim()}, ${html}, ${enabled}, ${staff.id})
        on conflict (kind) do update set subject = excluded.subject, html = excluded.html, enabled = excluded.enabled, updated_by = excluded.updated_by
        returning updated_at`;
      await tx`insert into app.email_template_versions (kind, subject, html, saved_by) values (${kind}, ${subject.trim()}, ${html}, ${staff.id})`;
      await tx`
        delete from app.email_template_versions
         where kind = ${kind} and id not in (select id from app.email_template_versions where kind = ${kind} order by created_at desc limit ${KEEP_VERSIONS})`;
      await audit(tx, "email_template.saved", { type: "email_template" }, `Saved the custom “${kind.replace(/_/g, " ")}” email template${enabled ? "" : " (switched off)"}`, { kind, enabled });
      return row!.updatedAt.toISOString();
    });
    revalidatePath("/app/settings/email-templates");
    return { ok: true, message: enabled ? "Saved. New emails of this kind will use this design." : "Saved, but switched off. The built-in email is still being sent.", savedAt };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message };
    logError("email_template.save", e);
    return { ok: false, error: "Couldn't save the template. Try again." };
  }
}

/** Deletes the custom template so the built-in design is used again. History goes with it. */
export async function resetEmailTemplate(kind: string): Promise<TemplateActionResult> {
  const parsed = z.enum(CUSTOMIZABLE_KINDS).safeParse(kind);
  if (!parsed.success) return { ok: false, error: "Unknown email." };
  try {
    const staff = await assertStaff("admin");
    await asStaff(staff, async (tx) => {
      await tx`delete from app.email_templates where kind = ${parsed.data}`;
      await audit(tx, "email_template.reset", { type: "email_template" }, `Went back to the built-in “${parsed.data.replace(/_/g, " ")}” email`, { kind: parsed.data });
    });
    revalidatePath("/app/settings/email-templates");
    return { ok: true, message: "Back to the built-in design.", savedAt: new Date().toISOString() };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message };
    logError("email_template.reset", e);
    return { ok: false, error: "Couldn't reset the template. Try again." };
  }
}
