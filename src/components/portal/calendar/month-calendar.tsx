"use client";

import { Ban, Check, ChevronLeft, ChevronRight, Clock, Flag, Globe2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { CalendarSelection } from "@/components/portal/workspace/contracts";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { buildMonthEvents, holidayMarkers, monthLabel, monthOf, monthWeeks, orderRange, rangeLabel, shiftMonth, type MonthEvent } from "@/lib/portal/calendar-model";
import type { HolidayOption } from "@/lib/portal/presets";
import type { ArrangementStatus } from "@/lib/portal/request-types";
import type { Period } from "@/lib/portal/schema";
import { addDays, formatDate } from "@/lib/time";
import { cx } from "@/utils/cx";

export type MonthCalendarProps = {
  /** First of the month shown, YYYY-MM-01. */
  month: string;
  onMonthChange: (month: string) => void;
  today: string;
  timezone: string;
  timezoneLabel?: string;
  /** Client planner opens a workflow directly. Staff use the date details panel. */
  planner?: boolean;
  /** Overview only: nothing on the grid can be selected, dragged or opened. Used where the calendar doesn't configure anything. */
  readOnly?: boolean;
  periods: Period[];
  holidays: HolidayOption[];
  statuses: Record<string, ArrangementStatus>;
  selection: CalendarSelection;
  onSelect: (selection: CalendarSelection) => void;
  /** Create an arrangement with these inclusive dates in the customer's timezone. */
  onAddRange?: (start: string, end: string) => void;
  className?: string;
};

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const PICK_END_MS = 5000;
/** Bars shown per week before the rest collapse into "+N more". */
const MAX_LANES = 3;

const daysIn = (month: string) => Number(addDays(shiftMonth(month, 1), -1).slice(8));

function statusWord(s: ArrangementStatus) {
  return s === "draft" ? "draft, not sent yet" : s;
}

function barLabel(e: MonthEvent) {
  const what = e.kind === "closed" ? "closed" : e.fullLabel.startsWith("Open") ? `different hours, ${e.fullLabel.toLowerCase()}` : "different hours";
  return `${e.title}, ${what}, ${rangeLabel(e.firstDate, e.lastDate)}, ${statusWord(e.status)}`;
}

function AgendaRow({ readOnly, onPress, children }: { readOnly: boolean; onPress: () => void; children: ReactNode }) {
  return readOnly ? <div className="flex min-h-12 w-full items-center gap-3 py-2 text-left">{children}</div> : <button type="button" className={agendaButton} onClick={onPress}>{children}</button>;
}

const agendaButton = "flex min-h-12 w-full cursor-pointer items-center gap-3 py-2 text-left outline-none focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-accent";

const barTone: Record<MonthEvent["kind"], Record<ArrangementStatus, string>> = {
  closed: {
    draft: "border border-dashed border-accent-text bg-accent-soft text-accent-text",
    requested: "border border-accent bg-accent text-fg-inverse",
    confirmed: "border border-success-text bg-success-text text-fg-inverse",
  },
  reduced: {
    draft: "border border-dashed border-warning-text bg-warning-soft text-warning-text",
    requested: "border border-warning-border bg-warning-soft text-warning-text",
    confirmed: "border border-success-border bg-success-soft text-success-text",
  },
};

/* ------------------------------------------------------------------------------------------ */

type CellProps = {
  readOnly: boolean;
  date: string;
  column?: number;
  inMonth: boolean;
  isToday: boolean;
  focused: boolean;
  selected: boolean;
  edge: "start" | "end" | "both" | null;
  holidayName: string | null;
  describedBy: string;
  onClick: (date: string) => void;
  onPointerDown: (date: string, pointerType: string) => void;
  onFocusCell: (date: string) => void;
};

const DayCell = memo(function DayCell({ readOnly, date, column, inMonth, isToday, focused, selected, edge, holidayName, describedBy, onClick, onPointerDown, onFocusCell }: CellProps) {
  const day = Number(date.slice(8));
  const label = formatDate(date, { weekday: true, year: true }).replace(",", "");
  const aria = `${label}${holidayName ? `, ${holidayName}, public holiday` : ""}${describedBy ? `, ${describedBy}` : ""}`;
  const monthWord = day === 1 ? new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "short" }).format(new Date(`${date}T12:00:00Z`)) : "";
  // The client planner passes an explicit grid column; the staff calendar does not.
  const planner = column !== undefined;
  const hoverBg = readOnly ? "" : planner ? "hover:bg-accent-soft" : inMonth ? "hover:bg-subtle" : "hover:bg-muted";
  return (
    <div
      role="gridcell"
      data-date={date}
      style={column === undefined ? undefined : { gridColumn: column + 1, gridRow: "1 / -1" }}
      aria-label={aria}
      aria-selected={selected}
      aria-current={isToday ? "date" : undefined}
      tabIndex={focused ? 0 : -1}
      onClick={readOnly ? undefined : () => onClick(date)}
      onPointerDown={readOnly ? undefined : (e) => {
        if (e.button === 0) onPointerDown(date, e.pointerType);
      }}
      onFocus={() => onFocusCell(date)}
      className={cx(
        "relative flex min-h-0 min-w-0 flex-col overflow-hidden border-b border-r outline-none transition-colors motion-reduce:transition-none",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
        planner
          ? cx(readOnly ? "cursor-default" : "cursor-pointer", "border-line px-1 py-1.5 nth-7:border-r-0 focus-visible:z-0 @max-[640px]:items-center @max-[640px]:px-0 @max-[640px]:py-1")
          : "cursor-default border-line-subtle px-1 pt-1 focus-visible:z-10",
        selected ? "bg-accent-soft" : inMonth ? "bg-surface" : "bg-subtle",
        hoverBg,
        edge === "start" && "shadow-[inset_3px_0_0_var(--color-accent)]",
        edge === "end" && "shadow-[inset_-3px_0_0_var(--color-accent)]",
        edge === "both" && "shadow-[inset_3px_0_0_var(--color-accent),inset_-3px_0_0_var(--color-accent)]",
      )}
    >
      <span aria-hidden className="flex items-center gap-1">
        <span
          className={cx(
            "inline-flex items-center justify-center rounded-full px-1 tabular-nums",
            planner ? "h-7 min-w-7 text-base" : "h-6 min-w-6 text-sm",
            isToday ? "bg-accent font-semibold text-fg-inverse" : inMonth ? "text-fg" : "text-fg-muted",
            edge && !isToday && "font-semibold text-accent-text",
          )}
        >
          {day}
        </span>
        {monthWord && <span className={cx("text-sm", planner ? "text-fg-secondary @max-[640px]:hidden" : cx("uppercase", inMonth ? "text-fg-secondary" : "text-fg-muted"))}>{monthWord}</span>}
      </span>
      {holidayName && column === undefined && (
        <span aria-hidden data-holiday-marker className="absolute inset-x-1 bottom-1 flex items-center gap-1 text-sm text-fg-secondary">
          <span className="size-1.5 shrink-0 rounded-full bg-fg-muted" />
          <span className="hidden truncate sm:inline">{holidayName}</span>
        </span>
      )}
    </div>
  );
});

