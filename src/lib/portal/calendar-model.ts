import { arrangementTitle, holidayState } from "./arrangements";
import { periodRange } from "./overlap";
import type { HolidayOption } from "./presets";
import type { ArrangementStatus } from "./request-types";
import type { Period } from "./schema";
import { addDays, daysBetween, localDate, weekdayIndex } from "../time";

/**
 * Pure logic behind the portal's month calendar. No I/O, no clock: "today" is always passed in.
 * Dates are "YYYY-MM-DD" strings in the client's timezone.
 */

// ---------------------------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------------------------

const sameArrangement = (a: Period, b: Period) =>
  a.id === b.id &&
  a.kind === b.kind &&
  a.startDate === b.startDate &&
  a.endDate === b.endDate &&
  a.startTime === b.startTime &&
  a.endTime === b.endTime &&
  a.dailyOpen === b.dailyOpen &&
  a.dailyClose === b.dailyClose;

/**
 * Where each arrangement really stands. "draft" unless an identical period exists in the latest
 * submitted revision; submitted ones are "requested" until a technician has verified (or completed)
 * the configuration, then "confirmed". A withdrawn request has nothing outstanding, so everything is
 * a draft again. Nothing is ever shown as confirmed without that real state.
 */
export function arrangementStatuses(draftPeriods: Period[], submittedPeriods: Period[] | null, implementationStatus: string, responseStatus: string): Record<string, ArrangementStatus> {
  const out: Record<string, ArrangementStatus> = {};
  const submittedList = responseStatus === "withdrawn" ? null : submittedPeriods;
  const confirmed = implementationStatus === "verified" || implementationStatus === "completed";
  for (const p of draftPeriods) {
    const inSubmitted = submittedList?.some((s) => sameArrangement(s, p)) ?? false;
    out[p.id] = inSubmitted ? (confirmed ? "confirmed" : "requested") : "draft";
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Month grid
// ---------------------------------------------------------------------------------------------

/** The first of the month a date is in. */
export function monthOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** The first of the month `delta` months from `monthStart` (negative goes back). Crosses years. */
export function shiftMonth(monthStart: string, delta: number): string {
  const [y, m] = monthStart.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** "December 2026". */
export function monthLabel(monthStart: string): string {
  return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${monthStart}T12:00:00Z`));
}

/** Monday-first weeks (4 to 6) covering the month, including the neighbouring months' days. */
export function monthWeeks(monthStart: string): string[][] {
  const first = monthOf(monthStart);
  const last = addDays(shiftMonth(first, 1), -1);
  const weeks: string[][] = [];
  for (let start = addDays(first, -weekdayIndex(first)); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }
  return weeks;
}

/** A range with its ends in order, whichever way the pointer travelled. */
export function orderRange(a: string, b: string): { start: string; end: string } {
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

/** "25 December", "24 to 28 December", "30 December to 2 January". */
export function rangeLabel(first: string, last: string): string {
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", ...o }).format(new Date(`${d}T12:00:00Z`));
  if (first === last) return fmt(first, { day: "numeric", month: "long" });
  if (first.slice(0, 7) === last.slice(0, 7)) return `${fmt(first, { day: "numeric" })} to ${fmt(last, { day: "numeric", month: "long" })}`;
  return `${fmt(first, { day: "numeric", month: "long" })} to ${fmt(last, { day: "numeric", month: "long" })}`;
}

// ---------------------------------------------------------------------------------------------
// Event bars
// ---------------------------------------------------------------------------------------------

export type MonthEvent = {
  periodId: string;
  weekIndex: number;
  /** 0 = Monday … 6 = Sunday, inclusive. */
  startCol: number;
  endCol: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  lane: number;
  /** Compact text for the bar: "Christmas shutdown", "9–3", "8:30–3". Complete, never clipped by the formatter. */
  label: string;
  /** The same in words for titles, aria and details: "Christmas shutdown", "Open 9am–3pm". */
  fullLabel: string;
  /** The arrangement's full name. */
  title: string;
  kind: "closed" | "reduced";
  status: ArrangementStatus;
  /** First and last day affected, across all weeks. */
  firstDate: string;
  lastDate: string;
};

function shortTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suffix = h >= 12 && h < 24 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}${suffix}` : `${h12}${suffix}`;
}

/** "9–3", "8:30–3", "9am–11am" → "9–11am", "6pm–2am": as short as stays unambiguous. */
export function compactHours(open: string, close: string): string {
  const parse = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return { h12: h % 12 === 0 ? 12 : h % 12, m, pm: h >= 12 && h < 24 };
  };
  const o = parse(open);
  const c = parse(close);
  const num = (t: { h12: number; m: number }) => (t.m ? `${t.h12}:${String(t.m).padStart(2, "0")}` : String(t.h12));
  const suf = (t: { pm: boolean }) => (t.pm ? "pm" : "am");
  if (!o.pm && c.pm) return `${num(o)}–${num(c)}`; // the usual day: morning to afternoon
  if (o.pm === c.pm) return `${num(o)}–${num(c)}${suf(c)}`;
  return `${num(o)}${suf(o)}–${num(c)}${suf(c)}`;
}

/** First and last local day a period touches (a closure that starts mid-day or ends at 10:00 counts those days). */
export function periodDays(p: Period, timezone: string): { first: string; last: string } | null {
  const r = periodRange(p, timezone);
  if (!r) return null;
  return { first: localDate(r.startsAt, timezone), last: localDate(new Date(r.endsAt.getTime() - 1), timezone) };
}

/** Per-week lists of continuous bars. A multi-day arrangement is one bar per week row; overlaps get separate lanes. */
export function buildMonthEvents(opts: { weeks: string[][]; periods: Period[]; holidays: HolidayOption[]; timezone: string; statuses: Record<string, ArrangementStatus> }): MonthEvent[][] {
  const { weeks, periods, holidays, timezone, statuses } = opts;
  const items = periods
    .map((p) => ({ p, days: periodDays(p, timezone) }))
    .filter((x): x is { p: Period; days: { first: string; last: string } } => x.days !== null)
    .sort((a, b) => (a.days.first !== b.days.first ? (a.days.first < b.days.first ? -1 : 1) : a.days.last !== b.days.last ? (a.days.last < b.days.last ? 1 : -1) : a.p.id < b.p.id ? -1 : 1));

  return weeks.map((week, weekIndex) => {
    const weekStart = week[0];
    const weekEnd = week[6];
    const laneEnds: number[] = [];
    const out: MonthEvent[] = [];
    for (const { p, days } of items) {
      if (days.last < weekStart || days.first > weekEnd) continue;
      const startCol = daysBetween(weekStart, days.first < weekStart ? weekStart : days.first);
      const endCol = daysBetween(weekStart, days.last > weekEnd ? weekEnd : days.last);
      let lane = laneEnds.findIndex((end) => end < startCol);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = endCol;
      const title = arrangementTitle(p, holidays);
      const isReduced = p.kind === "reduced_hours";
      out.push({
        periodId: p.id,
        weekIndex,
        startCol,
        endCol,
        continuesBefore: days.first < weekStart,
        continuesAfter: days.last > weekEnd,
        lane,
        label: isReduced && p.dailyOpen && p.dailyClose ? compactHours(p.dailyOpen, p.dailyClose) : title,
        fullLabel: isReduced && p.dailyOpen && p.dailyClose ? `Open ${shortTime(p.dailyOpen)}–${shortTime(p.dailyClose)}` : title,
        title,
        kind: isReduced ? "reduced" : "closed",
        status: statuses[p.id] ?? "draft",
        firstDate: days.first,
        lastDate: days.last,
      });
    }
    return out;
  });
}

// ---------------------------------------------------------------------------------------------
// Holidays
// ---------------------------------------------------------------------------------------------

export type HolidayMarker = {
  holiday: HolidayOption;
  /** True when the request already includes it (its own arrangement, or inside a longer closure). */
  arranged: boolean;
};

/**
 * Public holidays by date, for a marker in the day cell. A holiday is information only: it is never
 * treated as a closure unless the client has an arrangement for it (`arranged`).
 */
export function holidayMarkers(holidays: HolidayOption[], periods: Period[], timezone: string): Map<string, HolidayMarker> {
  const out = new Map<string, HolidayMarker>();
  for (const h of holidays) {
    const cur = out.get(h.holidayDate);
    // Prefer a nationwide holiday over a regional one when two share a date.
    if (cur && (!cur.holiday.regionalNote || h.regionalNote)) continue;
    out.set(h.holidayDate, { holiday: h, arranged: holidayState(h, periods, timezone).status !== "open" });
  }
  return out;
}

/** The public holiday on a date and whether it is already arranged, or null. */
export function holidayFor(date: string, markers: Map<string, HolidayMarker>): HolidayMarker | null {
  return markers.get(date) ?? null;
}
