import { AlarmClock, CalendarClock, ChevronRight, Clock, Inbox, MessageCircle, RefreshCw, UserRound, Wrench } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { LinkButton } from "@/components/ui/link-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { IMPLEMENTATION_STATUS } from "@/lib/labels";
import type { AttentionRow, OverviewData, OverviewExtras, WorkRow } from "@/lib/staff/overview";
import { addDays, daysBetween, formatShortDate, localDate } from "@/lib/time";
import { cx } from "@/utils/cx";

/* ---------- shared bits ---------- */

export function Section({ title, count, href, linkLabel = "See all", icon, children }: { title: string; count?: number; href?: string; linkLabel?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-item">
      <div className="flex items-center justify-between gap-item px-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-fg">
          {icon && <span className="text-fg-muted [&_svg]:size-4">{icon}</span>}
          {title}
          {count !== undefined && <span className="tabular text-base font-normal text-fg-muted">{count}</span>}
        </h2>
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

const rowLink = "block truncate font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-accent)]";

/* ---------- hero: campaign progress rails ---------- */

const STAGES = [
  { key: "total", label: "Clients" },
  { key: "started", label: "Started" },
  { key: "responded", label: "Replied" },
  { key: "configured", label: "Set up" },
  { key: "done", label: "Done" },
] as const;

function CampaignRail({ c }: { c: OverviewExtras["campaigns"][number] }) {
  return (
    <li className="relative">
      <div className="mb-item flex items-center justify-between gap-item">
        <Link href={`/app/campaigns/${c.id}`} className="truncate font-medium text-fg-inverse outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:shadow-[0_0_0_3px_rgb(255_255_255/0.5)]">
          {c.name}
        </Link>
        {c.responseDeadline && (
          <span className={cx("tabular inline-flex shrink-0 items-center gap-1.5 text-sm", c.overdue ? "font-medium text-warning-soft" : "text-fg-inverse/70")}>
            <CalendarClock aria-hidden className="size-3.5" />
            <span className="sr-only">{c.overdue ? "Reply-by date passed:" : "Reply by"}</span>
            {formatShortDate(c.responseDeadline)}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-5 gap-2 sm:gap-3">
        {STAGES.map((s) => {
          const n = c[s.key];
          const pct = c.total > 0 ? Math.min(100, (n / c.total) * 100) : 0;
          return (
            <div key={s.key} className="flex min-w-0 flex-col gap-2">
              <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-fg-inverse/15">
                <div className="h-full rounded-full bg-cyan" style={{ width: `${pct}%` }} />
              </div>
              <dd className="tabular text-2xl font-semibold text-fg-inverse">{n}</dd>
              <dt className="truncate text-sm text-fg-inverse/70">{s.label}</dt>
            </div>
          );
        })}
      </dl>
    </li>
  );
}

export function Hero({ attention, campaigns }: { attention: number; campaigns: OverviewExtras["campaigns"] }) {
  const shown = campaigns.slice(0, 3);
  return (
    <section
      aria-label="Summary"
      className="relative isolate grid grid-cols-1 gap-group overflow-hidden rounded-xl bg-linear-to-br from-closure-from to-closure-to p-5 text-fg-inverse shadow-card ring-1 ring-inset ring-fg-inverse/10 sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-12"
    >
      <div className="flex flex-col justify-between gap-item lg:min-w-44">
        <div>
          <p className="tabular text-8xl font-semibold leading-none">{attention}</p>
          <p className="mt-item text-lg text-fg-inverse/80">{attention === 0 ? "Nothing needs you" : attention === 1 ? "needs you" : "need you"}</p>
        </div>
      </div>

      <div className="min-w-0 lg:border-l lg:border-fg-inverse/15 lg:pl-12">
        {shown.length > 0 ? (
          <ul className="flex flex-col gap-group">
            {shown.map((c) => (
              <CampaignRail key={c.id} c={c} />
            ))}
            {campaigns.length > shown.length && (
              <li>
                <Link href="/app/campaigns" className="text-sm text-fg-inverse/70 underline-offset-4 hover:text-fg-inverse hover:underline">
                  +{campaigns.length - shown.length} more
                </Link>
              </li>
            )}
          </ul>
        ) : (
          <div className="flex h-full flex-col items-start justify-center gap-item">
            <p className="text-lg font-medium">No campaign running</p>
            <Link href="/app/campaigns" className="text-base text-fg-inverse/80 underline underline-offset-4 hover:text-fg-inverse">
              Campaigns
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- needs you ---------- */

const REASON: Record<AttentionRow["reason"], { label: string; icon: ReactNode; tile: string }> = {
  new: { label: "New", icon: <Inbox />, tile: "bg-accent-soft text-accent-text" },
  amended: { label: "Amended", icon: <RefreshCw />, tile: "bg-accent-soft text-accent-text" },
  clarification: { label: "Waiting on client", icon: <MessageCircle />, tile: "bg-warning-soft text-warning-text" },
  overdue: { label: "Overdue", icon: <AlarmClock />, tile: "bg-error-soft text-error-text" },
  approaching: { label: "Due soon", icon: <Clock />, tile: "bg-warning-soft text-warning-text" },
};

export function NeedsYou({ rows, total }: { rows: AttentionRow[]; total: number }) {
  return (
    <ul className="divide-y divide-line-subtle overflow-hidden rounded-xl border border-line-subtle bg-surface shadow-card">
      {rows.map((r) => {
        const reason = REASON[r.reason];
        const starts = r.closureStartsAt ? formatShortDate(localDate(r.closureStartsAt, r.timezone)) : null;
        return (
          <li key={r.id + r.reason} className="relative flex items-center gap-item px-4 py-3 transition-colors hover:bg-subtle">
            <span className={cx("inline-flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-4.5", reason.tile)}>{reason.icon}</span>
            <div className="min-w-0 flex-1">
              <Link href={`/app/requests/${r.id}`} className={rowLink}>
                {r.businessName}
              </Link>
              <p className="truncate text-sm text-fg-muted">
                <span className="font-medium text-fg-secondary">{reason.label}</span>
                {starts && <> · from {starts}</>}
              </p>
            </div>
            <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone} className="hidden shrink-0 sm:inline-flex">
              {IMPLEMENTATION_STATUS[r.implementationStatus].label}
            </StatusBadge>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-disabled" />
          </li>
        );
      })}
      {total > rows.length && (
        <li className="px-4 py-2.5 text-sm">
          <LinkButton href="/app/requests" tone="accent">
            +{total - rows.length} more
          </LinkButton>
        </li>
      )}
    </ul>
  );
}

/* ---------- set-up queue: a date tile per job ---------- */

function DateTile({ date, state }: { date: string; state: WorkRow["deadlineState"] }) {
  const d = new Date(`${date}T12:00:00Z`);
  const month = new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "short" }).format(d);
  return (
    <span
      className={cx(
        "flex size-11 shrink-0 flex-col items-center justify-center rounded-md leading-tight",
        state === "overdue" ? "bg-error-soft text-error-text" : state === "approaching" ? "bg-warning-soft text-warning-text" : "bg-subtle text-fg-secondary",
      )}
    >
      <span className="text-sm">{month}</span>
      <span className="tabular text-lg font-semibold">{d.getUTCDate()}</span>
    </span>
  );
}

export function SetUpQueue({ rows }: { rows: WorkRow[] }) {
  return (
    <ul className="divide-y divide-line-subtle">
      {rows.map((r) => (
        <li key={r.id} className="relative flex items-center gap-item py-3 transition-colors hover:bg-subtle/60">
          {r.deadline ? (
            <DateTile date={r.deadline} state={r.deadlineState} />
          ) : (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-subtle text-fg-disabled">
              <Wrench aria-hidden className="size-4" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <Link href={`/app/requests/${r.id}`} className={rowLink}>
              {r.businessName}
            </Link>
            <p className="truncate text-sm text-fg-muted">
              {r.deadlineState === "overdue" ? <span className="font-medium text-error-text">Set-up date passed</span> : r.deadline ? "Set up by" : "No set-up date"}
            </p>
          </div>
          <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone} className="hidden shrink-0 sm:inline-flex">
            {IMPLEMENTATION_STATUS[r.implementationStatus].label}
          </StatusBadge>
          {r.assignedName ? (
            <Avatar name={r.assignedName} size="md" />
          ) : (
            <span title="Unassigned" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-fg-muted">
              <UserRound aria-hidden className="size-4" />
              <span className="sr-only">Unassigned</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/* ---------- six-week closure timeline ---------- */

const WINDOW = 42;

type Bar = { key: string; href: string; name: string; start: number; end: number; kind: "own" | "confirmed" | "review"; label: string; marker: number | null; markerLate: boolean };

const pos = (n: number) => `${(n / WINDOW) * 100}%`;

export function ClosureTimeline({ today, closures, ownNext, work }: { today: string; closures: OverviewData["closures"]; ownNext: OverviewData["ownNext"]; work: WorkRow[] }) {
  const deadlines = new Map(work.filter((w) => w.deadline).map((w) => [w.id, { date: w.deadline as string, late: w.deadlineState === "overdue" }]));
  const bars: Bar[] = [];
  let later = 0;
  const add = (b: { key: string; href: string; name: string; startDate: string; endDate: string; kind: Bar["kind"]; id?: string }) => {
    const start = daysBetween(today, b.startDate);
    const end = daysBetween(today, b.endDate) + 1;
    if (start >= WINDOW) {
      later++;
      return;
    }
    const dl = b.id ? deadlines.get(b.id) : undefined;
    const marker = dl ? daysBetween(today, dl.date) : null;
    bars.push({
      key: b.key,
      href: b.href,
      name: b.name,
      start: Math.max(0, start),
      end: Math.min(WINDOW, end),
      kind: b.kind,
      label: b.startDate === b.endDate ? formatShortDate(b.startDate) : `${formatShortDate(b.startDate)} to ${formatShortDate(b.endDate)}`,
      marker: marker !== null ? Math.min(WINDOW - 2, Math.max(0, marker)) : null,
      markerLate: !!dl?.late,
    });
  };
  if (ownNext) add({ key: "own", href: "/app/our-hours", name: "TranTech", startDate: ownNext.startDate, endDate: ownNext.endDate, kind: "own" });
  for (const c of closures) add({ key: c.id, href: `/app/requests/${c.id}`, name: c.businessName, startDate: c.startDate, endDate: c.endDate, kind: c.confirmed ? "confirmed" : "review", id: c.id });

  const weeks = Array.from({ length: WINDOW / 7 }, (_, i) => addDays(today, i * 7));

  return (
    <div className="flex flex-col gap-item p-5">
      <div aria-hidden className="grid grid-cols-6 text-sm text-fg-muted">
        {weeks.map((w) => (
          <span key={w} className="tabular truncate pl-2">
            {formatShortDate(w).replace(/^\w+ /, "")}
          </span>
        ))}
      </div>

      {bars.length === 0 ? (
        <p className="py-group text-center text-base text-fg-muted">No closures in the next six weeks</p>
      ) : (
        <ul className="flex flex-col gap-item">
          {bars.map((b) => (
            <li key={b.key} className="relative">
              <Link href={b.href} className="block rounded-md outline-none focus-visible:shadow-focus">
                <span className="mb-1 block truncate px-1 text-sm font-medium text-fg">
                  {b.name}
                  <span className="sr-only">
                    {" "}
                    {b.kind === "own" ? "our closure" : b.kind === "confirmed" ? "confirmed" : "needs review"}, {b.label}
                  </span>
                </span>
                <span className="relative block h-8 rounded-md bg-subtle">
                  <span aria-hidden className="absolute inset-0 grid grid-cols-6">
                    {weeks.map((w, i) => (
                      <span key={w} className={cx(i > 0 && "border-l border-line-subtle")} />
                    ))}
                  </span>
                  <span
                    className={cx(
                      "tabular absolute inset-y-1 flex items-center truncate rounded-sm px-2 text-sm font-medium",
                      b.kind === "own" && "bg-linear-to-r from-closure-from to-closure-to text-fg-inverse",
                      b.kind === "confirmed" && "bg-accent text-fg-inverse",
                      b.kind === "review" && "border border-dashed border-warning-border bg-warning-soft text-warning-text",
                    )}
                    style={{ left: pos(b.start), width: pos(b.end - b.start) }}
                  >
                    <span aria-hidden className="truncate">
                      {b.label}
                    </span>
                  </span>
                  {b.marker !== null && (
                    <span
                      title={`Set up by ${formatShortDate(addDays(today, b.marker))}`}
                      className={cx(
                        "absolute top-1/2 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border bg-surface shadow-button",
                        b.markerLate ? "border-error-border text-error-text" : "border-line-strong text-fg-secondary",
                      )}
                      style={{ left: pos(b.marker) }}
                    >
                      <Wrench aria-hidden className="size-3" />
                      <span className="sr-only">Set up by {formatShortDate(addDays(today, b.marker))}</span>
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-related flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-fg-muted">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-5 rounded-xs bg-accent" /> Confirmed
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-5 rounded-xs border border-dashed border-warning-border bg-warning-soft" /> Needs review
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-5 rounded-xs bg-linear-to-r from-closure-from to-closure-to" /> TranTech
        </span>
        <span className="inline-flex items-center gap-2">
          <Wrench aria-hidden className="size-3.5" /> Set up by
        </span>
        {later > 0 && <span className="ml-auto">+{later} later</span>}
      </div>
    </div>
  );
}
