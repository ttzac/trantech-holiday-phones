import "server-only";
import { decryptToken, encryptToken, generateToken, hashToken } from "../crypto";
import type { Tx } from "../db";
import { invitationLink } from "../email/dispatch";
import { enqueueEmail } from "../email/outbox";
import { asStaff, audit, can, PermissionError, type Staff } from "../auth/staff";
import { formatDate, todayIn } from "../time";

export type CampaignInput = {
  name: string;
  kind: "christmas" | "easter" | "public_holiday" | "shutdown" | "custom";
  periodStart: string;
  periodEnd: string;
  responseDeadline: string | null;
  invitationExpiresOn: string;
  sendAt: Date | null;
  reminderIntervalDays: number;
  maxReminders: number;
  introMessage: string;
  holidayPhrase: string;
  defaultTemplateId: string | null;
  holidayIds: string[];
};

export async function listCampaigns(staff: Staff, opts: { archived?: boolean } = {}) {
  return asStaff(staff, (tx) => tx<{
    id: string; name: string; kind: string; status: string; periodStart: string; periodEnd: string; responseDeadline: string | null;
    participants: number; responded: number; completed: number; awaitingReview: number;
  }[]>`
    select c.id, c.name, c.kind, c.status, c.period_start, c.period_end, c.response_deadline,
           count(p.id) filter (where not p.is_excluded)::int as participants,
           count(r.current_revision_id)::int as responded,
           count(*) filter (where r.implementation_status in ('completed', 'no_change_required'))::int as completed,
           count(*) filter (where r.implementation_status = 'awaiting_review')::int as awaiting_review
      from app.campaigns c
      left join app.campaign_participants p on p.campaign_id = c.id
      left join app.requests r on r.participant_id = p.id
     where ${opts.archived ? tx`c.status = 'archived'` : tx`c.status <> 'archived'`}
     group by c.id
     order by c.period_start desc`);
}

export async function getCampaign(staff: Staff, id: string) {
  return asStaff(staff, async (tx) => {
    const [campaign] = await tx<{
      id: string; name: string; kind: string; status: string; periodStart: string; periodEnd: string; responseDeadline: string | null;
      invitationExpiresAt: Date; sendAt: Date | null; reminderIntervalDays: number; maxReminders: number; remindersPaused: boolean;
      introMessage: string; holidayPhrase: string; defaultTemplateId: string | null; launchedAt: Date | null; duplicatedFrom: string | null; createdAt: Date;
    }[]>`select * from app.campaigns where id = ${id}`;
    if (!campaign) return null;
    const holidays = await tx<{ id: string; name: string; holidayDate: string; jurisdiction: string }[]>`
      select h.id, h.name, h.holiday_date, h.jurisdiction from app.campaign_holidays ch join app.holidays h on h.id = ch.holiday_id
       where ch.campaign_id = ${id} order by h.holiday_date, h.jurisdiction`;
    const participants = await tx<{
      participantId: string; clientId: string; businessName: string; jurisdiction: string; isExcluded: boolean; locationIds: string[]; phoneSystemIds: string[];
      contactName: string | null; contactEmail: string | null;
      invitationId: string | null; invitationStatus: string | null; tokenHint: string | null; sentAt: Date | null; deliveredAt: Date | null;
      passiveCount: number | null; lastPassiveAt: Date | null; firstInteractionAt: Date | null; remindersSent: number | null; expiresAt: Date | null;
      requestId: string | null; reference: string | null; responseStatus: string | null; implementationStatus: string | null; operation: string | null;
      lastSubmittedAt: Date | null; emailFailed: boolean;
    }[]>`
      select p.id as participant_id, cl.id as client_id, cl.business_name, cl.jurisdiction, p.is_excluded, p.location_ids, p.phone_system_ids,
             ct.full_name as contact_name, ct.email as contact_email,
             i.id as invitation_id, i.status as invitation_status, i.token_hint, i.sent_at, i.delivered_at,
             i.passive_access_count as passive_count, i.last_passive_access_at as last_passive_at, i.first_interaction_at, i.reminders_sent, i.expires_at,
             r.id as request_id, r.reference, r.response_status, r.implementation_status, rv.payload->>'operation' as operation, r.last_submitted_at,
             exists (select 1 from app.email_outbox o where o.invitation_id = i.id and o.status in ('failed', 'bounced')) as email_failed
        from app.campaign_participants p
        join app.clients cl on cl.id = p.client_id
        left join lateral (
          select c2.full_name, c2.email from app.client_contacts c2
           where (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
              or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations and c2.email is not null)
           order by c2.is_primary desc, c2.created_at limit 1) ct on true
        left join app.invitations i on i.participant_id = p.id and i.status <> 'revoked'
        left join app.requests r on r.participant_id = p.id
        left join app.request_revisions rv on rv.id = r.current_revision_id
       where p.campaign_id = ${id}
       order by cl.business_name`;
    return { campaign, holidays, participants };
  });
}

