import { dayStates, type DayState } from "../portal/arrangements";
import { draftSchema, type Period } from "../portal/schema";
import { addDays, daysBetween, localDate, weekdayIndex } from "../time";

/**
 * Pure date and grouping logic for the staff customer calendar and the overview.
 * No database access here (see `overview.ts`), so it is unit tested directly.
 * Nothing is hard-coded: months, dates and lead days all come from the caller.
 */

export const MAX_CHIPS_PER_DAY = 3;

/** Closure statuses a staff member can filter by: only real implementation statuses. */
export const CALENDAR_STATUS_FILTERS = [
  "awaiting_review",
  "awaiting_clarification",
  "ready_to_configure",
  "assigned",
  "configuration_in_progress",
  "configured",
  "verified",
  "completed",
] as const;

export function isCalendarStatus(value: string | undefined): value is (typeof CALENDAR_STATUS_FILTERS)[number] {
  return value !== undefined && (CALENDAR_STATUS_FILTERS as readonly string[]).includes(value);
}

/** "YYYY-MM", falling back to the month of `today` when missing or invalid. */
export function parseMonth(value: string | undefined, today: string): string {
  if (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  return today.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  return addDays(monthStart(shiftMonth(month, 1)), -1);
}

/** Weeks (Monday first) covering the month, including the neighbouring days that fill the first and last week. */
export function monthGrid(month: string): { date: string; inMonth: boolean }[][] {
  const first = monthStart(month);
  const gridStart = addDays(first, -weekdayIndex(first));
  const last = monthEnd(month);
  const gridEnd = addDays(last, 6 - weekdayIndex(last));
  const weeks: { date: string; inMonth: boolean }[][] = [];
  for (let d = gridStart; d <= gridEnd; ) {
    const week: { date: string; inMonth: boolean }[] = [];
    for (let i = 0; i < 7; i++, d = addDays(d, 1)) week.push({ date: d, inMonth: d.slice(0, 7) === month });
    weeks.push(week);
  }
  return weeks;
}

/** The first and last date shown by the grid (what the query must cover). */
export function gridRange(month: string): { from: string; to: string } {
  const weeks = monthGrid(month);
  return { from: weeks[0][0].date, to: weeks[weeks.length - 1][6].date };
}

/** Implementation deadline: the closure's first local day minus the configured lead days. */
export function implementationDeadline(closureStartsAt: Date | null, timezone: string, leadDays: number): string | null {
  if (!closureStartsAt) return null;
  return addDays(localDate(closureStartsAt, timezone), -leadDays);
}

export type DeadlineState = "overdue" | "approaching" | "later";

/**
 * Only flags what the dates say: overdue when the deadline has passed, approaching when it falls
 * within `windowDays` days. Work that is already configured, verified or finished is never flagged.
 */
export function deadlineState(deadline: string | null, today: string, implementationStatus: string, windowDays = 3): DeadlineState | null {
  if (!deadline) return null;
  if (["configured", "verified", "completed", "no_change_required", "cancelled"].includes(implementationStatus)) return null;
  if (deadline < today) return "overdue";
  return daysBetween(today, deadline) <= windowDays ? "approaching" : "later";
}

export type CalendarRequest = {
  id: string;
  clientId: string;
  businessName: string;
  timezone: string;
  implementationStatus: string;
  closureStartsAt: Date | null;
  /** Payload JSON of the current (latest submitted) revision. Parsed tolerantly. */
  payload: unknown;
};

export type CalendarEntry =
  | { type: "closure"; date: string; requestId: string; clientId: string; customer: string; status: string; state: DayState }
  | { type: "deadline"; date: string; requestId: string; clientId: string; customer: string; status: string; overdue: boolean };

/** Periods from a stored payload. Invalid or old payloads give no periods rather than an error. */
export function periodsFromPayload(payload: unknown): Period[] {
  const parsed = draftSchema.safeParse(payload ?? {});
  return parsed.success ? parsed.data.periods : [];
}

/** Calendar days affected by periods inside [from, to], keyed by date. */
export function affectedDays(periods: Period[], timezone: string, from: string, to: string): Map<string, DayState> {
  const out = new Map<string, DayState>();
  for (const [date, state] of dayStates(periods, timezone)) if (date >= from && date <= to) out.set(date, state);
  return out;
}

/** One closure entry per affected day plus one deadline marker per request, within [from, to]. */
export function buildEntries(requests: CalendarRequest[], opts: { from: string; to: string; today: string; leadDays: number }): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  for (const r of requests) {
    const base = { requestId: r.id, clientId: r.clientId, customer: r.businessName, status: r.implementationStatus };
    for (const [date, state] of affectedDays(periodsFromPayload(r.payload), r.timezone, opts.from, opts.to)) {
      entries.push({ type: "closure", date, state, ...base });
    }
    const deadline = implementationDeadline(r.closureStartsAt, r.timezone, opts.leadDays);
    if (deadline && deadline >= opts.from && deadline <= opts.to) {
      entries.push({ type: "deadline", date: deadline, overdue: deadlineState(deadline, opts.today, r.implementationStatus) === "overdue", ...base });
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === "deadline" ? -1 : 1) || a.customer.localeCompare(b.customer));
}

