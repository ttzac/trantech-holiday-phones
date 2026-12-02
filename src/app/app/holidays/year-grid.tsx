import { cx } from "@/components/ui";
import { formatDate } from "@/lib/time";

type Day = { id: string; holidayDate: string; name: string; isHidden: boolean };

const monthName = new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "long" });
// Monday-first, as Australian calendars are printed. 2024-01-01 was a Monday.
const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", weekday: "narrow" }).format(new Date(Date.UTC(2024, 0, 1 + i))));
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Twelve small months with the listed holidays marked. Server-rendered, no client JavaScript:
 * each marked day links to its row in the list below and shows its name on hover or focus.
 */
export function YearGrid({ year, holidays, today }: { year: number; holidays: Day[]; today: string }) {
  const byDate = new Map<string, Day[]>();
  for (const h of holidays) byDate.set(h.holidayDate, [...(byDate.get(h.holidayDate) ?? []), h]);

  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(Date.UTC(year, m, 1));
        const days = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
        const lead = (first.getUTCDay() + 6) % 7;
        const monthHasHoliday = holidays.some((h) => h.holidayDate.startsWith(`${year}-${pad(m + 1)}`));
        return (
          <section key={m} aria-label={`${monthName.format(first)} ${year}`}>
            <h3 className={cx("mb-2 text-[13px] font-semibold", monthHasHoliday ? "text-ink" : "text-muted")}>{monthName.format(first)}</h3>
            <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] tabular">
              {weekdays.map((w, i) => (
                <span key={i} aria-hidden className="pb-1 font-medium text-subtle">
                  {w}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`lead-${i}`} aria-hidden />
              ))}
              {Array.from({ length: days }, (_, d) => {
                const iso = `${year}-${pad(m + 1)}-${pad(d + 1)}`;
                const col = (lead + d) % 7;
                const marked = byDate.get(iso);
                const isToday = iso === today;
                const past = iso < today;
                if (!marked) {
                  return (
                    <span key={iso} aria-hidden className={cx("grid aspect-square place-items-center rounded-[6px]", isToday ? "font-semibold text-accent-ink ring-1 ring-inset ring-line-strong" : col >= 5 ? "text-subtle" : "text-ink-2", past && !isToday && "opacity-60")}>
                      {d + 1}
                    </span>
                  );
                }
                const visible = marked.filter((h) => !h.isHidden);
                const label = marked.map((h) => h.name).join(" · ");
                return (
                  <a
                    key={iso}
                    href={`#h-${marked[0].id}`}
                    aria-label={`${formatDate(iso)}: ${label}`}
                    className={cx(
                      "group/day relative grid aspect-square place-items-center rounded-[6px] font-medium outline-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                      visible.length === 0 ? "bg-sunken text-muted line-through" : past ? "bg-[rgb(23_27_96/0.35)] text-white hover:bg-[rgb(23_27_96/0.5)]" : "bg-brand text-white hover:bg-brand-hover",
                      isToday && "ring-2 ring-accent ring-offset-1",
                    )}
                  >
                    {d + 1}
                    <span
                      aria-hidden
                      className={cx(
                        "pointer-events-none absolute bottom-full z-10 mb-1.5 w-max max-w-[180px] translate-y-1 rounded-[6px] bg-ink px-2 py-1 text-left text-[12px] font-medium leading-snug text-white no-underline opacity-0 shadow-[var(--shadow-overlay)] transition-[opacity,translate] duration-150 group-hover/day:translate-y-0 group-hover/day:opacity-100 group-focus-visible/day:translate-y-0 group-focus-visible/day:opacity-100",
                        col <= 1 ? "left-0" : col >= 5 ? "right-0" : "left-1/2 -translate-x-1/2",
                      )}
                    >
                      {label}
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