export function campaignStats(participants: NonNullable<Awaited<ReturnType<typeof getCampaign>>>["participants"], deadline: string | null, today: string) {
  const active = participants.filter((p) => !p.isExcluded);
  const responded = active.filter((p) => p.lastSubmittedAt);
  const s = (pred: (p: (typeof active)[number]) => boolean) => active.filter(pred).length;
  return {
    total: active.length,
    sent: s((p) => p.invitationStatus === "sent" || Boolean(p.sentAt)),
    interacted: s((p) => Boolean(p.firstInteractionAt)),
    passiveOnly: s((p) => !p.firstInteractionAt && (p.passiveCount ?? 0) > 0),
    outstanding: active.length - responded.length,
    drafts: s((p) => p.responseStatus === "in_progress"),
    responded: responded.length,
    normal: s((p) => p.operation === "normal"),
    awaitingReview: s((p) => p.implementationStatus === "awaiting_review"),
    awaitingClarification: s((p) => p.implementationStatus === "awaiting_clarification"),
    readyToConfigure: s((p) => ["ready_to_configure", "assigned", "configuration_in_progress"].includes(p.implementationStatus ?? "")),
    configured: s((p) => p.implementationStatus === "configured"),
    verified: s((p) => p.implementationStatus === "verified"),
    completed: s((p) => p.implementationStatus === "completed" || p.implementationStatus === "no_change_required"),
    overdue: deadline && deadline < today ? active.length - responded.length : 0,
    failedDeliveries: s((p) => p.invitationStatus === "delivery_failed" || p.emailFailed),
  };
}

async function setHolidays(tx: Tx, campaignId: string, holidayIds: string[]) {
  await tx`delete from app.campaign_holidays where campaign_id = ${campaignId}`;
  for (const h of holidayIds) await tx`insert into app.campaign_holidays (campaign_id, holiday_id) values (${campaignId}, ${h}) on conflict do nothing`;
}

function expiresAtFrom(date: string) {
  // End of the chosen day in Brisbane; invitations are valid through that day.
  return new Date(`${date}T23:59:59+10:00`);
}

export async function createCampaign(staff: Staff, input: CampaignInput, duplicatedFrom: string | null = null) {
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ id: string }[]>`
      insert into app.campaigns (name, kind, period_start, period_end, response_deadline, invitation_expires_at, send_at,
                                 reminder_interval_days, max_reminders, intro_message, holiday_phrase, default_template_id, duplicated_from, created_by)
      values (${input.name}, ${input.kind}, ${input.periodStart}, ${input.periodEnd}, ${input.responseDeadline}, ${expiresAtFrom(input.invitationExpiresOn)},
              ${input.sendAt}, ${input.reminderIntervalDays}, ${input.maxReminders}, ${input.introMessage}, ${input.holidayPhrase}, ${input.defaultTemplateId},
              ${duplicatedFrom}, ${staff.id})
      returning id`;
    await setHolidays(tx, c.id, input.holidayIds);
    await audit(tx, "campaign.created", { type: "campaign", id: c.id }, `Created campaign “${input.name}”${duplicatedFrom ? " (duplicated)" : ""}`);
    return c.id;
  });
}

