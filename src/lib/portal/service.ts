import "server-only";
import { generateReference, generateToken, hashToken, isWellFormedToken } from "../crypto";
import { sql, withSystemTx, isPgError, type Tx } from "../db";
import { enqueueEmail } from "../email/outbox";
import { checkForwardingNumber } from "../phone";
import { checklistFor } from "../requests/checklist";
import { enqueueSubmissionTicket } from "../tickets/service";
import { todayIn, localDate, addDays } from "../time";
import { turnstileMode } from "../env";
import { captchaSiteKey } from "../turnstile";
import { GREETING_AUDIO_MAX_BYTES, sniffAudio, type AudioType } from "./audio";
import { draftSchema, emptyDraft, isMaterialChange, draftNeedsGreeting, validateForSubmit, type Draft, type ValidationIssue } from "./schema";

const SESSION_DAYS = 30;

export type Meta = { fingerprint: string };

export type InvitationState = "ok" | "invalid" | "expired" | "revoked" | "closed";

export type InvitationRow = {
  id: string;
  participantId: string;
  campaignId: string;
  clientId: string;
  status: string;
  expiresAt: Date;
  replacedBy: string | null;
  campaignStatus: string;
  campaignName: string;
  responseDeadline: string | null;
  businessName: string;
  clientArchived: boolean;
};

export function invitationState(row: InvitationRow | undefined): InvitationState {
  if (!row) return "invalid";
  if (row.status === "revoked") return "revoked";
  if (row.clientArchived) return "closed";
  if (row.campaignStatus === "archived" || row.campaignStatus === "closed" || row.campaignStatus === "draft") return "closed";
  if (row.status === "expired" || row.expiresAt.getTime() < Date.now()) return "expired";
  return "ok";
}

export async function findInvitation(tx: Tx | ReturnType<typeof sql>, token: string): Promise<InvitationRow | undefined> {
  const [row] = await tx<InvitationRow[]>`
    select i.id, i.participant_id, i.campaign_id, i.client_id, i.status, i.expires_at, i.replaced_by,
           c.status as campaign_status, c.name as campaign_name, c.response_deadline,
           cl.business_name, cl.is_archived as client_archived
      from app.invitations i
      join app.campaigns c on c.id = i.campaign_id
      join app.clients cl on cl.id = i.client_id
     where i.token_hash = ${hashToken(token, "invitation")}`;
  return row;
}

export type VerifiedContact = { fullName: string | null; email: string; phone: string | null };

/**
 * The person who proved they hold the invitation: the contact the verification code is emailed to
 * (the invitation's recipient, else the primary contact). Their details come from the client record,
 * never from the browser, and are what the confirmation email and the request's contact line use.
 */
export async function verifiedContact(tx: Tx | ReturnType<typeof sql>, participantId: string): Promise<VerifiedContact | undefined> {
  const [contact] = await tx<VerifiedContact[]>`
    select c2.full_name, c2.email, c2.phone
      from app.campaign_participants p
      join app.client_contacts c2 on
           (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
        or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations)
     where p.id = ${participantId} and c2.email is not null
     order by c2.is_primary desc, c2.created_at
     limit 1`;
  return contact;
}

export async function supportContact() {
  const [s] = await sql()<{ companyName: string; supportEmail: string; supportPhone: string }[]>`
    select company_name, support_email, support_phone from app.settings where id = 1`;
  return s;
}

/**
 * Passive lookup used to show the landing page. Records "passive access" only — link scanners and
 * previews end here. Nothing about the request's status changes.
 */
export async function previewInvitation(token: string, meta: Meta) {
  const support = await supportContact();
  if (!isWellFormedToken(token)) return { state: "invalid" as const, support };
  const row = await findInvitation(sql(), token);
  const state = invitationState(row);
  if (row) {
    await sql()`
      with u as (
        update app.invitations
           set passive_access_count = passive_access_count + 1,
               first_passive_access_at = coalesce(first_passive_access_at, now()),
               last_passive_access_at = now()
         where id = ${row.id}
      )
      insert into app.invitation_events (invitation_id, kind, detail, client_fingerprint)
      values (${row.id}, 'passive_access', ${sql().json({ state })}, ${meta.fingerprint})`;
  }
  if (state !== "ok" || !row) return { state, support, replaced: Boolean(row?.replacedBy) };
  return {
    state,
    support,
    businessName: row.businessName,
    campaignName: row.campaignName,
    responseDeadline: row.responseDeadline,
    // Public by design; served from here so it never needs a NEXT_PUBLIC_ variable. Null = no widget (local dev only).
    captchaSiteKey: captchaSiteKey(),
    verificationAvailable: turnstileMode() !== "unavailable",
  };
}

