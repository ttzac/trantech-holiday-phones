import "server-only";
import type { Tx } from "../db";

export type EmailKind =
  | "invitation"
  | "reminder"
  | "submission_confirmation"
  | "staff_new_request"
  | "clarification_request"
  | "amendment_confirmation"
  | "configuration_reminder"
  | "completion_confirmation"
  | "restoration_reminder"
  | "daily_summary"
  | "staff_invite"
  | "verification_code"
  | "support_ticket"
  | "holiday_notice"
  | "review_reminder";

export type EnqueueEmail = {
  kind: EmailKind;
  dedupeKey: string;
  to: string;
  toName?: string | null;
  subject: string;
  params?: Record<string, unknown>;
  campaignId?: string | null;
  invitationId?: string | null;
  requestId?: string | null;
  clientId?: string | null;
  createdBy?: string | null;
  sendAt?: Date | null;
};

/**
 * Adds an email to the transactional outbox inside the caller's transaction. The dedupe key makes
 * enqueueing idempotent, so retries and overlapping jobs can never queue the same email twice.
 * Params must never contain invitation tokens; links are rendered at send time.
 */
export async function enqueueEmail(tx: Tx, e: EnqueueEmail): Promise<string | null> {
  const rows = await tx<{ id: string }[]>`
    insert into app.email_outbox
      (kind, dedupe_key, to_email, to_name, subject, params, campaign_id, invitation_id, request_id, client_id, created_by, next_attempt_at)
    values
      (${e.kind}, ${e.dedupeKey}, ${e.to.toLowerCase()}, ${e.toName ?? null}, ${e.subject}, ${tx.json((e.params ?? {}) as never)},
       ${e.campaignId ?? null}, ${e.invitationId ?? null}, ${e.requestId ?? null}, ${e.clientId ?? null}, ${e.createdBy ?? null},
       ${e.sendAt ?? new Date()})
    on conflict (dedupe_key) do nothing
    returning id`;
  return rows[0]?.id ?? null;
}