export async function updateCampaign(staff: Staff, id: string, input: CampaignInput) {
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ status: string }[]>`select status from app.campaigns where id = ${id} for update`;
    if (!c) throw new Error("Campaign not found");
    if (c.status === "archived") throw new Error("Archived campaigns can't be edited.");
    await tx`
      update app.campaigns set name = ${input.name}, kind = ${input.kind}, period_start = ${input.periodStart}, period_end = ${input.periodEnd},
        response_deadline = ${input.responseDeadline}, invitation_expires_at = ${expiresAtFrom(input.invitationExpiresOn)},
        send_at = ${c.status === "draft" || c.status === "scheduled" ? input.sendAt : tx`send_at`},
        reminder_interval_days = ${input.reminderIntervalDays}, max_reminders = ${input.maxReminders}, intro_message = ${input.introMessage},
        holiday_phrase = ${input.holidayPhrase}, default_template_id = ${input.defaultTemplateId}
      where id = ${id}`;
    // Keep live invitations in step with the campaign's expiry.
    await tx`update app.invitations set expires_at = ${expiresAtFrom(input.invitationExpiresOn)} where campaign_id = ${id} and status not in ('revoked')`;
    await setHolidays(tx, id, input.holidayIds);
    await audit(tx, "campaign.updated", { type: "campaign", id }, `Updated campaign “${input.name}”`);
  });
}

export async function addParticipants(staff: Staff, campaignId: string, clientIds: string[]) {
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ status: string; name: string }[]>`select status, name from app.campaigns where id = ${campaignId} for update`;
    if (!c || c.status === "archived" || c.status === "closed") throw new Error("This campaign isn't accepting new clients.");
    let added = 0;
    for (const clientId of clientIds) {
      const rows = await tx<{ id: string }[]>`
        insert into app.campaign_participants (campaign_id, client_id)
        select ${campaignId}, id from app.clients where id = ${clientId} and not is_archived
        on conflict (campaign_id, client_id) do update set is_excluded = false
        returning id`;
      if (rows[0]) added++;
    }
    let invited = 0;
    if (c.status === "active" || c.status === "paused" || c.status === "scheduled") invited = await issueMissingInvitations(tx, staff, campaignId, c.status !== "scheduled");
    await audit(tx, "campaign.participants_added", { type: "campaign", id: campaignId }, `Added ${added} client(s) to “${c.name}”`, { count: added, invited });
    return { added, invited };
  });
}

export async function setParticipantExcluded(staff: Staff, campaignId: string, participantId: string, excluded: boolean) {
  return asStaff(staff, async (tx) => {
    const [p] = await tx<{ businessName: string; clientId: string; status: string }[]>`
      select cl.business_name, cl.id as client_id, c.status from app.campaign_participants p
        join app.clients cl on cl.id = p.client_id join app.campaigns c on c.id = p.campaign_id
       where p.id = ${participantId} and p.campaign_id = ${campaignId}`;
    if (!p) throw new Error("Client not found in this campaign");
    if (p.status === "draft" && excluded) {
      await tx`delete from app.campaign_participants where id = ${participantId}`;
    } else {
      await tx`update app.campaign_participants set is_excluded = ${excluded} where id = ${participantId}`;
      if (excluded) {
        await tx`update app.invitations set status = 'revoked', revoked_at = now(), revoked_reason = 'Client excluded from campaign' where participant_id = ${participantId} and status <> 'revoked'`;
        await tx`update app.email_outbox set status = 'cancelled' where status = 'queued' and invitation_id in (select id from app.invitations where participant_id = ${participantId})`;
      }
    }
    await audit(tx, excluded ? "campaign.client_excluded" : "campaign.client_included", { type: "campaign", id: campaignId, clientId: p.clientId }, `${excluded ? "Excluded" : "Included"} ${p.businessName}`);
  });
}

