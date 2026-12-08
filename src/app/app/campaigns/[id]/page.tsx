import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button-styles";
import { ButtonLink } from "@/components/ui/button-link";
import { DescriptionList } from "@/components/ui/description-list";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { CAMPAIGN_KIND, CAMPAIGN_STATUS, IMPLEMENTATION_STATUS, INVITATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { campaignStats, getCampaign } from "@/lib/staff/campaigns";
import { formatDate, formatInstant, formatShortDate, todayIn } from "@/lib/time";
import { duplicateAction, launchAction, statusAction } from "../actions";
import { AddClients, CampaignAction, DeleteCampaign } from "./client-parts";
import { CampaignStats } from "./campaign-stats";
import { ClientsPanel, type ClientRow } from "./clients-panel";

export const metadata: Metadata = { title: "Campaign" };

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

  const rows: ClientRow[] = participants.map((p) => {
    const inv = p.invitationStatus ? INVITATION_STATUS[p.invitationStatus] : null;
    const note = p.firstInteractionAt
      ? `Opened ${formatInstant(p.firstInteractionAt, tz)}`
      : (p.passiveCount ?? 0) > 0
        ? "Link accessed (possibly a scanner)"
        : p.sentAt
          ? `Sent ${formatInstant(p.sentAt, tz)}`
          : "";
    const impl = IMPLEMENTATION_STATUS[p.implementationStatus ?? "not_started"];
    const failed = p.emailFailed || p.invitationStatus === "delivery_failed";
    const responded = Boolean(p.lastSubmittedAt);
    return {
      participantId: p.participantId,
      clientId: p.clientId,
      name: p.businessName,
      jurisdiction: p.jurisdiction,
      excluded: p.isExcluded,
      contactName: p.contactName,
      contactEmail: p.contactEmail,
      invitation: inv ? { tone: failed ? "danger" : inv.tone, label: p.emailFailed && p.invitationStatus !== "delivery_failed" ? "Email failed" : inv.label } : null,
      invitationNote: note,
      response: p.responseStatus ? RESPONSE_STATUS[p.responseStatus] : null,
      openAsNormal: p.operation === "normal",
      setup: p.requestId && p.lastSubmittedAt ? { ...impl, requestId: p.requestId } : null,
      invitationId: p.invitationId,
      live: live && !p.isExcluded && p.invitationStatus !== "expired" && Boolean(p.invitationId),
      canRemind: !p.lastSubmittedAt && Boolean(p.contactEmail),
      responded,
      needsAttention: !p.isExcluded && (failed || !p.contactEmail || p.implementationStatus === "awaiting_clarification" || Boolean(c.responseDeadline && c.responseDeadline < today && !responded)),
      remindersSent: p.remindersSent ?? 0,
    };
  });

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

      {c.status !== "draft" && <CampaignStats campaignId={c.id} s={s} />}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ClientsPanel campaignId={c.id} rows={rows} canOperate={operate && c.status !== "archived"} />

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
