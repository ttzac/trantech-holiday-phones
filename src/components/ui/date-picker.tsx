"use client";

import { getLocalTimeZone, parseDate, today, type CalendarDate, type DateValue } from "@internationalized/date";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useContext, useLayoutEffect, useRef } from "react";
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarStateContext,
  DateInput,
  DatePicker as AriaDatePicker,
  DatePickerStateContext,
  DateSegment,
  Dialog,
  FieldError,
  Group,
  Heading,
  I18nProvider,
  Popover,
} from "react-aria-components";
import { cx } from "./index";

/** Dates cross this boundary as plain ISO strings (YYYY-MM-DD), exactly like `<input type="date">`. */
function toDate(iso: string | undefined | null): CalendarDate | null {
  if (!iso) return null;
  try {
    return parseDate(iso);
  } catch {
    return null;
  }
}

export type DatePickerProps = {
  /** Pairs with `<Field htmlFor>`: the field's label names the picker. */
  id?: string;
  /** Submits the ISO date with the surrounding form. */
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (iso: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
  className?: string;
  /** Days to call out in the calendar, e.g. public holidays: ISO date → description. */
  marks?: Record<string, string>;
};

/**
 * Date field with an animated month calendar. Built on React Aria, so typing, keyboard navigation
 * and screen readers work the same as a native input; Australian day order and Monday-first weeks.
 */
export function DatePicker({ id, name, value, defaultValue, onChange, min, max, required, invalid, disabled, className, marks, ...rest }: DatePickerProps) {
  const ariaLabel = rest["aria-label"];
  return (
    <I18nProvider locale="en-AU">
      <AriaDatePicker
        name={name}
        aria-label={ariaLabel}
        aria-labelledby={!ariaLabel && id ? `${id}-label` : undefined}
        {...(value !== undefined ? { value: toDate(value) } : { defaultValue: toDate(defaultValue) })}
        onChange={(d: DateValue | null) => onChange?.(d ? d.toString() : "")}
        minValue={toDate(min) ?? undefined}
        maxValue={toDate(max) ?? undefined}
        isRequired={required}
        isInvalid={invalid}
        isDisabled={disabled}
        shouldForceLeadingZeros
        className={cx("group/date flex flex-col gap-1", className)}
      >
        <Group className="control-group pl-3 pr-1">
          <DateInput className="flex flex-1 items-center py-2 tabular">
            {(segment) => (
              <DateSegment
                segment={segment}
                className={({ type, isPlaceholder, isFocused }) =>
                  cx(
                    "rounded-[4px] px-[1px] caret-transparent outline-none transition-colors duration-100",
                    type === "literal" ? "px-0.5 text-subtle" : "tabular",
                    isPlaceholder && !isFocused && "text-subtle",
                    isFocused && "bg-brand text-white",
                  )
                }
              />
            )}
          </DateInput>
          <Button aria-label="Choose from calendar" className="grid size-8 shrink-0 place-items-center rounded-[6px] text-muted outline-none transition-colors duration-150 hover:bg-sunken hover:text-ink data-[pressed]:bg-sunken data-[focus-visible]:outline-2 data-[focus-visible]:outline-accent group-data-[open]/date:bg-sunken group-data-[open]/date:text-ink">
            <CalendarDays size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </Group>
        <FieldError className="text-[12px] font-medium text-danger" />
        <Popover placement="bottom start" offset={6} className="overlay">
          <Dialog className="p-3 outline-none">
            <MonthCalendar marks={marks} />
            <TodayButton min={min} max={max} />
          </Dialog>
        </Popover>
      </AriaDatePicker>
    </I18nProvider>
  );
}

function MonthCalendar({ marks }: { marks?: Record<string, string> }) {
  return (
    <Calendar firstDayOfWeek="mon" className="w-[264px]">
      <header className="mb-2 flex items-center justify-between gap-2">
        <Button slot="previous" className={navButton}>
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden />
        </Button>
        <SlidingHeading />
        <Button slot="next" className={navButton}>
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
        </Button>
      </header>
      <SlidingGrid marks={marks} />
    </Calendar>
  );
}

const navButton =
  "grid size-8 place-items-center rounded-[var(--radius-control)] text-muted outline-none transition-colors duration-150 hover:bg-sunken hover:text-ink data-[pressed]:bg-sunken data-[disabled]:pointer-events-none data-[disabled]:opacity-30 data-[focus-visible]:outline-2 data-[focus-visible]:outline-accent";

/** Direction the visible month moved in, so the grid can slide the matching way. */
function useMonthSlide<T extends HTMLElement>(distance: number) {
  const state = useContext(CalendarStateContext);
  const ref = useRef<T>(null);
  const month = state ? state.visibleRange.start.toString() : "";
  const previous = useRef(month);
  useLayoutEffect(() => {
    const el = ref.current;
    const from = previous.current;
    previous.current = month;
    if (!el || !from || from === month || typeof el.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dir = month > from ? 1 : -1;
    el.animate(
      [
        { opacity: 0, transform: `translateX(${dir * distance}px)` },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [month, distance]);
  return ref;
}

function SlidingHeading() {
  const ref = useMonthSlide<HTMLDivElement>(8);
  return (
    <div ref={ref} className="min-w-0 flex-1 text-center">
      <Heading className="text-[14px] font-semibold text-ink" />
    </div>
  );
}

function SlidingGrid({ marks }: { marks?: Record<string, string> }) {
  const ref = useMonthSlide<HTMLDivElement>(16);
  return (
    <div ref={ref}>
      <CalendarGrid weekdayStyle="short" className="w-full border-separate border-spacing-0.5">
        <CalendarGridHeader>{(day) => <CalendarHeaderCell className="pb-1 text-[12px] font-medium text-subtle">{day.slice(0, 2)}</CalendarHeaderCell>}</CalendarGridHeader>
        <CalendarGridBody>
          {(date) => {
            const mark = marks?.[date.toString()];
            return (
              <CalendarCell
                date={date}
                className={({ isSelected, isToday, isOutsideMonth, isDisabled, isUnavailable, isFocusVisible, isHovered }) =>
                  cx(
                    "relative mx-auto grid size-9 cursor-default place-items-center rounded-[var(--radius-control)] text-[13px] tabular outline-none transition-[background-color,color] duration-150",
                    isOutsideMonth && "text-subtle/60",
                    !isSelected && !isOutsideMonth && "text-ink",
                    !isSelected && isHovered && !isDisabled && "bg-sunken",
                    isToday && !isSelected && "font-semibold text-accent-ink ring-1 ring-inset ring-line-strong",
                    isSelected && "animate-settle bg-brand font-medium text-white shadow-[var(--shadow-hairline)]",
                    (isDisabled || isUnavailable) && "cursor-not-allowed text-subtle/50",
                    isFocusVisible && "outline-2 outline-offset-1 outline-accent",
                    mark && "after:absolute after:bottom-1 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full",
                    mark && (isSelected ? "after:bg-white" : "after:bg-accent"),
                  )
                }
              >
                {({ formattedDate }) => <span title={mark}>{formattedDate}</span>}
              </CalendarCell>
            );
          }}
        </CalendarGridBody>
      </CalendarGrid>
    </div>
  );
}

function TodayButton({ min, max }: { min?: string; max?: string }) {
  const state = useContext(DatePickerStateContext);
  if (!state) return null;
  const now = today(getLocalTimeZone());
  const iso = now.toString();
  if ((min && iso < min) || (max && iso > max)) return null;
  return (
    <div className="mt-2 flex justify-end border-t border-line pt-2">
      <button type="button" className="rounded-[6px] px-2 py-1 text-[13px] font-medium text-accent-ink transition-colors duration-150 hover:bg-accent-soft" onClick={() => {
          state.setValue(now);
          state.setOpen(false);
        }}
      >
        Today
      </button>
    </div>
  );
}
