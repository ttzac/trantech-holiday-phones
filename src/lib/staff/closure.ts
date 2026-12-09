import { periodDays } from "../portal/presets";
import type { Draft, Period } from "../portal/schema";
import { addDays, daysBetween, formatShortDate, localDate, timezoneAbbreviation, timezoneLabel, zonedToUtc } from "../time";

/**
 * Everything the ClosureSummary shows, computed from the request's real revision and the client's timezone.
 * Nothing is hard-coded: no years, dates or zones.
 */

export type Moment = { weekday: string; day: string; month: string; date: string; time: string; instant: Date };
export type ClosurePeriod = {
  id: string;
  label: string;
  kind: "closed" | "reduced_hours";
  start: Moment | null;
  end: Moment | null;
  duration: string | null;
  /** Reduced hours: "9 am to 1 pm daily". */
  hours: string | null;
  singleDay: boolean;
};
export type ClosureView = {
  mode: "none" | "normal" | "closed" | "reduced" | "custom";
  periods: ClosurePeriod[];
  /** Earliest start and latest end across periods. */
  opens: Moment | null;
  closes: Moment | null;
  /** Total time closed (closures) or span covered (reduced hours). */
  totalDuration: string | null;
  timezone: { abbreviation: string; name: string; id: string };
  customHours: string;
};

function clock(time: string): string {
  if (time === "24:00") return "12:00 am";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
}

function moment(date: string, time: string, tz: string): Moment | null {
  if (!date || !time) return null;
  try {
    const instant = zonedToUtc(date, time, tz);
    const [weekday = "", day = "", month = ""] = formatShortDate(date).split(" ");
    return { weekday, day, month, date, time: clock(time), instant };
  } catch {
    return null;
  }
}

/** "3 days", "1 day 4 hours", "5 hours 30 minutes". Whole minutes, no rounding to days unless exact. */
export function formatSpan(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes <= 0) return "Under a minute";
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const bits = [d ? part(d, "day") : "", h ? part(h, "hour") : "", !d && m ? part(m, "minute") : ""].filter(Boolean);
  return bits.join(" ");
}

function dateSpanDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;
}

function buildPeriod(p: Period, tz: string): ClosurePeriod {
  const reduced = p.kind === "reduced_hours";
  if (reduced) {
    const start = moment(p.startDate, "00:00", tz);
    const end = moment(p.endDate, "00:00", tz);
    const days = p.startDate && p.endDate ? dateSpanDays(p.startDate, p.endDate) : null;
    return {
      id: p.id,
      label: p.label,
      kind: "reduced_hours",
      start: start && { ...start, time: p.dailyOpen ? clock(p.dailyOpen) : start.time },
      end: end && { ...end, time: p.dailyClose ? clock(p.dailyClose) : end.time },
      duration: days ? `${days} day${days === 1 ? "" : "s"}` : null,
      hours: p.dailyOpen && p.dailyClose ? `${clock(p.dailyOpen)} to ${clock(p.dailyClose)} daily` : null,
      singleDay: p.startDate !== "" && p.startDate === p.endDate,
    };
  }
  const start = moment(p.startDate, p.startTime, tz);
  const end = moment(p.endDate, p.endTime, tz);
  const ms = start && end ? end.instant.getTime() - start.instant.getTime() : null;
  // One closed day: midnight to the next midnight, or both ends on the same date.
  const fullDay = start && end && p.startTime === "00:00" && ms !== null && Math.abs(ms - 86_400_000) < 3_700_000;
  return {
    id: p.id,
    label: p.label,
    kind: "closed",
    start,
    end,
    duration: ms !== null && ms > 0 ? formatSpan(ms) : null,
    hours: null,
    singleDay: Boolean(fullDay || (p.startDate !== "" && p.startDate === p.endDate)),
  };
}

