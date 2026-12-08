import "server-only";
import { sql } from "../db";
import { draftSchema } from "./schema";
import type { PortalRequestRow } from "./request-types";

type Raw = {
  reference: string;
  campaignName: string;
  campaignKind: string;
  campaignPeriodStart: string;
  campaignPeriodEnd: string;
  current: boolean;
  responseStatus: string;
  implementationStatus: string;
  submittedAt: Date | null;
  revisionNumber: number | null;
  payload: unknown;
  timezone: string;
};

/**
 * Every request of the session's own client, for "My requests" and "Request history".
 * Scoped ONLY by the session's clientId / participantId (never taken from the browser).
 * Selects just what the client may see: no clarification text, staff notes, tickets or internal ids.
 * Requests nobody has submitted are hidden unless they are the session's own.
 */
export async function loadRequestRows(session: { clientId: string; participantId: string }): Promise<PortalRequestRow[]> {
  const rows = await sql()<Raw[]>`
    select q.reference,
           c.name as campaign_name,
           c.kind::text as campaign_kind,
           c.period_start as campaign_period_start,
           c.period_end as campaign_period_end,
           (q.participant_id = ${session.participantId}) as current,
           q.response_status::text as response_status,
           q.implementation_status::text as implementation_status,
           coalesce(r.submitted_at, q.last_submitted_at) as submitted_at,
           r.revision_number,
           r.payload,
           cl.timezone
      from app.requests q
      join app.campaigns c on c.id = q.campaign_id
      join app.clients cl on cl.id = q.client_id
      left join app.request_revisions r on r.id = q.current_revision_id
     where q.client_id = ${session.clientId}
       and (q.participant_id = ${session.participantId} or q.current_revision_id is not null)
     order by (q.participant_id = ${session.participantId}) desc, c.period_start desc, q.created_at desc
     limit 100`;

  return rows.map((r) => {
    const parsed = r.payload ? draftSchema.safeParse(r.payload) : null;
    return {
      reference: r.reference,
      campaignName: r.campaignName,
      campaignKind: r.campaignKind,
      campaignPeriodStart: String(r.campaignPeriodStart),
      campaignPeriodEnd: String(r.campaignPeriodEnd),
      current: r.current,
      responseStatus: r.responseStatus,
      implementationStatus: r.implementationStatus,
      submittedAt: r.submittedAt ? new Date(r.submittedAt).toISOString() : null,
      revisionNumber: r.revisionNumber,
      submittedDraft: parsed?.success ? parsed.data : null,
      timezone: r.timezone,
    };
  });
}
