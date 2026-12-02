import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { cx, Empty, LinkButton, Notice, Panel, Status } from "@/components/ui";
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
      <header className="mb-6">
        <p className="text-[13px] text-muted">{greeting}</p>
        <h1 className="mt-0.5 text-[22px] text-ink">{nothingToDo ? "Nothing needs attention right now" : "Here's what needs doing"}</h1>
      </header>

      {denied && <Notice tone="warning" className="mb-4">You don&apos;t have permission for that page.</Notice>}
      {data.failed > 0 && (
        <Notice tone="danger" className="mb-4" title={`${data.failed} email${data.failed === 1 ? "" : "s"} failed to send recently`}>
          {can(staff, "admin") ? <Link className="link" href="/app/settings/email">Review failed emails</Link> : "An administrator can review them in Settings → Email."}
        </Notice>
      )}
      {!emailConfigured() && data.campaigns.length > 0 && (
        <Notice tone="warning" className="mb-4" title="Email isn't set up">
          Invitations and reminders aren&apos;t being emailed. Copy each client&apos;s link from their campaign.
        </Notice>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Count label="To review" value={data.counts.review} href="/app/requests?view=review" urgent={data.counts.review > 0} />
        <Count label="To configure" value={data.counts.ready} href="/app/requests?view=ready" />
        <Count label="To verify" value={data.counts.configured} href="/app/requests?view=configured" />
        <Count label="Closing within 7 days, not verified" value={data.counts.closingSoon} href="/app/requests?view=upcoming" urgent={data.counts.closingSoon > 0} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {data.closingSoon.length > 0 && <RequestList title="Closing soon — not yet verified" rows={data.closingSoon} href="/app/requests?view=upcoming" showClosure />}
          <RequestList title="Awaiting review" rows={data.review} href="/app/requests?view=review" empty="No new submissions to review." />
          <RequestList title="Ready to configure in Maxo" rows={data.ready} href="/app/requests?view=ready" empty="Nothing waiting for configuration." showClosure />
          {data.mine.length > 0 && <RequestList title="Assigned to you" rows={data.mine} href="/app/requests?view=mine" showClosure />}
          {data.completed.length > 0 && <RequestList title="Completed this week" rows={data.completed} href="/app/requests?view=completed" />}
        </div>

        <div className="space-y-6">
          {data.restore.length > 0 && (
            <Panel title="Restore normal operation">
              <ul className="space-y-3 text-[13px]">
                {data.restore.map((t) => (
                  <li key={t.id}>
                    <Link href={`/app/requests/${t.requestId}`} className="font-medium text-ink hover:underline">
                      {t.businessName}
                    </Link>
                    <p className="text-muted">Due {formatInstant(t.dueAt, "Australia/Brisbane")}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Active campaigns" actions={<Link href="/app/campaigns" className="text-[13px] text-muted hover:text-ink">All</Link>}>
            {data.campaigns.length === 0 ? (
              <div className="text-[13px] text-muted">
                No campaign is running.
                {can(staff, "operate") && (
                  <LinkButton href="/app/campaigns/new" size="sm" className="mt-3">
                    Start a campaign
                  </LinkButton>
                )}
              </div>
            ) : (
              <ul className="space-y-4">
                {data.campaigns.map((c) => {
                  const pct = c.total ? Math.round((c.responded / c.total) * 100) : 0;
                  return (
                    <li key={c.id}>
                      <Link href={`/app/campaigns/${c.id}`} className="text-[14px] font-medium text-ink hover:underline">
                        {c.name}
                      </Link>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
                        <div className="h-full origin-left animate-fill rounded-full bg-brand" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="tabular mt-1.5 text-[12px] text-muted">
                        {c.responded} of {c.total} responded · {c.done} done
                        {c.responseDeadline && (c.overdue ? <span className="text-warning"> · reply-by date passed</span> : ` · reply by ${formatShortDate(c.responseDeadline)}`)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Upcoming public holidays" actions={<Link href="/app/holidays" className="text-[13px] text-muted hover:text-ink">Calendar</Link>}>
            {data.holidays.length === 0 ? (
              <p className="text-[13px] text-muted">None in the next six weeks.</p>
            ) : (
              <ul className="space-y-2.5 text-[13px]">
                {data.holidays.map((h) => (
                  <li key={h.name + h.holidayDate} className="flex justify-between gap-3">
                    <span>
                      <span className="text-ink">{h.name}</span>
                      <span className="block text-[12px] text-muted">{h.jurisdictions.length === 8 ? "All states" : h.jurisdictions.join(", ")}</span>
                    </span>
                    <span className="tabular shrink-0 text-ink-2">{formatDate(h.holidayDate, { year: false })}</span>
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
  return (
    <Link href={href} className="group flex flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3.5 shadow-[var(--shadow-hairline)] transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-[var(--shadow-raised)]">
      <span className="flex items-start justify-between gap-2 text-[13px] text-muted">
        {label}
        {urgent && <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />}
      </span>
      <span className={cx("tabular flex items-center justify-between text-[28px] font-semibold leading-none tracking-[-0.02em]", urgent ? "text-ink" : "text-ink-2")}>
        {value}
        <ArrowRight size={16} className="-translate-x-1 text-subtle opacity-0 transition-[opacity,translate] duration-200 group-hover:translate-x-0 group-hover:text-ink group-hover:opacity-100" aria-hidden />
      </span>
    </Link>
  );
}

function RequestList({ title, rows, href, empty, showClosure }: { title: string; rows: Row[]; href: string; empty?: string; showClosure?: boolean }): ReactNode {
  return (
    <Panel title={title} flush actions={<Link href={href} className="text-[13px] text-muted hover:text-ink">View all</Link>}>
      {rows.length === 0 ? (
        <Empty title={empty ?? "Nothing here"} />
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="relative flex items-center justify-between gap-4 px-5 py-3 transition-colors duration-150 hover:bg-[#fafbfd]">
              <div className="min-w-0">
                <Link href={`/app/requests/${r.id}`} className="text-[14px] font-medium text-ink after:absolute after:inset-0">
                  {r.businessName}
                </Link>
                <p className="text-[12px] text-muted">
                  <span className="font-mono">{r.reference}</span>
                  {r.assignedName && ` · ${r.assignedName}`}
                  {r.needsReverification && <span className="text-warning"> · amended after setup</span>}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <Status tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</Status>
                {showClosure && r.closureStartsAt && <p className="tabular text-[12px] text-muted">Closes {formatInstant(r.closureStartsAt, r.timezone)}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
