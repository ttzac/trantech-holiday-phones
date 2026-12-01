import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { buttonClass, DescriptionList, Empty, LinkButton, Notice, PageHeader, Panel, Stat, Status } from "@/components/ui";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { CAMPAIGN_KIND, CAMPAIGN_STATUS, IMPLEMENTATION_STATUS, INVITATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { campaignStats, getCampaign } from "@/lib/staff/campaigns";
import { formatDate, formatInstant, formatShortDate, todayIn } from "@/lib/time";
import { duplicateAction, launchAction, statusAction } from "../actions";
import { AddClients, CampaignAction, ParticipantMenu } from "./client-parts";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage({ params }: PageProps<"/app/campaigns/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const staff = await requireStaff();
  const data = await getCampaign(staff, id);
  if (!data) notFound();
  const { campaign: c, participants, holidays } = data;
  const operate = can(staff, "operate");
  const today = todayIn("Australia/Brisbane");
  const s = campaignStats(participants, c.responseDeadline, today);
  const live = ["scheduled", "active", "paused"].includes(c.status);
  const tz = "Australia/Brisbane";

  const { available, groups } = operate && c.status !== "archived" && c.status !== "closed"
    ? await asStaff(staff, async (tx) => ({
        available: await tx<{ id: string; businessName: string; jurisdiction: string; hasEmail: boolean; groupIds: string[] }[]>`
          select cl.id, cl.business_name, cl.jurisdiction,
                 exists (select 1 from app.client_contacts ct where ct.client_id = cl.id and ct.email is not null and ct.receives_invitations) as has_email,
                 coalesce(array_agg(gm.group_id) filter (where gm.group_id is not null), '{}') as group_ids
            from app.clients cl left join app.client_group_members gm on gm.client_id = cl.id
           where not cl.is_archived and not exists (select 1 from app.campaign_participants p where p.campaign_id = ${id} and p.client_id = cl.id and not p.is_excluded)
           group by cl.id order by cl.business_name`,
        groups: await tx<{ id: string; name: string }[]>`select id, name from app.client_groups order by name`,
      }))
    : { available: [], groups: [] };

  return (
    <>
      <PageHeader
        back={{ href: "/app/campaigns", label: "Campaigns" }}
        title={c.name}
        description={
          <>
            {CAMPAIGN_KIND[c.kind]} · {formatShortDate(c.periodStart)} – {formatShortDate(c.periodEnd)}
            {c.responseDeadline && ` · reply by ${formatShortDate(c.responseDeadline)}`}
          </>
        }
        actions={
          <>
            <Status tone={CAMPAIGN_STATUS[c.status].tone} className="mr-2">
              {CAMPAIGN_STATUS[c.status].label}
            </Status>
            <a href={`/api/export/requests?campaign=${c.id}`} className={buttonClass("secondary", "sm")}>
              <Download size={14} aria-hidden /> CSV
            </a>
            {operate && c.status !== "archived" && <LinkButton href={`/app/campaigns/${c.id}/edit`} size="sm">Edit</LinkButton>}
            {operate && <CampaignAction action={duplicateAction} campaignId={c.id} label="Duplicate" />}
            {operate && c.status === "active" && <CampaignAction action={statusAction} campaignId={c.id} value="pause" label="Pause reminders" />}
            {operate && c.status === "paused" && <CampaignAction action={statusAction} campaignId={c.id} value="resume" label="Resume reminders" />}
            {operate && live && <CampaignAction action={statusAction} campaignId={c.id} value="close" label="Close" confirm="Close this campaign? Client links stop working and reminders stop. Submitted requests stay available." />}
            {operate && c.status === "closed" && <CampaignAction action={statusAction} campaignId={c.id} value="reopen" label="Reopen" />}
            {operate && (c.status === "closed" || c.status === "draft") && <CampaignAction action={statusAction} campaignId={c.id} value="archive" label="Archive" confirm="Archive this campaign? It will be hidden from day-to-day views." />}
            {operate && c.status === "draft" && <CampaignAction action={launchAction} campaignId={c.id} label={c.sendAt && c.sendAt > new Date() ? "Schedule launch" : "Launch"} variant="primary" confirm={`Launch and ${c.sendAt && c.sendAt > new Date() ? "schedule" : "send"} invitations to ${s.total} client(s)?`} />}
          </>
        }
      />

      {c.status === "draft" && (
        <Notice tone="info" className="mb-6" title="Draft">
          Add clients and check the dates. Launching issues each client a personal link{c.sendAt ? ` and emails it on ${formatInstant(c.sendAt, tz)}` : " and emails it straight away"}.
        </Notice>
      )}
      {live && !emailConfigured() && (
        <Notice tone="warning" className="mb-6" title="Email isn't set up">
          Invitations are not being emailed. Use “Copy link” to send each client their personal link yourself, or configure Resend in Settings.
        </Notice>
      )}

      {c.status !== "draft" && (
        <div className="mb-6 grid grid-cols-2 gap-1 rounded-[var(--radius-panel)] border border-line bg-surface p-1 shadow-[var(--shadow-hairline)] sm:grid-cols-4 xl:grid-cols-8">
          <Stat label="Clients" value={s.total} />
          <Stat label="Invites sent" value={s.sent} hint={s.failedDeliveries ? `${s.failedDeliveries} failed` : undefined} />
          <Stat label="Opened" value={s.interacted} hint={s.passiveOnly ? `${s.passiveOnly} link scans only` : undefined} />
          <Stat label="Outstanding" value={s.outstanding} hint={s.overdue ? `${s.overdue} overdue` : s.drafts ? `${s.drafts} in progress` : undefined} />
          <Stat label="Responded" value={s.responded} hint={s.normal ? `${s.normal} open as normal` : undefined} />
          <Stat label="To review" value={s.awaitingReview} href={`/app/requests?view=review&campaign=${c.id}`} hint={s.awaitingClarification ? `${s.awaitingClarification} need client` : undefined} />
          <Stat label="To configure" value={s.readyToConfigure} href={`/app/requests?view=ready&campaign=${c.id}`} hint={s.configured ? `${s.configured} awaiting verify` : undefined} />
          <Stat label="Done" value={s.completed + s.verified} hint={s.verified ? `${s.verified} verified, not closed` : undefined} />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Clients" description={`${s.total} in this campaign`} flush>
          {participants.length === 0 ? (
            <Empty title="No clients yet">Add clients from the panel {operate ? "alongside" : ""}.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-line text-[12px] text-muted">
                    <th className="px-4 py-2.5 font-medium">Client</th>
                    <th className="px-4 py-2.5 font-medium">Invitation</th>
                    <th className="px-4 py-2.5 font-medium">Client response</th>
                    <th className="px-4 py-2.5 font-medium">Setup</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {participants.map((p) => {
                    const inv = p.invitationStatus ? INVITATION_STATUS[p.invitationStatus] : null;
                    return (
                      <tr key={p.participantId} className={p.isExcluded ? "opacity-50" : ""}>
                        <td className="px-4 py-2.5">
                          <Link href={`/app/clients/${p.clientId}`} className="font-medium text-ink hover:underline">
                            {p.businessName}
                          </Link>
                          <div className="text-[12px] text-muted">{p.isExcluded ? "Removed from campaign" : p.contactEmail ? `${p.contactName ?? ""} · ${p.contactEmail}` : <span className="text-warning">No contact email — copy link to share</span>}</div>
                        </td>
                        <td className="px-4 py-2.5">
                          {inv ? <Status tone={p.emailFailed ? "danger" : inv.tone}>{p.emailFailed && p.invitationStatus !== "delivery_failed" ? "Email failed" : inv.label}</Status> : <span className="text-subtle">{c.status === "draft" ? "Issued on launch" : "—"}</span>}
                          <div className="text-[12px] text-muted">
                            {p.firstInteractionAt
                              ? `Opened ${formatInstant(p.firstInteractionAt, tz)}`
                              : (p.passiveCount ?? 0) > 0
                                ? "Link accessed (possibly a scanner)"
                                : p.sentAt
                                  ? `Sent ${formatInstant(p.sentAt, tz)}`
                                  : ""}
                            {(p.remindersSent ?? 0) > 0 && ` · ${p.remindersSent} reminder${p.remindersSent === 1 ? "" : "s"}`}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          {p.responseStatus ? <Status tone={RESPONSE_STATUS[p.responseStatus].tone}>{RESPONSE_STATUS[p.responseStatus].label}</Status> : <span className="text-subtle">Not started</span>}
                          {p.operation === "normal" && <div className="text-[12px] text-muted">Open as normal</div>}
                        </td>
                        <td className="px-4 py-2.5">
                          {p.requestId && p.lastSubmittedAt ? (
                            <Link href={`/app/requests/${p.requestId}`} className="hover:underline">
                              <Status tone={IMPLEMENTATION_STATUS[p.implementationStatus ?? "not_started"].tone}>{IMPLEMENTATION_STATUS[p.implementationStatus ?? "not_started"].label}</Status>
                            </Link>
                          ) : (
                            <span className="text-subtle">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          {operate && c.status !== "archived" && (
                            <ParticipantMenu campaignId={c.id} participantId={p.participantId} invitationId={p.invitationId} excluded={p.isExcluded} live={live && !p.isExcluded && p.invitationStatus !== "expired"} canRemind={!p.lastSubmittedAt && Boolean(p.contactEmail)} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="space-y-6">
          {operate && c.status !== "archived" && c.status !== "closed" && (
            <Panel title="Add clients">
              <AddClients campaignId={c.id} clients={available} groups={groups} />
            </Panel>
          )}
          <Panel title="Settings">
            <DescriptionList
              className="sm:grid-cols-[120px_1fr]"
              items={[
                { label: "Links expire", value: formatInstant(c.invitationExpiresAt, tz, false) },
                { label: "Invitations", value: c.sendAt ? formatInstant(c.sendAt, tz) : c.launchedAt ? `Sent on launch, ${formatInstant(c.launchedAt, tz)}` : "Sent on launch" },
                { label: "Reminders", value: c.maxReminders === 0 ? "Off" : `Every ${c.reminderIntervalDays} days, up to ${c.maxReminders}${c.remindersPaused ? " (paused)" : ""}` },
                { label: "Holidays", value: holidays.length ? [...new Set(holidays.map((h) => `${h.name} (${formatDate(h.holidayDate, { weekday: false, year: false })})`))].join(", ") : "None selected" },
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
