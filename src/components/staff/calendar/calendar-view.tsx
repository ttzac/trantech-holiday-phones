import { CalendarClock, ChevronLeft, ChevronRight, Wrench } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/empty-state";
import { IMPLEMENTATION_STATUS } from "@/lib/labels";
import {
  CALENDAR_STATUS_FILTERS,
  MAX_LANES,
  buildWeekBars,
  entriesByDate,
  groupClosureRanges,
  monthGrid,
  overflowByColumn,
  rangeDatesLabel,
  rangeSummary,
  shiftMonth,
  type ClosureRange,
  type DeadlineEntry,
  type WeekBar,
} from "@/lib/staff/calendar";
import type { CalendarData } from "@/lib/staff/overview";
import { formatDate } from "@/lib/time";
import { cx } from "@/utils/cx";
import { CalendarFilters } from "./calendar-filters";

export type CalendarQuery = { month: string; customer?: string; status?: string; own: boolean; view?: "grid" | "agenda" };

function href(q: CalendarQuery, patch: Partial<CalendarQuery>) {
  const n = { ...q, ...patch };
  const p = new URLSearchParams({ month: n.month });
  if (n.customer) p.set("customer", n.customer);
  if (n.status) p.set("status", n.status);
  if (n.own) p.set("own", "1");
  if (n.view) p.set("view", n.view);
  return `/app/calendar?${p.toString()}`;
}