/**
 * Opens a narrowly scoped session bound to one invitation. This is the only place a client session
 * is created, and its only caller is `confirmVerification` (verification.ts), which has just checked
 * the emailed code inside the same transaction. Nothing else may call it.
 */
export async function openSession(tx: Tx, row: InvitationRow, meta: Meta): Promise<{ sessionToken: string; maxAge: number }> {
  const sessionToken = generateToken();
  const expires = new Date(Math.min(row.expiresAt.getTime(), Date.now() + SESSION_DAYS * 86_400_000));
  await tx`
    insert into app.client_sessions (invitation_id, session_hash, expires_at)
    values (${row.id}, ${hashToken(sessionToken, "session")}, ${expires})`;
  await tx`
    update app.invitations
       set first_interaction_at = coalesce(first_interaction_at, now()), last_interaction_at = now()
     where id = ${row.id}`;
  await tx`
    insert into app.invitation_events (invitation_id, kind, client_fingerprint)
    values (${row.id}, 'interaction', ${meta.fingerprint}), (${row.id}, 'session_started', ${meta.fingerprint})`;
  await ensureRequest(tx, row);
  return { sessionToken, maxAge: Math.floor((expires.getTime() - Date.now()) / 1000) };
}

async function ensureRequest(tx: Tx, inv: { participantId: string; campaignId: string; clientId: string }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await tx.savepoint(
        (sp) => sp`
          insert into app.requests (reference, participant_id, campaign_id, client_id)
          values (${generateReference()}, ${inv.participantId}, ${inv.campaignId}, ${inv.clientId})
          on conflict (participant_id) do nothing`,
      );
      return;
    } catch (e) {
      if (!isPgError(e, "23505")) throw e; // retry only on a (vanishingly rare) reference collision
    }
  }
  throw new Error("Could not allocate a request reference");
}

type SessionRow = {
  sessionId: string;
  invitationId: string;
  participantId: string;
  campaignId: string;
  clientId: string;
};

/** Resolves a client session cookie. Revoking or expiring the invitation ends every session at once. */
export async function resolveSession(sessionToken: string | undefined): Promise<SessionRow | null> {
  if (!sessionToken || !isWellFormedToken(sessionToken)) return null;
  const [row] = await sql()<SessionRow[]>`
    update app.client_sessions s
       set last_seen_at = now()
      from app.invitations i, app.campaigns c, app.clients cl
     where s.session_hash = ${hashToken(sessionToken, "session")}
       and i.id = s.invitation_id and c.id = i.campaign_id and cl.id = i.client_id
       and s.revoked_at is null and s.expires_at > now()
       and i.status <> 'revoked' and i.status <> 'expired' and i.expires_at > now()
       and c.status in ('scheduled', 'active', 'paused') and not cl.is_archived
    returning s.id as session_id, i.id as invitation_id, i.participant_id, i.campaign_id, i.client_id`;
  return row ?? null;
}

/** Queue one reminder per unsent revision when a verified client leaves review. */
export async function queueReviewReminder(s: SessionRow, revisionNumber: number) {
  await withSystemTx({ type: "client", id: s.invitationId }, async (tx) => {
    const [request] = await tx<{ id: string; reference: string }[]> `
      select r.id, r.reference from app.requests r
      join app.campaign_participants p on p.id = r.participant_id
      where r.participant_id = ${s.participantId} and r.revision_count = ${revisionNumber}
        and not p.is_excluded and r.response_status <> 'withdrawn'
      for update of r`;
    if (!request) return;
    const contact = await verifiedContact(tx, s.participantId);
    if (!contact) return;
    await enqueueEmail(tx, {
      kind: "review_reminder",
      dedupeKey: "review-reminder:" + request.id + ":" + revisionNumber,
      to: contact.email,
      toName: contact.fullName,
      subject: "Your phone arrangements are still waiting to be sent",
      params: { reference: request.reference, contactName: contact.fullName, revisionNumber },
      requestId: request.id,
      invitationId: s.invitationId,
      campaignId: s.campaignId,
      clientId: s.clientId,
      sendAt: new Date(Date.now() + 5 * 60_000),
    });
  });
}

export async function endSession(sessionToken: string | undefined) {
  if (!sessionToken || !isWellFormedToken(sessionToken)) return;
  await sql()`update app.client_sessions set revoked_at = now() where session_hash = ${hashToken(sessionToken, "session")} and revoked_at is null`;
}

export type PortalContext = Awaited<ReturnType<typeof loadPortal>>;

