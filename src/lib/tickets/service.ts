import "server-only";
import { sql, withSystemTx, type Tx } from "../db";
import { enqueueEmail } from "../email/outbox";
import { IMPLEMENTATION_STATUS } from "../labels";
import { draftSchema, type Draft } from "../portal/schema";
import { buildBrief } from "../requests/brief";
import { formatInstant, formatTime, timezoneAbbreviation } from "../time";
import { dueTicketEvents, ticketEvents, type TicketEvent, type TicketPeriod, type TicketType } from "./schedule";

/**
 * Support tickets are emails to the support mailbox, which turns each into a helpdesk ticket.
 * Raised when a client submits or materially changes a request, and on a timer before each Maxo change
 * is due. Every ticket has a deterministic dedupe key, so the job can run as often as it likes.
 * The brief is written into the ticket when it is queued, so it reflects the revision current at that moment.
 */

export type TicketSettings = { enabled: boolean; email: string; onSubmission: boolean; activationLeadHours: number; restoreLeadHours: number };

export async function ticketSettings(tx: Tx | ReturnType<typeof sql>): Promise<TicketSettings> {
  const [s] = await tx<{ supportTicketsEnabled: boolean; supportTicketEmail: string; ticketOnSubmission: boolean; ticketActivationLeadHours: number; ticketRestoreLeadHours: number }[]>`
    select support_tickets_enabled, support_ticket_email, ticket_on_submission, ticket_activation_lead_hours, ticket_restore_lead_hours from app.settings where id = 1`;
  return {
    enabled: Boolean(s?.supportTicketsEnabled && s.supportTicketEmail),
    email: s?.supportTicketEmail ?? "",
    onSubmission: s?.ticketOnSubmission ?? true,
    activationLeadHours: s?.ticketActivationLeadHours ?? 24,
    restoreLeadHours: s?.ticketRestoreLeadHours ?? 24,
  };
}

type PeriodRow = TicketPeriod & { dailyOpen: string | null; dailyClose: string | null };
type TicketContext = {
  id: string; reference: string; implementationStatus: string; responseStatus: string; clientId: string; campaignId: string;
  businessName: string; timezone: string; campaignName: string; assignedName: string | null; revisionNumber: number | null;
  draft: Draft | null; brief: string; periods: PeriodRow[];
};

async function loadContext(tx: Tx, requestId: string): Promise<TicketContext | null> {
  const [r] = await tx<{
    id: string; reference: string; implementationStatus: string; responseStatus: string; clientId: string; campaignId: string; currentRevisionId: string | null;
    businessName: string; timezone: string; clientMaxo: string | null; campaignName: string; assignedName: string | null;
    revisionNumber: number | null; payload: unknown; greetingText: string | null;
  }[]>`
    select r.id, r.reference, r.implementation_status, r.response_status, r.client_id, r.campaign_id, r.current_revision_id,
           cl.business_name, cl.timezone, cl.maxo_reference as client_maxo, c.name as campaign_name, sp.full_name as assigned_name,
           rv.revision_number, rv.payload, rv.greeting_text
      from app.requests r
      join app.clients cl on cl.id = r.client_id
      join app.campaigns c on c.id = r.campaign_id
      left join app.staff_profiles sp on sp.id = r.assigned_to
      left join app.request_revisions rv on rv.id = r.current_revision_id
     where r.id = ${requestId}`;
  if (!r?.currentRevisionId) return null;
  const parsed = draftSchema.safeParse(r.payload);
  const draft = parsed.success ? parsed.data : null;
  const [periods, locations, phoneSystems] = await Promise.all([
    tx<PeriodRow[]>`select kind, starts_at, ends_at, label, daily_open, daily_close from app.closure_periods where revision_id = ${r.currentRevisionId} order by starts_at`,
    tx<{ id: string; name: string }[]>`select id, name from app.client_locations where client_id = ${r.clientId} and not is_archived order by name`,
    tx<{ id: string; name: string; maxoReference: string | null }[]>`select id, name, maxo_reference from app.phone_systems where client_id = ${r.clientId} and not is_archived order by name`,
  ]);
  const brief = draft
    ? buildBrief({ businessName: r.businessName, campaignName: r.campaignName, reference: r.reference, clientMaxo: r.clientMaxo, timezone: r.timezone, revisionNumber: r.revisionNumber, greetingText: r.greetingText, draft, locations, phoneSystems })
    : "";
  return { ...r, draft, brief, periods };
}

const NOT_YET_CONFIGURED = ["not_started", "awaiting_review", "awaiting_clarification", "ready_to_configure", "assigned", "configuration_in_progress"];

