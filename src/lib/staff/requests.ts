import "server-only";
import { setStatusReason } from "../db";
import { enqueueEmail } from "../email/outbox";
import { asStaff, audit, type Staff } from "../auth/staff";
import { draftSchema } from "../portal/schema";
import { buildBrief } from "../requests/brief";
import { ticketSettings, ticketTimeline } from "../tickets/service";
import { describePeriod } from "../portal/presets";
import { formatInstant } from "../time";

export const REQUEST_VIEWS = {
  all: { label: "All" },
  mine: { label: "My work" },
  review: { label: "Needs review" },
  client: { label: "Awaiting client" },
  ready: { label: "Ready to configure" },
  upcoming: { label: "Closing soon" },
  configured: { label: "Configured" },
  completed: { label: "Completed" },
} as const;
export type RequestView = keyof typeof REQUEST_VIEWS;

export async function listRequests(staff: Staff, opts: { view: RequestView; q?: string; campaignId?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const size = 50;
  return asStaff(staff, async (tx) => {
    const where = {
      all: tx`true`,
      mine: tx`r.assigned_to = ${staff.id} and r.implementation_status not in ('completed', 'no_change_required', 'cancelled')`,
      review: tx`r.implementation_status = 'awaiting_review'`,
      client: tx`(r.response_status in ('awaiting_response', 'in_progress', 'amendment_requested') or r.implementation_status = 'awaiting_clarification')`,
      ready: tx`r.implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress')`,
      upcoming: tx`r.closure_starts_at between now() - interval '1 day' and now() + interval '14 days' and r.implementation_status not in ('verified', 'completed', 'no_change_required', 'cancelled')`,
      configured: tx`r.implementation_status in ('configured', 'verified')`,
      completed: tx`r.implementation_status in ('completed', 'no_change_required')`,
    }[opts.view];
    const q = opts.q?.trim();
    const rows = await tx<{
      id: string; reference: string; businessName: string; clientId: string; campaignName: string; campaignId: string; responseStatus: string; implementationStatus: string;
      closureStartsAt: Date | null; closureEndsAt: Date | null; timezone: string; assignedName: string | null; updatedAt: Date; riskFlags: string[]; needsReverification: boolean; revisionCount: number; operation: string | null; lastSubmittedAt: Date | null; unseen: boolean;
    }[]>`
      select r.id, r.reference, cl.business_name, cl.id as client_id, c.name as campaign_name, c.id as campaign_id, r.response_status, r.implementation_status,
             r.closure_starts_at, r.closure_ends_at, cl.timezone, sp.full_name as assigned_name, r.updated_at, r.risk_flags, r.needs_reverification, r.revision_count,
             rv.payload->>'operation' as operation, r.last_submitted_at, (r.revision_count > r.staff_seen_revision) as unseen
        from app.requests r
        join app.clients cl on cl.id = r.client_id
        join app.campaigns c on c.id = r.campaign_id
        left join app.staff_profiles sp on sp.id = r.assigned_to
        left join app.request_revisions rv on rv.id = r.current_revision_id
       where ${where}
         and c.status <> 'archived'
         ${opts.campaignId ? tx`and r.campaign_id = ${opts.campaignId}` : tx``}
         ${q ? tx`and (cl.business_name ilike ${"%" + q + "%"} or r.reference ilike ${"%" + q + "%"} or cl.maxo_reference ilike ${"%" + q + "%"})` : tx``}
       order by
         case when ${opts.view} = 'upcoming' then extract(epoch from r.closure_starts_at) end asc nulls last,
         case when r.implementation_status = 'awaiting_review' then 0
              when r.implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress', 'configured', 'verified') then 1
              when r.implementation_status in ('completed', 'no_change_required', 'cancelled') then 3 else 2 end,
         r.closure_starts_at asc nulls last, r.updated_at desc
       limit ${size + 1} offset ${(page - 1) * size}`;
    const counts = await tx<{ view: string; n: number }[]>`
      select 'review' as view, count(*)::int as n from app.requests r join app.campaigns c on c.id = r.campaign_id where c.status <> 'archived' and r.implementation_status = 'awaiting_review'
      union all select 'ready', count(*)::int from app.requests r join app.campaigns c on c.id = r.campaign_id where c.status <> 'archived' and r.implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress')
      union all select 'mine', count(*)::int from app.requests r where r.assigned_to = ${staff.id} and r.implementation_status not in ('completed', 'no_change_required', 'cancelled')
      union all select 'upcoming', count(*)::int from app.requests r where r.closure_starts_at between now() - interval '1 day' and now() + interval '14 days' and r.implementation_status not in ('verified', 'completed', 'no_change_required', 'cancelled')`;
    const [settings] = await tx<{ leadDays: number }[]>`select configuration_lead_days as lead_days from app.settings where id = 1`;
    const leadDays = settings?.leadDays ?? 3;
    return { rows: rows.slice(0, size), hasMore: rows.length > size, page, leadDays, counts: Object.fromEntries(counts.map((c) => [c.view, c.n])) as Record<string, number> };
  });
}

export async function getRequest(staff: Staff, id: string) {
  return asStaff(staff, async (tx) => {
    const [request] = await tx<{
      id: string; reference: string; responseStatus: string; implementationStatus: string; currentRevisionId: string | null; revisionCount: number;
      assignedTo: string | null; maxoReference: string | null; verificationNotes: string; outstandingActions: string; clarificationMessage: string | null; riskFlags: string[];
      needsReverification: boolean; closureStartsAt: Date | null; closureEndsAt: Date | null; verifiedAt: Date | null; completedAt: Date | null; firstSubmittedAt: Date | null; lastSubmittedAt: Date | null;
      draftUpdatedAt: Date | null; createdAt: Date; participantId: string; staffSeenRevision: number;
      clientId: string; businessName: string; timezone: string; jurisdiction: string; clientMaxo: string | null; clientNotes: string;
      campaignId: string; campaignName: string; campaignStatus: string;
    }[]>`
      select r.*, cl.id as client_id, cl.business_name, cl.timezone, cl.jurisdiction, cl.maxo_reference as client_maxo, cl.internal_notes as client_notes,
             c.id as campaign_id, c.name as campaign_name, c.status as campaign_status
        from app.requests r join app.clients cl on cl.id = r.client_id join app.campaigns c on c.id = r.campaign_id
       where r.id = ${id}`;
    if (!request) return null;
    const [revisions, checklist, notes, history, staffList, phoneSystems, locations, contacts, previous, followUps, invitation, emails, closurePeriods, tickets, ticketConfig] = await Promise.all([
      tx<{ id: string; revisionNumber: number; payload: unknown; greetingText: string; callOption: string; forwardNumber: string | null; isMaterialChange: boolean; submittedAt: Date; submittedBy: string }[]>`
        select id, revision_number, payload, greeting_text, call_option, forward_number, is_material_change, submitted_at, submitted_by from app.request_revisions where request_id = ${id} order by revision_number desc`,
      request.currentRevisionId
        ? tx<{ id: string; key: string; label: string; state: string; completedAt: Date | null; completedByName: string | null; note: string | null }[]>`
            select ci.id, ci.key, ci.label, ci.state, ci.completed_at, sp.full_name as completed_by_name, ci.note
              from app.checklist_items ci left join app.staff_profiles sp on sp.id = ci.completed_by
             where ci.revision_id = ${request.currentRevisionId} order by ci.sort_order`
        : Promise.resolve([]),
      tx<{ id: string; body: string; createdAt: Date; authorName: string }[]>`
        select n.id, n.body, n.created_at, sp.full_name as author_name from app.request_notes n join app.staff_profiles sp on sp.id = n.author_id where n.request_id = ${id} order by n.created_at desc`,
      tx<{ id: number; track: string; fromStatus: string | null; toStatus: string; actorType: string; actorName: string | null; reason: string | null; createdAt: Date }[]>`
        select h.id, h.track, h.from_status, h.to_status, h.actor_type, sp.full_name as actor_name, h.reason, h.created_at
          from app.status_history h left join app.staff_profiles sp on sp.id = h.actor_id where h.request_id = ${id} order by h.created_at desc limit 100`,
      tx<{ id: string; fullName: string; role: string }[]>`select id, full_name, role from app.staff_profiles where is_active and role in ('admin', 'technician') order by full_name`,
      tx<{ id: string; name: string; maxoReference: string | null; phoneNumbers: string[]; currentArrangement: string; locationId: string | null }[]>`
        select id, name, maxo_reference, phone_numbers, current_arrangement, location_id from app.phone_systems where client_id = ${request.clientId} and not is_archived order by name`,
      tx<{ id: string; name: string }[]>`select id, name from app.client_locations where client_id = ${request.clientId} and not is_archived order by name`,
      tx<{ fullName: string; email: string | null; phone: string | null; roleTitle: string | null; isPrimary: boolean }[]>`
        select full_name, email, phone, role_title, is_primary from app.client_contacts where client_id = ${request.clientId} order by is_primary desc, full_name`,
      tx<{ id: string; reference: string; campaignName: string; implementationStatus: string; greetingText: string | null; callOption: string | null; lastSubmittedAt: Date | null }[]>`
        select r.id, r.reference, c.name as campaign_name, r.implementation_status, rv.greeting_text, rv.call_option, r.last_submitted_at
          from app.requests r join app.campaigns c on c.id = r.campaign_id left join app.request_revisions rv on rv.id = r.current_revision_id
         where r.client_id = ${request.clientId} and r.id <> ${id} and r.current_revision_id is not null order by r.last_submitted_at desc limit 5`,
      tx<{ id: string; title: string; dueAt: Date; status: string; completedAt: Date | null }[]>`
        select id, title, due_at, status, completed_at from app.follow_up_tasks where request_id = ${id} order by due_at`,
      tx<{ id: string; status: string; sentAt: Date | null; firstInteractionAt: Date | null; passiveAccessCount: number }[]>`
        select id, status, sent_at, first_interaction_at, passive_access_count from app.invitations where participant_id = ${request.participantId} and status <> 'revoked'`,
      tx<{ kind: string; status: string; toEmail: string; createdAt: Date; sentAt: Date | null; lastError: string | null }[]>`
        select kind, status, to_email, created_at, sent_at, last_error from app.email_outbox where request_id = ${id} order by created_at desc limit 20`,
      request.currentRevisionId
        ? tx<{ kind: "closed" | "reduced_hours"; startsAt: Date; endsAt: Date; label: string | null }[]>`
            select kind, starts_at, ends_at, label from app.closure_periods where revision_id = ${request.currentRevisionId} order by starts_at`
        : Promise.resolve([]),
      tx<{ dedupeKey: string; status: string; sentAt: Date | null; createdAt: Date }[]>`
        select dedupe_key, status, sent_at, created_at from app.email_outbox where request_id = ${id} and kind = 'support_ticket' order by created_at`,
      ticketSettings(tx),
    ]);
    const current = revisions[0] ?? null;
    const previousRevision = revisions[1] ?? null;
    const prevParsed = previousRevision ? draftSchema.safeParse(previousRevision.payload) : null;
    const parsed = current ? draftSchema.safeParse(current.payload) : null;
    const ticketing = { ...ticketConfig, timeline: ticketTimeline(closurePeriods, ticketConfig, tickets, id) };
    return { request, revisions, current, draft: parsed?.success ? parsed.data : null, previousDraft: prevParsed?.success && previousRevision ? { draft: prevParsed.data, revisionNumber: previousRevision.revisionNumber, greetingText: previousRevision.greetingText } : null, checklist, notes, history, staffList, phoneSystems, locations, contacts, previous, followUps, invitation: invitation[0] ?? null, emails, ticketing };
  });
}

/** Plain-text configuration brief for pasting into Maxo notes or a ticket. */
export function configurationBrief(r: NonNullable<Awaited<ReturnType<typeof getRequest>>>): string {
  if (!r.draft) return "";
  return buildBrief({
    businessName: r.request.businessName,
    campaignName: r.request.campaignName,
    reference: r.request.reference,
    clientMaxo: r.request.clientMaxo,
    timezone: r.request.timezone,
    revisionNumber: r.current?.revisionNumber,
    greetingText: r.current?.greetingText,
    draft: r.draft,
    locations: r.locations,
    phoneSystems: r.phoneSystems,
  });
}

const STAFF_TRANSITIONS: Record<string, { to: string; label: string; tone?: "primary" | "danger" }[]> = {
  awaiting_review: [
    { to: "ready_to_configure", label: "Accept — ready to configure", tone: "primary" },
    { to: "no_change_required", label: "Confirm no change needed" },
  ],
  awaiting_clarification: [{ to: "ready_to_configure", label: "Clarified — ready to configure", tone: "primary" }],
  ready_to_configure: [{ to: "configuration_in_progress", label: "Start configuring", tone: "primary" }],
  assigned: [{ to: "configuration_in_progress", label: "Start configuring", tone: "primary" }, { to: "ready_to_configure", label: "Unassign" }],
  configuration_in_progress: [{ to: "configured", label: "Mark configured in Maxo", tone: "primary" }],
  configured: [{ to: "verified", label: "Mark verified", tone: "primary" }, { to: "configuration_in_progress", label: "Back to configuring" }],
  verified: [{ to: "completed", label: "Complete and notify client", tone: "primary" }, { to: "configuration_in_progress", label: "Back to configuring" }],
};
export function availableTransitions(status: string) {
  return STAFF_TRANSITIONS[status] ?? [];
}

export class WorkflowError extends Error {}

function friendlyDbError(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  if (/checklist|verified again|reason is required|invalid implementation transition|invalid response transition/.test(msg)) {
    throw new WorkflowError(
      msg.includes("checklist has not been created") ? "There's no checklist for this revision yet." :
      msg.includes("before marking configured") ? "Tick off (or mark not applicable) every configuration step first." :
      msg.includes("before verification") ? "Every checklist item must be done or not applicable before verifying." :
      msg.includes("verified again") ? "The client changed this request after verification. Verify it again first." :
      msg.includes("reason is required") ? "Give a reason for reopening." :
      "That status change isn't allowed from the current state.",
    );
  }
  throw e;
}

export async function transitionRequest(staff: Staff, id: string, to: string, reason: string | null) {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ implementationStatus: string; reference: string; clientId: string; businessName: string; currentRevisionId: string | null; campaignName: string; operation: string | null; contactEmail: string | null; contactName: string | null; timezone: string; invitationId: string | null }[]>`
      select r.implementation_status, r.reference, r.client_id, cl.business_name, r.current_revision_id, c.name as campaign_name,
             rv.payload->>'operation' as operation, rv.payload->>'contactEmail' as contact_email, rv.payload->>'contactName' as contact_name, cl.timezone,
             (select i.id from app.invitations i where i.participant_id = r.participant_id and i.status <> 'revoked' limit 1) as invitation_id
        from app.requests r join app.clients cl on cl.id = r.client_id join app.campaigns c on c.id = r.campaign_id
        left join app.request_revisions rv on rv.id = r.current_revision_id
       where r.id = ${id} for update of r`;
    if (!r) throw new WorkflowError("Request not found.");
    if (to === "no_change_required" && r.operation !== "normal") throw new WorkflowError("Only requests that say “open as normal” can be closed with no change.");
    await setStatusReason(tx, reason);
    try {
      await tx.savepoint((sp) => sp`
        update app.requests set implementation_status = ${to}::app.implementation_status,
          assigned_to = case when ${to} in ('configuration_in_progress') and assigned_to is null then ${staff.id}::uuid
                             when ${to} = 'ready_to_configure' then null else assigned_to end
        where id = ${id}`);
    } catch (e) {
      friendlyDbError(e);
    }
    if (to === "completed" && r.contactEmail) {
      const rv = await tx<{ payload: unknown }[]>`select payload from app.request_revisions where id = ${r.currentRevisionId}`;
      const d = draftSchema.safeParse(rv[0]?.payload);
      const summary = d.success ? d.data.periods.map((p) => `${p.label ? p.label + ": " : ""}${describePeriod(p, r.timezone)}`).join("\n") : "";
      await enqueueEmail(tx, {
        kind: "completion_confirmation",
        dedupeKey: `complete:${id}:${r.currentRevisionId}`,
        to: r.contactEmail,
        toName: r.contactName,
        subject: `Set up: your holiday phone arrangements (${r.reference})`,
        params: { reference: r.reference, businessName: r.businessName, summary, contactName: r.contactName },
        invitationId: r.invitationId,
        requestId: id,
        clientId: r.clientId,
        createdBy: staff.id,
      });
    }
    await audit(tx, `request.${to === "completed" ? "completed" : to === "verified" ? "verified" : "status_changed"}`, { type: "request", id, clientId: r.clientId }, `${r.reference}: ${r.implementationStatus} → ${to}`, { from: r.implementationStatus, to, reason });
  });
}