/** Everything the client portal needs, strictly scoped to the session's invitation. */
export async function loadPortal(s: SessionRow) {
  const db = sql();
  const [[client], [campaign], [request], [participant], support, contact] = await Promise.all([
    db<{ businessName: string; timezone: string; jurisdiction: string; holidayRegion: string | null; preferredTemplateId: string | null }[]>`
      select business_name, timezone, jurisdiction, holiday_region, preferred_template_id from app.clients where id = ${s.clientId}`,
    db<{ id: string; name: string; kind: string; periodStart: string; periodEnd: string; responseDeadline: string | null; introMessage: string; holidayPhrase: string; defaultTemplateId: string | null }[]>`
      select id, name, kind, period_start, period_end, response_deadline, intro_message, holiday_phrase, default_template_id
        from app.campaigns where id = ${s.campaignId}`,
    db<{ id: string; reference: string; responseStatus: string; implementationStatus: string; draft: unknown; draftVersion: number; currentRevisionId: string | null; lastSubmittedAt: Date | null; clarificationMessage: string | null }[]>`
      select id, reference, response_status, implementation_status, draft, draft_version, current_revision_id, last_submitted_at, clarification_message
        from app.requests where participant_id = ${s.participantId}`,
    db<{ locationIds: string[]; phoneSystemIds: string[] }[]>`
      select location_ids, phone_system_ids from app.campaign_participants where id = ${s.participantId}`,
    supportContact(),
    verifiedContact(db, s.participantId),
  ]);
  if (!client || !campaign || !request || !participant) throw new Error("Portal context incomplete");

  const scopeLoc = participant.locationIds;
  const scopeSys = participant.phoneSystemIds;
  // Holidays TranTech itself is closed for (from its latest saved plan, never the unsaved draft). Clients always see these,
  // whatever their state, so they see the same days we do. Only holiday ids leave this query.
  const [ownRev] = await db<{ payload: unknown }[]>`select payload from app.own_plan_revisions order by revision_number desc limit 1`;
  const ownParsed = ownRev ? draftSchema.safeParse(ownRev.payload) : null;
  const ownHolidayIds = ownParsed?.success ? ownParsed.data.periods.flatMap((p) => (p.holidayId ? [p.holidayId] : [])) : [];
  const [locations, phoneSystems, holidays, templates, revision, previousGreeting, tradingHours] = await Promise.all([
    db<{ id: string; name: string; timezone: string }[]>`
      select id, name, timezone from app.client_locations
       where client_id = ${s.clientId} and not is_archived
         and (cardinality(${scopeLoc}::uuid[]) = 0 or id = any(${scopeLoc}::uuid[]))
       order by name`,
    db<{ id: string; name: string; phoneNumbers: string[]; locationId: string | null }[]>`
      select id, name, phone_numbers, location_id from app.phone_systems
       where client_id = ${s.clientId} and not is_archived
         and (cardinality(${scopeSys}::uuid[]) = 0 or id = any(${scopeSys}::uuid[]))
       order by name`,
    db<{ id: string; name: string; holidayDate: string; regionalNote: string | null; partDayStart: string | null; isSubstitute: boolean; tranTechClosed: boolean }[]>`
      select distinct h.id, h.name, h.holiday_date, h.regional_note, h.part_day_start::text, h.is_substitute,
             (h.id = any(${ownHolidayIds}::uuid[])) as tran_tech_closed
        from app.holidays h
       where not h.is_hidden
         and ((h.jurisdiction = ${client.jurisdiction}::app.jurisdiction
               and (h.id in (select holiday_id from app.campaign_holidays where campaign_id = ${s.campaignId})
                    or h.holiday_date between ${addDays(todayIn(client.timezone), -62)}::date and ${addDays(todayIn(client.timezone), 548)}::date
                    or h.holiday_date between ${addDays(campaign.periodStart, -7)}::date and ${addDays(campaign.periodEnd, 7)}::date))
              or h.id = any(${ownHolidayIds}::uuid[]))
       order by h.holiday_date, h.name`,
    db<{ id: string; name: string; callOption: string; body: string; isDefault: boolean }[]>`
      select id, name, call_option, body, is_default from app.greeting_templates where is_active order by sort_order, name`,
    request.currentRevisionId
      ? db<{ payload: unknown; revisionNumber: number; submittedAt: Date }[]>`
          select payload, revision_number, submitted_at from app.request_revisions where id = ${request.currentRevisionId}`
      : Promise.resolve([]),
    db<{ greetingText: string; campaignName: string }[]>`
      select r.greeting_text, c.name as campaign_name
        from app.request_revisions r
        join app.requests q on q.id = r.request_id
        join app.campaigns c on c.id = q.campaign_id
       where q.client_id = ${s.clientId} and q.id <> ${request.id} and length(r.greeting_text) > 0
       order by r.submitted_at desc limit 1`,
    db<{ weekday: number; isClosed: boolean; opens: string | null; closes: string | null }[]>`
      select weekday, is_closed, opens::text, closes::text from app.trading_hours
       where client_id = ${s.clientId} and location_id is null order by weekday`,
  ]);

  const draft = request.draft ? draftSchema.safeParse(request.draft) : null;
  const submitted = revision[0] ? draftSchema.safeParse(revision[0].payload) : null;
  return {
    client,
    campaign,
    request: { ...request, draft: undefined },
    draft: draft?.success ? draft.data : submitted?.success ? submitted.data : emptyDraft(),
    submitted: submitted?.success ? { draft: submitted.data, revisionNumber: revision[0]!.revisionNumber, submittedAt: revision[0]!.submittedAt } : null,
    locations,
    phoneSystems,
    holidays,
    templates,
    previousGreeting: previousGreeting[0] ?? null,
    tradingHours,
    support,
    confirmEmail: contact?.email ?? null,
    now: Date.now(),
    today: todayIn(client.timezone),
  };
}

