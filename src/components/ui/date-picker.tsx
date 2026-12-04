"use client";

import { getLocalTimeZone, parseDate, today, type CalendarDate, type DateValue } from "@internationalized/date";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useContext } from "react";
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DatePicker as AriaDatePicker,
  DatePickerStateContext,
  Dialog,
  Group,
  Heading,
  I18nProvider,
  Popover,
} from "react-aria-components";
import { cx } from "@/utils/cx";
import { Description, ErrorMessage, Label, fieldBase } from "./field";
import { Segment } from "./date-segment";

/** Dates cross this boundary as plain ISO strings (YYYY-MM-DD), exactly like `<input type="date">`. */
function toDate(iso: string | undefined | null): CalendarDate | null {
  if (!iso) return null;
  try {
    return parseDate(iso);
  } catch {
    return null;
  }
}

export interface DatePickerProps {
  label?: string;
  description?: string;
  errorMessage?: string;
  /** Submits the ISO date with the surrounding form. */
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (iso: string) => void;
  min?: string;
  max?: string;
  isRequired?: boolean;
  isInvalid?: boolean;
  isDisabled?: boolean;
  "aria-label"?: string;
  className?: string;
  /** Days to call out in the calendar, e.g. public holidays: ISO date → description. */
  marks?: Record<string, string>;
}

const nav =
  "inline-flex size-8 cursor-default items-center justify-center rounded-sm text-fg-secondary outline-none data-hovered:bg-muted data-hovered:text-fg data-focus-visible:shadow-focus data-disabled:text-fg-disabled [&_svg]:size-4";

/**
 * Date field with a calendar popover. Built on React Aria, so typing, keyboard navigation and
 * screen readers work like a native input; Australian day order and Monday-first weeks.
 */
export function DatePicker({ label, description, errorMessage, name, value, defaultValue, onChange, min, max, isRequired, isInvalid, isDisabled, className, marks, ...rest }: DatePickerProps) {
  return (
    <I18nProvider locale="en-AU">
      <AriaDatePicker
        name={name}
        aria-label={rest["aria-label"]}
        {...(value !== undefined ? { value: toDate(value) } : { defaultValue: toDate(defaultValue) })}
        onChange={(d: DateValue | null) => onChange?.(d ? d.toString() : "")}
        minValue={toDate(min) ?? undefined}
        maxValue={toDate(max) ?? undefined}
        isRequired={isRequired}
        isInvalid={isInvalid ?? (errorMessage ? true : undefined)}
        isDisabled={isDisabled}
        shouldForceLeadingZeros
        validationBehavior="aria"
        className={cx("group flex flex-col gap-2.5", className)}
      >
        {label && <Label>{label}</Label>}
        <Group className={cx(fieldBase, "flex h-11 items-center gap-2 pl-3.5 pr-1.5 group-data-open:border-accent group-data-open:shadow-focus")}>
          <DateInput className="flex flex-1 text-base">{(seg) => <Segment segment={seg} />}</DateInput>
          <AriaButton aria-label="Choose from calendar" className="inline-flex size-8 items-center justify-center rounded-sm text-fg-muted outline-none data-hovered:bg-muted data-hovered:text-fg data-focus-visible:shadow-focus">
            <CalendarDays className="size-[18px]" aria-hidden />
          </AriaButton>
        </Group>
        {description && !errorMessage && <Description>{description}</Description>}
        <ErrorMessage>{errorMessage}</ErrorMessage>
        <Popover offset={8} placement="bottom start" className="rounded-md bg-surface p-3 shadow-popover outline-none">
          <Dialog className="outline-none">
            <Calendar firstDayOfWeek="mon" className="w-[264px]">
              <header className="mb-3 flex items-center justify-between">
                <AriaButton slot="previous" className={nav}>
                  <ChevronLeft aria-hidden />
                </AriaButton>
                <Heading className="text-base font-medium text-fg" />
                <AriaButton slot="next" className={nav}>
                  <ChevronRight aria-hidden />
                </AriaButton>
              </header>
              <CalendarGrid className="w-full border-separate border-spacing-y-0.5" weekdayStyle="short">
                <CalendarGridHeader>{(day) => <CalendarHeaderCell className="pb-1.5 text-xs font-medium uppercase text-fg-muted">{day.slice(0, 2)}</CalendarHeaderCell>}</CalendarGridHeader>
                <CalendarGridBody>
                  {(date) => {
                    const mark = marks?.[date.toString()];
                    return (
                      <CalendarCell
                        date={date}
                        className={cx(
                          "relative mx-auto flex size-9 cursor-default items-center justify-center rounded-sm text-base tabular text-fg outline-none",
                          "data-hovered:bg-muted data-outside-month:text-fg-disabled data-unavailable:text-fg-disabled data-unavailable:line-through data-disabled:text-fg-disabled",
                          "data-focus-visible:shadow-focus",
                          "[&[data-today]:not([data-selected])]:font-semibold [&[data-today]:not([data-selected])]:text-accent-text",
                          "data-selected:bg-linear-to-b data-selected:from-accent-light data-selected:to-accent data-selected:font-medium data-selected:text-white data-selected:shadow-button-primary",
                          mark && "after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-accent data-selected:after:bg-white",
                        )}
                      >
                        {({ formattedDate }) => <span title={mark}>{formattedDate}</span>}
                      </CalendarCell>
                    );
                  }}
                </CalendarGridBody>
              </CalendarGrid>
            </Calendar>
            {/* Outside <Calendar>: its button context only accepts the "previous"/"next" slots. */}
            <TodayButton min={min} max={max} />
          </Dialog>
        </Popover>
      </AriaDatePicker>
    </I18nProvider>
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
      <AriaButton
        onPress={() => {
          state.setValue(now);
          state.setOpen(false);
        }}
        className="rounded-sm px-2 py-1 text-base font-medium text-accent-text outline-none data-hovered:bg-accent-soft data-focus-visible:shadow-focus"
      >
        Today
      </AriaButton>
    </div>
  );
}