function when(at: Date, tz: string) {
  return `${formatInstant(at, tz)} ${timezoneAbbreviation(tz, at)}`;
}

function describe(p: PeriodRow, tz: string) {
  const range = `${when(p.startsAt, tz)} until ${when(p.endsAt, tz)}`;
  if (p.kind === "reduced_hours") return `Reduced hours${p.label ? ` (${p.label})` : ""}: ${range}${p.dailyOpen && p.dailyClose ? `, open ${formatTime(p.dailyOpen.slice(0, 5))} to ${formatTime(p.dailyClose.slice(0, 5))} each day` : ""}`;
  return `Closed${p.label ? ` (${p.label})` : ""}: ${range}`;
}

function changeFor(type: TicketType, ctx: TicketContext, period: PeriodRow) {
  const name = ctx.businessName;
  if (type === "restore") return { action: `Return ${name}'s phones to normal operation in Maxo`, detail: `The closure ends. ${describe(period, ctx.timezone)}.` };
  if (type === "switch")
    return {
      action: period.kind === "reduced_hours" ? `Switch ${name} from closed to the reduced-hours schedule in Maxo` : `Switch ${name} from reduced hours to closed in Maxo`,
      detail: describe(period, ctx.timezone),
    };
  return {
    action: period.kind === "reduced_hours" ? `Put ${name} on the reduced-hours schedule in Maxo` : `Put ${name}'s phones into holiday (closed) mode in Maxo`,
    detail: describe(period, ctx.timezone),
  };
}

function subjectFor(type: TicketType | "new" | "amended", ctx: TicketContext, dueAt?: Date) {
  const tag = `${ctx.businessName} (${ctx.reference})`;
  switch (type) {
    case "new":
      return `Phone Planner: set up holiday phones for ${tag}`;
    case "amended":
      return `Phone Planner: CHANGED holiday phones for ${tag}`;
    case "activate":
      return `Phone Planner: activate in Maxo by ${when(dueAt!, ctx.timezone)}: ${tag}`;
    case "switch":
      return `Phone Planner: switch schedule in Maxo at ${when(dueAt!, ctx.timezone)}: ${tag}`;
    case "restore":
      return `Phone Planner: restore normal phones by ${when(dueAt!, ctx.timezone)}: ${tag}`;
  }
}

function baseParams(ctx: TicketContext) {
  return {
    reference: ctx.reference,
    businessName: ctx.businessName,
    campaignName: ctx.campaignName,
    requestId: ctx.id,
    statusLabel: IMPLEMENTATION_STATUS[ctx.implementationStatus]?.label ?? ctx.implementationStatus,
    notConfigured: NOT_YET_CONFIGURED.includes(ctx.implementationStatus),
    assignedName: ctx.assignedName,
    revisionNumber: ctx.revisionNumber,
    brief: ctx.brief,
  };
}

function eventsFor(ctx: TicketContext, s: TicketSettings): (TicketEvent & { period: PeriodRow })[] {
  return ticketEvents(ctx.periods, s) as (TicketEvent & { period: PeriodRow })[];
}

const dedupe = (requestId: string, key: string) => `ticket:${requestId}:${key}`;

/**
 * Called inside the client's submit transaction. Raises a "set up" or "changed" ticket, and takes back
 * timed tickets the change made wrong: queued ones are cancelled; already-sent ones are listed in the
 * "changed" ticket so nobody acts on them.
 */
