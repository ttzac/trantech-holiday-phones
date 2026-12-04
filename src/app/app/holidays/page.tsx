import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ChevronLeft, ChevronRight, Clock, ExternalLink, Link2, MapPin, Tag } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { TableContainer } from "@/components/ui/table";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { JURISDICTIONS } from "@/lib/labels";
import { formatDate, formatTime, todayIn } from "@/lib/time";
import { cx } from "@/utils/cx";
import { addHolidayAction, toggleHolidayAction } from "./actions";
import { YearGrid } from "./year-grid";

export const metadata: Metadata = { title: "Holiday calendar" };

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
  const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";

  return (
    <>
      <PageHeader title="Holiday calendar" description="Public holidays from official sources. Add regional or company dates, and hide any that don't apply." />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <ButtonLink href={q({ year: year - 1 })} variant="ghost" size="xs" iconOnly aria-label="Previous year">
            <ChevronLeft aria-hidden />
          </ButtonLink>
          <span className="tabular w-14 text-center text-lg font-semibold text-fg">{year}</span>
          <ButtonLink href={q({ year: year + 1 })} variant="ghost" size="xs" iconOnly aria-label="Next year">
            <ChevronRight aria-hidden />
          </ButtonLink>
        </div>
        <nav aria-label="State" className="flex min-w-0 max-w-full gap-6 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-line)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {JURISDICTIONS.map((j) => (
            <Link key={j} href={q({ state: j })} aria-current={j === state ? "page" : undefined} className={cx("relative flex h-10 shrink-0 items-center gap-2 border-b-2 text-base font-medium", j === state ? "border-fg text-fg" : "border-transparent text-fg-secondary hover:text-fg")}>
              {j}
            </Link>
          ))}
        </nav>
      </div>

      {!hasYear && (
        <Alert tone="warning" className="mb-4" title={`No official ${year} dates loaded for ${state}`}>
          Official lists are usually published a year or two ahead. Add dates from the state government&apos;s published list, or ask a developer to import the Fair Work list once it&apos;s available (see docs/holidays.md). Dates are never guessed.
        </Alert>
      )}

      {holidays.length > 0 && (
        <Panel className="mb-6" title={`${year} at a glance`} description="Select a marked day to jump to it in the list.">
          <YearGrid year={year} holidays={holidays} today={today} />
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          flush
          title={`${state} — ${year}`}
          actions={
            <LinkButton href={q({ hidden: showHidden ? "0" : "1" })} tone="gray" size="sm">
              {showHidden ? "Hide hidden" : "Show hidden"}
            </LinkButton>
          }
        >
          {holidays.length === 0 ? (
            <EmptyState title="No holidays for this year and state" description="Add a date with the form, or change the year or state above." />
          ) : (
            <TableContainer>
              <table className="w-full border-separate border-spacing-0 text-base">
                <thead className="bg-subtle">
                  <tr>
                    <th className={th}>Holiday</th>
                    <th className={th}>Date</th>
                    <th className={th}>Source</th>
                    {operate && (
                      <th className={th}>
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {holidays.map((h) => (
                    <tr key={h.id} id={`h-${h.id}`} className={cx("scroll-mt-24 target:bg-accent-soft hover:bg-subtle [&:last-child>td]:border-0 [&>td]:border-b [&>td]:border-line-subtle", h.isHidden && "opacity-50")}>
                      <td className={cx("px-3 py-3 align-top", h.holidayDate < today ? "text-fg-muted" : "text-fg")}>
                        <span className="font-medium">{h.name}</span>
                        {h.isSubstitute && <span className="ml-2 text-sm text-fg-muted">substitute day</span>}
                      </td>
                      <td className="px-3 py-3 align-top text-fg-secondary">
                        <span className="tabular">{formatDate(h.holidayDate)}</span>
                        {h.partDayStart && ` · from ${formatTime(h.partDayStart.slice(0, 5))}`}
                        {h.regionalNote && ` · ${h.regionalNote}`}
                      </td>
                      <td className="px-3 py-3 align-top text-fg-secondary">
                        <div className="mb-1">
                          <StatusBadge tone={h.verificationStatus === "verified" ? "success" : h.verificationStatus === "staff_override" ? "info" : "warning"}>
                            {h.verificationStatus === "verified" ? "Verified" : h.verificationStatus === "staff_override" ? "Added by staff" : "Unverified"}
                          </StatusBadge>
                        </div>
                        {h.sourceUrl ? (
                          <LinkButton href={h.sourceUrl} target="_blank" rel="noopener noreferrer" size="sm" trailingIcon={<ExternalLink aria-hidden />}>
                            {h.sourceName}
                          </LinkButton>
                        ) : (
                          <span className="text-sm">{h.sourceName}</span>
                        )}
                      </td>
                      {operate && (
                        <td className="px-3 py-3 align-top">
                          <form action={toggleHolidayAction} className="flex shrink-0 justify-end gap-1">
                            <input type="hidden" name="id" value={h.id} />
                            {h.verificationStatus !== "verified" && (
                              <Button type="submit" name="op" value="verify" variant="ghost" size="2xs">
                                Mark verified
                              </Button>
                            )}
                            <Button type="submit" name="op" value={h.isHidden ? "show" : "hide"} variant="ghost" size="2xs">
                              {h.isHidden ? "Show" : "Hide"}
                            </Button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableContainer>
          )}
        </Panel>

        {operate && (
          <Panel title="Add a holiday" description="Regional show days, new public holidays or company-wide closures.">
            <ActionForm action={addHolidayAction} className="flex flex-col gap-group" resetOnSuccess>
              <Input icon={<Tag aria-hidden />} label="Name" name="name" isRequired placeholder="Royal Queensland Show" />
              <DatePicker label="Date" name="holidayDate" isRequired marks={Object.fromEntries(holidays.map((h) => [h.holidayDate, h.name]))} />
              <fieldset>
                <legend className="mb-3 text-base font-medium text-fg">Applies in</legend>
                <div className="grid grid-cols-4 gap-3">
                  {JURISDICTIONS.map((j) => (
                    <Checkbox key={j} name="jurisdictions" value={j} defaultSelected={j === state}>
                      {j}
                    </Checkbox>
                  ))}
                </div>
              </fieldset>
              <Input icon={<MapPin aria-hidden />} label="Region (optional)" name="regionalNote" description="If it only applies to part of the state." placeholder="Brisbane area only" />
              <Input icon={<Clock aria-hidden />} label="Starts at (part-day holidays) (optional)" name="partDayStart" type="time" />
              <Input icon={<BookOpen aria-hidden />} label="Source" name="sourceName" isRequired description="Where this date was published." placeholder="Queensland Government" />
              <Input icon={<Link2 aria-hidden />} label="Source link (optional)" name="sourceUrl" type="url" placeholder="https://" />
              <SubmitButton variant="secondary" pendingLabel="Adding…">
                Add holiday
              </SubmitButton>
            </ActionForm>
          </Panel>
        )}
      </div>
    </>
  );
}
