import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { buttonClass, cx, Empty, Field, Notice, PageHeader, Panel } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { DatePicker } from "@/components/ui/date-picker";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { JURISDICTIONS } from "@/lib/labels";
import { formatDate, formatTime, todayIn } from "@/lib/time";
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

  return (
    <>
      <PageHeader title="Holiday calendar" description="Public holidays from official sources. Add regional or company dates, and hide any that don't apply." />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Link href={q({ year: year - 1 })} className={buttonClass("ghost", "sm", "w-8 px-0")} aria-label="Previous year">
            <ChevronLeft size={16} />
          </Link>
          <span className="tabular w-14 text-center text-[15px] font-semibold">{year}</span>
          <Link href={q({ year: year + 1 })} className={buttonClass("ghost", "sm", "w-8 px-0")} aria-label="Next year">
            <ChevronRight size={16} />
          </Link>
        </div>
        <nav aria-label="State" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {JURISDICTIONS.map((j) => (
            <Link key={j} href={q({ state: j })} aria-current={j === state ? "page" : undefined} className={cx("h-8 shrink-0 rounded-[var(--radius-control)] px-3 text-[13px] leading-8", j === state ? "bg-surface font-medium text-ink shadow-[var(--shadow-hairline)] ring-1 ring-line" : "text-muted hover:bg-sunken")}>
              {j}
            </Link>
          ))}
        </nav>
      </div>

      {!hasYear && (
        <Notice tone="warning" className="mb-4" title={`No official ${year} dates loaded for ${state}`}>
          Official lists are usually published a year or two ahead. Add dates from the state government&apos;s published list, or ask a developer to import the Fair Work list once it&apos;s available (see docs/holidays.md). Dates are never guessed.
        </Notice>
      )}

      {holidays.length > 0 && (
        <Panel className="mb-6" title={`${year} at a glance`} description="Select a marked day to jump to it in the list.">
          <YearGrid year={year} holidays={holidays} today={today} />
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel flush title={`${state} — ${year}`} actions={<Link href={q({ hidden: showHidden ? "0" : "1" })} className="text-[13px] text-muted hover:underline">{showHidden ? "Hide hidden" : "Show hidden"}</Link>}>
          {holidays.length === 0 ? (
            <Empty title="No holidays for this year and state" />
          ) : (
            <ul className="divide-y divide-line">
              {holidays.map((h) => (
                <li key={h.id} id={`h-${h.id}`} className={cx("flex scroll-mt-24 flex-col gap-1 px-5 py-3 transition-colors duration-700 target:bg-accent-soft sm:flex-row sm:items-center sm:justify-between", h.isHidden && "opacity-50", h.holidayDate < today && "text-muted")}>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-ink">
                      {h.name}
                      {h.isSubstitute && <span className="ml-2 text-[12px] font-normal text-muted">substitute day</span>}
                    </p>
                    <p className="text-[13px] text-ink-2">
                      {formatDate(h.holidayDate)}
                      {h.partDayStart && ` · from ${formatTime(h.partDayStart.slice(0, 5))}`}
                      {h.regionalNote && ` · ${h.regionalNote}`}
                    </p>
                    <p className="text-[12px] text-muted">
                      {h.verificationStatus === "verified" ? "Verified" : h.verificationStatus === "staff_override" ? "Added by staff" : "Unverified"} · {h.sourceUrl ? (
                        <a className="link inline-flex items-center gap-0.5" href={h.sourceUrl} target="_blank" rel="noopener noreferrer">
                          {h.sourceName} <ExternalLink size={10} aria-hidden />
                        </a>
                      ) : (
                        h.sourceName
                      )}
                    </p>
                  </div>
                  {operate && (
                    <form action={toggleHolidayAction} className="flex shrink-0 gap-1">
                      <input type="hidden" name="id" value={h.id} />
                      {h.verificationStatus !== "verified" && (
                        <button name="op" value="verify" className={buttonClass("ghost", "sm", "h-7 text-[12px]")}>
                          Mark verified
                        </button>
                      )}
                      <button name="op" value={h.isHidden ? "show" : "hide"} className={buttonClass("ghost", "sm", "h-7 text-[12px]")}>
                        {h.isHidden ? "Show" : "Hide"}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {operate && (
          <Panel title="Add a holiday" description="Regional show days, new public holidays or company-wide closures.">
            <ActionForm action={addHolidayAction} className="space-y-3" resetOnSuccess>
              <Field label="Name" htmlFor="name">
                <input id="name" name="name" required className="control" placeholder="Royal Queensland Show" />
              </Field>
              <Field label="Date" htmlFor="holidayDate">
                <DatePicker id="holidayDate" name="holidayDate" required marks={Object.fromEntries(holidays.map((h) => [h.holidayDate, h.name]))} />
              </Field>
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Applies in</legend>
                <div className="grid grid-cols-4 gap-2">
                  {JURISDICTIONS.map((j) => (
                    <label key={j} className="flex items-center gap-1.5 text-[13px]">
                      <input type="checkbox" name="jurisdictions" value={j} defaultChecked={j === state} /> {j}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Region" htmlFor="regionalNote" optional hint="If it only applies to part of the state.">
                <input id="regionalNote" name="regionalNote" className="control" placeholder="Brisbane area only" />
              </Field>
              <Field label="Starts at (part-day holidays)" htmlFor="partDayStart" optional>
                <input id="partDayStart" name="partDayStart" type="time" className="control" />
              </Field>
              <Field label="Source" htmlFor="sourceName" hint="Where this date was published.">
                <input id="sourceName" name="sourceName" required className="control" placeholder="Queensland Government" />
              </Field>
              <Field label="Source link" htmlFor="sourceUrl" optional>
                <input id="sourceUrl" name="sourceUrl" type="url" className="control" placeholder="https://" />
              </Field>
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