/** The team has opened this request, so what the client sent (or changed) no longer needs flagging. Changes nothing else. */
export async function markRequestSeen(staff: Staff, id: string) {
  return asStaff(staff, async (tx) => {
    await tx`update app.requests set staff_seen_revision = revision_count where id = ${id} and staff_seen_revision < revision_count`;
  });
}

export async function reopenRequest(staff: Staff, id: string, reason: string) {
  if (reason.trim().length < 3) throw new WorkflowError("Give a reason for reopening.");
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ implementationStatus: string; reference: string; clientId: string }[]>`select implementation_status, reference, client_id from app.requests where id = ${id} for update`;
    if (!r) throw new WorkflowError("Request not found.");
    const target = r.implementationStatus === "completed" ? "configuration_in_progress" : r.implementationStatus === "cancelled" || r.implementationStatus === "no_change_required" ? "awaiting_review" : null;
    if (!target) throw new WorkflowError("Only completed, cancelled or no-change requests can be reopened.");
    await setStatusReason(tx, reason.trim());
    try {
      await tx.savepoint((sp) => sp`update app.requests set implementation_status = ${target}::app.implementation_status where id = ${id}`);
    } catch (e) {
      friendlyDbError(e);
    }
    await audit(tx, "request.reopened", { type: "request", id, clientId: r.clientId }, `Reopened ${r.reference}`, { reason });
  });
}

