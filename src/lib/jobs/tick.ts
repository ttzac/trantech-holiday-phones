import "server-only";
import { randomUUID } from "node:crypto";
import { sql, withSystemTx } from "../db";
import { processOutbox } from "../email/dispatch";
import { enqueueEmail } from "../email/outbox";
import { queueInvitationEmails } from "../staff/campaigns";
import { queueDueTickets } from "../tickets/service";
import { formatDate, formatInstant, localDate, todayIn } from "../time";

/**
 * The scheduled job. Safe to run as often as every few minutes:
 *  - a lease lock prevents overlapping runs
 *  - every email it creates has a deterministic dedupe key, so re-runs never duplicate emails
 *  - each step is independent; one failing step doesn't block the others
 */
export async function runTick(trigger: "schedule" | "manual") {
  const holder = randomUUID();
  const [lock] = await sql()<{ name: string }[]>`
    update app.job_locks set locked_until = now() + interval '5 minutes', holder = ${holder}
     where name = 'tick' and locked_until < now() returning name`;
  if (!lock) {
    await sql()`insert into app.job_runs (job, trigger, status, finished_at, stats) values ('tick', ${trigger}, 'skipped', now(), ${sql().json({ reason: "already running" })})`;
    return { skipped: true as const };
  }
  const [run] = await sql()<{ id: number }[]>`insert into app.job_runs (job, trigger) values ('tick', ${trigger}) returning id`;
  const stats: Record<string, unknown> = {};
  const errors: string[] = [];
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      stats[name] = await fn();
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message.slice(0, 200) : "failed"}`);
    }
  };

  await step("scheduledLaunches", launchScheduled);
  await step("expiredInvitations", expireInvitations);
  await step("reminders", queueReminders);
  await step("holidayNotices", queueHolidayNotices);
  await step("configurationReminders", queueConfigurationReminders);
  await step("restorationReminders", queueRestorationReminders);
  await step("supportTickets", () => queueDueTickets());
  await step("dailySummary", queueDailySummary);
  await step("emails", () => processOutbox(50));
  await step("cleanup", cleanup);

  await sql()`update app.job_runs set finished_at = now(), status = ${errors.length ? "failed" : "succeeded"}, stats = ${sql().json(stats as never)}, error = ${errors.join("\n") || null} where id = ${run.id}`;
  await sql()`update app.job_locks set locked_until = '-infinity', holder = null where name = 'tick' and holder = ${holder}`;
  return { skipped: false as const, stats, errors };
}

async function launchScheduled() {
  const due = await sql()<{ id: string }[]>`select id from app.campaigns where status = 'scheduled' and send_at <= now()`;
  for (const c of due) {
    await withSystemTx({ type: "system" }, async (tx) => {
      await tx`update app.campaigns set status = 'active' where id = ${c.id} and status = 'scheduled'`;
      await queueInvitationEmails(tx, null, c.id, "invitation");
      await tx`insert into app.audit_events (actor_type, action, entity_type, entity_id, summary) values ('system', 'campaign.sent', 'campaign', ${c.id}, 'Scheduled invitations released')`;
    });
  }
  return due.length;
}

async function expireInvitations() {
  const rows = await sql()<{ id: string }[]>`
    update app.invitations set status = 'expired' where status in ('not_sent', 'queued', 'sent', 'delivery_failed') and expires_at < now() returning id`;
  for (const r of rows) await sql()`insert into app.invitation_events (invitation_id, kind) values (${r.id}, 'expired')`;
  return rows.length;
}

/** Weekdays between 9 am and 5 pm in the client's own timezone. */
function inClientBusinessHours(timezone: string, now: Date) {
  const localDay = localDate(now, timezone);
  const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone: timezone, hour: "numeric", hourCycle: "h23" }).format(now));
  const weekday = new Date(`${localDay}T12:00:00Z`).getUTCDay();
  return hour >= 9 && hour < 17 && weekday !== 0 && weekday !== 6;
}

/**
 * "Holidays are coming up" emails: once an active campaign's period is within the configured number of days,
 * each client who hasn't answered yet gets one email with their personal link. Never repeated for an invitation,
 * and held back if they were emailed in the last few days (an invitation or reminder already prompted them).
 */
export async function queueHolidayNotices(now = new Date()) {
  const [cfg] = await sql()<{ enabled: boolean; leadDays: number }[]>`select client_notice_enabled as enabled, client_notice_lead_days as lead_days from app.settings where id = 1`;
  if (!cfg?.enabled) return "disabled";
  const candidates = await sql()<{ invitationId: string; clientId: string; businessName: string; timezone: string; campaignId: string; campaignName: string; holidayPhrase: string; deadline: string | null; periodStart: string; contactName: string | null; contactEmail: string | null }[]>`
    select i.id as invitation_id, cl.id as client_id, cl.business_name, cl.timezone, c.id as campaign_id, c.name as campaign_name,
           c.holiday_phrase, c.response_deadline as deadline, c.period_start,
           ct.full_name as contact_name, ct.email as contact_email
      from app.invitations i
      join app.campaigns c on c.id = i.campaign_id
      join app.campaign_participants p on p.id = i.participant_id
      join app.clients cl on cl.id = i.client_id
      left join app.requests r on r.participant_id = p.id
      left join lateral (select c2.full_name, c2.email from app.client_contacts c2
         where (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
            or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations and c2.email is not null)
         order by c2.is_primary desc limit 1) ct on true
     where c.status = 'active' and not c.reminders_paused and not p.is_excluded and not cl.is_archived
       and i.status = 'sent' and i.expires_at > now()
       and c.period_start > (${now}::timestamptz)::date - 1 and c.period_start <= (${now}::timestamptz)::date + ${cfg.leadDays}::int + 1
       and coalesce(r.response_status, 'awaiting_response') in ('awaiting_response', 'in_progress')
       and coalesce(i.last_reminder_at, i.sent_at) <= now() - interval '3 days'
       and not exists (select 1 from app.email_outbox o where o.dedupe_key = 'notice:' || i.id::text)`;
  let queued = 0;
  for (const r of candidates) {
    if (!r.contactEmail) continue;
    const localDay = localDate(now, r.timezone);
    const daysAway = Math.round((Date.parse(`${r.periodStart}T00:00:00Z`) - Date.parse(`${localDay}T00:00:00Z`)) / 86_400_000);
    if (daysAway <= 0 || daysAway > cfg.leadDays) continue;
    if (!inClientBusinessHours(r.timezone, now)) continue;
    await withSystemTx({ type: "system" }, async (tx) => {
      const id = await enqueueEmail(tx, {
        kind: "holiday_notice",
        dedupeKey: `notice:${r.invitationId}`,
        to: r.contactEmail!,
        toName: r.contactName,
        subject: `${r.holidayPhrase ? `${r.holidayPhrase.charAt(0).toUpperCase()}${r.holidayPhrase.slice(1)}` : r.campaignName} is coming up: set your phone dates`,
        params: { businessName: r.businessName, contactName: r.contactName, campaignName: r.campaignName, holidayPhrase: r.holidayPhrase, periodStart: formatDate(r.periodStart), daysAway, deadline: r.deadline ? formatDate(r.deadline) : null },
        campaignId: r.campaignId,
        invitationId: r.invitationId,
        clientId: r.clientId,
      });
      // Counts as contact, so the next reminder is spaced from it.
      if (id) {
        await tx`update app.invitations set last_reminder_at = now() where id = ${r.invitationId}`;
        queued++;
      }
    });
  }
  return queued;
}

/** Response reminders, only on weekdays between 9 am and 5 pm in each client's own timezone. */
async function queueReminders() {
  const candidates = await sql()<{ invitationId: string; clientId: string; businessName: string; timezone: string; campaignId: string; campaignName: string; deadline: string | null; periodStart: string; interval: number; max: number; remindersSent: number; contactName: string | null; contactEmail: string | null; lastContact: Date }[]>`
    select i.id as invitation_id, cl.id as client_id, cl.business_name, cl.timezone, c.id as campaign_id, c.name as campaign_name,
           c.response_deadline as deadline, c.period_start, c.reminder_interval_days as interval, c.max_reminders as max, i.reminders_sent,
           ct.full_name as contact_name, ct.email as contact_email, coalesce(i.last_reminder_at, i.sent_at) as last_contact
      from app.invitations i
      join app.campaigns c on c.id = i.campaign_id
      join app.campaign_participants p on p.id = i.participant_id
      join app.clients cl on cl.id = i.client_id
      left join app.requests r on r.participant_id = p.id
      left join lateral (select c2.full_name, c2.email from app.client_contacts c2
         where (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
            or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations and c2.email is not null)
         order by c2.is_primary desc limit 1) ct on true
     where c.status = 'active' and not c.reminders_paused and not p.is_excluded and not cl.is_archived
       and i.status = 'sent' and i.expires_at > now() and i.reminders_sent < c.max_reminders
       and coalesce(r.response_status, 'awaiting_response') in ('awaiting_response', 'in_progress')
       and coalesce(i.last_reminder_at, i.sent_at) <= now() - make_interval(days => c.reminder_interval_days)`;
  let queued = 0;
  for (const r of candidates) {
    if (!r.contactEmail) continue;
    const now = new Date();
    const localDay = todayIn(r.timezone);
    const lastDay = r.deadline ?? r.periodStart;
    if (localDay > lastDay) continue;
    if (!inClientBusinessHours(r.timezone, now)) continue;
    await withSystemTx({ type: "system" }, async (tx) => {
      const id = await enqueueEmail(tx, {
        kind: "reminder",
        dedupeKey: `reminder:${r.invitationId}:${r.remindersSent + 1}`,
        to: r.contactEmail!,
        toName: r.contactName,
        subject: `Reminder: do your phones need to change for ${r.campaignName}?`,
        params: { businessName: r.businessName, contactName: r.contactName, campaignName: r.campaignName, deadline: r.deadline ? formatDate(r.deadline) : null },
        campaignId: r.campaignId,
        invitationId: r.invitationId,
        clientId: r.clientId,
      });
      // Count it now so the next run doesn't re-select this invitation before the email goes out.
      if (id) await tx`update app.invitations set last_reminder_at = now() where id = ${r.invitationId}`;
      if (id) queued++;
    });
  }
  return queued;
}

async function staffRecipient() {
  const [s] = await sql()<{ staffNotificationEmail: string; configurationLeadDays: number; dailySummaryEnabled: boolean }[]>`
    select staff_notification_email, configuration_lead_days, daily_summary_enabled from app.settings where id = 1`;
  return s;
}

async function queueConfigurationReminders() {
  const s = await staffRecipient();
  if (!s?.staffNotificationEmail) return 0;
  const rows = await sql()<{ reference: string; businessName: string; closureStartsAt: Date; timezone: string; status: string }[]>`
    select r.reference, cl.business_name, r.closure_starts_at, cl.timezone, r.implementation_status as status
      from app.requests r join app.clients cl on cl.id = r.client_id
     where r.closure_starts_at between now() and now() + make_interval(days => ${s.configurationLeadDays})
       and r.implementation_status in ('awaiting_review', 'awaiting_clarification', 'ready_to_configure', 'assigned', 'configuration_in_progress')
     order by r.closure_starts_at`;
  if (!rows.length) return 0;
  const today = todayIn("Australia/Brisbane");
  await withSystemTx({ type: "system" }, (tx) =>
    enqueueEmail(tx, {
      kind: "configuration_reminder",
      dedupeKey: `config-reminder:${today}`,
      to: s.staffNotificationEmail,
      subject: `${rows.length} phone request${rows.length === 1 ? "" : "s"} close soon and aren't configured`,
      params: { count: rows.length, list: rows.map((r) => `${r.businessName} (${r.reference}) — closes ${formatInstant(r.closureStartsAt, r.timezone)}`).join("\n") },
    }),
  );
  return rows.length;
}

