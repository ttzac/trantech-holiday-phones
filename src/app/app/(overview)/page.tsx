import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Stat } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { IMPLEMENTATION_STATUS } from "@/lib/labels";
import { formatDate, formatInstant, formatShortDate, todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Overview" };

type Row = { id: string; reference: string; businessName: string; implementationStatus: string; closureStartsAt: Date | null; timezone: string; assignedName: string | null; needsReverification: boolean };

export default async function OverviewPage({ searchParams }: PageProps<"/app">) {
  const staff = await requireStaff();
  const denied = (await searchParams).denied === "1";
  const today = todayIn("Australia/Brisbane");
  const data = await asStaff(staff, async (tx) => {
    const base = (where: ReturnType<typeof tx>, limit = 6) => tx<Row[]>`
      select r.id, r.reference, cl.business_name, r.implementation_status, r.closure_starts_at, cl.timezone, sp.full_name as assigned_name, r.needs_reverification
        from app.requests r join app.clients cl on cl.id = r.client_id join app.campaigns c on c.id = r.campaign_id
        left join app.staff_profiles sp on sp.id = r.assigned_to
       where c.status <> 'archived' and ${where}
       order by r.closure_starts_at asc nulls last, r.last_submitted_at asc limit ${limit}`;
    const [review, ready, mine, closingSoon, counts, campaigns, holidays, failed, restore, completed] = await Promise.all([
      base(tx`r.implementation_status = 'awaiting_review'`),
      base(tx`r.implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress')`),
      base(tx`r.assigned_to = ${staff.id} and r.implementation_status not in ('completed', 'no_change_required', 'cancelled', 'verified')`),
      base(tx`r.closure_starts_at between now() and now() + interval '7 days' and r.implementation_status not in ('verified', 'completed', 'no_change_required', 'cancelled')`, 8),
      tx<{ review: number; clarification: number; ready: number; configured: number; closingSoon: number }[]>`
        select count(*) filter (where implementation_status = 'awaiting_review')::int as review,
               count(*) filter (where implementation_status = 'awaiting_clarification')::int as clarification,
               count(*) filter (where implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress'))::int as ready,
               count(*) filter (where implementation_status = 'configured')::int as configured,
               count(*) filter (where closure_starts_at between now() and now() + interval '7 days' and implementation_status not in ('verified', 'completed', 'no_change_required', 'cancelled'))::int as closing_soon
          from app.requests r join app.campaigns c on c.id = r.campaign_id where c.status <> 'archived'`,
      tx<{ id: string; name: string; status: string; responseDeadline: string | null; total: number; responded: number; done: number; overdue: boolean }[]>`
        select c.id, c.name, c.status, c.response_deadline,
               count(p.id) filter (where not p.is_excluded)::int as total,
               count(r.current_revision_id)::int as responded,
               count(*) filter (where r.implementation_status in ('completed', 'no_change_required', 'verified'))::int as done,
               coalesce(c.response_deadline < ${today}::date, false) as overdue
          from app.campaigns c left join app.campaign_participants p on p.campaign_id = c.id left join app.requests r on r.participant_id = p.id
         where c.status in ('scheduled', 'active', 'paused') group by c.id order by c.period_start`,
      tx<{ name: string; holidayDate: string; jurisdictions: string[] }[]>`
        select name, holiday_date, array_agg(distinct jurisdiction::text order by jurisdiction::text) as jurisdictions
          from app.holidays where not is_hidden and regional_note is null and holiday_date between ${today}::date and ${today}::date + 45
         group by name, holiday_date order by holiday_date limit 8`,
      tx<{ n: number }[]>`select count(*)::int as n from app.email_outbox where status in ('failed', 'bounced') and updated_at > now() - interval '14 days'`,
      tx<{ id: string; requestId: string; title: string; dueAt: Date; businessName: string }[]>`
        select t.id, t.request_id, t.title, t.due_at, cl.business_name from app.follow_up_tasks t join app.requests r on r.id = t.request_id join app.clients cl on cl.id = r.client_id
         where t.status = 'open' and t.due_at < now() + interval '3 days' order by t.due_at limit 5`,
      base(tx`r.implementation_status in ('completed', 'no_change_required') and r.completed_at > now() - interval '7 days'`, 5),
    ]);
    return { review, ready, mine, closingSoon, counts: counts[0], campaigns, holidays, failed: failed[0].n, restore, completed };
  });

  const nothingToDo = data.counts.review + data.counts.ready + data.counts.closingSoon + data.counts.configured === 0;
  const greeting = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <>
      <PageHeader title={nothingToDo ? "Nothing needs attention right now" : "Here's what needs doing"} description={greeting} />

      <div className="mb-6 flex flex-col gap-3 empty:hidden">
        {denied && <Alert tone="warning" title="You don't have permission for that page." />}
        {data.failed > 0 && (
          <Alert
            tone="error"
            title={`${data.failed} email${data.failed === 1 ? "" : "s"} failed to send recently`}
            actions={
              can(staff, "admin") ? (
                <LinkButton href="/app/settings/email" size="sm">
                  Review failed emails
                </LinkButton>
              ) : undefined
            }
          >
            {can(staff, "admin") ? undefined : "An administrator can review them in Settings → Email."}
          </Alert>
        )}
        {!emailConfigured() && data.campaigns.length > 0 && (
          <Alert tone="warning" title="Email isn't set up">
            Invitations and reminders aren&apos;t being emailed. Copy each client&apos;s link from their campaign.
          </Alert>
        )}
      </div>

      <Card className="mb-6">
        <CardBody>
          <div className="grid grid-cols-2 gap-px bg-line-subtle md:grid-cols-4">
            <Count label="To review" value={data.counts.review} href="/app/requests?view=review" urgent={data.counts.review > 0} />
            <Count label="To configure" value={data.counts.ready} href="/app/requests?view=ready" />
            <Count label="To verify" value={data.counts.configured} href="/app/requests?view=configured" />
            <Count label="Closing within 7 days, not verified" value={data.counts.closingSoon} href="/app/requests?view=upcoming" urgent={data.counts.closingSoon > 0} />
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          {data.closingSoon.length > 0 && <RequestList title="Closing soon — not yet verified" rows={data.closingSoon} href="/app/requests?view=upcoming" showClosure />}
          <RequestList title="Awaiting review" rows={data.review} href="/app/requests?view=review" empty="No new submissions to review." />
          <RequestList title="Ready to configure in Maxo" rows={data.ready} href="/app/requests?view=ready" empty="Nothing waiting for configuration." showClosure />
          {data.mine.length > 0 && <RequestList title="Assigned to you" rows={data.mine} href="/app/requests?view=mine" showClosure />}
          {data.completed.length > 0 && <RequestList title="Completed this week" rows={data.completed} href="/app/requests?view=completed" />}
        </div>

        <div className="flex flex-col gap-6">
          {data.restore.length > 0 && (
            <Panel title="Restore normal operation">
              <ul className="flex flex-col gap-3">
                {data.restore.map((t) => (
                  <li key={t.id}>
                    <LinkButton href={`/app/requests/${t.requestId}`} tone="black">
                      {t.businessName}
                    </LinkButton>
                    <p className="text-sm text-fg-muted">Due {formatInstant(t.dueAt, "Australia/Brisbane")}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel
            title="Active campaigns"
            actions={
              <LinkButton href="/app/campaigns" tone="gray" size="sm">
                All
              </LinkButton>
            }
          >
            {data.campaigns.length === 0 ? (
              <div className="flex flex-col items-start gap-3 text-base text-fg-secondary">
                No campaign is running.
                {can(staff, "operate") && (
                  <LinkButton href="/app/campaigns/new" size="sm">
                    Start a campaign
                  </LinkButton>
                )}
              </div>
            ) : (
              <ul className="flex flex-col gap-5">
                {data.campaigns.map((c) => {
                  const pct = c.total ? Math.round((c.responded / c.total) * 100) : 0;
                  return (
                    <li key={c.id} className="flex flex-col gap-2">
                      <LinkButton href={`/app/campaigns/${c.id}`} tone="black">
                        {c.name}
                      </LinkButton>
                      <ProgressBar value={pct} label={`${c.name} responses`} labelPosition="right" />
                      <p className="tabular text-sm text-fg-muted">
                        {c.responded} of {c.total} responded · {c.done} done
                        {c.responseDeadline && (c.overdue ? <span className="text-warning-text"> · reply-by date passed</span> : ` · reply by ${formatShortDate(c.responseDeadline)}`)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel
            title="Upcoming public holidays"
            actions={
              <LinkButton href="/app/holidays" tone="gray" size="sm">
                Calendar
              </LinkButton>
            }
          >
            {data.holidays.length === 0 ? (
              <p className="text-base text-fg-secondary">None in the next six weeks.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.holidays.map((h) => (
                  <li key={h.name + h.holidayDate} className="flex justify-between gap-3 text-base">
                    <span>
                      <span className="text-fg">{h.name}</span>
                      <span className="block text-sm text-fg-muted">{h.jurisdictions.length === 8 ? "All states" : h.jurisdictions.join(", ")}</span>
                    </span>
                    <span className="tabular shrink-0 text-fg-secondary">{formatDate(h.holidayDate, { year: false })}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function Count({ label, value, href, urgent }: { label: string; value: number; href: string; urgent?: boolean }) {
  return <Stat label={label} href={href} value={<span className={urgent ? "text-fg" : "text-fg-secondary"}>{value}</span>} className="bg-surface" />;
}

function RequestList({ title, rows, href, empty, showClosure }: { title: string; rows: Row[]; href: string; empty?: string; showClosure?: boolean }): ReactNode {
  return (
    <Panel
      title={title}
      flush
      actions={
        <LinkButton href={href} tone="gray" size="sm">
          View all
        </LinkButton>
      }
    >
      {rows.length === 0 ? (
        <EmptyState title={empty ?? "Nothing here"} className="py-8" />
      ) : (
        <ul className="divide-y divide-line-subtle">
          {rows.map((r) => (
            <li key={r.id} className="relative flex items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-subtle">
              <div className="min-w-0">
                <LinkButton href={`/app/requests/${r.id}`} tone="black" className="after:absolute after:inset-0">
                  {r.businessName}
                </LinkButton>
                <p className="text-sm text-fg-muted">
                  <span className="font-mono">{r.reference}</span>
                  {r.assignedName && ` · ${r.assignedName}`}
                  {r.needsReverification && <span className="text-warning-text"> · amended after setup</span>}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</StatusBadge>
                {showClosure && r.closureStartsAt && <p className="tabular text-sm text-fg-muted">Closes {formatInstant(r.closureStartsAt, r.timezone)}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