export async function cancelRequest(staff: Staff, id: string, reason: string) {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ reference: string; clientId: string }[]>`select reference, client_id from app.requests where id = ${id}`;
    if (!r) throw new WorkflowError("Request not found.");
    await setStatusReason(tx, reason || "Cancelled by staff");
    try {
      await tx.savepoint((sp) => sp`update app.requests set implementation_status = 'cancelled' where id = ${id}`);
    } catch (e) {
      friendlyDbError(e);
    }
    await audit(tx, "request.cancelled", { type: "request", id, clientId: r.clientId }, `Cancelled ${r.reference}`, { reason });
  });
}

export async function requestClarification(staff: Staff, id: string, message: string) {
  if (message.trim().length < 5) throw new WorkflowError("Write the question you need the client to answer.");
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ reference: string; clientId: string; responseStatus: string; implementationStatus: string; contactEmail: string | null; contactName: string | null; invitationId: string | null; businessName: string }[]>`
      select r.reference, r.client_id, r.response_status, r.implementation_status, rv.payload->>'contactEmail' as contact_email, rv.payload->>'contactName' as contact_name,
             (select i.id from app.invitations i where i.participant_id = r.participant_id and i.status <> 'revoked') as invitation_id, cl.business_name
        from app.requests r join app.clients cl on cl.id = r.client_id left join app.request_revisions rv on rv.id = r.current_revision_id
       where r.id = ${id} for update of r`;
    if (!r) throw new WorkflowError("Request not found.");
    if (!["submitted", "amended"].includes(r.responseStatus)) throw new WorkflowError("You can only ask for detail on a submitted request.");
    await setStatusReason(tx, message.trim());
    try {
      await tx.savepoint((sp) => sp`
        update app.requests set response_status = 'amendment_requested', clarification_message = ${message.trim()},
          implementation_status = case when implementation_status = 'awaiting_clarification' then implementation_status else 'awaiting_clarification'::app.implementation_status end
        where id = ${id}`);
    } catch (e) {
      friendlyDbError(e);
    }
    if (r.contactEmail && r.invitationId) {
      await enqueueEmail(tx, {
        kind: "clarification_request",
        dedupeKey: `clarify:${id}:${Date.now()}`,
        to: r.contactEmail,
        toName: r.contactName,
        subject: `A question about your phone request ${r.reference}`,
        params: { reference: r.reference, message: message.trim(), contactName: r.contactName, businessName: r.businessName },
        requestId: id,
        invitationId: r.invitationId,
        clientId: r.clientId,
        createdBy: staff.id,
      });
    }
    await audit(tx, "request.clarification_requested", { type: "request", id, clientId: r.clientId }, `Asked ${r.businessName} for more detail on ${r.reference}`);
    return { emailed: Boolean(r.contactEmail && r.invitationId) };
  });
}