async function queueRestorationReminders() {
  const s = await staffRecipient();
  const tasks = await sql()<{ id: string; requestId: string; reference: string; businessName: string; dueAt: Date; timezone: string; assigneeEmail: string | null }[]>`
    select t.id, r.id as request_id, r.reference, cl.business_name, t.due_at, cl.timezone, sp.email as assignee_email
      from app.follow_up_tasks t join app.requests r on r.id = t.request_id join app.clients cl on cl.id = r.client_id
      left join app.staff_profiles sp on sp.id = t.assigned_to and sp.is_active
     where t.status = 'open' and t.due_at <= now() + interval '24 hours'`;
  let n = 0;
  for (const t of tasks) {
    const to = t.assigneeEmail ?? s?.staffNotificationEmail;
    if (!to) continue;
    await withSystemTx({ type: "system" }, (tx) =>
      enqueueEmail(tx, {
        kind: "restoration_reminder",
        dedupeKey: `restore:${t.id}`,
        to,
        subject: `Restore normal phones: ${t.businessName} (${t.reference})`,
        params: { businessName: t.businessName, reference: t.reference, requestId: t.requestId, due: formatInstant(t.dueAt, t.timezone) },
        requestId: t.requestId,
      }),
    );
    n++;
  }
  return n;
}