const DRAFT_EDITABLE = ["awaiting_response", "in_progress", "submitted", "amendment_requested", "amended", "withdrawn"];

export type SaveResult =
  | { ok: true; version: number; savedAt: string }
  | { ok: false; reason: "conflict"; version: number; draft: Draft }
  | { ok: false; reason: "invalid" | "locked" };

/** Structural equality of two parsed drafts (key order independent). */
function sameDraft(a: Draft, b: Draft): boolean {
  const norm = (v: unknown): string =>
    JSON.stringify(v, (_k, x) =>
      x && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, y]) => y !== undefined).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0)))
        : x,
    );
  return norm(a) === norm(b);
}

/** Autosave. Never submits. Optimistic concurrency stops a stale tab overwriting newer changes. */
export async function saveDraft(s: SessionRow, input: unknown, baseVersion: number, meta: Meta): Promise<SaveResult> {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  return withSystemTx({ type: "client", id: s.invitationId }, async (tx) => {
    const [req] = await tx<{ id: string; responseStatus: string; draftVersion: number; draft: unknown }[]>`
      select id, response_status, draft_version, draft from app.requests where participant_id = ${s.participantId} for update`;
    if (!req || !DRAFT_EDITABLE.includes(req.responseStatus)) return { ok: false as const, reason: "locked" as const };
    if (req.draftVersion !== baseVersion) {
      const current = draftSchema.safeParse(req.draft);
      // Idempotent retry: if the stored draft is exactly what is being sent, an earlier attempt
      // whose response was lost already landed. Acknowledge it rather than report a false conflict.
      // Nothing is overwritten (the content is identical); genuinely different content still conflicts.
      if (current.success && baseVersion < req.draftVersion && sameDraft(current.data, parsed.data)) {
        return { ok: true as const, version: req.draftVersion, savedAt: new Date().toISOString() };
      }
      return { ok: false as const, reason: "conflict" as const, version: req.draftVersion, draft: current.success ? current.data : emptyDraft() };
    }
    const nextStatus = req.responseStatus === "awaiting_response" ? "in_progress" : req.responseStatus;
    const [row] = await tx<{ draftVersion: number; draftUpdatedAt: Date }[]>`
      update app.requests
         set draft = ${tx.json(parsed.data as never)}, draft_version = draft_version + 1, draft_updated_at = now(),
             response_status = ${nextStatus}::app.response_status
       where id = ${req.id}
      returning draft_version, draft_updated_at`;
    if (req.draftVersion === 0) {
      await tx`insert into app.invitation_events (invitation_id, kind, client_fingerprint) values (${s.invitationId}, 'draft_saved', ${meta.fingerprint})`;
    }
    return { ok: true as const, version: row.draftVersion, savedAt: row.draftUpdatedAt.toISOString() };
  });
}

export type SubmitResult =
  | { ok: true; reference: string; revisionNumber: number; submittedAt: string; duplicate: boolean; responseStatus: string; implementationStatus: string; draftVersion?: number }
  | { ok: false; reason: "invalid"; issues: ValidationIssue[] }
  | { ok: false; reason: "conflict" | "locked" | "unchanged" };

/**
 * Explicit submission. Idempotent on `idempotencyKey`: a double click, refresh-and-retry or a
 * network retry returns the original result instead of creating a second revision.
 */