export async function assignRequest(staff: Staff, id: string, assignee: string | null) {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ reference: string; clientId: string; implementationStatus: string }[]>`select reference, client_id, implementation_status from app.requests where id = ${id} for update`;
    if (!r) throw new WorkflowError("Request not found.");
    const name = assignee ? (await tx<{ fullName: string }[]>`select full_name from app.staff_profiles where id = ${assignee} and is_active and role in ('admin', 'technician')`)[0]?.fullName : null;
    if (assignee && !name) throw new WorkflowError("Choose an active technician.");
    const moveTo = assignee && r.implementationStatus === "ready_to_configure" ? "assigned" : !assignee && r.implementationStatus === "assigned" ? "ready_to_configure" : null;
    await setStatusReason(tx, assignee ? `Assigned to ${name}` : "Unassigned");
    await tx`update app.requests set assigned_to = ${assignee}, implementation_status = coalesce(${moveTo}::app.implementation_status, implementation_status) where id = ${id}`;
    await audit(tx, "request.assigned", { type: "request", id, clientId: r.clientId }, assignee ? `Assigned ${r.reference} to ${name}` : `Unassigned ${r.reference}`);
  });
}

export async function setChecklistItem(staff: Staff, requestId: string, itemId: string, state: "pending" | "done" | "not_applicable") {
  return asStaff(staff, async (tx) => {
    const [item] = await tx<{ label: string; clientId: string; reference: string; current: boolean; implementationStatus: string }[]>`
      select ci.label, r.client_id, r.reference, ci.revision_id = r.current_revision_id as current, r.implementation_status
        from app.checklist_items ci join app.requests r on r.id = ci.request_id where ci.id = ${itemId} and ci.request_id = ${requestId}`;
    if (!item) throw new WorkflowError("Checklist item not found.");
    if (!item.current) throw new WorkflowError("This checklist belongs to an older revision.");
    if (["completed", "cancelled", "no_change_required"].includes(item.implementationStatus)) throw new WorkflowError("Reopen the request before changing its checklist.");
    await tx`update app.checklist_items set state = ${state}::app.checklist_state where id = ${itemId}`;
    await audit(tx, "request.checklist_updated", { type: "request", id: requestId, clientId: item.clientId }, `${item.reference}: “${item.label}” → ${state.replace("_", " ")}`);
  });
}

