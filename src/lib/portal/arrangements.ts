import { periodRange } from "./overlap";
import { holidayPeriod, type HolidayOption } from "./presets";
import type { Draft, Period } from "./schema";
import { addDays, daysBetween, formatShortDate, formatTime, localDate, weekdayIndex, zonedToUtc } from "../time";

/**
 * Customer-facing view of a request's dates. Clients add "arrangements" (a shutdown, public
 * holidays, different hours) and never pick an operating mode or type a midnight: the overall
 * operation and the midnight boundaries are worked out here. Shared by the portal (browser) only;
 * the server still validates every period in `validateForSubmit`.
 */

/** The overall operation implied by a client's arrangements. Staff screens and the checklist read it. */
export function deriveOperation(periods: Period[], customHours: string): Draft["operation"] {
  if (periods.length === 0) return customHours.trim() ? "custom" : null;
  const closed = periods.some((p) => p.kind === "closed");
  const reduced = periods.some((p) => p.kind === "reduced_hours");
  return closed && reduced ? "custom" : closed ? "closed" : "reduced";
}

/** Closed for whole days: from the start of the first day until the start of the day after the last. */
export function isAllDay(p: Period): boolean {
  return p.kind === "closed" && p.startTime === "00:00" && p.endTime === "00:00" && Boolean(p.startDate) && p.endDate > p.startDate;
}

/** A plain name for an arrangement, made up when the client didn't give one. */
export function arrangementTitle(p: Period, holidays: HolidayOption[] = []): string {
  if (p.label.trim()) return p.label.trim();
  const holiday = p.holidayId ? holidays.find((h) => h.id === p.holidayId) : undefined;
  if (holiday) return holiday.name;
  if (p.kind === "reduced_hours") return "Different opening hours";
  if (isAllDay(p)) return daysBetween(p.startDate, p.endDate) > 1 ? "Holiday shutdown" : "Closed for the day";
  return p.startDate && p.endDate && daysBetween(p.startDate, p.endDate) >= 2 ? "Holiday shutdown" : "Closed";
}

const range = (a: string, b: string) => (a === b ? formatShortDate(a) : `${formatShortDate(a)} – ${formatShortDate(b)}`);

/** What an arrangement means, in two short lines, without midnights. */
export function describeArrangement(p: Period): { when: string; detail: string } {
  if (!p.startDate || !p.endDate) return { when: "Dates not set yet", detail: "" };
  if (p.kind === "reduced_hours") {
    const hours = p.dailyOpen && p.dailyClose ? `Open ${formatTime(p.dailyOpen)} – ${formatTime(p.dailyClose)}` : "Hours not set";
    return { when: range(p.startDate, p.endDate), detail: `${hours}. Holiday greeting outside those hours.` };
  }
  if (isAllDay(p)) {
    const last = addDays(p.endDate, -1);
    const days = daysBetween(p.startDate, p.endDate);
    return { when: range(p.startDate, last), detail: days === 1 ? "Closed all day" : `Closed all day · ${days} days` };
  }
  if (!p.startTime || !p.endTime) return { when: range(p.startDate, p.endDate), detail: "Times not set" };
  const closes = p.startTime === "00:00" ? `Closed from the start of ${formatShortDate(p.startDate)}` : `Closes ${formatShortDate(p.startDate)} at ${formatTime(p.startTime)}`;
  // Closing partway through a day and reopening at the next midnight is "for the rest of the day".
  if (p.endTime === "00:00" && p.endDate === addDays(p.startDate, 1)) return { when: formatShortDate(p.startDate), detail: `Closes at ${formatTime(p.startTime)} for the rest of the day` };
  const reopens = p.endTime === "00:00" ? `reopens ${formatShortDate(p.endDate)}` : `reopens ${formatShortDate(p.endDate)} at ${formatTime(p.endTime)}`;
  return { when: range(p.startDate, p.endTime === "00:00" ? addDays(p.endDate, -1) : p.endDate), detail: `${closes}, ${reopens}` };
}

export type HolidayState = { status: "selected"; period: Period } | { status: "covered"; by: Period } | { status: "open" };

/** Whether a public holiday is already in the request: chosen on its own, or inside a longer closure. */
export function holidayState(h: HolidayOption, periods: Period[], timezone: string, newId: () => string = () => "probe", kept: Period[] = []): HolidayState {
  const own = periods.find((p) => p.holidayId === h.id);
  if (own) return { status: "selected", period: own };
  const parked = kept.find((p) => p.holidayId === h.id);
  if (parked) {
    const by = periods.find((x) => x.kind === "closed" && !x.holidayId && coveredByClosure(parked, [x], timezone));
    if (by) return { status: "covered", by };
  }
  const want = periodRange(holidayPeriod(h, newId), timezone);
  if (!want) return { status: "open" };
  for (const p of periods) {
    if (p.kind !== "closed" || p.holidayId) continue;
    const r = periodRange(p, timezone);
    if (r && r.startsAt <= want.startsAt && r.endsAt >= want.endsAt) return { status: "covered", by: p };
  }
  return { status: "open" };
}

