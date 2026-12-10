import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { JURISDICTIONS } from "@/lib/labels";
import { formatDate, formatTime, todayIn } from "@/lib/time";
import { cx } from "@/utils/cx";
import { toggleHolidayAction } from "./actions";
import { AddHolidayDialog } from "./add-holiday-dialog";
import { YearGrid } from "./year-grid";

export const metadata: Metadata = { title: "Public holidays" };

export default async function HolidaysPage({ searchParams }: PageProps<"/app/holidays">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const today = todayIn("Australia/Brisbane");
  const year = Number(sp.year) >= 2020 && Number(sp.year) <= 2100 ? Number(sp.year) : Number(today.slice(0, 4));
  const state = typeof sp.state === "string" && (JURISDICTIONS as readonly string[]).includes(sp.state) ? sp.state : "QLD";
  const showHidden = sp.hidden === "1";
  const operate = can(staff, "operate");
  const holidays = await asStaff(staff, (tx) => tx<{ id: string; holidayDate: string; name: string; regionalNote: string | null; partDayStart: string | null; isSubstitute: boolean; sourceName: string; sourceUrl: string | null; verificationStatus: string; isHidden: boolean; notes: string }[]>`
    select id, holiday_date, name, regional_note, part_day_start::text, is_substitute, source_name, source_url, verification_status, is_hidden, notes
      from app.holidays
     where jurisdiction = ${state}::app.jurisdiction and extract(year from holiday_date) = ${year} ${showHidden ? tx`` : tx`and not is_hidden`}
     order by holiday_date, name`);
  const years = await asStaff(staff, (tx) => tx<{ y: number }[]>`select distinct extract(year from holiday_date)::int as y from app.holidays where jurisdiction = ${state}::app.jurisdiction order by y`);
  const hasYear = years.some((y) => y.y === year);
  const q = (patch: Record<string, string | number>) => `/app/holidays?${new URLSearchParams({ year: String(year), state, ...(showHidden ? { hidden: "1" } : {}), ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, String(v)])) })}`;
  const added = sp.added === "1";
  const upcoming = holidays.filter((h) => !h.isHidden && h.holidayDate >= today).slice(0, 3);
  const months = new Map<string, (typeof holidays)[number][]>();
  for (const h of holidays) months.set(h.holidayDate.slice(0, 7), [...(months.get(h.holidayDate.slice(0, 7)) ?? []), h]);
  const marks = Object.fromEntries(holidays.map((h) => [h.holidayDate, h.name]));

  return (
    <>
      <PageHeader
        title="Public holidays"
        description="What clients see in their portal."
        actions={operate ? <AddHolidayDialog states={JURISDICTIONS} currentState={state} marks={marks} /> : undefined}
      />

      {added && (
        <Alert tone="success" className="mb-4" title="Holiday added">
          Clients in {state} will now see it in their portal.
        </Alert>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <ButtonLink href={q({ year: year - 1 })} variant="ghost" size="xs" iconOnly aria-label="Previous year">
            <ChevronLeft aria-hidden />
          </ButtonLink>
          <span className="tabular w-14 text-center text-lg font-semibold text-fg">{year}</span>
          <ButtonLink href={q({ year: year + 1 })} variant="ghost" size="xs" iconOnly aria-label="Next year">
            <ChevronRight aria-hidden />
          </ButtonLink>
        </div>
        <nav aria-label="State" className="flex min-w-0 max-w-full gap-1 overflow-x-auto rounded-lg bg-subtle p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {JURISDICTIONS.map((j) => (
            <Link
              key={j}
              href={q({ state: j })}
              aria-current={j === state ? "page" : undefined}
              className={cx("flex h-9 min-w-12 shrink-0 items-center justify-center rounded-md px-3 text-base font-medium transition-colors", j === state ? "bg-surface text-fg shadow-button" : "text-fg-secondary hover:text-fg")}
            >
              {j}
            </Link>
          ))}
        </nav>
      </div>

      {!hasYear && (
        <Alert tone="warning" className="mb-6" title={`No official ${year} dates for ${state} yet`}>
          Add them with the button above, or ask a developer to import the Fair Work list.
        </Alert>
      )}

      {upcoming.length > 0 && (
        <section aria-label="Coming up" className="mb-8 grid gap-3 sm:grid-cols-3">
          {upcoming.map((h, i) => {
            const days = daysUntil(today, h.holidayDate);
            return (
              <a
                key={h.id}
                href={`#h-${h.id}`}
                className={cx("flex items-center gap-4 rounded-lg p-4 outline-none ring-1 ring-inset transition-colors focus-visible:shadow-focus", i === 0 ? "bg-accent-soft ring-accent-soft-border" : "bg-surface ring-line hover:bg-subtle")}
              >
                <DateTile date={h.holidayDate} strong={i === 0} />
                <span className="min-w-0">
                  <span className="block truncate text-base font-medium text-fg">{h.name}</span>
                  <span className={cx("block text-sm", i === 0 ? "text-accent-text" : "text-fg-secondary")}>{days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`}</span>
                </span>
              </a>
            );
          })}
        </section>
      )}

      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold text-fg">
          {state} · {year}
        </h2>
        <LinkButton href={q({ hidden: showHidden ? "0" : "1" })} tone="gray" size="sm">
          {showHidden ? "Hide hidden holidays" : "Show hidden holidays"}
        </LinkButton>
      </div>

      {holidays.length === 0 ? (
        <EmptyState title="No holidays here yet" description={operate ? "Add one with the button above, or try another year or state." : "Try another year or state."} />
      ) : (
        <div className="flex flex-col gap-6">
          {[...months.entries()].map(([key, rows]) => (
            <section key={key} aria-label={monthLabel(key)}>
              <h3 className="mb-2 text-base font-medium text-fg-muted">{monthLabel(key)}</h3>
              <ul className="overflow-hidden rounded-lg bg-surface ring-1 ring-inset ring-line">
                {rows.map((h) => {
                  const past = h.holidayDate < today;
                  return (
                    <li key={h.id} id={`h-${h.id}`} className={cx("flex scroll-mt-24 items-center gap-4 border-b border-line-subtle px-4 py-3 target:bg-accent-soft last:border-0", h.isHidden && "opacity-50")}>
                      <DateTile date={h.holidayDate} muted={past} />
                      <div className="min-w-0 flex-1">
                        <p className={cx("truncate text-base font-medium", past ? "text-fg-muted" : "text-fg")}>{h.name}</p>
                        <div className="mt-related flex flex-wrap items-center gap-x-2 gap-y-1">
                          {h.partDayStart && <Badge tone="info" size="sm">From {formatTime(h.partDayStart.slice(0, 5))}</Badge>}
                          {h.regionalNote && <Badge tone="neutral" size="sm">{h.regionalNote}</Badge>}
                          {h.isSubstitute && <Badge tone="neutral" size="sm">Substitute day</Badge>}
                          {h.verificationStatus === "staff_override" && <Badge tone="accent" size="sm">Added by us</Badge>}
                          {h.verificationStatus === "unverified" && <Badge tone="warning" size="sm">Not verified</Badge>}
                          {h.isHidden && <Badge tone="neutral" size="sm">Hidden from clients</Badge>}
                        </div>
                      </div>
                      {h.sourceUrl && (
                        <a href={h.sourceUrl} target="_blank" rel="noopener noreferrer" title={`Source: ${h.sourceName}`} aria-label={`Source: ${h.sourceName}`} className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-fg-muted outline-none hover:bg-muted hover:text-fg focus-visible:shadow-focus">
                          <ExternalLink className="size-4" aria-hidden />
                        </a>
                      )}
                      {operate && (
                        <form action={toggleHolidayAction} className="flex shrink-0 justify-end gap-1">
                          <input type="hidden" name="id" value={h.id} />
                          {h.verificationStatus === "unverified" && (
                            <Button type="submit" name="op" value="verify" variant="ghost" size="2xs">
                              Mark verified
                            </Button>
                          )}
                          <Button type="submit" name="op" value={h.isHidden ? "show" : "hide"} variant="ghost" size="2xs">
                            {h.isHidden ? "Show" : "Hide"}
                          </Button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {holidays.length > 0 && (
        <Panel className="mt-8" title={`${year} at a glance`}>
          <YearGrid year={year} holidays={holidays} today={today} />
        </Panel>
      )}
    </>
  );
}

const monthFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "long" });
const dayFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", weekday: "short" });
const monthLabel = (key: string) => monthFmt.format(new Date(`${key}-01T12:00:00Z`));
const daysUntil = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** A calendar-page tile: weekday, then the day number. The date is the thing people scan for. */
function DateTile({ date, strong, muted }: { date: string; strong?: boolean; muted?: boolean }) {
  const d = new Date(`${date}T12:00:00Z`);
  return (
    <span aria-label={formatDate(date)} role="img" className={cx("flex size-14 shrink-0 flex-col items-center justify-center rounded-md ring-1 ring-inset", strong ? "bg-accent text-white ring-accent" : "bg-subtle text-fg ring-line-subtle", muted && "text-fg-muted")}>
      <span className={cx("text-xs font-medium", strong ? "text-white" : "text-fg-muted")}>{dayFmt.format(d)}</span>
      <span className="tabular text-xl font-semibold leading-none">{d.getUTCDate()}</span>
    </span>
  );
}
