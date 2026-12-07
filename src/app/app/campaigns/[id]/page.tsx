import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button-styles";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardBody } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Stat } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { TableContainer } from "@/components/ui/table";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { CAMPAIGN_KIND, CAMPAIGN_STATUS, IMPLEMENTATION_STATUS, INVITATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { campaignStats, getCampaign } from "@/lib/staff/campaigns";
import { formatDate, formatInstant, formatShortDate, todayIn } from "@/lib/time";
import { cx } from "@/utils/cx";
import { duplicateAction, launchAction, statusAction } from "../actions";
import { AddClients, CampaignAction, DeleteCampaign, ParticipantMenu } from "./client-parts";

export const metadata: Metadata = { title: "Campaign" };

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
const td = "border-b border-line-subtle px-3 py-3 align-top text-fg";

export default async function CampaignPage({ params }: PageProps<"/app/campaigns/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const staff = await requireStaff();
  const data = await getCampaign(staff, id);
  if (!data) notFound();
  const { campaign: c, participants, holidays } = data;
  const operate = can(staff, "operate");
  const isAdmin = can(staff, "admin");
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
            <StatusBadge tone={CAMPAIGN_STATUS[c.status].tone} className="mr-2">
              {CAMPAIGN_STATUS[c.status].label}
            </StatusBadge>
            {/* A plain anchor: this is a file download, not a page, so it must not go through the client router. */}
            <a href={`/api/export/requests?campaign=${c.id}`} className={buttonClass({ variant: "secondary", size: "sm", leadingIcon: <Download aria-hidden /> })}>
              <Download aria-hidden /> CSV
            </a>
            {operate && c.status !== "archived" && (
              <ButtonLink href={`/app/campaigns/${c.id}/edit`} size="sm">
                Edit
              </ButtonLink>
            )}
            {operate && <CampaignAction action={duplicateAction} campaignId={c.id} label="Duplicate" />}
            {operate && c.status === "active" && <CampaignAction action={statusAction} campaignId={c.id} value="pause" label="Pause reminders" />}
            {operate && c.status === "paused" && <CampaignAction action={statusAction} campaignId={c.id} value="resume" label="Resume reminders" />}
            {operate && live && <CampaignAction action={statusAction} campaignId={c.id} value="close" label="Close" confirm="Close this campaign? Client links stop working and reminders stop. Submitted requests stay available." />}
            {operate && c.status === "closed" && <CampaignAction action={statusAction} campaignId={c.id} value="reopen" label="Reopen" />}
            {operate && (c.status === "closed" || c.status === "draft") && <CampaignAction action={statusAction} campaignId={c.id} value="archive" label="Archive" confirm="Archive this campaign? It will be hidden from day-to-day views." />}
            {operate && c.status === "draft" && <CampaignAction action={launchAction} campaignId={c.id} label={c.sendAt && c.sendAt > new Date() ? "Schedule launch" : "Launch"} variant="primary" confirm={`Launch and ${c.sendAt && c.sendAt > new Date() ? "schedule" : "send"} invitations to ${s.total} client(s)?`} />}
            {isAdmin && (
              <DeleteCampaign campaignId={c.id} name={c.name} clients={participants.length} sentInvitations={participants.filter((p) => p.sentAt).length} hasRequests={participants.some((p) => p.requestId)} />
            )}
          </>
        }
      />

      {c.status === "draft" && (
        <Alert tone="info" className="mb-6" title="Draft">
          Add clients and check the dates. Launching issues each client a personal link{c.sendAt ? ` and emails it on ${formatInstant(c.sendAt, tz)}` : " and emails it straight away"}.
        </Alert>
      )}
      {live && !emailConfigured() && (
        <Alert tone="warning" className="mb-6" title="Email isn't set up">
          Invitations are not being emailed. Use “Copy link” to send each client their personal link yourself, or configure Resend in Settings.
        </Alert>
      )}

      {c.status !== "draft" && (
        <Card className="mb-6">
          <CardBody>
            <div className="grid grid-cols-2 sm:grid-cols-4">
              <Stat label="Clients" value={s.total} />
              <Stat label="Invites sent" value={s.sent} hint={s.failedDeliveries ? `${s.failedDeliveries} failed` : undefined} />
              <Stat label="Opened" value={s.interacted} hint={s.passiveOnly ? `${s.passiveOnly} link scans only` : undefined} />
              <Stat label="Outstanding" value={s.outstanding} hint={s.overdue ? `${s.overdue} overdue` : s.drafts ? `${s.drafts} in progress` : undefined} />
              <Stat label="Responded" value={s.responded} hint={s.normal ? `${s.normal} open as normal` : undefined} />
              <Stat label="To review" value={s.awaitingReview} href={`/app/requests?view=review&campaign=${c.id}`} hint={s.awaitingClarification ? `${s.awaitingClarification} need client` : undefined} />
              <Stat label="To configure" value={s.readyToConfigure} href={`/app/requests?view=ready&campaign=${c.id}`} hint={s.configured ? `${s.configured} awaiting verify` : undefined} />
              <Stat label="Done" value={s.completed + s.verified} hint={s.verified ? `${s.verified} verified, not closed` : undefined} />
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Clients" description={`${s.total} in this campaign`} flush>
          {participants.length === 0 ? (
            <EmptyState title="No clients yet" description={`Add clients from the panel ${operate ? "alongside" : ""}.`} />
          ) : (
            <TableContainer className="p-1">
              <table className="w-full min-w-[820px] border-separate border-spacing-0 text-base">
                <thead className="bg-subtle">
                  <tr>
                    <th className={th}>Client</th>
                    <th className={th}>Invitation</th>
                    <th className={th}>Client response</th>
                    <th className={th}>Setup</th>
                    <th className={th}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {participants.map((p) => {
                    const inv = p.invitationStatus ? INVITATION_STATUS[p.invitationStatus] : null;
                    return (
                      <tr key={p.participantId} className={cx("hover:bg-subtle [&:last-child>td]:border-0", p.isExcluded && "opacity-50")}>
                        <td className={td}>
                          <LinkButton href={`/app/clients/${p.clientId}`} tone="black">
                            {p.businessName}
                          </LinkButton>
                          <div className="text-sm text-fg-muted">{p.isExcluded ? "Removed from campaign" : p.contactEmail ? `${p.contactName ?? ""} · ${p.contactEmail}` : <span className="text-warning-text">No contact email — copy link to share</span>}</div>
                        </td>
                        <td className={td}>
                          {inv ? <StatusBadge tone={p.emailFailed ? "danger" : inv.tone}>{p.emailFailed && p.invitationStatus !== "delivery_failed" ? "Email failed" : inv.label}</StatusBadge> : <span className="text-fg-muted">{c.status === "draft" ? "Issued on launch" : "—"}</span>}
                          <div className="mt-1 text-sm text-fg-muted">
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
                        <td className={td}>
                          {p.responseStatus ? <StatusBadge tone={RESPONSE_STATUS[p.responseStatus].tone}>{RESPONSE_STATUS[p.responseStatus].label}</StatusBadge> : <span className="text-fg-muted">Not started</span>}
                          {p.operation === "normal" && <div className="mt-1 text-sm text-fg-muted">Open as normal</div>}
                        </td>
                        <td className={td}>
                          {p.requestId && p.lastSubmittedAt ? (
                            <LinkButton href={`/app/requests/${p.requestId}`} tone="black">
                              <StatusBadge tone={IMPLEMENTATION_STATUS[p.implementationStatus ?? "not_started"].tone}>{IMPLEMENTATION_STATUS[p.implementationStatus ?? "not_started"].label}</StatusBadge>
                            </LinkButton>
                          ) : (
                            <span className="text-fg-muted">—</span>
                          )}
                        </td>
                        <td className={cx(td, "text-right")}>
                          {operate && c.status !== "archived" && (
                            <ParticipantMenu campaignId={c.id} participantId={p.participantId} invitationId={p.invitationId} excluded={p.isExcluded} live={live && !p.isExcluded && p.invitationStatus !== "expired"} canRemind={!p.lastSubmittedAt && Boolean(p.contactEmail)} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableContainer>
          )}
        </Panel>

        <div className="flex flex-col gap-group">
          {operate && c.status !== "archived" && c.status !== "closed" && (
            <Panel title="Add clients">
              <AddClients campaignId={c.id} clients={available} groups={groups} />
            </Panel>
          )}
          <Panel title="Settings">
            <DescriptionList
              className="grid-cols-[120px_1fr]"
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
