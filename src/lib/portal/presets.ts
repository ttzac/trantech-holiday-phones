import { addDays, formatDate, formatShortDate, formatTime, weekdayIndex, zonedToUtc } from "../time";
import type { Period } from "./schema";

export type TradingDay = { weekday: number; isClosed: boolean; opens: string | null; closes: string | null };
export type HolidayOption = {
  id: string;
  name: string;
  holidayDate: string;
  regionalNote: string | null;
  partDayStart: string | null;
  isSubstitute: boolean;
  /** TranTech's own plan is closed for this holiday, so clients see the same days we do. */
  tranTechClosed?: boolean;
};

const DEFAULT_OPEN = "08:30";
const DEFAULT_CLOSE = "17:00";

function hoursFor(date: string, hours: TradingDay[], holidayDates: Set<string>) {
  if (holidayDates.has(date)) return null;
  const wd = weekdayIndex(date);
  const day = hours.find((h) => h.weekday === wd);
  if (!day) return wd < 5 ? { opens: DEFAULT_OPEN, closes: DEFAULT_CLOSE } : null;
  if (day.isClosed || !day.opens || !day.closes) return null;
  return { opens: day.opens.slice(0, 5), closes: day.closes.slice(0, 5) };
}

/**
 * A shutdown from `firstClosed` to `lastClosed` (inclusive): phones switch over when the office
 * closes on the last trading day before, and return when it opens on the first trading day after.
 * Public holidays and the client's non-trading days are skipped. Clients can edit the result.
 */
export function shutdownPeriod(firstClosed: string, lastClosed: string, hours: TradingDay[], holidays: HolidayOption[], label: string, newId: () => string): Period {
  const holidayDates = new Set(holidays.filter((h) => !h.partDayStart && !h.regionalNote).map((h) => h.holidayDate));
  let before = addDays(firstClosed, -1);
  for (let i = 0; i < 14 && !hoursFor(before, hours, holidayDates); i++) before = addDays(before, -1);
  let after = addDays(lastClosed, 1);
  for (let i = 0; i < 14 && !hoursFor(after, hours, holidayDates); i++) after = addDays(after, 1);
  return {
    id: newId(),
    kind: "closed",
    label,
    holidayId: null,
    startDate: before,
    startTime: hoursFor(before, hours, holidayDates)?.closes ?? DEFAULT_CLOSE,
    endDate: after,
    endTime: hoursFor(after, hours, holidayDates)?.opens ?? DEFAULT_OPEN,
    dailyOpen: "",
    dailyClose: "",
  };
}

/**
 * When the office next opens on or after `date`, skipping non-trading days and public holidays:
 * used when a closure ends at the start of a day, so callers hear a real opening time.
 */
export function nextOpening(date: string, hours: TradingDay[], holidays: HolidayOption[]): { date: string; time: string } {
  const holidayDates = new Set(holidays.filter((h) => !h.partDayStart && !h.regionalNote).map((h) => h.holidayDate));
  let d = date;
  for (let i = 0; i < 14 && !hoursFor(d, hours, holidayDates); i++) d = addDays(d, 1);
  return { date: d, time: hoursFor(d, hours, holidayDates)?.opens ?? DEFAULT_OPEN };
}

/** A single public holiday: closed for the day (or from the part-day start), back at midnight. */
export function holidayPeriod(h: HolidayOption, newId: () => string): Period {
  return {
    id: newId(),
    kind: "closed",
    label: h.name,
    holidayId: h.id,
    startDate: h.holidayDate,
    startTime: h.partDayStart ? h.partDayStart.slice(0, 5) : "00:00",
    endDate: addDays(h.holidayDate, 1),
    endTime: "00:00",
    dailyOpen: "",
    dailyClose: "",
  };
}

/** Whole days a closure lasts in the client's timezone, or null when its dates or times aren't set. */
export function periodDays(p: Period, timezone: string): number | null {
  if (!p.startDate || !p.endDate || !p.startTime || !p.endTime) return null;
  try {
    const ms = zonedToUtc(p.endDate, p.endTime, timezone).getTime() - zonedToUtc(p.startDate, p.startTime, timezone).getTime();
    return Math.round(ms / 86_400_000);
  } catch {
    return null;
  }
}

export function describePeriod(p: Period, timezone: string): string {
  if (!p.startDate || !p.endDate) return "Dates not set yet";
  if (p.kind === "reduced_hours") {
    const range = p.startDate === p.endDate ? formatDate(p.startDate, { year: false }) : `${formatShortDate(p.startDate)} to ${formatShortDate(p.endDate)}`;
    return p.dailyOpen && p.dailyClose ? `${range}: open ${formatTime(p.dailyOpen)} to ${formatTime(p.dailyClose)}, call handling applies outside those hours` : range;
  }
  if (!p.startTime || !p.endTime) return `${formatShortDate(p.startDate)} to ${formatShortDate(p.endDate)}`;
  if (p.startTime === "00:00" && p.endTime === "00:00" && p.endDate > p.startDate) {
    const last = addDays(p.endDate, -1);
    return last === p.startDate ? `Closed all day ${formatShortDate(p.startDate)}` : `Closed all day from ${formatShortDate(p.startDate)} to ${formatShortDate(last)}`;
  }
  const d = periodDays(p, timezone);
  const days = d !== null && d >= 2 ? ` (${d} days)` : "";
  const from = p.startTime === "00:00" ? `the start of ${formatShortDate(p.startDate)}` : `${formatShortDate(p.startDate)} at ${formatTime(p.startTime)}`;
  const to = p.endTime === "00:00" ? `the start of ${formatShortDate(p.endDate)}` : `${formatShortDate(p.endDate)} at ${formatTime(p.endTime)}`;
  return `Closed from ${from} until ${to}${days}`;
}