async function issueInvitation(tx: Tx, staff: Staff, participantId: string) {
  const [p] = await tx<{ campaignId: string; clientId: string; expiresAt: Date }[]>`
    select p.campaign_id, p.client_id, c.invitation_expires_at as expires_at
      from app.campaign_participants p join app.campaigns c on c.id = p.campaign_id where p.id = ${participantId}`;
  const token = generateToken();
  const [inv] = await tx<{ id: string }[]>`
    insert into app.invitations (participant_id, campaign_id, client_id, token_hash, token_ciphertext, token_hint, expires_at, created_by)
    values (${participantId}, ${p.campaignId}, ${p.clientId}, ${hashToken(token, "invitation")}, ${encryptToken(token)}, ${token.slice(-4)}, ${p.expiresAt}, ${staff.id})
    returning id`;
  await tx`insert into app.invitation_events (invitation_id, kind) values (${inv.id}, 'created')`;
  return inv.id;
}

/** Creates invitations for participants without a live one and optionally queues their emails. */
async function issueMissingInvitations(tx: Tx, staff: Staff, campaignId: string, queueEmails: boolean) {
  const missing = await tx<{ id: string }[]>`
    select p.id from app.campaign_participants p
     where p.campaign_id = ${campaignId} and not p.is_excluded
       and not exists (select 1 from app.invitations i where i.participant_id = p.id and i.status <> 'revoked')`;
  for (const m of missing) await issueInvitation(tx, staff, m.id);
  if (queueEmails) await queueInvitationEmails(tx, staff, campaignId, "invitation");
  return missing.length;
}

/** Queues invitation emails for every live, unsent invitation in a campaign. Idempotent via dedupe keys. */
export async function queueInvitationEmails(tx: Tx, staff: Staff | null, campaignId: string, kind: "invitation") {
  const rows = await tx<{ invitationId: string; clientId: string; businessName: string; contactName: string | null; contactEmail: string | null; campaignName: string; deadline: string | null; introMessage: string }[]>`
    select i.id as invitation_id, cl.id as client_id, cl.business_name, ct.full_name as contact_name, ct.email as contact_email,
           c.name as campaign_name, c.response_deadline as deadline, c.intro_message
      from app.invitations i
      join app.campaign_participants p on p.id = i.participant_id
      join app.campaigns c on c.id = i.campaign_id
      join app.clients cl on cl.id = i.client_id
      left join lateral (
        select c2.full_name, c2.email from app.client_contacts c2
         where (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
            or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations and c2.email is not null)
         order by c2.is_primary desc, c2.created_at limit 1) ct on true
     where i.campaign_id = ${campaignId} and i.status = 'not_sent' and not p.is_excluded`;
  let queued = 0;
  for (const r of rows) {
    if (!r.contactEmail) continue;
    const id = await enqueueEmail(tx, {
      kind,
      dedupeKey: `invitation:${r.invitationId}`,
      to: r.contactEmail,
      toName: r.contactName,
      subject: `Do your phones need to change for ${r.campaignName}?`,
      params: { businessName: r.businessName, contactName: r.contactName, campaignName: r.campaignName, deadline: r.deadline ? formatDate(r.deadline) : null, introMessage: r.introMessage },
      campaignId,
      invitationId: r.invitationId,
      clientId: r.clientId,
      createdBy: staff?.id ?? null,
    });
    if (id) {
      await tx`update app.invitations set status = 'queued' where id = ${r.invitationId} and status = 'not_sent'`;
      await tx`insert into app.invitation_events (invitation_id, kind) values (${r.invitationId}, 'queued')`;
      queued++;
    }
  }
  return queued;
}

export async function launchCampaign(staff: Staff, campaignId: string) {
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ status: string; name: string; sendAt: Date | null; participants: number }[]>`
      select c.status, c.name, c.send_at, (select count(*)::int from app.campaign_participants p where p.campaign_id = c.id and not p.is_excluded) as participants
        from app.campaigns c where c.id = ${campaignId} for update`;
    if (!c) throw new Error("Campaign not found");
    if (c.status !== "draft") throw new Error("This campaign has already been launched.");
    if (c.participants === 0) throw new Error("Add at least one client before launching.");
    const scheduled = c.sendAt && c.sendAt.getTime() > Date.now();
    await tx`update app.campaigns set status = ${scheduled ? "scheduled" : "active"}::app.campaign_status, launched_at = now() where id = ${campaignId}`;
    const invited = await issueMissingInvitations(tx, staff, campaignId, !scheduled);
    await audit(tx, "campaign.launched", { type: "campaign", id: campaignId }, `${scheduled ? "Scheduled" : "Launched"} “${c.name}” with ${invited} invitation(s)`, { scheduled: Boolean(scheduled) });
    return { scheduled: Boolean(scheduled), invited };
  });
}

