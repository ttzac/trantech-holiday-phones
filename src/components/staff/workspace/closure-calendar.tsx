import { calendarMonths, dayStates, type DayState } from "@/lib/portal/arrangements";
import type { Period } from "@/lib/portal/schema";
import { cx } from "@/utils/cx";

const STATE_STYLE: Record<DayState, string> = {
  closed: "bg-error-soft text-error-text font-semibold",
  closes: "bg-warning-soft text-warning-text font-semibold",
  reopens: "bg-info-soft text-info-text font-semibold",
  reduced: "bg-accent-soft text-accent-text font-semibold",
};
const STATE_LABEL: Record<DayState, string> = { closed: "Closed all day", closes: "Closes part-way", reopens: "Reopens", reduced: "Reduced hours" };
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** A small month view confirming exactly which days the request affects, in the client's timezone. */
export function ClosureCalendar({ periods, timezone }: { periods: Period[]; timezone: string }) {
  const states = dayStates(periods, timezone);
  const months = calendarMonths([...states.keys()], 3);
  if (months.length === 0) return null;
  const used = [...new Set(states.values())];
  return (
    <div aria-label="Calendar confirmation of the requested days" role="group" className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-4">
        {months.map((m) => (
          <div key={m.key} className="w-[196px]">
            <p className="mb-1 text-sm font-medium text-fg">{m.label}</p>
            <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
              {WEEKDAYS.map((d, i) => (
                <span key={i} aria-hidden className="text-fg-muted">{d}</span>
              ))}
              {m.cells.map((d, i) => {
                const st = d ? states.get(d) : undefined;
                return d ? (
                  <span key={d} title={st ? `${d}: ${STATE_LABEL[st]}` : undefined} className={cx("tabular rounded-xs py-1", st ? STATE_STYLE[st] : "text-fg-secondary")}>
                    {Number(d.slice(8))}
                    {st && <span className="sr-only">, {STATE_LABEL[st]}</span>}
                  </span>
                ) : (
                  <span key={`b${i}`} aria-hidden />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-secondary">
        {used.map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cx("size-3 rounded-xs", STATE_STYLE[s].split(" ").filter((c) => c.startsWith("bg-")).join(" "))} />
            {STATE_LABEL[s]}
          </li>
        ))}
      </ul>
    </div>
  );
}