export async function submitRequest(s: SessionRow, input: unknown, idempotencyKey: string, meta: Meta): Promise<SubmitResult> {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", issues: [{ step: 1, path: "", message: "Some answers could not be read. Please check each step." }] };
  const draft = { ...parsed.data };

  return withSystemTx({ type: "client", id: s.invitationId }, async (tx) => {
    const [req] = await tx<{ id: string; reference: string; responseStatus: string; implementationStatus: string; currentRevisionId: string | null; revisionCount: number; draftVersion: number }[]>`
      select id, reference, response_status, implementation_status, current_revision_id, revision_count, draft_version
        from app.requests where participant_id = ${s.participantId} for update`;
    if (!req) return { ok: false as const, reason: "locked" as const };

    // The client already proved who they are by email verification, so their contact details come from
    // the verified contact, not from the form. (If that contact has since been removed, keep what the draft has.)
    const contact = await verifiedContact(tx, s.participantId);
    if (contact) {
      draft.contactName = contact.fullName?.trim() || contact.email;
      draft.contactEmail = contact.email;
      draft.contactPhone = contact.phone ?? "";
    }

    const [existing] = await tx<{ revisionNumber: number; submittedAt: Date; requestId: string }[]>`
      select revision_number, submitted_at, request_id from app.request_revisions where idempotency_key = ${idempotencyKey}`;
    if (existing) {
      if (existing.requestId !== req.id) return { ok: false as const, reason: "conflict" as const };
      return { ok: true as const, reference: req.reference, revisionNumber: existing.revisionNumber, submittedAt: existing.submittedAt.toISOString(), duplicate: true, responseStatus: req.responseStatus, implementationStatus: req.implementationStatus, draftVersion: req.draftVersion };
    }

    const [ctx] = await tx<{ timezone: string; businessName: string; periodStart: string; periodEnd: string; locationIds: string[]; phoneSystemIds: string[]; campaignName: string }[]>`
      select cl.timezone, cl.business_name, c.period_start, c.period_end, p.location_ids, p.phone_system_ids, c.name as campaign_name
        from app.campaign_participants p
        join app.clients cl on cl.id = p.client_id
        join app.campaigns c on c.id = p.campaign_id
       where p.id = ${s.participantId}`;
    const allowedLocations = (await tx<{ id: string }[]>`
      select id from app.client_locations where client_id = ${s.clientId}
        and (cardinality(${ctx.locationIds}::uuid[]) = 0 or id = any(${ctx.locationIds}::uuid[]))`).map((r) => r.id);
    const allowedSystems = (await tx<{ id: string }[]>`
      select id from app.phone_systems where client_id = ${s.clientId}
        and (cardinality(${ctx.phoneSystemIds}::uuid[]) = 0 or id = any(${ctx.phoneSystemIds}::uuid[]))`).map((r) => r.id);

    const { issues, periods } = validateForSubmit(draft, {
      timezone: ctx.timezone,
      campaignStart: ctx.periodStart,
      campaignEnd: ctx.periodEnd,
      today: todayIn(ctx.timezone),
      allowedLocationIds: allowedLocations,
      allowedPhoneSystemIds: allowedSystems,
    });
    // An audio greeting must be a recording that really belongs to this request.
    const wantsAudio = draft.operation !== "normal" && draftNeedsGreeting(draft) && draft.greetingMode === "audio";
    if (wantsAudio && draft.greetingAudio) {
      const [a] = await tx<{ id: string }[]>`select id from app.greeting_audio where id = ${draft.greetingAudio.id} and request_id = ${req.id}`;
      if (!a) issues.push({ step: 3, path: "greetingAudio", message: "We couldn't find your recording. Please record or upload it again." });
    }
    if (issues.length) return { ok: false as const, reason: "invalid" as const, issues };

    let previous: Draft | null = null;
    if (req.currentRevisionId) {
      const [prev] = await tx<{ payload: unknown }[]>`select payload from app.request_revisions where id = ${req.currentRevisionId}`;
      const p = draftSchema.safeParse(prev?.payload);
      previous = p.success ? p.data : null;
    }
    const material = isMaterialChange(previous, draft);
    if (previous && !material && JSON.stringify({ ...previous, step: 0 }) === JSON.stringify({ ...draft, step: 0 })) {
      return { ok: false as const, reason: "unchanged" as const };
    }

    const isNormal = draft.operation === "normal";
    const forward = draft.callOption === "forward" && !isNormal ? checkForwardingNumber(draft.forwardNumber) : null;
    const riskFlags: string[] = [];
    const destinations = isNormal ? [] : [
      ...(draft.periods.some((p) => !p.calls) || !draft.periods.length ? [forward] : []),
      ...draft.periods.flatMap((p) => p.calls?.option === "forward" ? [checkForwardingNumber(p.calls.forwardNumber)] : []),
    ];
    if (destinations.some((f) => f?.ok)) riskFlags.push("forwarding_requires_verification");
    for (const f of destinations) {
      if (f?.ok && f.risk === "review") riskFlags.push(`forwarding_${f.kind.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`);
    }

    const revisionNumber = req.revisionCount + 1;
    const [rev] = await tx<{ id: string; submittedAt: Date }[]>`
      insert into app.request_revisions
        (request_id, revision_number, payload, greeting_text, greeting_template_id, call_option, forward_number, is_material_change, idempotency_key, submitted_by)
      values
        (${req.id}, ${revisionNumber}, ${tx.json({ ...draft, step: 4 } as never)},
         ${isNormal || draft.greetingMode === "assist" || draft.greetingMode === "audio" ? "" : draft.greetingText.trim()},
         ${draft.greetingMode === "template" ? draft.templateId : null},
         ${isNormal ? "normal" : draft.callOption ?? "recommend"},
         ${forward?.ok ? forward.e164 : null}, ${material}, ${idempotencyKey}, 'client')
      returning id, submitted_at`;

    for (const p of periods) {
      await tx`
        insert into app.closure_periods
          (revision_id, request_id, kind, starts_at, ends_at, timezone, local_start_date, local_end_date, daily_open, daily_close, label)
        values
          (${rev.id}, ${req.id}, ${p.kind}, ${p.startsAt}, ${p.endsAt}, ${ctx.timezone}, ${p.startDate}, ${p.endDate},
           ${p.kind === "reduced_hours" ? p.dailyOpen : null}, ${p.kind === "reduced_hours" ? p.dailyClose : null}, ${p.label || null})`;
    }

    if (material || !req.currentRevisionId) {
      // A material change gets a fresh checklist: earlier configuration work no longer counts as verified.
      let order = 0;
      for (const item of checklistFor(draft)) {
        order += 10;
        await tx`
          insert into app.checklist_items (request_id, revision_id, key, label, sort_order, state, completed_at)
          values (${req.id}, ${rev.id}, ${item.key}, ${item.label}, ${order},
                  ${item.applicable ? "pending" : "not_applicable"}::app.checklist_state, ${item.applicable ? null : new Date()})`;
      }
    } else {
      // Contact details or notes only: carry the technician's progress forward unchanged.
      await tx`
        insert into app.checklist_items (request_id, revision_id, key, label, sort_order, state, completed_by, completed_at, note)
        select request_id, ${rev.id}, key, label, sort_order, state, completed_by, completed_at, note
          from app.checklist_items where revision_id = ${req.currentRevisionId}`;
    }

    const firstSubmission = req.currentRevisionId === null;
    const nextResponse = firstSubmission || req.responseStatus === "withdrawn" ? "submitted" : "amended";
    const wasConfigured = material && ["configured", "verified", "completed"].includes(req.implementationStatus);
    const nextImplementation = material || firstSubmission ? "awaiting_review" : req.implementationStatus;
    const starts = periods.length ? new Date(Math.min(...periods.map((p) => p.startsAt.getTime()))) : null;
    const ends = periods.length ? new Date(Math.max(...periods.map((p) => p.endsAt.getTime()))) : null;

    await tx`select set_config('app.status_reason', ${firstSubmission ? "Submitted by client" : `Client amendment (revision ${revisionNumber})`}, true)`;
    const [updated] = await tx<{ draftVersion: number; responseStatus: string; implementationStatus: string }[]>`
      update app.requests set
        response_status = ${nextResponse}::app.response_status,
        implementation_status = ${nextImplementation}::app.implementation_status,
        current_revision_id = ${rev.id},
        revision_count = ${revisionNumber},
        first_submitted_at = coalesce(first_submitted_at, now()),
        last_submitted_at = now(),
        draft = ${tx.json({ ...draft, step: 4 } as never)},
        draft_version = draft_version + 1,
        draft_updated_at = now(),
        risk_flags = ${riskFlags},
        needs_reverification = ${wasConfigured} or (needs_reverification and not ${material}),
        clarification_message = null,
        closure_starts_at = ${starts},
        closure_ends_at = ${ends}
      where id = ${req.id}
      returning draft_version, response_status, implementation_status`;

    await tx`insert into app.invitation_events (invitation_id, kind, detail, client_fingerprint)
             values (${s.invitationId}, 'submitted', ${tx.json({ revision: revisionNumber })}, ${meta.fingerprint})`;
    await tx`
      insert into app.audit_events (actor_type, actor_id, actor_label, action, entity_type, entity_id, client_id, summary, metadata)
      values ('client', null, ${draft.contactName.trim()}, ${firstSubmission ? "request.submitted" : "request.amended"}, 'request', ${req.id}, ${s.clientId},
              ${`${ctx.businessName} ${firstSubmission ? "submitted" : "amended"} ${req.reference} (revision ${revisionNumber})`},
              ${tx.json({ revision: revisionNumber, material, needsReverification: wasConfigured })})`;

    // Confirmation to the client contact and a heads-up to the phones team.
    if (draft.contactEmail.trim()) {
      await enqueueEmail(tx, {
        kind: firstSubmission ? "submission_confirmation" : "amendment_confirmation",
        dedupeKey: `confirm:${rev.id}`,
        to: draft.contactEmail.trim(),
        toName: draft.contactName.trim() || null,
        subject: firstSubmission ? `We've received your request ${req.reference}` : `We've received your changes to ${req.reference}`,
        params: { reference: req.reference, businessName: ctx.businessName, campaignName: ctx.campaignName, revisionNumber, contactName: draft.contactName.trim() || null, operation: draft.operation },
        campaignId: s.campaignId,
        invitationId: s.invitationId,
        requestId: req.id,
        clientId: s.clientId,
      });
    }
    const [settings] = await tx<{ staffNotificationEmail: string }[]>`select staff_notification_email from app.settings where id = 1`;
    if (settings?.staffNotificationEmail) {
      await enqueueEmail(tx, {
        kind: "staff_new_request",
        dedupeKey: `staff-new:${rev.id}`,
        to: settings.staffNotificationEmail,
        subject: `${firstSubmission ? "New" : "Amended"} phone request: ${ctx.businessName} (${req.reference})`,
        params: { reference: req.reference, businessName: ctx.businessName, campaignName: ctx.campaignName, revisionNumber, requestId: req.id, riskFlags, needsReverification: wasConfigured },
        requestId: req.id,
        clientId: s.clientId,
        campaignId: s.campaignId,
      });
    }

    // A ticket in the support mailbox, and timed tickets made wrong by this change taken back.
    await enqueueSubmissionTicket(tx, req.id, { revisionId: rev.id, firstSubmission, material });

    return { ok: true as const, reference: req.reference, revisionNumber, submittedAt: rev.submittedAt.toISOString(), duplicate: false, responseStatus: updated.responseStatus, implementationStatus: updated.implementationStatus, draftVersion: updated.draftVersion };
  });
}