const monthLabel = (month: string) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}-01T12:00:00Z`));
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const chipBase = "flex min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/40";
const closureTone = "bg-subtle text-fg hover:bg-muted";
const reducedTone = "bg-info/10 text-fg hover:bg-info/20";
const deadlineTone = "bg-warning/10 text-warning-text hover:bg-warning/20";
const overdueTone = "bg-error/10 text-error-text hover:bg-error/20";

const statusLabel = (status: string) => IMPLEMENTATION_STATUS[status]?.label ?? status;
const rangeTone = (r: ClosureRange) => (r.kind === "reduced" ? reducedTone : closureTone);
const rangeFullLabel = (r: ClosureRange) => `${r.customer}: ${rangeSummary(r)} (${statusLabel(r.status)})`;

function DeadlineChip({ e }: { e: DeadlineEntry }) {
  return (
    <Link href={`/app/requests/${e.requestId}`} title={`Set up by: ${e.customer} · ${statusLabel(e.status)}`} className={cx(chipBase, e.overdue ? overdueTone : deadlineTone)}>
      <Wrench aria-hidden className="size-3 shrink-0" />
      <span className="truncate">Set up by: {e.customer}</span>
    </Link>
  );
}

/** A range shown as a chip (inside the "+N more" panel). */
function RangeChip({ r }: { r: ClosureRange }) {
  return (
    <Link href={`/app/requests/${r.requestId}`} title={rangeFullLabel(r)} aria-label={rangeFullLabel(r)} className={cx(chipBase, rangeTone(r))}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-fg-muted" />
      <span className="truncate">{r.customer}</span>
      <span className="shrink-0 text-fg-muted">{rangeDatesLabel(r)}</span>
    </Link>
  );
}

function Bar({ b }: { b: WeekBar }) {
  const r = b.range;
  return (
    <Link
      href={`/app/requests/${r.requestId}`}
      title={rangeFullLabel(r)}
      aria-label={rangeFullLabel(r)}
      style={{ gridColumn: `${b.startCol + 1} / ${b.endCol + 2}`, gridRow: b.lane + 2 }}
      className={cx(
        chipBase,
        "relative z-10 mx-1 border-l-2",
        rangeTone(r),
        r.kind === "reduced" ? "border-info" : "border-fg-muted",
        b.continuesBefore && "ml-0 rounded-l-none border-l-0 pl-2.5",
        b.continuesAfter && "mr-0 rounded-r-none",
      )}
    >
      {b.continuesBefore && <ChevronLeft aria-hidden className="size-3 shrink-0 text-fg-muted" />}
      <span className="truncate">{r.customer}</span>
      {b.startCol === b.endCol ? null : <span className="hidden shrink-0 text-fg-muted lg:inline">{r.days} days</span>}
      {b.continuesAfter && <ChevronRight aria-hidden className="ml-auto size-3 shrink-0 text-fg-muted" />}
    </Link>
  );
}

function WeekRow({ week, weekIndex, weekCount, today, bars, ranges, deadlinesByDate, ownDates, own }: { week: { date: string; inMonth: boolean }[]; weekIndex: number; weekCount: number; today: string; bars: WeekBar[]; ranges: ClosureRange[]; deadlinesByDate: Map<string, DeadlineEntry[]>; ownDates: Set<string>; own: boolean }) {
  const overflow = overflowByColumn(bars);
  const lanes = Math.min(MAX_LANES, bars.reduce((m, b) => Math.max(m, b.lane + 1), 0));
  const rows = `auto ${lanes > 0 ? `repeat(${lanes}, auto) ` : ""}1fr`;
  const lastRow = lanes + 2;
  const opensUp = weekIndex >= weekCount - 2 && weekCount > 3;
  return (
    <div className="relative grid min-h-28 grid-cols-7 gap-y-1 pb-1.5" style={{ gridTemplateRows: rows }}>
      {/* Day cell backgrounds, borders and own-closure hatching */}
      <ul aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-7">
        {week.map((d) => (
          <li key={d.date} className={cx("border-b border-r border-line-subtle", !d.inMonth && "bg-subtle/50", own && ownDates.has(d.date) && "bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--color-muted)_6px_7px)]")} />
        ))}
      </ul>
      {week.map((d, c) => {
        const isToday = d.date === today;
        return (
          <div key={`n-${d.date}`} style={{ gridColumn: c + 1, gridRow: 1 }} className="relative z-10 flex min-w-0 items-center gap-1.5 p-1.5 pb-0">
            <span className={cx("tabular inline-flex size-6 shrink-0 items-center justify-center rounded-full text-sm", isToday ? "bg-accent font-semibold text-fg-inverse" : d.inMonth ? "text-fg" : "text-fg-disabled")}>
              <span aria-hidden>{Number(d.date.slice(8))}</span>
              <span className="sr-only">{formatDate(d.date)}</span>
            </span>
            {own && ownDates.has(d.date) && <span className="truncate rounded-sm border border-dashed border-line px-1 text-sm text-fg-secondary">TranTech closed</span>}
          </div>
        );
      })}
      {bars.filter((b) => b.lane < MAX_LANES).map((b) => (
        <Bar key={`${b.range.key}-${weekIndex}`} b={b} />
      ))}
      {week.map((d, c) => {
        const deadlines = deadlinesByDate.get(d.date) ?? [];
        const hidden = overflow[c];
        const [firstDeadline, ...restDeadlines] = deadlines;
        const more = hidden.length + restDeadlines.length;
        if (!firstDeadline && more === 0) return null;
        const covering = ranges.filter((r) => r.firstDate <= d.date && r.lastDate >= d.date);
        return (
          <div key={`d-${d.date}`} style={{ gridColumn: c + 1, gridRow: lastRow }} className="relative z-10 flex min-w-0 flex-col gap-1 px-1">
            {firstDeadline && <DeadlineChip e={firstDeadline} />}
            {more > 0 && (
              <details className="relative">
                <summary className="cursor-pointer list-none rounded-sm px-1.5 py-0.5 text-sm font-medium text-accent-text hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent/40 [&::-webkit-details-marker]:hidden">+{more} more</summary>
                <div className={cx("absolute z-30 flex w-72 flex-col gap-1 rounded-md border border-line-subtle bg-surface p-2 shadow-popover", opensUp ? "bottom-full mb-1" : "top-full mt-1", c >= 4 ? "right-0" : "left-0")}>
                  <p className="px-1 text-sm font-medium text-fg-secondary">{formatDate(d.date)}</p>
                  {covering.map((r) => (
                    <RangeChip key={r.key} r={r} />
                  ))}
                  {deadlines.map((e) => (
                    <DeadlineChip key={`${e.requestId}-deadline`} e={e} />
                  ))}
                </div>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Controls({ q, data }: { q: CalendarQuery; data: CalendarData }) {
  return (
    <div className="mb-group flex flex-col gap-item lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-item">
        <ButtonLink href={href(q, { month: shiftMonth(q.month, -1) })} variant="secondary" size="xs" iconOnly aria-label="Previous month" leadingIcon={<ChevronLeft aria-hidden />} />
        <h2 className="min-w-40 text-center text-xl font-semibold text-fg">{monthLabel(q.month)}</h2>
        <ButtonLink href={href(q, { month: shiftMonth(q.month, 1) })} variant="secondary" size="xs" iconOnly aria-label="Next month" leadingIcon={<ChevronRight aria-hidden />} />
        <ButtonLink href={href(q, { month: data.today.slice(0, 7) })} variant="secondary" size="xs">
          Today
        </ButtonLink>
      </div>
      <CalendarFilters
        month={q.month}
        view={q.view}
        customer={q.customer}
        status={q.status}
        own={q.own}
        customers={data.customers.map((c) => ({ value: c.id, label: c.name }))}
        statuses={CALENDAR_STATUS_FILTERS.map((s) => ({ value: s, label: IMPLEMENTATION_STATUS[s].label }))}
      />
    </div>
  );
}

function ViewToggle({ q }: { q: CalendarQuery }) {
  const opt = (view: "grid" | "agenda", label: string) => (
    <Link href={href(q, { view })} aria-current={q.view === view ? "true" : undefined} className={cx("rounded-sm px-3 py-1 text-base font-medium", q.view === view ? "bg-surface text-fg shadow-button" : "text-fg-secondary hover:text-fg")}>
      {label}
    </Link>
  );
  return <nav aria-label="Calendar view" className="mb-item hidden w-fit items-center gap-0.5 rounded-[10px] bg-muted p-0.5 md:inline-flex">{opt("grid", "Month")}{opt("agenda", "Agenda")}</nav>;
}

function Legend({ own }: { own: boolean }) {
  return (
    <p className="mb-item flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-secondary">
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-1.5 rounded-full bg-fg-muted" /> Customer closed</span>
      <span className="inline-flex items-center gap-1.5"><Wrench aria-hidden className="size-3" /> Set up by (implementation deadline)</span>
      {own && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-3 w-4 rounded-sm border border-dashed border-line" /> TranTech closed</span>}
    </p>
  );
}

type AgendaRow = { sort: string; node: ReactNode; key: string };

function Agenda({ q, data, ranges }: { q: CalendarQuery; data: CalendarData; ranges: ClosureRange[] }) {
  const ownDates = [...new Set(data.ownDays.map(([d]) => d))].filter((d) => d.slice(0, 7) === q.month).sort();
  const first = `${q.month}-01`;
  const last = `${q.month}-31`;
  const monthRanges = ranges.filter((r) => r.lastDate >= first && r.firstDate <= last);
  const deadlines = data.entries.filter((e): e is DeadlineEntry => e.type === "deadline" && e.date.slice(0, 7) === q.month);
  const rows: AgendaRow[] = [
    ...monthRanges.map((r) => ({
      key: r.key,
      sort: `${r.firstDate < first ? first : r.firstDate}-1`,
      node: (
        <Link href={`/app/requests/${r.requestId}`} aria-label={rangeFullLabel(r)} className="flex min-w-0 flex-col gap-0.5 rounded-sm outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent/40 sm:flex-row sm:items-baseline sm:gap-3">
          <span className="flex min-w-0 items-center gap-1.5 font-medium text-fg">
            <span aria-hidden className={cx("size-1.5 shrink-0 rounded-full", r.kind === "reduced" ? "bg-info" : "bg-fg-muted")} />
            <span className="truncate">{r.customer}</span>
          </span>
          <span className="text-sm text-fg-secondary">
            {rangeSummary(r)} · <span className="text-fg-muted">{statusLabel(r.status)}</span>
          </span>
        </Link>
      ),
    })),
    ...deadlines.map((e) => ({
      key: `${e.requestId}-deadline`,
      sort: `${e.date}-0`,
      node: (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 max-w-full"><DeadlineChip e={e} /></div>
          <span className="text-sm text-fg-muted">Set up by {formatDate(e.date)} · {statusLabel(e.status)}</span>
        </div>
      ),
    })),
    ...ownDates.map((d) => ({
      key: `own-${d}`,
      sort: `${d}-2`,
      node: <span className="w-fit rounded-sm border border-dashed border-line px-1.5 py-0.5 text-sm text-fg-secondary">TranTech closed · {formatDate(d)}</span>,
    })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  if (rows.length === 0) return <EmptyState icon={<CalendarClock />} title="Nothing this month" description="No customer closures or set-up deadlines match these filters." />;
  return (
    <ol className="divide-y divide-line-subtle rounded-2xl border border-line-subtle bg-surface">
      {rows.map((r) => (
        <li key={r.key} className="px-4 py-3">
          {r.node}
        </li>
      ))}
    </ol>
  );
}

export function CalendarView({ q, data }: { q: CalendarQuery; data: CalendarData }) {
  const weeks = monthGrid(q.month);
  const ranges = groupClosureRanges(data.entries);
  const deadlinesByDate = entriesByDate(data.entries.filter((e): e is DeadlineEntry => e.type === "deadline"));
  const ownDates = new Set(data.ownDays.map(([d]) => d));
  // Auto view: agenda on small screens, month grid from md up. An explicit choice wins.
  const gridClass = q.view === "grid" ? "block" : q.view === "agenda" ? "hidden" : "hidden md:block";
  const agendaClass = q.view === "grid" ? "hidden" : q.view === "agenda" ? "block" : "md:hidden";
  return (
    <>
      <Controls q={q} data={data} />
      <ViewToggle q={q} />
      <Legend own={q.own} />
      {data.truncated && <p className="mb-item text-sm text-warning-text">Showing the first 300 matching requests. Narrow the filters to see the rest.</p>}
      <div className={gridClass}>
        <div className="overflow-x-auto rounded-2xl border border-line-subtle bg-surface">
          <div className="min-w-[48rem]">
            <ul aria-hidden className="grid grid-cols-7 border-b border-line-subtle bg-subtle text-sm font-medium text-fg-secondary">
              {WEEKDAYS.map((w) => (
                <li key={w} className="px-2 py-1.5">{w}</li>
              ))}
            </ul>
            <div className="flex flex-col">
              {weeks.map((week, i) => (
                <WeekRow
                  key={week[0].date}
                  week={week}
                  weekIndex={i}
                  weekCount={weeks.length}
                  today={data.today}
                  bars={buildWeekBars(ranges, week.map((d) => d.date))}
                  ranges={ranges}
                  deadlinesByDate={deadlinesByDate}
                  ownDates={ownDates}
                  own={q.own}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className={agendaClass}>
        <Agenda q={q} data={data} ranges={ranges} />
      </div>
    </>
  );
}