export function summariseClosure(draft: Draft | null, timezone: string, anchor?: Date | null): ClosureView {
  const at = anchor ?? new Date();
  const tzInfo = { abbreviation: timezoneAbbreviation(timezone, at), name: timezoneLabel(timezone), id: timezone };
  const base: ClosureView = { mode: "none", periods: [], opens: null, closes: null, totalDuration: null, timezone: tzInfo, customHours: "" };
  if (!draft || !draft.operation) return base;
  if (draft.operation === "normal") return { ...base, mode: "normal" };

  const periods = draft.periods.map((p) => buildPeriod(p, timezone)).filter((p) => p.start || p.end);
  periods.sort((a, b) => (a.start?.instant.getTime() ?? 0) - (b.start?.instant.getTime() ?? 0));
  const starts = periods.map((p) => p.start).filter((m): m is Moment => Boolean(m));
  const ends = periods.map((p) => p.end).filter((m): m is Moment => Boolean(m));
  const closes = starts.length ? starts.reduce((a, b) => (b.instant < a.instant ? b : a)) : null;
  const opens = ends.length ? ends.reduce((a, b) => (b.instant > a.instant ? b : a)) : null;

  const closedMs = draft.periods
    .filter((p) => p.kind === "closed")
    .reduce((sum, p) => {
      const d = buildPeriod(p, timezone);
      return d.start && d.end ? sum + Math.max(0, d.end.instant.getTime() - d.start.instant.getTime()) : sum;
    }, 0);
  let totalDuration: string | null = null;
  if (draft.operation === "reduced") {
    const days = draft.periods.reduce((n, p) => n + (p.startDate && p.endDate ? dateSpanDays(p.startDate, p.endDate) : 0), 0);
    totalDuration = days ? `${days} day${days === 1 ? "" : "s"}` : null;
  } else if (closedMs > 0) {
    totalDuration = formatSpan(closedMs);
  }
  const mode = draft.operation === "closed" ? "closed" : draft.operation === "reduced" ? "reduced" : "custom";
  return { ...base, mode, periods, closes, opens, totalDuration, customHours: draft.customHours.trim() };
}

export { periodDays };

/* ── Inbox helpers: closure span and "required by" (pure, safe on server and client) ── */

/** First and last affected day (client's timezone, yyyy-mm-dd) from a request's stored closure instants. */
export function closureSpan(startsAt: Date | string | null, endsAt: Date | string | null, timezone: string): { first: string; last: string } | null {
  if (!startsAt) return null;
  const s = new Date(startsAt);
  if (Number.isNaN(s.getTime())) return null;
  const first = localDate(s, timezone);
  if (!endsAt) return { first, last: first };
  const e = new Date(endsAt);
  if (Number.isNaN(e.getTime())) return { first, last: first };
  // The end is the moment phones reopen, so the last affected day is the one just before it.
  const last = localDate(new Date(Math.max(s.getTime(), e.getTime() - 1)), timezone);
  return { first, last };
}

/** The date by which configuration should be done: the first closed day minus the lead time in settings. */
export function requiredByDate(closureStartsAt: Date | string | null, leadDays: number, timezone: string): string | null {
  if (!closureStartsAt) return null;
  const s = new Date(closureStartsAt);
  if (Number.isNaN(s.getTime())) return null;
  return addDays(localDate(s, timezone), -Math.max(0, leadDays));
}

/** Statuses where staff (not the client) still have work to do before the closure. */
const STAFF_WORK = new Set(["awaiting_review", "ready_to_configure", "assigned", "configuration_in_progress"]);
export const DUE_SOON_DAYS = 3;

/** "overdue" / "soon" only when the dates and the status truly say so; otherwise null. */
export function requiredByState(requiredBy: string | null, implementationStatus: string, closureEndsAt: Date | string | null, timezone: string, now: Date = new Date()): "overdue" | "soon" | null {
  if (!requiredBy || !STAFF_WORK.has(implementationStatus)) return null;
  if (closureEndsAt && new Date(closureEndsAt).getTime() < now.getTime()) return null; // the closure is over
  const today = localDate(now, timezone);
  if (requiredBy < today) return "overdue";
  if (daysBetween(today, requiredBy) <= DUE_SOON_DAYS) return "soon";
  return null;
}