export async function saveImplementationDetails(staff: Staff, id: string, input: { maxoReference: string; verificationNotes: string; outstandingActions: string }) {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ reference: string; clientId: string }[]>`
      update app.requests set maxo_reference = ${input.maxoReference.trim() || null}, verification_notes = ${input.verificationNotes.trim()}, outstanding_actions = ${input.outstandingActions.trim()}
       where id = ${id} returning reference, client_id`;
    if (!r) throw new WorkflowError("Request not found.");
    await audit(tx, "request.details_updated", { type: "request", id, clientId: r.clientId }, `Updated Maxo details on ${r.reference}`);
  });
}

export async function addNote(staff: Staff, id: string, body: string) {
  if (!body.trim()) throw new WorkflowError("Write a note first.");
  return asStaff(staff, async (tx) => {
    await tx`insert into app.request_notes (request_id, author_id, body) values (${id}, ${staff.id}, ${body.trim().slice(0, 4000)})`;
  });
}

export async function addRestoreTask(staff: Staff, id: string) {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ closureEndsAt: Date | null; reference: string; clientId: string; assignedTo: string | null; timezone: string }[]>`
      select r.closure_ends_at, r.reference, r.client_id, r.assigned_to, cl.timezone from app.requests r join app.clients cl on cl.id = r.client_id where r.id = ${id}`;
    if (!r?.closureEndsAt) throw new WorkflowError("This request has no closure end time.");
    await tx`
      insert into app.follow_up_tasks (request_id, kind, title, due_at, assigned_to)
      values (${id}, 'restore_normal', ${`Restore normal operation (${formatInstant(r.closureEndsAt, r.timezone)})`}, ${r.closureEndsAt}, ${r.assignedTo ?? staff.id})
      on conflict (request_id, kind, due_at) do nothing`;
    await audit(tx, "request.follow_up_created", { type: "request", id, clientId: r.clientId }, `Added restore-to-normal task on ${r.reference}`);
  });
}

export async function completeFollowUp(staff: Staff, requestId: string, taskId: string, status: "done" | "cancelled") {
  return asStaff(staff, async (tx) => {
    await tx`update app.follow_up_tasks set status = ${status}, completed_by = ${staff.id}, completed_at = now() where id = ${taskId} and request_id = ${requestId}`;
    await audit(tx, "request.follow_up_closed", { type: "request", id: requestId }, `Follow-up marked ${status}`);
  });
}