export function entriesByDate<T extends { date: string }>(entries: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const e of entries) {
    const list = out.get(e.date);
    if (list) list.push(e);
    else out.set(e.date, [e]);
  }
  return out;
}

/** Shows up to `max` entries and counts the rest, so a crowded day stays readable. */
export function groupDay<T>(items: T[], max = MAX_CHIPS_PER_DAY): { shown: T[]; more: number } {
  if (items.length <= max) return { shown: items, more: 0 };
  return { shown: items.slice(0, max), more: items.length - max };
}

/** TranTech's own closure days from a stored own-plan draft. Empty or unparseable drafts give none. */
export function ownClosureDays(draft: unknown, timezone: string, from: string, to: string): Map<string, DayState> {
  return affectedDays(periodsFromPayload(draft), timezone, from, to);
}

/** The next own closure (first closed period ending on or after today) as local dates, or null. */
export function nextOwnClosure(draft: unknown, today: string): { label: string; startDate: string; endDate: string } | null {
  const closures = periodsFromPayload(draft)
    .filter((p) => p.kind === "closed" && p.startDate && p.endDate && p.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const p = closures[0];
  if (!p) return null;
  // A closure ending at midnight reopens that day, so the last closed day is the day before.
  const endDate = p.endTime === "00:00" && p.endDate > p.startDate ? addDays(p.endDate, -1) : p.endDate;
  return { label: p.label.trim() || "Closed", startDate: p.startDate, endDate };
}

// ---------------------------------------------------------------------------------------------
// Closure ranges: consecutive affected days of one request become one continuous bar / agenda row
// ---------------------------------------------------------------------------------------------

export const MAX_LANES = 3;

export type ClosureEntry = Extract<CalendarEntry, { type: "closure" }>;
export type DeadlineEntry = Extract<CalendarEntry, { type: "deadline" }>;

export type ClosureRange = {
  /** Stable key: request id plus first date. */
  key: string;
  requestId: string;
  clientId: string;
  customer: string;
  status: string;
  /** "reduced" when every day is reduced hours; otherwise "closed". */
  kind: "closed" | "reduced";
  firstDate: string;
  lastDate: string;
  /** Number of calendar days. */
  days: number;
  /** Per-day state of the first and last day: "closes" / "reopens" edge information. */
  startState: DayState;
  endState: DayState;
};

/**
 * Groups closure entries into one range per request per run of consecutive days. Reduced-hours days and
 * fully closed days never merge into one range. Deadline entries are ignored.
 */
export function groupClosureRanges(entries: CalendarEntry[]): ClosureRange[] {
  const byRequest = new Map<string, ClosureEntry[]>();
  for (const e of entries) {
    if (e.type !== "closure") continue;
    const list = byRequest.get(e.requestId);
    if (list) list.push(e);
    else byRequest.set(e.requestId, [e]);
  }
  const ranges: ClosureRange[] = [];
  for (const list of byRequest.values()) {
    const days = [...list].sort((a, b) => a.date.localeCompare(b.date));
    let run: ClosureEntry[] = [];
    const flush = () => {
      if (run.length === 0) return;
      const first = run[0];
      const last = run[run.length - 1];
      ranges.push({
        key: `${first.requestId}:${first.date}`,
        requestId: first.requestId,
        clientId: first.clientId,
        customer: first.customer,
        status: first.status,
        kind: first.state === "reduced" ? "reduced" : "closed",
        firstDate: first.date,
        lastDate: last.date,
        days: run.length,
        startState: first.state,
        endState: last.state,
      });
      run = [];
    };
    for (const e of days) {
      const prev = run[run.length - 1];
      if (prev && (addDays(prev.date, 1) !== e.date || (e.state === "reduced") !== (prev.state === "reduced"))) flush();
      run.push(e);
    }
    flush();
  }
  return ranges.sort((a, b) => a.firstDate.localeCompare(b.firstDate) || b.lastDate.localeCompare(a.lastDate) || a.customer.localeCompare(b.customer) || a.requestId.localeCompare(b.requestId));
}

export type WeekBar = {
  range: ClosureRange;
  /** 0 = Monday … 6 = Sunday, inclusive. */
  startCol: number;
  endCol: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  lane: number;
};

/** One continuous bar per range per week row; overlapping bars get separate lanes (first free lane). */
export function buildWeekBars(ranges: ClosureRange[], week: string[]): WeekBar[] {
  const weekStart = week[0];
  const weekEnd = week[week.length - 1];
  const laneEnds: number[] = [];
  const out: WeekBar[] = [];
  for (const range of ranges) {
    if (range.lastDate < weekStart || range.firstDate > weekEnd) continue;
    const startCol = daysBetween(weekStart, range.firstDate < weekStart ? weekStart : range.firstDate);
    const endCol = daysBetween(weekStart, range.lastDate > weekEnd ? weekEnd : range.lastDate);
    let lane = laneEnds.findIndex((end) => end < startCol);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = endCol;
    out.push({ range, startCol, endCol, continuesBefore: range.firstDate < weekStart, continuesAfter: range.lastDate > weekEnd, lane });
  }
  return out;
}

/** Bars that do not fit in the first `maxLanes` lanes, by column, so each day can say "+N more". */
export function overflowByColumn(bars: WeekBar[], maxLanes = MAX_LANES, columns = 7): WeekBar[][] {
  const out: WeekBar[][] = Array.from({ length: columns }, () => []);
  for (const b of bars) if (b.lane >= maxLanes) for (let c = b.startCol; c <= b.endCol; c++) out[c].push(b);
  return out;
}

const shortDay = (date: string) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));

/** "Thu 24 Dec – Sat 2 Jan" (or a single day). */
export function rangeDatesLabel(r: Pick<ClosureRange, "firstDate" | "lastDate">): string {
  return r.firstDate === r.lastDate ? shortDay(r.firstDate) : `${shortDay(r.firstDate)} – ${shortDay(r.lastDate)}`;
}

/** "Thu 24 Dec – Sat 2 Jan · 10 days · closes Thu 24 Dec · reopens Sat 2 Jan". */
export function rangeSummary(r: ClosureRange): string {
  const parts = [rangeDatesLabel(r), `${r.days} ${r.days === 1 ? "day" : "days"}`];
  if (r.kind === "reduced") parts.push("reduced hours");
  if (r.startState === "closes") parts.push(`closes part-way on ${shortDay(r.firstDate)}`);
  if (r.endState === "reopens") parts.push(`reopens on ${shortDay(r.lastDate)}`);
  return parts.join(" · ");
}