function Bar({ e, selected, dragging, onPick, planner, readOnly }: { e: MonthEvent; selected: boolean; dragging: boolean; onPick: (e: MonthEvent) => void; planner: boolean; readOnly: boolean }) {
  const Icon = e.status === "confirmed" ? Check : e.kind === "closed" ? Ban : Clock;
  const style: CSSProperties = { gridColumn: `${e.startCol + 1} / ${e.endCol + 2}`, gridRow: e.lane + (planner ? 2 : 1) };
  const Tag = readOnly ? "div" : "button";
  return (
    <Tag
      {...(readOnly ? { role: "img" } : { type: "button" as const, "aria-pressed": selected, onClick: () => onPick(e) })}
      data-calendar-event
      style={style}
      aria-label={barLabel(e)}
      title={`${e.fullLabel}${e.status === "draft" ? " (draft)" : e.status === "confirmed" ? " (confirmed)" : ""}`}
      className={cx(
        "relative flex min-w-0 items-center overflow-hidden text-left font-medium outline-none",
        "before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
        planner
          ? cx(!readOnly && "cursor-pointer", "min-h-11 flex-wrap gap-x-1 gap-y-0 self-start mx-[3px] my-px px-2 py-[5px] text-base leading-[1.3] @max-[640px]:mx-px @max-[640px]:justify-center @max-[640px]:p-1 @max-[640px]:[&_span]:hidden @max-[640px]:[&_svg]:size-4")
          : "gap-1 px-1 text-sm sm:px-1.5",
        dragging || readOnly ? "pointer-events-none" : "pointer-events-auto",
        e.continuesBefore ? "rounded-l-none border-l-0" : cx("rounded-l-sm", !planner && "ml-0.5"),
        e.continuesAfter ? "rounded-r-none border-r-0" : cx("rounded-r-sm", !planner && "mr-0.5"),
        barTone[e.kind][e.status],
        selected && "ring-2 ring-fg ring-offset-1",
      )}
    >
      <Icon aria-hidden className={planner ? "size-3 shrink-0" : "size-2.5 shrink-0 sm:size-3"} />
      <span data-event-label className={planner ? "min-w-0 [overflow-wrap:anywhere]" : "min-w-0 truncate"}>{e.label}</span>
      {e.endCol > e.startCol && (planner || e.status !== "requested") && <span className="hidden shrink-0 font-normal sm:inline">· {e.status === "draft" ? "Draft" : e.status === "requested" ? "Requested" : "Confirmed"}</span>}
    </Tag>
  );
}