export type StoreAudioResult =
  | { ok: true; audio: { id: string; bytes: number; contentType: AudioType; durationMs: number | null; source: "recorded" | "uploaded"; name: string } }
  | { ok: false; reason: "unsupported" | "too_large" | "empty" | "locked" };

/**
 * Stores a client's audio greeting. The format is decided from the bytes, never from what the browser
 * declared. Scoped to the session's own request. Superseded recordings that no submitted revision
 * refers to are removed so abandoned takes don't pile up.
 */
export async function storeGreetingAudio(
  s: SessionRow,
  input: { data: Uint8Array; durationMs: number | null; source: "recorded" | "uploaded"; name: string },
): Promise<StoreAudioResult> {
  if (input.data.byteLength === 0) return { ok: false, reason: "empty" };
  if (input.data.byteLength > GREETING_AUDIO_MAX_BYTES) return { ok: false, reason: "too_large" };
  const contentType = sniffAudio(input.data);
  if (!contentType) return { ok: false, reason: "unsupported" };
  const durationMs = input.durationMs !== null && Number.isFinite(input.durationMs) ? Math.max(0, Math.min(600_000, Math.round(input.durationMs))) : null;
  const name = Array.from(input.name).filter((c) => c.charCodeAt(0) >= 32).join("").slice(0, 200);

  return withSystemTx({ type: "client", id: s.invitationId }, async (tx) => {
    const [req] = await tx<{ id: string; responseStatus: string }[]>`
      select id, response_status from app.requests where participant_id = ${s.participantId} for update`;
    if (!req || !DRAFT_EDITABLE.includes(req.responseStatus)) return { ok: false as const, reason: "locked" as const };
    const [row] = await tx<{ id: string }[]>`
      insert into app.greeting_audio (request_id, client_id, content_type, byte_size, duration_ms, source, original_name, data)
      values (${req.id}, ${s.clientId}, ${contentType}, ${input.data.byteLength}, ${durationMs}, ${input.source}, ${name || null}, ${Buffer.from(input.data)})
      returning id`;
    await removeUnreferencedAudio(tx, req.id, row.id);
    return { ok: true as const, audio: { id: row.id, bytes: input.data.byteLength, contentType, durationMs, source: input.source, name } };
  });
}

