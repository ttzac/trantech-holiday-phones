import { Check, ChevronLeft, ChevronRight, Wrench } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button-link";
import { LinkButton } from "@/components/ui/link-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { CAMPAIGN_STATUS, IMPLEMENTATION_STATUS } from "@/lib/labels";
import type { ClosureRange } from "@/lib/staff/calendar";
import { SCHEDULE_DAYS, type OverviewExtras, type ScheduleData } from "@/lib/staff/overview";
import { addDays, daysBetween, formatShortDate } from "@/lib/time";
import { cx } from "@/utils/cx";

/* ---------- shared ---------- */

export function Section({ id, title, count, actions, children }: { id?: string; title: string; count?: number; actions?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className="flex min-w-0 scroll-mt-6 flex-col gap-3">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id={id ? `${id}-title` : undefined} className="text-lg font-semibold text-fg">
          {title}
          {count !== undefined && <span className="tabular ml-2 font-normal text-fg-muted">{count}</span>}
        </h2>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

const surface = "overflow-hidden rounded-sm border border-line bg-surface";
const nameLink = "block truncate font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-accent)]";

/* ---------- summary: three live counts that double as queue filters ---------- */

export function SummaryStrip({ awaitingReview, inProgress, campaigns }: { awaitingReview: number; inProgress: number; campaigns: number }) {
  const items = [
    { n: awaitingReview, label: "Awaiting review", href: "/app/requests?view=review" },
    { n: inProgress, label: "Setup in progress", href: "/app/requests?view=ready" },
    { n: campaigns, label: "Active campaigns", href: "/app/campaigns" },
  ];
  return (
    <ul aria-label="Summary" className="flex flex-wrap gap-x-2 gap-y-1 border-b border-line pb-3">
      {items.map((i) => (
        <li key={i.label}>
          <Link
            href={i.href}
            className="flex min-h-11 items-center gap-2 rounded-sm px-3 py-2 outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus first:-ml-3"
          >
            <span className="tabular text-lg font-semibold text-fg">{i.n}</span>
            <span className="text-base text-fg-secondary">{i.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------- work queue ---------- */

export type QueueRow = {
  id: string;
  name: string;
  /** What has to happen, in words. */
  action: string;
  actionTone: "danger" | "warning" | "normal";
  buttonLabel: "Review request" | "Continue setup" | "View details";
  closes: string | null;
  deadline: string | null;
  deadlineOverdue: boolean;
  status: string;
  assignedName: string | null;
};

const COLS = "lg:grid lg:grid-cols-[minmax(0,3fr)_6.5rem_6.25rem_9rem_7.5rem_8.5rem] lg:items-center lg:gap-3";

export function WorkQueue({ rows, total }: { rows: QueueRow[]; total: number }) {
  const leadId = rows.find((r) => r.buttonLabel !== "View details")?.id;
  if (rows.length === 0) {
    return (
      <div className={cx(surface, "flex items-center gap-3 px-4 py-6")}>
        <span className="inline-flex size-8 items-center justify-center rounded-full bg-success-soft text-success-text">
          <Check aria-hidden className="size-4" />
        </span>
        <div>
          <p className="font-medium text-fg">All caught up</p>
          <p className="text-base text-fg-secondary">New requests and set-up work will appear here.</p>
        </div>
      </div>
    );
  }
  return (
    <div className={surface}>
      <div aria-hidden className={cx(COLS, "hidden border-b border-line bg-subtle px-4 py-2 text-base font-medium text-fg-secondary")}>
        <span>Customer and action</span>
        <span className="font-semibold text-fg">Set up by</span>
        <span>Closes</span>
        <span>Status</span>
        <span>Technician</span>
        <span />
      </div>
      <ul className="divide-y divide-line-subtle">
        {rows.map((r) => {
          const status = IMPLEMENTATION_STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
          return (
            <li key={r.id} className={cx(COLS, "relative flex flex-col gap-2 px-4 py-3 transition-colors duration-150 hover:bg-subtle/70")}>
              <div className="min-w-0">
                <Link href={`/app/requests/${r.id}`} className={cx(nameLink, "whitespace-normal [overflow-wrap:anywhere]")}>
                  {r.name}
                </Link>
                <p className={cx("text-base", r.actionTone === "danger" ? "font-medium text-error-text" : r.actionTone === "warning" ? "font-medium text-warning-text" : "text-fg-secondary")}>{r.action}</p>
              </div>

              <dl className="tabular flex flex-col gap-0.5 text-base text-fg-secondary lg:hidden">
                {r.deadline && (
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-fg-muted">Set up by</dt>
                    <dd className={r.deadlineOverdue ? "font-medium text-error-text" : "font-medium text-fg"}>
                      {formatShortDate(r.deadline)}
                      {r.deadlineOverdue && " (overdue)"}
                    </dd>
                  </div>
                )}
                {r.closes && (
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-fg-muted">Closes</dt>
                    <dd>{formatShortDate(r.closes)}</dd>
                  </div>
                )}
              </dl>
              <span className={cx("tabular hidden text-base lg:block", r.deadlineOverdue ? "font-semibold text-error-text" : "font-semibold text-fg")}>
                <span className="sr-only">Set up by </span>
                {r.deadline ? formatShortDate(r.deadline) : <span className="font-normal text-fg-disabled">Not set</span>}
                {r.deadlineOverdue && <span className="block text-sm font-medium">Overdue</span>}
              </span>
              <span className="tabular hidden text-base text-fg-secondary lg:block">
                <span className="sr-only">Closes </span>
                {r.closes ? formatShortDate(r.closes) : <span className="text-fg-disabled">Not set</span>}
              </span>

              <div className="flex items-center justify-between gap-3 lg:contents">
                <span className="flex min-w-0 items-center gap-3 lg:contents">
                  <span className="lg:block">
                    <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                  </span>
                  <span className="hidden min-w-0 items-center gap-2 lg:flex">
                    {r.assignedName ? (
                      <>
                        <Avatar name={r.assignedName} size="sm" />
                        <span className="truncate text-base text-fg-secondary">{r.assignedName}</span>
                      </>
                    ) : (
                      <span className="text-base text-fg-disabled">Unassigned</span>
                    )}
                  </span>
                </span>
                <ButtonLink href={`/app/requests/${r.id}`} variant={r.id === leadId ? "neutral" : "secondary"} size="sm" className="relative z-10 shrink-0 max-lg:min-h-11 lg:justify-self-end">
                  {r.buttonLabel}
                  <span className="sr-only"> for {r.name}</span>
                </ButtonLink>
              </div>
            </li>
          );
        })}
      </ul>
      {total > rows.length && (
        <div className="border-t border-line-subtle px-4 py-2">
          <LinkButton href="/app/requests" tone="accent" className="max-lg:min-h-11">
            View all {total} in Requests
          </LinkButton>
        </div>
      )}
    </div>
  );
}

/* ---------- schedule ---------- */

const PENDING = ["awaiting_review", "awaiting_clarification"];
const rangeText = (a: string, b: string) => (a === b ? formatShortDate(a) : `${formatShortDate(a)} to ${formatShortDate(b)}`);
const pct = (n: number) => `${(n / SCHEDULE_DAYS) * 100}%`;

type Group = { requestId: string; customer: string; status: string; ranges: ClosureRange[] };

function groupRanges(ranges: ClosureRange[]): Group[] {
  const map = new Map<string, Group>();
  for (const r of ranges) {
    const g = map.get(r.requestId);
    if (g) g.ranges.push(r);
    else map.set(r.requestId, { requestId: r.requestId, customer: r.customer, status: r.status, ranges: [r] });
  }
  return [...map.values()];
}

const noDay = (d: string) => formatShortDate(d).replace(/^\w+ /, "");

function rangeSummary(g: Group): string {
  const first = g.ranges[0];
  const text = first.firstDate === first.lastDate ? noDay(first.firstDate) : `${noDay(first.firstDate)} to ${noDay(first.lastDate)}`;
  return g.ranges.length > 1 ? `${text} +${g.ranges.length - 1} more` : text;
}

export function ScheduleControls({ from, to, today }: { from: string; to: string; today: string }) {
  const href = (d: string) => (d === today ? "/app#schedule" : `/app?from=${d}#schedule`);
  return (
    <>
      <span className="tabular mr-1 hidden text-base text-fg-secondary sm:inline">
        {formatShortDate(from)} to {formatShortDate(to)}
      </span>
      <ButtonLink href={href(addDays(from, -14))} variant="secondary" size="sm" iconOnly aria-label="Earlier" className="max-lg:size-11">
        <ChevronLeft aria-hidden />
      </ButtonLink>
      <ButtonLink href={href(today)} variant="secondary" size="sm" className="max-lg:min-h-11" isDisabled={from === today}>
        Today
      </ButtonLink>
      <ButtonLink href={href(addDays(from, 14))} variant="secondary" size="sm" iconOnly aria-label="Later" className="max-lg:size-11">
        <ChevronRight aria-hidden />
      </ButtonLink>
    </>
  );
}

export function Schedule({ data }: { data: ScheduleData }) {
  const { from, today } = data;
  const groups = groupRanges(data.ranges);
  const todayIdx = daysBetween(from, today);
  const todayVisible = todayIdx >= 0 && todayIdx < SCHEDULE_DAYS;
  const ticks = Array.from({ length: SCHEDULE_DAYS / 7 }, (_, i) => addDays(from, i * 7));
  const empty = groups.length === 0 && data.own.length === 0;

  const markerFor = (requestId: string) => data.deadlines.find((d) => d.requestId === requestId && daysBetween(from, d.date) >= 0 && daysBetween(from, d.date) < SCHEDULE_DAYS);

  return (
    <div className={surface}>
      {empty ? (
        <p className="px-4 py-8 text-center text-base text-fg-secondary">
          No closures between {formatShortDate(data.from)} and {formatShortDate(data.to)}.
        </p>
      ) : (
        <>
          {/* Timeline (md and up) */}
          <div className="hidden md:block">
            <div className="grid grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
              <div className="border-b border-line bg-subtle" />
              <div aria-hidden className="relative h-9 border-b border-line bg-subtle">
                {ticks.map((t, i) => (
                  <span key={t} className="tabular absolute inset-y-0 flex items-center border-l border-line pl-2 text-base text-fg-secondary" style={{ left: pct(i * 7) }}>
                    {formatShortDate(t).replace(/^\w+ /, "")}
                  </span>
                ))}
                {todayVisible && <span className="absolute bottom-0 size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-accent" style={{ left: pct(todayIdx + 0.5) }} />}
              </div>

              {data.own.length > 0 && (
                <TimelineRow
                  label={
                    <Link href="/app/our-hours" className={nameLink}>
                      TranTech
                      <span className="block truncate text-base font-normal text-fg-secondary">Our hours</span>
                    </Link>
                  }
                  from={from}
                  ticks={ticks}
                  todayIdx={todayVisible ? todayIdx : null}
                  segments={data.own.map((o) => ({ key: o.key, first: o.firstDate, last: o.lastDate, style: o.kind === "closed" ? "own" : "reduced", text: o.kind === "closed" ? "TranTech closed" : "TranTech reduced hours" }))}
                  marker={undefined}
                />
              )}
              {groups.map((g) => {
                const pending = PENDING.includes(g.status);
                const m = markerFor(g.requestId);
                return (
                  <TimelineRow
                    key={g.requestId}
                    label={
                      <Link href={`/app/requests/${g.requestId}`} className={nameLink}>
                        {g.customer}
                        <span className="tabular block truncate text-base font-normal text-fg-secondary">
                          {rangeSummary(g)}
                          {pending && <span className="ml-2 text-warning-text">Pending</span>}
                        </span>
                      </Link>
                    }
                    from={from}
                    ticks={ticks}
                    todayIdx={todayVisible ? todayIdx : null}
                    segments={g.ranges.map((r) => ({
                      key: r.key,
                      first: r.firstDate,
                      last: r.lastDate,
                      style: r.kind === "reduced" ? "reduced" : pending ? "pending" : "confirmed",
                      text: `${g.customer}: ${rangeText(r.firstDate, r.lastDate)}, ${r.kind === "reduced" ? "reduced hours" : "closed"}, ${pending ? "pending review" : "confirmed"}`,
                    }))}
                    marker={m ? { date: m.date, overdue: m.overdue } : undefined}
                  />
                );
              })}
            </div>
          </div>

          {/* Agenda (below md) */}
          <ul className="divide-y divide-line-subtle md:hidden">
            {data.ranges.map((r) => {
              const pending = PENDING.includes(r.status);
              const m = markerFor(r.requestId);
              return (
                <li key={r.key} className="relative px-4 py-3">
                  <Link href={`/app/requests/${r.requestId}`} className={nameLink}>
                    {r.customer}
                  </Link>
                  <p className="tabular text-base text-fg-secondary">
                    {rangeText(r.firstDate, r.lastDate)}
                    <span className="text-fg-muted"> · {r.kind === "reduced" ? "Reduced hours" : "Closed"} · </span>
                    <span className={pending ? "font-medium text-warning-text" : undefined}>{pending ? "Pending" : "Confirmed"}</span>
                  </p>
                  {m && (
                    <p className={cx("tabular mt-1 flex items-center gap-1.5 text-base", m.overdue ? "font-medium text-error-text" : "text-fg-secondary")}>
                      <Wrench aria-hidden className="size-3.5" /> Set up by {formatShortDate(m.date)}
                      {m.overdue && " (overdue)"}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-2.5 text-base text-fg-secondary">
            <Legend swatch="bg-accent">Confirmed</Legend>
            <Legend swatch="border border-dashed border-warning-text bg-warning-soft">Pending</Legend>
            <Legend swatch="border border-accent bg-surface">Reduced hours</Legend>
            <Legend swatch="bg-inverse">TranTech</Legend>
            <li className="flex items-center gap-2">
              <Wrench aria-hidden className="size-3.5" /> Set up by
            </li>
            {data.truncated && <li className="text-warning-text">Showing the first 300 entries</li>}
          </ul>
        </>
      )}
    </div>
  );
}

function Legend({ swatch, children }: { swatch: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={cx("h-3 w-5 rounded-xs", swatch)} />
      {children}
    </li>
  );
}

type Segment = { key: string; first: string; last: string; style: "confirmed" | "pending" | "reduced" | "own"; text: string };

const SEGMENT: Record<Segment["style"], string> = {
  confirmed: "bg-accent",
  pending: "border border-dashed border-warning-text bg-warning-soft",
  reduced: "border border-accent bg-surface",
  own: "bg-inverse",
};

function TimelineRow({ label, from, ticks, todayIdx, segments, marker }: { label: ReactNode; from: string; ticks: string[]; todayIdx: number | null; segments: Segment[]; marker?: { date: string; overdue: boolean } }) {
  const markerIdx = marker ? daysBetween(from, marker.date) : null;
  return (
    <>
      <div className="relative flex min-w-0 flex-col justify-center border-b border-line-subtle px-4 py-2 transition-colors hover:bg-subtle/70">{label}</div>
      <div className="relative h-14 border-b border-line-subtle">
        <span aria-hidden className="absolute inset-0">
          {ticks.map((t, i) => i > 0 && <span key={t} className="absolute inset-y-0 border-l border-line-subtle" style={{ left: pct(i * 7) }} />)}
          {todayIdx !== null && <span className="absolute inset-y-0 w-px bg-accent" style={{ left: pct(todayIdx + 0.5) }} />}
        </span>
        {segments.map((s) => {
          const start = daysBetween(from, s.first);
          const end = daysBetween(from, s.last) + 1;
          const cs = Math.max(0, start);
          const ce = Math.min(SCHEDULE_DAYS, end);
          if (ce <= cs) return null;
          return (
            <span
              key={s.key}
              className={cx("absolute top-1/2 flex h-6 -translate-y-1/2 items-center justify-between rounded-sm", SEGMENT[s.style], start < 0 && "rounded-l-none", end > SCHEDULE_DAYS && "rounded-r-none")}
              style={{ left: pct(cs), width: pct(ce - cs) }}
            >
              <span className="sr-only">{s.text}</span>
              {start < 0 ? <ChevronLeft aria-hidden className={cx("size-4", s.style === "confirmed" || s.style === "own" ? "text-fg-inverse" : "text-fg-secondary")} /> : <span />}
              {end > SCHEDULE_DAYS ? <ChevronRight aria-hidden className={cx("size-4", s.style === "confirmed" || s.style === "own" ? "text-fg-inverse" : "text-fg-secondary")} /> : <span />}
            </span>
          );
        })}
        {marker && markerIdx !== null && markerIdx >= 0 && markerIdx < SCHEDULE_DAYS && (
          <span
            title={`Set up by ${formatShortDate(marker.date)}${marker.overdue ? " (overdue)" : ""}`}
            className={cx(
              "absolute top-1/2 z-10 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-surface",
              marker.overdue ? "border-error-text text-error-text" : "border-line-strong text-fg",
            )}
            style={{ left: `max(0.75rem, ${pct(markerIdx + 0.5)})` }}
          >
            <Wrench aria-hidden className="size-3" />
            <span className="sr-only">
              Set up by {formatShortDate(marker.date)}
              {marker.overdue && " (overdue)"}
            </span>
          </span>
        )}
      </div>
    </>
  );
}

/* ---------- campaigns ---------- */

const CAMPAIGN_COLS = "lg:grid lg:grid-cols-[minmax(0,2.4fr)_8rem_6.5rem_6.5rem_6.5rem_9rem] lg:items-center lg:gap-4";

export function CampaignTable({ campaigns }: { campaigns: OverviewExtras["campaigns"] }) {
  return (
    <div className={surface}>
      <div aria-hidden className={cx(CAMPAIGN_COLS, "hidden border-b border-line bg-subtle px-4 py-2 text-base font-medium text-fg-secondary")}>
        <span>Campaign</span>
        <span>Reply by</span>
        <span>Customers</span>
        <span>Replied</span>
        <span>Done</span>
        <span>Status</span>
      </div>
      <ul className="divide-y divide-line-subtle">
        {campaigns.map((c) => {
          const status = CAMPAIGN_STATUS[c.status] ?? { label: c.status, tone: "neutral" as const };
          const replyBy = c.responseDeadline ? formatShortDate(c.responseDeadline) : null;
          return (
            <li key={c.id} className={cx(CAMPAIGN_COLS, "relative flex flex-col gap-1.5 px-4 py-3 transition-colors duration-150 hover:bg-subtle/70")}>
              <div className="flex min-w-0 items-center justify-between gap-3">
                <Link href={`/app/campaigns/${c.id}`} className={nameLink}>
                  {c.name}
                </Link>
                <span className="shrink-0 lg:hidden">
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </span>
              </div>
              <p className="tabular flex flex-wrap gap-x-3 text-base text-fg-secondary lg:hidden">
                {replyBy && <span className={c.overdue ? "text-warning-text" : undefined}>Reply by {replyBy}{c.overdue && " (passed)"}</span>}
                <span>
                  {c.responded} of {c.total} replied
                </span>
                <span>{c.done} done</span>
              </p>
              <span className={cx("tabular hidden text-base lg:block", c.overdue ? "text-warning-text" : "text-fg-secondary")}>
                {replyBy ?? <span className="text-fg-disabled">Not set</span>}
                {c.overdue && <span className="block text-sm">Passed</span>}
              </span>
              <span className="tabular hidden text-base text-fg-secondary lg:block">{c.total}</span>
              <span className="tabular hidden text-base text-fg-secondary lg:block">
                {c.responded}
                <span className="text-fg-muted"> of {c.total}</span>
              </span>
              <span className="tabular hidden text-base text-fg-secondary lg:block">
                {c.done}
                <span className="text-fg-muted"> of {c.total}</span>
              </span>
              <span className="hidden lg:block">
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