/** Adds `p`, or replaces the arrangement with the same id, and keeps the list in date order. */
export function upsertArrangement(periods: Period[], p: Period, timezone: string): Period[] {
  const exists = periods.some((x) => x.id === p.id);
  return sortArrangements(exists ? periods.map((x) => (x.id === p.id ? { ...p, calls: p.calls ?? x.calls } : x)) : [...periods, p], timezone);
}

function coveredByClosure(p: Period, periods: Period[], timezone: string): boolean {
  const want = periodRange(p, timezone);
  if (!want) return false;
  return periods.some((x) => {
    if (x.id === p.id || x.kind !== "closed" || x.holidayId) return false;
    const r = periodRange(x, timezone);
    return r !== null && r.startsAt <= want.startsAt && r.endsAt >= want.endsAt;
  });
}

/**
 * Keeps chosen public holidays and longer closures in step. A holiday that a closure covers moves
 * to `kept` (so the schedule has no overlap); a kept holiday comes back to the schedule as soon as
 * no closure covers it. Nothing the client chose is dropped.
 */
export function reconcileHolidays(periods: Period[], kept: Period[], timezone: string): { periods: Period[]; kept: Period[] } {
  const closures = periods.filter((p) => !p.holidayId);
  const nextKept: Period[] = [];
  const back: Period[] = [];
  for (const h of [...periods.filter((p) => p.holidayId), ...kept]) {
    if (nextKept.some((k) => k.holidayId === h.holidayId) || back.some((k) => k.holidayId === h.holidayId)) continue;
    (coveredByClosure(h, closures, timezone) ? nextKept : back).push(h);
  }
  return { periods: sortArrangements([...closures, ...back], timezone), kept: nextKept };
}

/** Earliest first; incomplete ones last, in the order they were added. */
export function sortArrangements(periods: Period[], timezone: string): Period[] {
  const at = (p: Period) => periodRange(p, timezone)?.startsAt.getTime() ?? Number.POSITIVE_INFINITY;
  return [...periods].sort((a, b) => at(a) - at(b));
}

/** Problems with one arrangement while it is being edited, keyed by field. Mirrors `validateForSubmit`. */
export function arrangementErrors(p: Period, ctx: { timezone: string; today: string }): Partial<Record<"startDate" | "endDate" | "startTime" | "endTime" | "dailyOpen" | "dailyClose", string>> {
  if (!p.startDate) return { startDate: p.kind === "closed" ? "Choose the day you close." : "Choose the first day." };
  if (!p.endDate) return { endDate: p.kind === "closed" ? "Choose the day you reopen." : "Choose the last day." };
  if (p.endDate < p.startDate) return { endDate: p.kind === "closed" ? "You reopen before you close. Choose a later day." : "The last day is before the first day." };
  if (p.endDate < ctx.today) return { endDate: "These dates have already passed." };
  if (daysBetween(p.startDate, p.endDate) > 62) return { endDate: "That's more than 62 days. Add a second shutdown for the rest." };
  if (p.kind === "closed") {
    if (!p.startTime) return { startTime: "Choose when you close." };
    if (!p.endTime) return { endTime: "Choose when you reopen." };
    if (zonedToUtc(p.endDate, p.endTime, ctx.timezone) <= zonedToUtc(p.startDate, p.startTime, ctx.timezone)) return { endTime: "You reopen before you close. Choose a later time." };
    return {};
  }
  if (!p.dailyOpen) return { dailyOpen: "Choose when you open." };
  if (!p.dailyClose) return { dailyClose: "Choose when you close." };
  if (p.dailyClose <= p.dailyOpen) return { dailyClose: "Closing time must be after opening time." };
  return {};
}

/** Times a business might open or close, every 15 minutes from 5 am to 10 pm, plus any value already chosen. */
export function timeOptions(current?: string): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (let m = 5 * 60; m <= 22 * 60; m += 15) {
    const v = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    out.push({ value: v, label: timeLabel(v) });
  }
  if (current && !out.some((o) => o.value === current)) {
    out.push({ value: current, label: timeLabel(current) });
    out.sort((a, b) => a.value.localeCompare(b.value));
  }
  return out;
}

/** "8:30 am", "12 pm (midday)", "Midnight (start of the day)". Never "12:00 AM". */
export function timeLabel(v: string): string {
  if (v === "00:00") return "Midnight (start of the day)";
  if (v === "12:00") return "12 pm (midday)";
  return formatTime(v);
}

export type DayState = "closed" | "closes" | "reduced" | "reopens";