async function queueDailySummary() {
  const s = await staffRecipient();
  if (!s?.dailySummaryEnabled || !s.staffNotificationEmail) return "disabled";
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", hour: "numeric", hourCycle: "h23" }).format(now));
  if (hour < 7) return "too early";
  const today = localDate(now, "Australia/Brisbane");
  const [c] = await sql()<{ review: number; clarification: number; ready: number; closingSoon: number; outstanding: number; failed: number }[]>`
    select
      count(*) filter (where implementation_status = 'awaiting_review')::int as review,
      count(*) filter (where implementation_status = 'awaiting_clarification')::int as clarification,
      count(*) filter (where implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress'))::int as ready,
      count(*) filter (where closure_starts_at between now() and now() + interval '3 days' and implementation_status not in ('verified', 'completed', 'no_change_required', 'cancelled'))::int as closing_soon,
      (select count(*)::int from app.invitations i join app.campaigns c on c.id = i.campaign_id left join app.requests r on r.participant_id = i.participant_id
        where c.status = 'active' and i.status <> 'revoked' and (r.id is null or r.current_revision_id is null)) as outstanding,
      (select count(*)::int from app.email_outbox where status in ('failed', 'bounced') and updated_at > now() - interval '7 days') as failed
    from app.requests r join app.campaigns cp on cp.id = r.campaign_id where cp.status <> 'archived'`;
  const lines = [
    `${c.review} need review`,
    `${c.ready} ready to configure`,
    `${c.closingSoon} closing within 3 days and not yet verified`,
    `${c.clarification} waiting on client answers`,
    `${c.outstanding} clients yet to respond`,
    ...(c.failed ? [`${c.failed} email(s) failed in the last week`] : []),
  ];
  await withSystemTx({ type: "system" }, (tx) =>
    enqueueEmail(tx, {
      kind: "daily_summary",
      dedupeKey: `daily:${today}`,
      to: s.staffNotificationEmail,
      subject: `Phone Planner: ${c.review} to review, ${c.ready} to configure`,
      params: { headline: lines[0], lines },
    }),
  );
  return "queued";
}

async function cleanup() {
  const db = sql();
  const [rl] = await db<{ n: number }[]>`with d as (delete from app.rate_limits where window_start < now() - interval '1 day' returning 1) select count(*)::int as n from d`;
  const [cs] = await db<{ n: number }[]>`with d as (delete from app.client_sessions where expires_at < now() - interval '30 days' returning 1) select count(*)::int as n from d`;
  await db`delete from app.portal_challenges where expires_at < now() - interval '1 day'`;
  await db`delete from app.job_runs where started_at < now() - interval '90 days'`;
  const [settings] = await db<{ auditRetentionMonths: number }[]>`select audit_retention_months from app.settings where id = 1`;
  const audit = await db.begin(async (tx) => {
    await tx`select set_config('app.allow_audit_purge', 'on', true)`;
    const r = await tx<{ n: number }[]>`with d as (delete from app.audit_events where occurred_at < now() - make_interval(months => ${settings.auditRetentionMonths}) returning 1) select count(*)::int as n from d`;
    return r[0].n;
  });
  return { rateLimits: rl.n, sessions: cs.n, auditPurged: audit };
}