export async function enqueueSubmissionTicket(tx: Tx, requestId: string, o: { revisionId: string; firstSubmission: boolean; material: boolean; now?: Date }) {
  const s = await ticketSettings(tx);
  if (!s.enabled) return null;
  if (!o.firstSubmission && !o.material) return null; // contact details only: nothing changes in Maxo
  const ctx = await loadContext(tx, requestId);
  if (!ctx) return null;
  const now = o.now ?? new Date();
  const keys = new Set(eventsFor(ctx, s).map((e) => dedupe(requestId, e.key)));

  const earlier = await tx<{ id: string; dedupeKey: string; status: string; subject: string; dueAt: string | null }[]>`
    select id, dedupe_key, status, subject, params->>'dueAt' as due_at from app.email_outbox
     where request_id = ${requestId} and kind = 'support_ticket' and params ? 'eventKey' and status <> 'cancelled'
       and dedupe_key not like '%:superseded:%'`;
  const obsolete: string[] = [];
  let helpdeskHasIt = false;
  for (const e of earlier) {
    if (keys.has(e.dedupeKey)) {
      // A still-valid ticket the helpdesk already received now carries an out-of-date brief.
      if (["sending", "sent", "delivered"].includes(e.status)) helpdeskHasIt = true;
      continue;
    }
    if (e.status === "queued") {
      // Free the dedupe key, so the same change at the same time can be ticketed again if the client changes back.
      await tx`update app.email_outbox set status = 'cancelled', last_error = 'Superseded by a client change', dedupe_key = dedupe_key || ':cancelled:' || id where id = ${e.id} and status = 'queued'`;
    } else {
      // Only a ticket the provider accepted exists in the helpdesk; never claim one that wasn't sent.
      if (["sending", "sent", "delivered"].includes(e.status) && (!e.dueAt || new Date(e.dueAt) > now)) obsolete.push(e.subject);
      await tx`update app.email_outbox set dedupe_key = dedupe_key || ':superseded:' || id where id = ${e.id}`;
    }
  }

  // Waiting for the lead window: stay quiet about changes made well ahead, unless the helpdesk already holds a ticket that is now wrong.
  if (!s.onSubmission && !obsolete.length && !helpdeskHasIt) return null;
  const type = o.firstSubmission ? "new" : "amended";
  const upcoming = eventsFor(ctx, s).filter((e) => e.dueAt > now);
  return enqueueEmail(tx, {
    kind: "support_ticket",
    dedupeKey: `ticket:${requestId}:${type}:${o.revisionId}`,
    to: s.email,
    subject: subjectFor(type, ctx),
    params: {
      ...baseParams(ctx),
      ticketType: type,
      obsolete,
      schedule: upcoming.map((e) => `${e.type === "restore" ? "Restore normal" : e.type === "switch" ? "Switch schedule" : "Activate"} by ${when(e.dueAt, ctx.timezone)} (ticket raised ${when(e.sendAt < now ? now : e.sendAt, ctx.timezone)})`),
    },
    requestId,
    clientId: ctx.clientId,
    campaignId: ctx.campaignId,
  });
}

/** The scheduled job's step: raise every timed ticket whose time has come. */
export async function queueDueTickets(now = new Date()) {
  const s = await ticketSettings(sql());
  if (!s.enabled) return "disabled";
  const candidates = await sql()<{ id: string }[]>`
    select distinct r.id
      from app.requests r
      join app.closure_periods p on p.revision_id = r.current_revision_id
      join app.campaigns c on c.id = r.campaign_id
      join app.clients cl on cl.id = r.client_id
     where r.response_status <> 'withdrawn'
       and r.implementation_status not in ('no_change_required', 'cancelled')
       and c.status <> 'archived' and not cl.is_archived
       and ((p.starts_at > ${now} and p.starts_at <= ${now}::timestamptz + make_interval(hours => ${s.activationLeadHours}))
         or (p.ends_at > ${now} and p.ends_at <= ${now}::timestamptz + make_interval(hours => ${s.restoreLeadHours})))`;
  let queued = 0;
  for (const c of candidates) {
    await withSystemTx({ type: "system" }, async (tx) => {
      const ctx = await loadContext(tx, c.id);
      if (!ctx) return;
      for (const e of dueTicketEvents(eventsFor(ctx, s), now)) {
        const change = changeFor(e.type, ctx, e.period as PeriodRow);
        const id = await enqueueEmail(tx, {
          kind: "support_ticket",
          dedupeKey: dedupe(ctx.id, e.key),
          to: s.email,
          subject: subjectFor(e.type, ctx, e.dueAt),
          params: {
            ...baseParams(ctx),
            ticketType: e.type,
            eventKey: e.key,
            dueAt: e.dueAt.toISOString(),
            due: when(e.dueAt, ctx.timezone),
            action: change.action,
            detail: change.detail,
            hoursLeft: Math.max(0, Math.round((e.dueAt.getTime() - now.getTime()) / 3_600_000)),
          },
          requestId: ctx.id,
          clientId: ctx.clientId,
          campaignId: ctx.campaignId,
        });
        if (id) queued++;
      }
    });
  }
  return queued;
}

/** What the request page shows: each upcoming or past Maxo change and the ticket for it. */
export function ticketTimeline(
  periods: TicketPeriod[],
  s: Pick<TicketSettings, "activationLeadHours" | "restoreLeadHours">,
  tickets: { dedupeKey: string; status: string; sentAt: Date | null; createdAt: Date }[],
  requestId: string,
  now = new Date(),
) {
  return ticketEvents(periods, s).map((e) => {
    const ticket = tickets.find((x) => x.dedupeKey === dedupe(requestId, e.key)) ?? null;
    const phase = ticket ? "ticketed" : e.dueAt <= now ? "missed" : e.sendAt <= now ? "due" : "scheduled";
    return { ...e, ticket, phase } as const;
  });
}
