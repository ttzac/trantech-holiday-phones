import { ArrowRight, CalendarClock, ChevronRight, Inbox, ShieldCheck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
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

  const summary = [
    data.counts.review && `${data.counts.review} to review`,
    data.counts.ready && `${data.counts.ready} to configure`,
    data.counts.configured && `${data.counts.configured} to verify`,
    data.counts.closingSoon && `${data.counts.closingSoon} closing within 7 days`,
  ].filter(Boolean);

  // The single most useful next step: the soonest unverified closure, then the oldest submission, then setup work.
  const next = data.closingSoon[0]
    ? { row: data.closingSoon[0], kicker: "Closes soon and isn't verified yet" }
    : data.review[0]
      ? { row: data.review[0], kicker: "Submitted and waiting for review" }
      : data.ready[0]
        ? { row: data.ready[0], kicker: "Ready to set up in Maxo" }
        : null;

  return (
    <>
      <PageHeader eyebrow={greeting} title={nothingToDo ? "You're all caught up" : "Here's what needs doing"} description={summary.length ? summary.join(" · ") : "No requests need attention right now."} />

      <div className="-mt-group mb-section flex flex-col gap-item empty:hidden">
        {denied && <Alert tone="warning" size="sm" title="You don't have permission for that page." />}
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

      <section aria-label="Workload" className="mb-section grid gap-item lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <NextUp next={next} />
        <div className="grid grid-cols-2 gap-item">
          <Count icon={<Inbox />} label="To review" value={data.counts.review} href="/app/requests?view=review" />
          <Count icon={<Wrench />} label="To configure" value={data.counts.ready} href="/app/requests?view=ready" />
          <Count icon={<ShieldCheck />} label="To verify" value={data.counts.configured} href="/app/requests?view=configured" />
          <Count icon={<CalendarClock />} label="Closing in 7 days" value={data.counts.closingSoon} href="/app/requests?view=upcoming" />
        </div>
      </section>

      <div className="grid gap-section xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-x-group">
        <div className="flex min-w-0 flex-col gap-section">
          {data.closingSoon.length > 0 && (
            <RequestList title="Closing soon" description="Closures starting within 7 days that aren't verified yet." rows={data.closingSoon} href="/app/requests?view=upcoming" showClosure />
          )}
          <RequestList title="Awaiting review" rows={data.review} href="/app/requests?view=review" empty="No new submissions to review." />
          <RequestList title="Ready to configure" description="Set these up in Maxo, then tick the checklist." rows={data.ready} href="/app/requests?view=ready" empty="Nothing waiting for configuration." showClosure />
          {data.mine.length > 0 && <RequestList title="Assigned to you" rows={data.mine} href="/app/requests?view=mine" showClosure />}
          {data.completed.length > 0 && <RequestList title="Completed this week" rows={data.completed} href="/app/requests?view=completed" />}
        </div>

        <div className="flex min-w-0 flex-col gap-section">
          {data.restore.length > 0 && (
            <Section title="Restore normal operation">
              <Surface>
                <ul className="divide-y divide-line-subtle">
                  {data.restore.map((t) => (
                    <Item key={t.id} href={`/app/requests/${t.requestId}`} name={t.businessName} subtitle={`Due ${formatInstant(t.dueAt, "Australia/Brisbane")}`} />
                  ))}
                </ul>
              </Surface>
            </Section>
          )}
          <Section title="Campaigns" href="/app/campaigns" linkLabel="See all">
            <Surface>
              {data.campaigns.length === 0 ? (
                <div className="flex flex-col items-start gap-item p-5 text-base text-fg-secondary">
                  No campaign is running.
                  {can(staff, "operate") && (
                    <LinkButton href="/app/campaigns/new" size="sm">
                      Start a campaign
                    </LinkButton>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-line-subtle">
                  {data.campaigns.map((c) => {
                    const pct = c.total ? Math.round((c.responded / c.total) * 100) : 0;
                    return (
                      <li key={c.id} className="relative flex flex-col gap-item px-5 py-4 transition-colors hover:bg-subtle">
                        <LinkButton href={`/app/campaigns/${c.id}`} tone="black" className="max-w-full self-start after:absolute after:inset-0">
                          <span className="truncate">{c.name}</span>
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
            </Surface>
          </Section>
          <Section title="Public holidays" description="Next six weeks" href="/app/holidays" linkLabel="Calendar">
            <Surface>
              {data.holidays.length === 0 ? (
                <p className="p-5 text-base text-fg-secondary">None in the next six weeks.</p>
              ) : (
                <ul className="divide-y divide-line-subtle">
                  {data.holidays.map((h) => (
                    <li key={h.name + h.holidayDate} className="flex items-center gap-item px-5 py-3">
                      <DateChip date={h.holidayDate} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-fg">{h.name}</span>
                        <span className="block truncate text-sm text-fg-muted">
                          {weekdayOf(h.holidayDate)} · {h.jurisdictions.length === 8 ? "All states" : h.jurisdictions.join(", ")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </Section>
        </div>
      </div>
    </>
  );
}

/** The one primary action on the page, set on the brand gradient. */
function NextUp({ next }: { next: { row: Row; kicker: string } | null }) {
  return (
    <div className="relative isolate flex min-h-56 flex-col justify-between gap-group overflow-hidden rounded-2xl bg-linear-to-br from-closure-from to-closure-to p-6 text-fg-inverse">
      <div aria-hidden className="absolute -right-16 -top-20 -z-10 size-64 rounded-full bg-fg-inverse/10 blur-3xl" />
      <div>
        <p className="text-sm font-medium text-fg-inverse/70">Next up</p>
        {next ? (
          <>
            <p className="mt-item text-3xl font-semibold">{next.row.businessName}</p>
            <p className="mt-related text-base text-fg-inverse/75">
              {next.kicker}
              {next.row.closureStartsAt && ` · closes ${formatInstant(next.row.closureStartsAt, next.row.timezone, false)}`}
            </p>
          </>
        ) : (
          <>
            <p className="mt-item text-3xl font-semibold">Nothing waiting on you</p>
            <p className="mt-related text-base text-fg-inverse/75">New submissions will appear here as clients respond.</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-item">
        {next ? (
          <ButtonLink href={`/app/requests/${next.row.id}`} variant="inverse" trailingIcon={<ArrowRight aria-hidden />}>
            Open request
          </ButtonLink>
        ) : (
          <ButtonLink href="/app/requests" variant="inverse" trailingIcon={<ArrowRight aria-hidden />}>
            Browse requests
          </ButtonLink>
        )}
        {next && <span className="font-mono text-sm text-fg-inverse/60">{next.row.reference}</span>}
      </div>
    </div>
  );
}

function Count({ label, value, href, icon }: { label: string; value: number; href: string; icon: ReactNode }) {
  return <Stat icon={icon} label={label} href={href} value={<span className={value > 0 ? "text-fg" : "text-fg-disabled"}>{value}</span>} className="rounded-2xl border border-line-subtle bg-surface" />;
}

/** This page's card: one soft surface with large corners. */
function Surface({ children }: { children: ReactNode }) {
  return <Card className="rounded-2xl border-line-subtle">{children}</Card>;
}

/** Calendar dates (ISO, no time) are formatted at noon UTC so no timezone can shift the day. */
const dateOnly = (date: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", ...opts }).format(new Date(`${date}T12:00:00Z`));
const weekdayOf = (date: string) => dateOnly(date, { weekday: "long" });

/** A calendar-style chip: short month over the day number. The row's text carries the full date for screen readers. */
function DateChip({ date }: { date: string }) {
  return (
    <>
      <span className="sr-only">{formatDate(date, { year: false })}</span>
      <span aria-hidden className="flex size-11 shrink-0 flex-col items-center justify-center rounded-md bg-subtle leading-none">
        <span className="text-xs font-semibold text-accent-text">{dateOnly(date, { month: "short" })}</span>
        <span className="tabular mt-0.5 text-lg font-semibold text-fg">{dateOnly(date, { day: "numeric" })}</span>
      </span>
    </>
  );
}

/** Grouped section: the heading sits above its card, with an optional "see all" link on the right. */
function Section({ title, description, href, linkLabel = "See all", children }: { title: string; description?: string; href?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-item">
      <div className="flex items-end justify-between gap-item px-1">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-fg">{title}</h2>
          {description && <p className="mt-related text-base text-fg-secondary">{description}</p>}
        </div>
        {href && (
          <LinkButton href={href} tone="accent" className="shrink-0">
            {linkLabel}
          </LinkButton>
        )}
      </div>
      {children}
    </section>
  );
}

/** One row of a grouped list: initials, name and detail; the whole row is the link. */
function Item({ href, name, subtitle, trailing }: { href: string; name: string; subtitle?: ReactNode; trailing?: ReactNode }) {
  return (
    <li className="relative flex items-center gap-item px-5 py-3.5 transition-colors hover:bg-subtle">
      <Avatar name={name} size="lg" />
      <div className="min-w-0 flex-1">
        <LinkButton href={href} tone="black" className="max-w-full after:absolute after:inset-0">
          <span className="truncate">{name}</span>
        </LinkButton>
        {subtitle && <p className="mt-related truncate text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {trailing && <div className="flex shrink-0 flex-col items-end gap-related">{trailing}</div>}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-disabled" />
    </li>
  );
}

function RequestList({ title, description, rows, href, empty, showClosure }: { title: string; description?: string; rows: Row[]; href: string; empty?: string; showClosure?: boolean }): ReactNode {
  return (
    <Section title={title} description={description} href={href}>
      <Surface>
        {rows.length === 0 ? (
          <EmptyState title={empty ?? "Nothing here"} className="py-8" />
        ) : (
          <ul className="divide-y divide-line-subtle">
            {rows.map((r) => (
              <Item
                key={r.id}
                href={`/app/requests/${r.id}`}
                name={r.businessName}
                subtitle={
                  <>
                    <span className="font-mono">{r.reference}</span>
                    {r.assignedName && ` · ${r.assignedName}`}
                    {r.needsReverification && <span className="text-warning-text"> · amended after setup</span>}
                  </>
                }
                trailing={
                  <>
                    <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</StatusBadge>
                    {showClosure && r.closureStartsAt && <p className="tabular text-sm text-fg-muted">Closes {formatInstant(r.closureStartsAt, r.timezone)}</p>}
                  </>
                }
              />
            ))}
          </ul>
        )}
      </Surface>
    </Section>
  );
}
