"use client";

import { getDayOfWeek, parseDate, type CalendarDate, type DateValue } from "@internationalized/date";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useContext, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  Button as AriaButton,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarHeading,
  I18nProvider,
  RangeCalendar,
  RangeCalendarStateContext,
  type RangeValue,
} from "react-aria-components";
import { cx } from "@/utils/cx";

/** An inclusive day range as plain ISO dates ("YYYY-MM-DD"). */
export type IsoRange = { start: string; end: string };

export interface RangePickerProps {
  value: IsoRange | null;
  onChange: (value: IsoRange) => void;
  /** Earliest selectable day (ISO). Days before it are disabled. */
  minValue?: string;
  maxValue?: string;
  /** ISO date → short description (public holiday name). Shown as a subtle dot under the number and announced to screen readers; must not compete with selection. */
  marks?: Record<string, string>;
  /** Month shown first when there's no value (ISO date inside that month). */
  defaultMonth?: string;
  "aria-label": string;
  /** Called with the first day once it's tapped (before the last day is chosen), and null when the range completes. */
  onAnchorChange?: (anchor: string | null) => void;
  className?: string;
}

/** ISO ↔ CalendarDate without going through JS Date, so days never shift with time zones. */
function toDate(iso: string | undefined | null): CalendarDate | undefined {
  if (!iso) return undefined;
  try {
    return parseDate(iso);
  } catch {
    return undefined;
  }
}

/** Two months fit once each day cell can be at least 40px wide (2 × 7 × 40 + gap). */
const TWO_MONTH_MIN_WIDTH = 600;

/** 1 or 2, from the picker's own width (not the viewport), so it also works inside narrow modals. */
function useMonthCount() {
  const ref = useRef<HTMLDivElement>(null);
  const [months, setMonths] = useState<1 | 2>(1);
  // Layout effect: measure before first paint so the modal doesn't flash from one month to two.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (width: number) => setMonths(width >= TWO_MONTH_MIN_WIDTH ? 2 : 1);
    measure(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) measure(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, months };
}

const nav =
  "inline-flex size-10 shrink-0 cursor-default items-center justify-center rounded-full text-fg-secondary outline-none transition-colors duration-150 motion-reduce:transition-none data-hovered:bg-muted data-hovered:text-fg data-pressed:bg-active data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent data-disabled:text-fg-disabled [&_svg]:size-5";

/**
 * Hotel-booking-style inclusive date-range picker: tap (or click) a first and last day, or drag
 * across days with a mouse. Tapping the same day twice picks a single day. Shows two months side
 * by side when there's room, one on phones. Built on React Aria's RangeCalendar, so arrow keys,
 * Enter/Space and screen readers work (grid semantics, range prompts). Monday-first weeks, en-AU.
 */
export function RangePicker({ value, onChange, minValue, maxValue, marks, defaultMonth, className, onAnchorChange, ...rest }: RangePickerProps): JSX.Element {
  const { ref, months } = useMonthCount();
  const start = toDate(value?.start);
  const end = toDate(value?.end);
  const calendarValue: RangeValue<CalendarDate> | null = start && end ? { start, end } : null;

  return (
    <I18nProvider locale="en-AU">
      <div ref={ref} className={cx("w-full", className)}>
        <RangeCalendar
          aria-label={rest["aria-label"]}
          value={calendarValue}
          onChange={(r: RangeValue<DateValue> | null) => {
            if (r) onChange({ start: r.start.toString(), end: r.end.toString() });
          }}
          minValue={toDate(minValue)}
          maxValue={toDate(maxValue)}
          defaultFocusedValue={calendarValue ? undefined : toDate(defaultMonth)}
          visibleDuration={{ months }}
          pageBehavior="single"
          firstDayOfWeek="mon"
          className="w-full"
        >
          <div className={cx("grid gap-x-8 gap-y-6", months === 2 ? "grid-cols-2" : "grid-cols-1")}>
            {Array.from({ length: months }, (_, i) => (
              <Month key={i} offset={i} isFirst={i === 0} isLast={i === months - 1} marks={marks} />
            ))}
          </div>
          <Extras marks={marks} />
          {onAnchorChange && <AnchorWatcher onChange={onAnchorChange} />}
        </RangeCalendar>
      </div>
    </I18nProvider>
  );
}