/** Deletes this request's recordings that no submitted revision uses (optionally keeping one). */
async function removeUnreferencedAudio(tx: Tx, requestId: string, keepId: string | null) {
  await tx`
    delete from app.greeting_audio a
     where a.request_id = ${requestId}
       and (${keepId}::uuid is null or a.id <> ${keepId}::uuid)
       and not exists (
         select 1 from app.request_revisions r
          where r.request_id = a.request_id and r.payload->'greetingAudio'->>'id' = a.id::text)`;
}

/** Discards a recording the client no longer wants. Recordings in a submitted revision are kept. */
export async function discardGreetingAudio(s: SessionRow, audioId: string): Promise<{ ok: boolean }> {
  return withSystemTx({ type: "client", id: s.invitationId }, async (tx) => {
    const [req] = await tx<{ id: string; responseStatus: string }[]>`
      select id, response_status from app.requests where participant_id = ${s.participantId} for update`;
    if (!req || !DRAFT_EDITABLE.includes(req.responseStatus)) return { ok: false };
    await tx`
      delete from app.greeting_audio a
       where a.id = ${audioId} and a.request_id = ${req.id}
         and not exists (
           select 1 from app.request_revisions r
            where r.request_id = a.request_id and r.payload->'greetingAudio'->>'id' = a.id::text)`;
    return { ok: true };
  });
}

