import "server-only";
import { after } from "next/server";
import { decryptToken } from "../crypto";
import { sql } from "../db";
import { emailConfigured, env } from "../env";
import { logError } from "../http";
import { formatDate, localDate } from "../time";
import { renderCustomEmail, renderEmail } from "./templates";

type OutboxRow = {
  id: string;
  kind: string;
  toEmail: string;
  toName: string | null;
  subject: string;
  params: Record<string, unknown>;
  attempts: number;
  invitationId: string | null;
  requestId: string | null;
};

const MAX_ATTEMPTS = 5;
/** Emails that cannot be sent without a working personal link. */
const NEEDS_LINK = ["invitation", "reminder", "clarification_request", "holiday_notice", "review_reminder"];
/** Client emails that carry the personal link (so the client can come back and change things) when it still works. */
const OPTIONAL_LINK = ["submission_confirmation", "amendment_confirmation", "completion_confirmation"];

export function invitationLink(token: string) {
  return `${env().APP_BASE_URL}/r#k=${token}`;
}

/** Sends one email through Resend's HTTP API. The outbox id doubles as the idempotency key. */
async function sendViaResend(row: OutboxRow, content: { subject: string; html: string; text: string }, from: string, replyTo: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env().RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `outbox-${row.id}`,
    },
    body: JSON.stringify({
      from,
      to: [row.toName ? `${row.toName.replace(/[<>"]/g, "")} <${row.toEmail}>` : row.toEmail],
      reply_to: replyTo,
      subject: content.subject,
      html: content.html,
      text: content.text,
      headers: { "X-Entity-Ref-ID": row.id },
      tags: [{ name: "kind", value: row.kind }],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (!res.ok) throw Object.assign(new Error(body.message ?? `Resend returned ${res.status}`), { retryable: res.status >= 500 || res.status === 429 });
  return body.id ?? null;
}

/**
 * Processes due outbox rows. Rows are claimed with SKIP LOCKED so overlapping runs never send the
 * same email twice. Without an email provider configured, rows are marked "not_configured" — the
 * app never pretends an email was sent.
 */
export async function processOutbox(limit = 25): Promise<{ sent: number; failed: number; notConfigured: number; skipped: number }> {
  const db = sql();
  const stats = { sent: 0, failed: 0, notConfigured: 0, skipped: 0 };
  // Recover rows stuck in "sending" by a crashed run.
  await db`update app.email_outbox set status = 'queued' where status = 'sending' and updated_at < now() - interval '10 minutes'`;

  const rows = await db<OutboxRow[]>`
    update app.email_outbox o set status = 'sending', attempts = attempts + 1
     where o.id in (
       select id from app.email_outbox
        where status = 'queued' and next_attempt_at <= now()
        order by next_attempt_at
        limit ${limit}
        for update skip locked)
    returning o.id, o.kind, o.to_email, o.to_name, o.subject, o.params, o.attempts, o.invitation_id, o.request_id`;
  if (!rows.length) return stats;

  const [settings] = await db<{ companyName: string; supportEmail: string; supportPhone: string; emailFromName: string; emailFromAddress: string; emailReplyTo: string; reminderOpenAsNormal: boolean }[]>`
    select company_name, support_email, support_phone, email_from_name, email_from_address, email_reply_to, reminder_open_as_normal from app.settings where id = 1`;
  const configured = emailConfigured();
  const custom = new Map((await db<{ kind: string; subject: string; html: string }[]>`select kind, subject, html from app.email_templates where enabled`).map((t) => [t.kind, t]));

  for (const row of rows) {
    try {
      if (row.kind === "review_reminder") {
        const [pending] = await db<{ id: string }[]>`
          select r.id from app.requests r
          left join app.request_revisions v on v.id = r.current_revision_id
          join app.campaign_participants p on p.id = r.participant_id
          join app.invitations i on i.participant_id = p.id
          join app.campaigns c on c.id = p.campaign_id
          join app.clients cl on cl.id = p.client_id
          where r.id = ${row.requestId} and i.id = ${row.invitationId}
            and r.revision_count = ${Number(row.params.revisionNumber)}
            and (v.id is null or (r.draft - array['step','contactName','contactEmail','contactPhone'])
              is distinct from (v.payload - array['step','contactName','contactEmail','contactPhone']))
            and r.response_status <> 'withdrawn' and not p.is_excluded and not cl.is_archived
            and c.status in ('scheduled', 'active', 'paused') and not c.reminders_paused`;
        if (!pending) {
          await db`update app.email_outbox set status = 'cancelled', last_error = 'Review no longer pending' where id = ${row.id}`;
          stats.skipped++;
          continue;
        }
      }
      let link: string | null = null;
      let linkExpires: string | null = null;
      if (row.invitationId && (NEEDS_LINK.includes(row.kind) || OPTIONAL_LINK.includes(row.kind))) {
        const [inv] = await db<{ tokenCiphertext: string; status: string; expiresAt: Date; timezone: string; usable: boolean }[]>`
          select i.token_ciphertext, i.status, i.expires_at, cl.timezone,
                 (c.status not in ('draft', 'closed', 'archived') and not cl.is_archived) as usable
            from app.invitations i
            join app.clients cl on cl.id = i.client_id
            join app.campaigns c on c.id = i.campaign_id
           where i.id = ${row.invitationId}`;
        // Confirmations only offer the link if the portal would actually open with it today.
        const valid = inv && (inv.usable || NEEDS_LINK.includes(row.kind)) && inv.status !== "revoked" && inv.status !== "expired" && inv.expiresAt > new Date();
        if (valid) {
          link = invitationLink(decryptToken(inv.tokenCiphertext));
          linkExpires = formatDate(localDate(inv.expiresAt, inv.timezone));
        } else if (NEEDS_LINK.includes(row.kind)) {
          await db`update app.email_outbox set status = 'cancelled', last_error = 'Invitation no longer valid' where id = ${row.id}`;
          stats.skipped++;
          continue;
        }
      }
      let params = row.params;
      if (row.kind === "verification_code") {
        // The code is decrypted only now, for this one send. A code that is used, replaced or expired is never emailed.
        const challengeId = String(row.params.challengeId ?? "");
        const [ch] = await db<{ ciphertext: string | null }[]>`
          select code_ciphertext as ciphertext from app.portal_challenges
           where id = ${/^[0-9a-f-]{36}$/i.test(challengeId) ? challengeId : "00000000-0000-0000-0000-000000000000"}
             and consumed_at is null and closed_at is null and expires_at > now()`;
        if (!ch?.ciphertext) {
          await db`update app.email_outbox set status = 'cancelled', last_error = 'Code no longer valid' where id = ${row.id}`;
          stats.skipped++;
          continue;
        }
        params = { ...row.params, code: decryptToken(ch.ciphertext) };
      }
      const renderInput = { kind: row.kind, subject: row.subject, params, baseUrl: env().APP_BASE_URL, company: { name: settings.companyName, email: settings.supportEmail, phone: settings.supportPhone }, link, linkExpires, offerOpenAsNormal: settings.reminderOpenAsNormal };
      // An administrator's custom design wins when there is one; otherwise (or if it can't render) the built-in email is sent.
      const tpl = custom.get(row.kind);
      const content = (tpl && renderCustomEmail(renderInput, tpl)) || renderEmail(renderInput);
      if (!content) {
        await db`update app.email_outbox set status = 'failed', failed_at = now(), last_error = 'Template could not be rendered' where id = ${row.id}`;
        stats.failed++;
        continue;
      }
      if (!configured) {
        await db`update app.email_outbox set status = 'not_configured', last_error = 'Email provider not configured — not sent' where id = ${row.id}`;
        if (row.invitationId && (row.kind === "invitation" || row.kind === "reminder")) {
          await db`update app.invitations set status = 'not_sent' where id = ${row.invitationId} and status = 'queued'`;
        }
        stats.notConfigured++;
        continue;
      }
      const providerId = await sendViaResend(row, content, `${settings.emailFromName} <${settings.emailFromAddress}>`, settings.emailReplyTo);
      await db`update app.email_outbox set status = 'sent', sent_at = now(), provider_message_id = ${providerId}, last_error = null where id = ${row.id}`;
      // Once handed to the provider the plaintext code has no further use here.
      if (row.kind === "verification_code") await db`update app.portal_challenges set code_ciphertext = null where id = ${String(row.params.challengeId)}`;
      if (row.invitationId && (row.kind === "invitation" || row.kind === "reminder")) {
        await db`
          with u as (
            update app.invitations
               set status = case when status in ('not_sent', 'queued', 'delivery_failed') then 'sent'::app.invitation_status else status end,
                   sent_at = coalesce(sent_at, now()),
                   reminders_sent = reminders_sent + ${row.kind === "reminder" ? 1 : 0},
                   last_reminder_at = case when ${row.kind === "reminder"} then now() else last_reminder_at end
             where id = ${row.invitationId})
          insert into app.invitation_events (invitation_id, kind, detail) values (${row.invitationId}, 'sent', ${db.json({ email: row.kind })})`;
      }
      stats.sent++;
    } catch (e) {
      const retryable = (e as { retryable?: boolean }).retryable !== false;
      const giveUp = !retryable || row.attempts >= MAX_ATTEMPTS;
      const message = e instanceof Error ? e.message.slice(0, 300) : "Unknown error";
      await db`
        update app.email_outbox
           set status = ${giveUp ? "failed" : "queued"}::app.email_status,
               failed_at = case when ${giveUp} then now() else failed_at end,
               next_attempt_at = now() + make_interval(mins => ${Math.min(60, 2 ** row.attempts)}),
               last_error = ${message}
         where id = ${row.id}`;
      if (giveUp && row.invitationId && (row.kind === "invitation" || row.kind === "reminder")) {
        await db`update app.invitations set status = 'delivery_failed' where id = ${row.invitationId} and status in ('queued', 'not_sent')`;
      }
      logError("email.send", e);
      stats.failed++;
    }
  }
  return stats;
}

/** Sends queued emails right after the current response finishes, so staff don't wait for the schedule. */
export function dispatchOutboxSoon() {
  try {
    after(async () => {
      try {
        await processOutbox(25);
      } catch (e) {
        logError("email.dispatch", e);
      }
    });
  } catch {
    // Outside a request scope (tests/scripts): the scheduled job will pick the emails up.
  }
}
