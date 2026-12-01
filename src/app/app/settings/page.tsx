import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionForm } from "@/components/staff/action-form";
import { Field, Panel } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { asStaff, assertStaff, audit, can, PermissionError, requireStaff } from "@/lib/auth/staff";
import { logError } from "@/lib/http";
import { JURISDICTIONS, JURISDICTION_NAME } from "@/lib/labels";
import { AU_TIMEZONES } from "@/lib/time";
import pkg from "../../../../package.json";

export const metadata: Metadata = { title: "Settings" };

type State = { ok?: boolean; error?: string; message?: string } | undefined;
const email = z.string().trim().toLowerCase().email();
const schema = z.object({
  companyName: z.string().trim().min(2).max(120),
  supportEmail: email,
  supportPhone: z.string().trim().max(40),
  defaultTimezone: z.string().regex(/^Australia\//),
  defaultJurisdiction: z.enum(JURISDICTIONS),
  defaultResponseDays: z.coerce.number().int().min(1).max(120),
  invitationExpiryDays: z.coerce.number().int().min(1).max(365),
  reminderIntervalDays: z.coerce.number().int().min(1).max(30),
  maxReminders: z.coerce.number().int().min(0).max(10),
  configurationLeadDays: z.coerce.number().int().min(0).max(30),
  emailFromName: z.string().trim().min(2).max(80),
  emailFromAddress: email,
  emailReplyTo: email,
  staffNotificationEmail: email.or(z.literal("")),
  dailySummaryEnabled: z.boolean(),
  auditRetentionMonths: z.coerce.number().int().min(12).max(240),
});

async function saveSettings(_: State, form: FormData): Promise<State> {
  "use server";
  const p = schema.safeParse({ ...Object.fromEntries(form), dailySummaryEnabled: form.get("dailySummaryEnabled") === "on" });
  if (!p.success) return { error: `${p.error.issues[0].path.join(".")}: ${p.error.issues[0].message}` };
  try {
    const staff = await assertStaff("admin");
    const d = p.data;
    await asStaff(staff, async (tx) => {
      await tx`
        update app.settings set company_name = ${d.companyName}, support_email = ${d.supportEmail}, support_phone = ${d.supportPhone},
          default_timezone = ${d.defaultTimezone}, default_jurisdiction = ${d.defaultJurisdiction}, default_response_days = ${d.defaultResponseDays},
          invitation_expiry_days = ${d.invitationExpiryDays}, reminder_interval_days = ${d.reminderIntervalDays}, max_reminders = ${d.maxReminders},
          configuration_lead_days = ${d.configurationLeadDays}, email_from_name = ${d.emailFromName}, email_from_address = ${d.emailFromAddress},
          email_reply_to = ${d.emailReplyTo}, staff_notification_email = ${d.staffNotificationEmail}, daily_summary_enabled = ${d.dailySummaryEnabled},
          audit_retention_months = ${d.auditRetentionMonths}, updated_by = ${staff.id}
        where id = 1`;
      await audit(tx, "settings.updated", { type: "settings" }, "Updated application settings");
    });
    revalidatePath("/app/settings");
    return { ok: true, message: "Settings saved." };
  } catch (e) {
    if (e instanceof PermissionError) return { error: e.message };
    logError("settings.save", e);
    return { error: "Couldn't save settings." };
  }
}

export default async function SettingsPage() {
  const staff = await requireStaff();
  const admin = can(staff, "admin");
  const [s] = await asStaff(staff, (tx) => tx<Record<string, string | number | boolean>[]>`select * from app.settings where id = 1`);
  const num = (name: string, label: string, min: number, max: number, hint?: string) => (
    <Field label={label} htmlFor={name} hint={hint}>
      <input id={name} name={name} type="number" min={min} max={max} required defaultValue={String(s[name])} className="control tabular" />
    </Field>
  );
  return (
    <div className="max-w-3xl space-y-6">
      <ActionForm action={saveSettings} className="space-y-6">
        <fieldset disabled={!admin} className="space-y-6">
          <Panel title="Company and support" description="Shown to clients on every page and email.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company name" htmlFor="companyName">
                <input id="companyName" name="companyName" required defaultValue={String(s.companyName)} className="control" />
              </Field>
              <Field label="Support phone" htmlFor="supportPhone">
                <input id="supportPhone" name="supportPhone" defaultValue={String(s.supportPhone)} className="control" />
              </Field>
              <Field label="Support email" htmlFor="supportEmail">
                <input id="supportEmail" name="supportEmail" type="email" required defaultValue={String(s.supportEmail)} className="control" />
              </Field>
              <Field label="Staff notification email" htmlFor="staffNotificationEmail" hint="New and amended requests, daily summary and reminders.">
                <input id="staffNotificationEmail" name="staffNotificationEmail" type="email" defaultValue={String(s.staffNotificationEmail)} className="control" />
              </Field>
            </div>
          </Panel>
          <Panel title="Defaults">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Default state" htmlFor="defaultJurisdiction">
                <select id="defaultJurisdiction" name="defaultJurisdiction" defaultValue={String(s.defaultJurisdiction)} className="control">
                  {JURISDICTIONS.map((j) => (
                    <option key={j} value={j}>
                      {JURISDICTION_NAME[j]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Default timezone" htmlFor="defaultTimezone">
                <select id="defaultTimezone" name="defaultTimezone" defaultValue={String(s.defaultTimezone)} className="control">
                  {AU_TIMEZONES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
              {num("defaultResponseDays", "Days to reply", 1, 120, "Default reply-by for new campaigns.")}
              {num("invitationExpiryDays", "Link lifetime (days)", 1, 365)}
              {num("reminderIntervalDays", "Days between reminders", 1, 30)}
              {num("maxReminders", "Maximum reminders", 0, 10)}
              {num("configurationLeadDays", "Configure at least (days before closure)", 0, 30, "Technicians are reminded about unconfigured requests inside this window.")}
              {num("auditRetentionMonths", "Keep audit log (months)", 12, 240)}
              <label className="flex items-center gap-2 text-[13px] text-ink-2 sm:col-span-2">
                <input type="checkbox" name="dailySummaryEnabled" defaultChecked={Boolean(s.dailySummaryEnabled)} /> Email the team a daily summary at 7 am (Brisbane)
              </label>
            </div>
          </Panel>
          <Panel title="Email sender" description="Must match a domain verified in your email provider.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From name" htmlFor="emailFromName">
                <input id="emailFromName" name="emailFromName" required defaultValue={String(s.emailFromName)} className="control" />
              </Field>
              <Field label="From address" htmlFor="emailFromAddress">
                <input id="emailFromAddress" name="emailFromAddress" type="email" required defaultValue={String(s.emailFromAddress)} className="control" />
              </Field>
              <Field label="Reply-to" htmlFor="emailReplyTo">
                <input id="emailReplyTo" name="emailReplyTo" type="email" required defaultValue={String(s.emailReplyTo)} className="control" />
              </Field>
            </div>
          </Panel>
          {admin && (
            <SubmitButton size="lg" pendingLabel="Saving…">
              Save settings
            </SubmitButton>
          )}
        </fieldset>
      </ActionForm>
      <p className="text-[12px] text-muted">
        TranTech Phone Planner v{pkg.version} · {process.env.VERCEL_GIT_COMMIT_SHA ? `build ${process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)}` : "local build"} · {process.env.VERCEL_ENV ?? "development"}
      </p>
    </div>
  );
}