/* ------------------------------------------------------------------------------------------ */

export function MonthCalendar({ month, onMonthChange, today, timezone, timezoneLabel, planner = false, readOnly = false, periods, holidays, statuses, selection, onSelect, onAddRange, className }: MonthCalendarProps) {
  const reduceMotion = useReducedMotion();
  const helpId = useId();
  const weeks = useMemo(() => monthWeeks(month), [month]);
  const events = useMemo(() => buildMonthEvents({ weeks, periods, holidays, timezone, statuses }), [weeks, periods, holidays, timezone, statuses]);
  // Bars beyond MAX_LANES are hidden; each day they cover gets a "+N more" button instead.
  const overflow = useMemo(
    () =>
      events.map((row) => {
        const perCol = new Array<number>(7).fill(0);
        row.forEach((e) => {
          if (e.lane >= MAX_LANES) for (let c = e.startCol; c <= e.endCol; c++) perCol[c]++;
        });
        return perCol;
      }),
    [events],
  );
  const tall = useMemo(() => events.some((row) => row.some((e) => e.lane >= 2)), [events]);
  const markers = useMemo(() => holidayMarkers(holidays, periods, timezone), [holidays, periods, timezone]);
  const dayText = useMemo(() => {
    const map = new Map<string, string[]>();
    events.forEach((row, w) =>
      row.forEach((e) => {
        for (let c = e.startCol; c <= e.endCol; c++) {
          const d = weeks[w][c];
          map.set(d, [...(map.get(d) ?? []), `${e.title}, ${e.kind === "closed" ? "closed" : "different hours"}, ${statusWord(e.status)}`]);
        }
      }),
    );
    return map;
  }, [events, weeks]);

  // Slide direction follows the month change; derived during render, no effect.
  const [shown, setShown] = useState({ month, dir: 0 });
  if (shown.month !== month) setShown({ month, dir: month > shown.month ? 1 : -1 });

  const [focusDate, setFocusDate] = useState(today);
  const [keyboardRange, setKeyboardRange] = useState<{ start: string; end: string } | null>(null);
  const inGrid = weeks[0][0] <= focusDate && focusDate <= weeks[weeks.length - 1][6] && monthOf(focusDate) === month;
  const focus = inGrid ? focusDate : monthOf(today) === month ? today : month;

  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const kbAnchor = useRef<string | null>(null);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus, month]);

  // "Select the last day": a first click arms a second click that completes a range.
  const [pending, setPending] = useState<string | null>(null);
  // The prompt only makes sense while the first day is still the selection: clear it when the selection is cleared or moved elsewhere.
  if (pending && !((selection.kind === "date" || selection.kind === "holiday") && selection.date === pending)) setPending(null);
  useEffect(() => {
    if (!pending) return;
    const t = window.setTimeout(() => setPending(null), PICK_END_MS);
    return () => window.clearTimeout(t);
  }, [pending]);

  // Mouse / pen drag. Touch uses tap-start / tap-end so the page can still scroll.
  const [drag, setDrag] = useState<{ anchor: string; over: string } | null>(null);
  const dragRef = useRef<{ anchor: string; over: string } | null>(null);
  const dragging = drag !== null && drag.anchor !== drag.over;
  const active = drag !== null;

  const selectedRange = useMemo(() => {
    if (drag) return orderRange(drag.anchor, drag.over);
    if (keyboardRange) return keyboardRange;
    if (selection.kind === "date" || selection.kind === "holiday") return { start: selection.date, end: selection.date };
    if (selection.kind === "range") return orderRange(selection.start, selection.end);
    return null;
  }, [drag, keyboardRange, selection]);

  const commitDate = useCallback(
    (date: string) => {
      const marker = markers.get(date);
      onSelect(marker ? { kind: "holiday", date, holidayId: marker.holiday.id } : { kind: "date", date });
    },
    [markers, onSelect],
  );

  const handleClick = useCallback(
    (date: string) => {
      setFocusDate(date);
      kbAnchor.current = null;
      setKeyboardRange(null);
      if (planner && onAddRange) {
        onAddRange(date, date);
        return;
      }
      if (pending && pending !== date) {
        const r = orderRange(pending, date);
        setPending(null);
        onSelect({ kind: "range", start: r.start, end: r.end });
        return;
      }
      commitDate(date);
      setPending(pending === date ? null : date);
    },
    [pending, onSelect, commitDate, planner, onAddRange],
  );

  const handlePointerDown = useCallback((date: string, pointerType: string) => {
    if (pointerType === "touch") return;
    setKeyboardRange(null);
    dragRef.current = { anchor: date, over: date };
    setDrag({ anchor: date, over: date });
  }, []);

  useEffect(() => {
    if (!active) return;
    const move = (e: PointerEvent) => {
      const date = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-date]")?.dataset.date;
      const cur = dragRef.current;
      if (date && cur && date !== cur.over) {
        dragRef.current = { ...cur, over: date };
        setDrag(dragRef.current);
      }
    };
    const up = () => {
      const cur = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (cur && cur.anchor !== cur.over) {
        const r = orderRange(cur.anchor, cur.over);
        setPending(null);
        setFocusDate(cur.over);
        if (monthOf(cur.over) !== month) onMonthChange(monthOf(cur.over));
        if (planner && onAddRange) onAddRange(r.start, r.end);
        else onSelect({ kind: "range", start: r.start, end: r.end });
      }
    };
    const cancel = () => {
      dragRef.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [active, month, onMonthChange, onSelect, planner, onAddRange]);

  const pickBar = useCallback(
    (e: MonthEvent) => {
      setPending(null);
      setKeyboardRange(null);
      kbAnchor.current = null;
      const date = weeks[e.weekIndex][e.startCol];
      setFocusDate(date);
      onSelect({ kind: "arrangement", periodId: e.periodId, date });
    },
    [weeks, onSelect],
  );

  const goTo = useCallback(
    (date: string, extend: boolean) => {
      moveFocus.current = true;
      setFocusDate(date);
      if (monthOf(date) !== month) onMonthChange(monthOf(date));
      if (extend) {
        const anchor = kbAnchor.current ?? focus;
        kbAnchor.current = anchor;
        const r = orderRange(anchor, date);
        if (planner) setKeyboardRange(r);
        else onSelect({ kind: "range", start: r.start, end: r.end });
      } else {
        kbAnchor.current = null;
        setKeyboardRange(null);
      }
    },
    [month, focus, onMonthChange, onSelect, planner],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.target as HTMLElement).matches("[data-date]")) return;
    const step = (n: number) => goTo(addDays(focus, n), e.shiftKey);
    const monthJump = (n: number) => {
      const m = shiftMonth(monthOf(focus), n);
      goTo(`${m.slice(0, 8)}${String(Math.min(Number(focus.slice(8)), daysIn(m))).padStart(2, "0")}`, false);
    };
    switch (e.key) {
      case "ArrowLeft": step(-1); break;
      case "ArrowRight": step(1); break;
      case "ArrowUp": step(-7); break;
      case "ArrowDown": step(7); break;
      case "Home": goTo(addDays(focus, -((new Date(`${focus}T00:00:00Z`).getUTCDay() + 6) % 7)), e.shiftKey); break;
      case "End": goTo(addDays(focus, 6 - ((new Date(`${focus}T00:00:00Z`).getUTCDay() + 6) % 7)), e.shiftKey); break;
      case "PageUp": monthJump(-1); break;
      case "PageDown": monthJump(1); break;
      case "Enter":
      case " ":
        if (planner && onAddRange) {
          onAddRange(keyboardRange?.start ?? focus, keyboardRange?.end ?? focus);
          kbAnchor.current = null;
          setKeyboardRange(null);
        } else if (e.key === "Enter" && selection.kind === "range" && onAddRange && selection.start <= focus && focus <= selection.end) onAddRange(selection.start, selection.end);
        else {
          setPending(null);
          commitDate(focus);
        }
        break;
      case "Escape":
        kbAnchor.current = null;
        setKeyboardRange(null);
        setPending(null);
        onSelect({ kind: "none" });
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const selectedBar = selection.kind === "arrangement" ? selection.periodId : null;
  const rows = weeks.length;
  const todayMonth = monthOf(today);
  const changeMonth = (newMonth: string) => {
    setKeyboardRange(null);
    kbAnchor.current = null;
    onMonthChange(newMonth);
  };
  const mobileItems = planner ? events.flat().filter((event, index, all) =>
    event.lastDate >= month && event.firstDate < shiftMonth(month, 1) && all.findIndex((item) => item.periodId === event.periodId) === index,
  ) : [];
  const monthHolidays = planner ? [...markers.entries()].filter(([date]) => monthOf(date) === month).sort(([a], [b]) => a.localeCompare(b)) : [];

  return (
    <div className={cx("flex min-w-0 flex-col bg-surface", planner ? "@container overflow-clip rounded-[10px] border border-line" : "h-full min-h-[28rem] overflow-hidden rounded-lg shadow-card", className)}>
      <div
        className={cx(
          "flex flex-wrap items-center",
          planner
            ? "gap-2 px-6 pt-4 @max-[640px]:gap-1 @max-[640px]:px-3 @max-[640px]:pt-3 [&_button]:min-h-11 [&_button]:min-w-11 [&_button]:cursor-pointer [&_button:focus-visible]:outline-3 [&_button:focus-visible]:-outline-offset-3 [&_button:focus-visible]:outline-accent"
            : "gap-x-3 gap-y-1 border-b border-line px-3 py-2 sm:px-4",
        )}
      >
        <h2 className={cx("font-semibold text-fg", planner ? "mr-2 text-xl leading-[1.3] @max-[640px]:mr-auto @max-[640px]:text-lg" : "text-lg")} aria-live="polite">
          {monthLabel(month)}
        </h2>
        <div className={cx("flex items-center gap-1", planner && "@max-[640px]:gap-0")}>
          <IconButton size="sm" variant={planner ? "ghost" : "secondary"} aria-label={`Previous month, ${monthLabel(shiftMonth(month, -1))}`} onPress={() => changeMonth(shiftMonth(month, -1))}>
            <ChevronLeft aria-hidden />
          </IconButton>
          <IconButton size="sm" variant={planner ? "ghost" : "secondary"} aria-label={`Next month, ${monthLabel(shiftMonth(month, 1))}`} onPress={() => changeMonth(shiftMonth(month, 1))}>
            <ChevronRight aria-hidden />
          </IconButton>
          <Button
            size="sm"
            variant="secondary"
            isDisabled={month === todayMonth && focus === today}
            onPress={() => {
              moveFocus.current = false;
              setFocusDate(today);
              changeMonth(todayMonth);
            }}
          >
            Today
          </Button>
        </div>
        {planner ? <span className="ml-auto inline-flex items-center gap-2 text-base text-fg-secondary @max-[640px]:my-1 @max-[640px]:ml-0 @max-[640px]:w-full @max-[640px]:gap-1.5"><Globe2 aria-hidden size={16} className="shrink-0" />{timezoneLabel ?? timezone}</span> : <p role="status" className="ml-auto min-h-5 text-sm text-accent-text">
          {pending ? "Select the last day" : ""}
        </p>}
      </div>
      {planner && <p id={helpId} className="mt-1 border-b border-line px-6 pb-4 text-base text-fg-secondary @max-[640px]:px-3 @max-[640px]:pb-3 @max-[640px]:pt-1">
        {readOnly ? "Your holiday arrangements and public holidays. Use the arrows to change month." : onAddRange ? "Select a date to add an arrangement. You can set an end date in the next step." : "Select an arrangement to view its details."}
        {!readOnly && <span className="sr-only"> Use the arrow keys to move between dates. Hold Shift and use the arrows to select a range, then press Enter.</span>}
      </p>}

      <div className="grid grid-cols-7 border-b border-line bg-subtle" aria-hidden>
        {WEEKDAYS.map((d) => (
          <div key={d} className={cx("text-sm font-medium text-fg-secondary", planner ? "px-3 py-2 text-left @max-[640px]:px-0 @max-[640px]:text-center" : "px-1 py-1.5 text-center")}>
            {d.slice(0, 3)}
          </div>
        ))}
      </div>

      <div className={planner ? "min-w-0" : "min-h-0 flex-1 overflow-x-hidden overflow-y-auto"}>
        <motion.div
          key={month}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: shown.dir * 14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.15, ease: "easeOut" }}
          ref={gridRef}
          role="grid"
          aria-label={`${monthLabel(month)} calendar`}
          aria-describedby={planner ? helpId : undefined}
          aria-multiselectable={readOnly ? undefined : true}
          onKeyDown={readOnly ? undefined : onKeyDown}
          style={{ "--weeks": rows } as CSSProperties}
          className={cx(
            "grid h-full min-w-0 select-none",
            !planner && (tall ? "grid-rows-[repeat(var(--weeks),minmax(92px,1fr))] sm:grid-rows-[repeat(var(--weeks),minmax(120px,1fr))]" : "grid-rows-[repeat(var(--weeks),minmax(64px,1fr))] sm:grid-rows-[repeat(var(--weeks),minmax(96px,1fr))]"),
          )}
        >
          {weeks.map((week, w) => (
            <div key={week[0]} role="row" className={cx("relative grid grid-cols-7", planner ? "isolate min-h-[clamp(88px,11vh,136px)] @max-[640px]:min-h-13 [&_button:focus-visible]:outline-3 [&_button:focus-visible]:-outline-offset-3 [&_button:focus-visible]:outline-accent [&:last-child_[data-date]]:border-b-0" : "min-h-0")}
              style={planner ? { gridTemplateRows: `2.5rem ${events[w].length ? `repeat(${Math.min(MAX_LANES + 1, Math.max(...events[w].map(e => e.lane + 1)))}, auto)` : ""} minmax(0,1fr)` } : undefined}>
              {week.map((date, column) => {
                const marker = markers.get(date);
                const multi = selectedRange !== null && selectedRange.start !== selectedRange.end;
                const inRange = selectedRange !== null && date >= selectedRange.start && date <= selectedRange.end;
                const edge = inRange && multi ? (date === selectedRange.start ? "start" : date === selectedRange.end ? "end" : null) : null;
                return (
                  <DayCell
                    key={date}
                    readOnly={readOnly}
                    date={date}
                    column={planner ? column : undefined}
                    inMonth={monthOf(date) === month}
                    isToday={date === today}
                    focused={date === focus}
                    selected={inRange}
                    edge={edge}
                    holidayName={marker && (planner || !marker.arranged) ? marker.holiday.name : null}
                    describedBy={(dayText.get(date) ?? []).join("; ")}
                    onClick={handleClick}
                    onPointerDown={handlePointerDown}
                    onFocusCell={setFocusDate}
                  />
                );
              })}
              {events[w].length > 0 && (
                <div role="presentation" className={planner ? "contents" : "pointer-events-none absolute inset-x-0 top-8 grid grid-cols-7 auto-rows-[16px] gap-y-0.5 sm:auto-rows-[20px]"}>
                  {events[w]
                    .filter((e) => e.lane < MAX_LANES)
                    .map((e) => (
                      <Bar key={`${e.periodId}-${e.weekIndex}`} planner={planner} readOnly={readOnly} e={e} selected={selectedBar === e.periodId} dragging={dragging} onPick={pickBar} />
                    ))}
                  {overflow[w].map((n, c) =>
                    n > 0 ? (
                      <button
                        key={`more-${c}`}
                        type="button"
                        disabled={readOnly}
                        style={{ gridColumn: c + 1, gridRow: MAX_LANES + (planner ? 2 : 1) }}
                        aria-label={`${n} more ${n === 1 ? "arrangement" : "arrangements"} on ${formatDate(week[c], { weekday: true, year: true })}`}
                        onClick={() => {
                          setFocusDate(week[c]);
                          commitDate(week[c]);
                        }}
                        className="pointer-events-auto mx-0.5 truncate rounded-sm px-1 text-left text-sm font-medium text-accent-text outline-none hover:bg-subtle focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:hover:bg-transparent"
                      >
                        +{n} more
                      </button>
                    ) : null,
                  )}
                </div>
              )}
              {planner && week.map((date, col) => {
                const marker = markers.get(date);
                if (!marker) return null;
                const HolidayTag = readOnly ? "div" : "button";
                return <HolidayTag key={date} {...(readOnly ? { role: "img" } : { type: "button" as const, onClick: () => commitDate(date) })}
                  className={cx("relative flex min-h-11 items-center gap-1.5 self-end px-2 py-1 text-left text-base leading-[1.25] text-warning-text [overflow-wrap:anywhere] before:absolute before:inset-x-1 before:inset-y-1.5 before:-z-10 before:rounded before:bg-warning-soft before:content-[''] @max-[640px]:justify-center @max-[640px]:p-0 @max-[640px]:[&_span]:hidden [&_svg]:shrink-0", !readOnly && "cursor-pointer hover:underline")}
                  style={{ gridColumn: col + 1, gridRow: "-2 / -1" }}
                  aria-label={`${marker.holiday.name}, public holiday on ${formatDate(date)}`} title={marker.holiday.name}>
                  <Flag size={13} aria-hidden /><span>{marker.holiday.name}</span>
                </HolidayTag>;
              })}
            </div>
          ))}
        </motion.div>
      </div>
      {planner && (mobileItems.length > 0 || monthHolidays.length > 0) && <ul className="hidden divide-y divide-line-subtle border-t border-line px-3 @max-[640px]:block" aria-label={`Dates in ${monthLabel(month)}`}>
        {mobileItems.map((event) => <li key={event.periodId}><AgendaRow readOnly={readOnly} onPress={() => pickBar(event)}>
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text"><Clock size={16} /></span>
          <span className="min-w-0 flex-1"><strong className="block text-base font-medium text-fg">{event.title}</strong><small className="block text-sm text-fg-secondary">{rangeLabel(event.firstDate, event.lastDate)} · {event.status === "draft" ? "Draft" : event.status === "requested" ? "Requested" : "Confirmed"}</small></span>
          {!readOnly && <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-muted" />}
        </AgendaRow></li>)}
        {monthHolidays.map(([date, { holiday }]) => <li key={date}><AgendaRow readOnly={readOnly} onPress={() => commitDate(date)}>
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-soft text-warning-text"><Flag size={16} /></span>
          <span className="min-w-0 flex-1"><strong className="block text-base font-medium text-fg">{holiday.name}</strong><small className="block text-sm text-fg-secondary">{rangeLabel(date, date)} · Public holiday</small></span>
          {!readOnly && <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-muted" />}
        </AgendaRow></li>)}
      </ul>}
    </div>
  );
}