/** Audio for the portal's own player, only if it belongs to the session's request. */
export async function readGreetingAudio(s: SessionRow, audioId: string) {
  const [row] = await sql()<{ contentType: string; data: Buffer }[]>`
    select a.content_type, a.data
      from app.greeting_audio a
      join app.requests r on r.id = a.request_id
     where a.id = ${audioId} and r.participant_id = ${s.participantId} and a.client_id = ${s.clientId}`;
  return row ?? null;
}

export { localDate };

// ───────────────────────────────────────────────────────────── guided tour state

export type OnboardingState = { version: number; status: "in_progress" | "completed" | "dismissed"; step: number; lastCompletedStep: number };

/** Where this customer is in the portal tour; null means they have never started or dismissed it. Scoped to the session's client. */
export async function loadOnboarding(s: SessionRow): Promise<OnboardingState | null> {
  const [row] = await sql()<OnboardingState[]>`
    select tour_version as version, status, step, last_completed_step
      from app.portal_onboarding where client_id = ${s.clientId}`;
  return row ?? null;
}

/**
 * Records tour progress for the session's client. It only ever touches the tour row: arrangement data,
 * request status and drafts are never read or changed here. The client id comes from the session.
 */
export async function saveOnboarding(s: SessionRow, input: { version: number; status: OnboardingState["status"]; step: number; lastCompletedStep: number }) {
  await sql()`
    insert into app.portal_onboarding (client_id, tour_version, status, step, last_completed_step)
    values (${s.clientId}, ${input.version}, ${input.status}, ${input.step}, ${input.lastCompletedStep})
    on conflict (client_id) do update
       set tour_version = excluded.tour_version, status = excluded.status, step = excluded.step,
           last_completed_step = excluded.last_completed_step, updated_at = now()`;
}

// ───────────────────────────────────────────────────────────── guidance (hints) preference

/** The verified contact for this session, as the stable "who" for per-person settings. */
async function sessionContactId(s: SessionRow): Promise<string | null> {
  const [row] = await sql()<{ id: string }[]>`
    select c2.id
      from app.campaign_participants p
      join app.client_contacts c2 on
           (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
        or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations)
     where p.id = ${s.participantId} and p.client_id = ${s.clientId} and c2.email is not null
     order by c2.is_primary desc, c2.created_at
     limit 1`;
  return row?.id ?? null;
}

/** Whether automatic hints are on for this person. The default, with no saved choice, is on. */
export async function loadGuidancePreference(s: SessionRow): Promise<{ hintsEnabled: boolean }> {
  const contactId = await sessionContactId(s);
  if (!contactId) return { hintsEnabled: true };
  const [row] = await sql()<{ hintsEnabled: boolean }[]>`
    select hints_enabled from app.portal_guidance_preferences where contact_id = ${contactId} and client_id = ${s.clientId}`;
  return { hintsEnabled: row?.hintsEnabled ?? true };
}

/** Saves this person's hint choice. It touches only that row: never a request, draft or tour state. */
export async function saveGuidancePreference(s: SessionRow, hintsEnabled: boolean): Promise<{ ok: boolean }> {
  const contactId = await sessionContactId(s);
  if (!contactId) return { ok: false };
  await sql()`
    insert into app.portal_guidance_preferences (contact_id, client_id, hints_enabled)
    values (${contactId}, ${s.clientId}, ${hintsEnabled})
    on conflict (contact_id) do update set hints_enabled = excluded.hints_enabled, updated_at = now()
    where app.portal_guidance_preferences.client_id = excluded.client_id`;
  return { ok: true };
}