/** How each day in the client's timezone is affected, for the calendar preview. Unaffected days are left out. */
export function dayStates(periods: Period[], timezone: string): Map<string, DayState> {
  const out = new Map<string, DayState>();
  const rank: Record<DayState, number> = { reduced: 1, closes: 2, reopens: 3, closed: 4 };
  const set = (d: string, s: DayState) => {
    const cur = out.get(d);
    if (!cur || rank[s] > rank[cur]) out.set(d, s);
  };
  for (const p of periods) {
    const r = periodRange(p, timezone);
    if (!r) continue;
    if (p.kind === "reduced_hours") {
      for (let d = p.startDate, i = 0; d <= p.endDate && i < 400; d = addDays(d, 1), i++) set(d, "reduced");
      continue;
    }
    const first = localDate(r.startsAt, timezone);
    const last = localDate(new Date(r.endsAt.getTime() - 1), timezone);
    for (let d = first, i = 0; d <= last && i < 400; d = addDays(d, 1), i++) {
      const dayStart = zonedToUtc(d, "00:00", timezone);
      const dayEnd = zonedToUtc(d, "24:00", timezone);
      if (r.startsAt <= dayStart && r.endsAt >= dayEnd) set(d, "closed");
      else if (r.startsAt > dayStart) set(d, "closes");
      else set(d, "reopens");
    }
  }
  return out;
}

/** Month grids (Monday first) covering the given dates, at most `max` months. */
export function calendarMonths(dates: string[], max = 3): { key: string; label: string; cells: (string | null)[] }[] {
  const sorted = dates.filter(Boolean).sort();
  if (sorted.length === 0) return [];
  const months: { key: string; label: string; cells: (string | null)[] }[] = [];
  let cursor = `${sorted[0].slice(0, 7)}-01`;
  const lastMonth = sorted[sorted.length - 1].slice(0, 7);
  while (cursor.slice(0, 7) <= lastMonth && months.length < max) {
    const cells: (string | null)[] = Array.from({ length: weekdayIndex(cursor) }, () => null);
    for (let d = cursor; d.slice(0, 7) === cursor.slice(0, 7); d = addDays(d, 1)) cells.push(d);
    const label = new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${cursor}T12:00:00Z`));
    months.push({ key: cursor, label, cells });
    const [y, m] = cursor.split("-").map(Number);
    cursor = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  }
  return months;
}

/** The days a shutdown covers, as the client thinks of them: first and last closed day, inclusive. */
export type ShutdownDays = { first: string; last: string; closeAt: string | null; resumeAt: string | null };

/** Builds a closure from inclusive days. Without times it runs from the start of the first day to the end of the last. */
export function shutdownFromDays(d: ShutdownDays, base: Pick<Period, "id" | "label" | "holidayId">): Period {
  return {
    ...base,
    kind: "closed",
    startDate: d.first,
    startTime: d.closeAt ?? "00:00",
    endDate: d.resumeAt ? d.last : addDays(d.last, 1),
    endTime: d.resumeAt ?? "00:00",
    dailyOpen: "",
    dailyClose: "",
  };
}

/** The inverse of `shutdownFromDays`, also for closures saved before this editor existed. */
export function daysFromShutdown(p: Period): ShutdownDays {
  const resumesAtMidnight = !p.endTime || p.endTime === "00:00";
  const last = resumesAtMidnight && p.endDate > p.startDate ? addDays(p.endDate, -1) : p.endDate;
  return { first: p.startDate, last, closeAt: p.startTime && p.startTime !== "00:00" ? p.startTime : null, resumeAt: resumesAtMidnight ? null : p.endTime };
}

/** Problems with a shutdown being chosen, before it's saved. */
export function shutdownDaysError(d: ShutdownDays | null, ctx: { timezone: string; today: string }): string | null {
  if (!d || !d.first || !d.last) return "Choose your first and last closed days on the calendar.";
  if (d.last < ctx.today) return "These dates have already passed.";
  if (daysBetween(d.first, d.last) > 61) return "That's more than 62 days. Add a second shutdown for the rest.";
  if (d.first === d.last && d.closeAt && d.resumeAt && d.resumeAt <= d.closeAt) return "Phones go back to normal before you close. Choose a later time.";
  return null;
}

/** The client's usual hours on a date, from their trading hours (null when they don't normally open). */
export function usualHours(date: string, hours: { weekday: number; isClosed: boolean; opens: string | null; closes: string | null }[]): { opens: string; closes: string } | null {
  if (!date) return null;
  const day = hours.find((h) => h.weekday === weekdayIndex(date));
  if (!day || day.isClosed || !day.opens || !day.closes) return null;
  return { opens: day.opens.slice(0, 5), closes: day.closes.slice(0, 5) };
}

/** The first day from `date` on that isn't fully closed by any of `periods`. */
export function nextNormalDay(date: string, periods: Period[], timezone: string): string {
  const states = dayStates(periods, timezone);
  let d = date;
  for (let i = 0; i < 400 && states.get(d) === "closed"; i++) d = addDays(d, 1);
  return d;
}