export async function setCampaignStatus(staff: Staff, campaignId: string, action: "pause" | "resume" | "close" | "archive" | "reopen") {
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ status: string; name: string }[]>`select status, name from app.campaigns where id = ${campaignId} for update`;
    if (!c) throw new Error("Campaign not found");
    const allowed: Record<string, string[]> = { pause: ["active"], resume: ["paused"], close: ["active", "paused", "scheduled"], archive: ["closed", "draft"], reopen: ["closed"] };
    if (!allowed[action].includes(c.status)) throw new Error("That action isn't available for this campaign right now.");
    const next = { pause: "paused", resume: "active", close: "closed", archive: "archived", reopen: "active" }[action];
    await tx`
      update app.campaigns set status = ${next}::app.campaign_status,
        reminders_paused = ${action === "pause" ? true : action === "resume" ? false : tx`reminders_paused`},
        closed_at = ${action === "close" ? tx`now()` : tx`closed_at`},
        archived_at = ${action === "archive" ? tx`now()` : tx`archived_at`}
      where id = ${campaignId}`;
    if (action === "close" || action === "archive") {
      await tx`update app.email_outbox set status = 'cancelled' where campaign_id = ${campaignId} and status = 'queued' and kind in ('invitation', 'reminder')`;
    }
    const verb = { pause: "paused", resume: "resumed", close: "closed", archive: "archived", reopen: "reopened" }[action];
    await audit(tx, `campaign.${verb}`, { type: "campaign", id: campaignId }, `${verb[0].toUpperCase() + verb.slice(1)} “${c.name}”`);
  });
}

/**
 * Permanently deletes a campaign that no client has started a request in. Admin only, enforced by
 * RLS and the `campaigns_before_delete` trigger, which also removes invitations and cancels queued
 * emails. Campaigns with client requests must be closed and archived instead. The audit log keeps a record.
 */
export async function deleteCampaign(staff: Staff, campaignId: string, confirmName: string) {
  if (!can(staff, "admin")) throw new PermissionError("Only administrators can delete campaigns.");
  return asStaff(staff, async (tx) => {
    const [c] = await tx<{ name: string; status: string; participants: number; invitations: number; sentInvitations: number; requests: number }[]>`
      select c.name, c.status,
             (select count(*)::int from app.campaign_participants p where p.campaign_id = c.id) as participants,
             (select count(*)::int from app.invitations i where i.campaign_id = c.id) as invitations,
             (select count(*)::int from app.invitations i where i.campaign_id = c.id and i.sent_at is not null) as sent_invitations,
             (select count(*)::int from app.requests r where r.campaign_id = c.id) as requests
        from app.campaigns c where c.id = ${campaignId} for update`;
    if (!c) throw new Error("Campaign not found");
    if (c.requests > 0) throw new Error("Clients have already responded to this campaign, so it can't be deleted. Close and archive it instead.");
    if (confirmName.trim() !== c.name.trim()) throw new Error("Type the campaign name exactly to confirm.");
    await audit(tx, "campaign.deleted", { type: "campaign", id: campaignId }, `Deleted campaign “${c.name}”`, {
      name: c.name,
      status: c.status,
      participants: c.participants,
      invitations: c.invitations,
      sentInvitations: c.sentInvitations,
    });
    const deleted = await tx`delete from app.campaigns where id = ${campaignId} returning id`;
    // RLS hides the row from anyone who isn't an administrator, so nothing is deleted for them.
    if (deleted.length === 0) throw new PermissionError("Only administrators can delete campaigns.");
    return c.name;
  });
}

