import { BellRing, Building2, Hash, Globe, Mail, MapPin, Phone, Reply, Ticket, User } from "lucide-react";
import { zodFail } from "@/lib/forms";
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionForm } from "@/components/staff/action-form";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Switch } from "@/components/ui/switch";
import { asStaff, assertStaff, audit, can, PermissionError, requireStaff } from "@/lib/auth/staff";
import { dispatchOutboxSoon } from "@/lib/email/dispatch";
import { enqueueEmail } from "@/lib/email/outbox";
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
  supportTicketsEnabled: z.boolean(),
  supportTicketEmail: email.or(z.literal("")),
  ticketActivationLeadDays: z.coerce.number().int().min(0).max(90),
  ticketRestoreLeadDays: z.coerce.number().int().min(1).max(90),
  clientNoticeEnabled: z.boolean(),
  reminderOpenAsNormal: z.boolean(),
  clientNoticeLeadDays: z.coerce.number().int().min(1).max(180),
}).refine((d) => !d.supportTicketsEnabled || d.supportTicketEmail, { path: ["supportTicketEmail"], message: "Enter the support mailbox to send tickets to." });

async function saveSettings(_: State, form: FormData): Promise<State> {
  "use server";
  const p = schema.safeParse({
    ...Object.fromEntries(form),
    dailySummaryEnabled: form.get("dailySummaryEnabled") === "on",
    supportTicketsEnabled: form.get("supportTicketsEnabled") === "on",
    clientNoticeEnabled: form.get("clientNoticeEnabled") === "on",
    reminderOpenAsNormal: form.get("reminderOpenAsNormal") === "on",
  });
  if (!p.success) return zodFail(p.error);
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
          audit_retention_months = ${d.auditRetentionMonths}, support_tickets_enabled = ${d.supportTicketsEnabled}, support_ticket_email = ${d.supportTicketEmail},
          ticket_on_submission = ${d.ticketActivationLeadDays === 0}, ticket_activation_lead_hours = ${Math.max(1, d.ticketActivationLeadDays) * 24}, ticket_restore_lead_hours = ${d.ticketRestoreLeadDays * 24},
          client_notice_enabled = ${d.clientNoticeEnabled}, client_notice_lead_days = ${d.clientNoticeLeadDays}, reminder_open_as_normal = ${d.reminderOpenAsNormal},
          updated_by = ${staff.id}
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

async function sendTestTicket(): Promise<State> {
  "use server";
  try {
    const staff = await assertStaff("admin");
    const to = await asStaff(staff, async (tx) => {
      const [s] = await tx<{ supportTicketEmail: string }[]>`select support_ticket_email from app.settings where id = 1`;
      const address = s?.supportTicketEmail?.trim();
      if (!address) return null;
      await enqueueEmail(tx, {
        kind: "support_ticket",
        dedupeKey: `ticket:test:${crypto.randomUUID()}`,
        to: address,
        subject: "Phone Planner: TEST support ticket (ignore)",
        params: { ticketType: "test", sentBy: staff.fullName ?? staff.email },
        createdBy: staff.id,
      });
      await audit(tx, "settings.test_ticket", { type: "settings" }, "Queued a test support ticket");
      return address;
    });
    if (!to) return { error: "Save a support mailbox first, then send the test." };
    dispatchOutboxSoon();
    return { ok: true, message: `Test ticket queued for ${to}. Check Settings → Email for whether the provider accepted it.` };
  } catch (e) {
    if (e instanceof PermissionError) return { error: e.message };
    logError("settings.testTicket", e);
    return { error: "Couldn't queue the test ticket." };
  }
}

export default async function SettingsPage() {
  const staff = await requireStaff();
  const admin = can(staff, "admin");
  const [s] = await asStaff(staff, (tx) => tx<Record<string, string | number | boolean>[]>`select * from app.settings where id = 1`);
  const num = (name: string, label: string, hint?: string) => (
    <Input icon={<Hash aria-hidden />} label={label} name={name} type="number" inputMode="numeric" description={hint} isRequired defaultValue={String(s[name])} inputClassName="tabular" />
  );
  return (
    <div className="max-w-3xl flex flex-col gap-section">
      <ActionForm action={saveSettings} className="flex flex-col gap-section">
        <fieldset disabled={!admin} className="flex flex-col gap-section">
          <Panel title="Company and support" description="Shown to clients on every page and email.">
            <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
              <Input icon={<Building2 aria-hidden />} label="Company name" name="companyName" isRequired defaultValue={String(s.companyName)} />
              <Input icon={<Phone aria-hidden />} label="Support phone" name="supportPhone" defaultValue={String(s.supportPhone)} />
              <Input icon={<Mail aria-hidden />} label="Support email" name="supportEmail" type="email" isRequired defaultValue={String(s.supportEmail)} />
              <Input icon={<BellRing aria-hidden />} label="Staff notification email" name="staffNotificationEmail" type="email" description="New and amended requests, daily summary and reminders." defaultValue={String(s.staffNotificationEmail)} />
            </div>
          </Panel>
          <Panel title="Defaults">
            <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
              <Select icon={<MapPin aria-hidden />} label="Default state" name="defaultJurisdiction" defaultValue={String(s.defaultJurisdiction)} options={JURISDICTIONS.map((j) => ({ value: j, label: JURISDICTION_NAME[j] }))} />
              <Select icon={<Globe aria-hidden />} label="Default timezone" name="defaultTimezone" defaultValue={String(s.defaultTimezone)} options={AU_TIMEZONES.map((t) => ({ value: t.value, label: t.label }))} />
              {num("defaultResponseDays", "Days to reply", "Default reply-by for new campaigns.")}
              {num("invitationExpiryDays", "Link lifetime (days)")}
              {num("reminderIntervalDays", "Days between reminders")}
              {num("maxReminders", "Maximum reminders")}
              <Switch name="reminderOpenAsNormal" value="on" defaultSelected={Boolean(s.reminderOpenAsNormal)} className="sm:col-span-2">
                Include an “open as normal” button in reminder and heads-up emails
              </Switch>
              {num("configurationLeadDays", "Configure at least (days before closure)", "Technicians are reminded about unconfigured requests inside this window.")}
              {num("auditRetentionMonths", "Keep audit log (months)")}
              <Switch name="dailySummaryEnabled" value="on" defaultSelected={Boolean(s.dailySummaryEnabled)} className="sm:col-span-2">
                Email the team a daily summary at 7 am (Brisbane)
              </Switch>
            </div>
          </Panel>
          <div id="support-tickets" className="scroll-mt-24">
            <Panel title="Support tickets" description="Emails the support mailbox so each Maxo change becomes a helpdesk ticket. A client can submit months ahead; the ticket only goes out the number of days before their date that you set here.">
              <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
                <Switch name="supportTicketsEnabled" value="on" defaultSelected={Boolean(s.supportTicketsEnabled)} className="sm:col-span-2">
                  Raise support tickets
                </Switch>
                <Input icon={<Ticket aria-hidden />} label="Support mailbox" name="supportTicketEmail" type="email" description="The address your helpdesk turns into tickets." defaultValue={String(s.supportTicketEmail)} className="sm:col-span-2" />
                <Input icon={<Hash aria-hidden />} label="Start ticket: days before the client's start date" name="ticketActivationLeadDays" type="number" inputMode="numeric" isRequired description="How far ahead of the closure or reduced hours the ticket is raised. 7 = the week before. Use 0 to raise it as soon as the client submits." defaultValue={s.ticketOnSubmission ? "0" : String(Math.max(1, Math.round(Number(s.ticketActivationLeadHours) / 24)))} inputClassName="tabular" />
                <Input icon={<Hash aria-hidden />} label="Restore ticket: days before the client's end date" name="ticketRestoreLeadDays" type="number" inputMode="numeric" isRequired description="How far ahead of phones going back to normal the ticket is raised." defaultValue={String(Math.max(1, Math.round(Number(s.ticketRestoreLeadHours) / 24)))} inputClassName="tabular" />
                <p className="text-sm text-fg-muted sm:col-span-2">If a client changes their dates after a ticket has gone out, a CHANGED ticket follows.</p>
              </div>
            </Panel>
          </div>
          <Panel title="Holiday heads-up emails" description="Emails clients who haven't answered yet, once a campaign's holidays are close, to say they're coming up and to start setting their dates. Sent once per client, weekdays 9 am to 5 pm their time, with their personal link.">
            <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
              <Switch name="clientNoticeEnabled" value="on" defaultSelected={Boolean(s.clientNoticeEnabled)} className="sm:col-span-2">
                Send holiday heads-up emails
              </Switch>
              {num("clientNoticeLeadDays", "Days before the holidays start", "For example 42 is six weeks ahead.")}
            </div>
          </Panel>
          <Panel title="Email sender" description="Must match a domain verified in your email provider.">
            <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
              <Input icon={<User aria-hidden />} label="From name" name="emailFromName" isRequired defaultValue={String(s.emailFromName)} />
              <Input icon={<Mail aria-hidden />} label="From address" name="emailFromAddress" type="email" isRequired defaultValue={String(s.emailFromAddress)} />
              <Input icon={<Reply aria-hidden />} label="Reply-to" name="emailReplyTo" type="email" isRequired defaultValue={String(s.emailReplyTo)} />
            </div>
          </Panel>
          {admin && (
            <SubmitButton size="lg" pendingLabel="Saving…">
              Save settings
            </SubmitButton>
          )}
        </fieldset>
      </ActionForm>
      {admin && (
        <Panel title="Test the support mailbox" description="Sends one clearly marked test ticket to the saved support mailbox, so you can confirm your helpdesk creates a ticket from it. Save any mailbox change above first.">
          <ActionForm action={sendTestTicket}>
            <SubmitButton variant="secondary" pendingLabel="Queuing…">
              Send test support ticket
            </SubmitButton>
          </ActionForm>
        </Panel>
      )}
      <p className="text-sm text-fg-muted">
        TranTech Phone Planner v{pkg.version} · {process.env.VERCEL_GIT_COMMIT_SHA ? `build ${process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)}` : "local build"} · {process.env.VERCEL_ENV ?? "development"}
      </p>
    </div>
  );
}