function Month({ offset, isFirst, isLast, marks }: { offset: number; isFirst: boolean; isLast: boolean; marks?: Record<string, string> }) {
  return (
    <div className="min-w-0">
      <header className="mb-2 flex items-center justify-between gap-2">
        {isFirst ? (
          <AriaButton slot="previous" aria-label="Previous month" className={nav}>
            <ChevronLeft aria-hidden />
          </AriaButton>
        ) : (
          <span className="size-10 shrink-0" aria-hidden />
        )}
        <CalendarHeading offset={{ months: offset }} className="text-base font-semibold text-fg" />
        {isLast ? (
          <AriaButton slot="next" aria-label="Next month" className={nav}>
            <ChevronRight aria-hidden />
          </AriaButton>
        ) : (
          <span className="size-10 shrink-0" aria-hidden />
        )}
      </header>
      <CalendarGrid offset={{ months: offset }} weekdayStyle="narrow" className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1">
        <CalendarGridHeader>{(day) => <CalendarHeaderCell className="h-8 p-0 text-xs font-medium text-fg-muted">{day}</CalendarHeaderCell>}</CalendarGridHeader>
        <CalendarGridBody>{(date) => <Day date={date} mark={marks?.[date.toString()]} />}</CalendarGridBody>
      </CalendarGrid>
    </div>
  );
}

function Day({ date, mark }: { date: CalendarDate; mark?: string }) {
  // Where the highlight band has to round off: row edges (Mon/Sun) and month edges.
  const weekday = getDayOfWeek(date, "en-AU", "mon");
  const rowStart = weekday === 0 || date.day === 1;
  const rowEnd = weekday === 6 || date.day === date.calendar.getDaysInMonth(date);

  return (
    <CalendarCell
      date={date}
      className={({ isSelected, isSelectionStart, isSelectionEnd, isOutsideMonth }) => {
        const inBand = isSelected && !isOutsideMonth;
        const cap = isSelectionStart || isSelectionEnd;
        return cx(
          "group relative flex h-11 w-full cursor-default items-center justify-center outline-none sm:h-10",
          "transition-colors duration-150 motion-reduce:transition-none",
          // Days from neighbouring months stay in the grid for structure but are not shown or focusable.
          "data-outside-month:invisible",
          inBand && !cap && "bg-accent-soft",
          inBand && !cap && rowStart && "rounded-l-full",
          inBand && !cap && rowEnd && "rounded-r-full",
          // The band runs under the far half of a start/end cap so it joins the next day seamlessly.
          inBand && isSelectionStart && !isSelectionEnd && !rowEnd && "bg-linear-to-r from-transparent from-50% to-accent-soft to-50%",
          inBand && isSelectionEnd && !isSelectionStart && !rowStart && "bg-linear-to-l from-transparent from-50% to-accent-soft to-50%",
        );
      }}
    >
      {({ formattedDate, isSelected, isSelectionStart, isSelectionEnd, isOutsideMonth, isToday }) => {
        const cap = isSelected && !isOutsideMonth && (isSelectionStart || isSelectionEnd);
        return (
          <span
            title={mark}
            className={cx(
              "relative flex aspect-square h-full max-w-full items-center justify-center rounded-full text-base tabular text-fg",
              "transition-colors duration-150 motion-reduce:transition-none",
              "group-data-hovered:bg-muted group-data-pressed:bg-active",
              "group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-1 group-data-focus-visible:outline-accent",
              "group-data-disabled:text-fg-disabled group-data-unavailable:text-fg-disabled group-data-unavailable:line-through",
              isSelected && !cap && "font-medium text-accent-text group-data-hovered:bg-accent-soft-border",
              cap && "bg-accent font-semibold text-white group-data-hovered:bg-accent-hover group-data-pressed:bg-accent-pressed",
              // Today: a thin ring, so it never looks like a selection or a holiday dot.
              isToday && !cap && "ring-1 ring-inset ring-line-strong",
            )}
          >
            {formattedDate}
            {mark && <span aria-hidden className={cx("absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full", cap ? "bg-white" : "bg-warning")} />}
          </span>
        );
      }}
    </CalendarCell>
  );
}

/**
 * Holiday names for assistive tech (React Aria owns each day's accessible name, so a cell can't
 * carry its own description): announced politely when keyboard focus lands on a marked day.
 * Plus a small visible key when a marked day is on screen.
 */
function Extras({ marks }: { marks?: Record<string, string> }) {
  const state = useContext(RangeCalendarStateContext);
  if (!state || !marks) return null;
  const from = state.visibleRange.start.toString();
  const to = state.visibleRange.end.toString();
  const anyVisible = Object.keys(marks).some((iso) => iso >= from && iso <= to);
  const focusedMark = state.isFocused ? marks[state.focusedDate.toString()] : undefined;
  return (
    <>
      <div aria-live="polite" className="sr-only">
        {focusedMark ? `Public holiday: ${focusedMark}` : ""}
      </div>
      {anyVisible && (
        <p aria-hidden className="mt-3 flex items-center gap-2 text-xs text-fg-muted">
          <span className="size-1.5 rounded-full bg-warning" />
          Public holiday
        </p>
      )}
    </>
  );
}

/** Tells the parent which first day is anchored while the client is still choosing the last one. */
function AnchorWatcher({ onChange }: { onChange: (anchor: string | null) => void }) {
  const state = useContext(RangeCalendarStateContext);
  const anchor = state?.anchorDate ? state.anchorDate.toString() : null;
  useEffect(() => {
    onChange(anchor);
  }, [anchor, onChange]);
  return null;
}