export async function duplicateCampaign(staff: Staff, sourceId: string) {
  const src = await getCampaign(staff, sourceId);
  if (!src) throw new Error("Campaign not found");
  const shiftYear = (d: string | null) => (d ? `${Number(d.slice(0, 4)) + 1}${d.slice(4)}` : null);
  const c = src.campaign;
  // Dates move forward one year; tokens, statuses and deadlines are never carried over.
  const newId = await createCampaign(
    staff,
    {
      name: c.name.replace(/\b(20\d\d)\b/g, (y) => String(Number(y) + 1)).replace(/\(copy\)$/, "").trim() + (/\b20\d\d\b/.test(c.name) ? "" : " (copy)"),
      kind: c.kind as CampaignInput["kind"],
      periodStart: shiftYear(c.periodStart)!,
      periodEnd: shiftYear(c.periodEnd)!,
      responseDeadline: shiftYear(c.responseDeadline),
      invitationExpiresOn: shiftYear(c.invitationExpiresAt.toISOString().slice(0, 10))!,
      sendAt: null,
      reminderIntervalDays: c.reminderIntervalDays,
      maxReminders: c.maxReminders,
      introMessage: c.introMessage,
      holidayPhrase: c.holidayPhrase,
      defaultTemplateId: c.defaultTemplateId,
      holidayIds: [],
    },
    sourceId,
  );
  await asStaff(staff, async (tx) => {
    await tx`
      insert into app.campaign_participants (campaign_id, client_id, location_ids, phone_system_ids, recipient_contact_id)
      select ${newId}, p.client_id, p.location_ids, p.phone_system_ids, p.recipient_contact_id
        from app.campaign_participants p join app.clients cl on cl.id = p.client_id
       where p.campaign_id = ${sourceId} and not p.is_excluded and not cl.is_archived`;
    // Re-match holidays by name and jurisdiction in the following year, where they exist.
    await tx`
      insert into app.campaign_holidays (campaign_id, holiday_id)
      select ${newId}, h2.id from app.campaign_holidays ch
        join app.holidays h on h.id = ch.holiday_id
        join app.holidays h2 on h2.name = h.name and h2.jurisdiction = h.jurisdiction
                            and extract(year from h2.holiday_date) = extract(year from h.holiday_date) + 1
       where ch.campaign_id = ${sourceId}
      on conflict do nothing`;
  });
  return newId;
}

/** Decrypts a live invitation link for staff to share manually. Logged every time. */
export async function revealInvitationLink(staff: Staff, invitationId: string) {
  return asStaff(staff, async (tx) => {
    const [inv] = await tx<{ tokenCiphertext: string; status: string; expiresAt: Date; clientId: string; businessName: string }[]>`
      select i.token_ciphertext, i.status, i.expires_at, i.client_id, cl.business_name
        from app.invitations i join app.clients cl on cl.id = i.client_id where i.id = ${invitationId}`;
    if (!inv || inv.status === "revoked") throw new Error("This invitation is no longer active.");
    if (inv.expiresAt < new Date()) throw new Error("This invitation has expired. Rotate it to issue a new link.");
    await tx`insert into app.invitation_events (invitation_id, kind, detail) values (${invitationId}, 'link_copied', ${tx.json({ by: staff.id })})`;
    await audit(tx, "invitation.link_copied", { type: "invitation", id: invitationId, clientId: inv.clientId }, `Copied invitation link for ${inv.businessName}`);
    return invitationLink(decryptToken(inv.tokenCiphertext));
  });
}

/** Revokes the current link and issues a fresh one. Old links and their sessions stop working immediately. */
export async function rotateInvitation(staff: Staff, invitationId: string, opts: { send: boolean }) {
  return asStaff(staff, async (tx) => {
    const [inv] = await tx<{ participantId: string; campaignId: string; clientId: string; businessName: string; campaignStatus: string }[]>`
      select i.participant_id, i.campaign_id, i.client_id, cl.business_name, c.status as campaign_status
        from app.invitations i join app.clients cl on cl.id = i.client_id join app.campaigns c on c.id = i.campaign_id
       where i.id = ${invitationId} for update of i`;
    if (!inv) throw new Error("Invitation not found");
    await tx`update app.invitations set status = 'revoked', revoked_at = now(), revoked_reason = 'Replaced with a new link' where id = ${invitationId} and status <> 'revoked'`;
    await tx`update app.email_outbox set status = 'cancelled' where invitation_id = ${invitationId} and status = 'queued'`;
    await tx`insert into app.invitation_events (invitation_id, kind) values (${invitationId}, 'rotated')`;
    const newId = await issueInvitation(tx, staff, inv.participantId);
    await tx`update app.invitations set replaced_by = ${newId} where id = ${invitationId}`;
    if (opts.send && ["active", "paused"].includes(inv.campaignStatus)) await queueInvitationEmails(tx, staff, inv.campaignId, "invitation");
    await audit(tx, "invitation.rotated", { type: "invitation", id: newId, clientId: inv.clientId }, `Issued a new invitation link for ${inv.businessName}`, { previous: invitationId });
    return newId;
  });
}

export async function revokeInvitation(staff: Staff, invitationId: string, reason: string) {
  return asStaff(staff, async (tx) => {
    const [inv] = await tx<{ clientId: string; businessName: string }[]>`
      select i.client_id, cl.business_name from app.invitations i join app.clients cl on cl.id = i.client_id where i.id = ${invitationId}`;
    if (!inv) throw new Error("Invitation not found");
    await tx`update app.invitations set status = 'revoked', revoked_at = now(), revoked_reason = ${reason.slice(0, 300) || "Revoked by staff"} where id = ${invitationId} and status <> 'revoked'`;
    await tx`update app.email_outbox set status = 'cancelled' where invitation_id = ${invitationId} and status = 'queued'`;
    await tx`insert into app.invitation_events (invitation_id, kind, detail) values (${invitationId}, 'revoked', ${tx.json({ reason })})`;
    await audit(tx, "invitation.revoked", { type: "invitation", id: invitationId, clientId: inv.clientId }, `Revoked invitation for ${inv.businessName}`, { reason });
  });
}

/** Sends a reminder now for one invitation, outside the automatic schedule. */
export async function sendReminderNow(staff: Staff, invitationId: string) {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<{ clientId: string; businessName: string; campaignId: string; campaignName: string; deadline: string | null; contactName: string | null; contactEmail: string | null; remindersSent: number; status: string; responded: boolean }[]>`
      select cl.id as client_id, cl.business_name, c.id as campaign_id, c.name as campaign_name, c.response_deadline as deadline,
             ct.full_name as contact_name, ct.email as contact_email, i.reminders_sent, i.status,
             exists (select 1 from app.requests r where r.participant_id = i.participant_id and r.current_revision_id is not null) as responded
        from app.invitations i
        join app.campaign_participants p on p.id = i.participant_id
        join app.campaigns c on c.id = i.campaign_id
        join app.clients cl on cl.id = i.client_id
        left join lateral (select c2.full_name, c2.email from app.client_contacts c2
           where (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
              or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations and c2.email is not null)
           order by c2.is_primary desc limit 1) ct on true
       where i.id = ${invitationId}`;
    if (!r || r.status === "revoked") throw new Error("This invitation is no longer active.");
    if (r.responded) throw new Error("This client has already responded.");
    if (!r.contactEmail) throw new Error("This client has no contact email. Copy the link and send it another way.");
    await enqueueEmail(tx, {
      kind: "reminder",
      dedupeKey: `reminder:${invitationId}:manual:${Date.now()}`,
      to: r.contactEmail,
      toName: r.contactName,
      subject: `Reminder: do your phones need to change for ${r.campaignName}?`,
      params: { businessName: r.businessName, contactName: r.contactName, campaignName: r.campaignName, deadline: r.deadline ? formatDate(r.deadline) : null },
      campaignId: r.campaignId,
      invitationId,
      clientId: r.clientId,
      createdBy: staff.id,
    });
    await audit(tx, "invitation.reminder_queued", { type: "invitation", id: invitationId, clientId: r.clientId }, `Queued a reminder for ${r.businessName}`);
  });
}

export { todayIn };
