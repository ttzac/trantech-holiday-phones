import { dayStates } from "./arrangements";
import { periodRange } from "./overlap";
import type { Period } from "./schema";
import { addDays, formatShortDate, formatTime, localDate } from "../time";

/**
 * A plain-English summary of a client's effective schedule, for the portal's closure calendar.
 * Pure and browser-safe. Closed arrangements that touch (back-to-back shutdowns, a public holiday
 * next to a shutdown) read as one block; blocks with phones back to normal in between stay separate,
 * so the summary never implies one continuous closure that isn't there.
 */

export type SummaryLine = { kind: "closed" | "hours"; text: string; detail: string | null };

type Block = { startsAt: Date; endsAt: Date };

/** "HH:MM" wall-clock time of an instant in `timezone`. */
function localTime(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

const span = (a: string, b: string) => (a === b ? formatShortDate(a) : `${formatShortDate(a)} – ${formatShortDate(b)}`);

/** Closed periods merged wherever one starts the moment (or before) the previous one ends. */
function closedBlocks(periods: Period[], timezone: string): Block[] {
  const ranges = periods
    .filter((p) => p.kind === "closed")
    .map((p) => periodRange(p, timezone))
    .filter((r): r is Block => r !== null)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const out: Block[] = [];
  for (const r of ranges) {
    const last = out[out.length - 1];
    if (last && r.startsAt.getTime() <= last.endsAt.getTime()) {
      if (r.endsAt > last.endsAt) last.endsAt = r.endsAt;
    } else out.push({ ...r });
  }
  return out;
}

function closedLine(b: Block, timezone: string, reducedDays: Set<string>): { key: string; line: SummaryLine } {
  const startDate = localDate(b.startsAt, timezone);
  const startTime = localTime(b.startsAt, timezone);
  const endDate = localDate(b.endsAt, timezone);
  const endTime = localTime(b.endsAt, timezone);
  const fromStart = startTime === "00:00";
  const toMidnight = endTime === "00:00";
  const key = `${startDate}T${startTime}`;

  let text: string;
  if (toMidnight) {
    const lastDay = addDays(endDate, -1);
    text = fromStart ? `Closed ${span(startDate, lastDay)}` : lastDay === startDate ? `Closed from ${formatTime(startTime)} ${formatShortDate(startDate)}` : `Closed from ${formatTime(startTime)} ${formatShortDate(startDate)} – ${formatShortDate(lastDay)}`;
  } else if (!fromStart && startDate === endDate) {
    text = `Closed ${formatTime(startTime)} – ${formatTime(endTime)} ${formatShortDate(startDate)}`;
  } else {
    const from = fromStart ? formatShortDate(startDate) : `${formatTime(startTime)} ${formatShortDate(startDate)}`;
    text = `Closed from ${from} until ${formatTime(endTime)} ${formatShortDate(endDate)}`;
  }

  const detail = toMidnight
    ? reducedDays.has(endDate)
      ? `Then different hours from ${formatShortDate(endDate)}`
      : `Phones back to normal from ${formatShortDate(endDate)}`
    : `Phones back to normal from ${formatTime(endTime)} ${formatShortDate(endDate)}`;
  return { key, line: { kind: "closed", text, detail } };
}

/** Consecutive different-hours days with the same opening hours, as lines. */
function hoursLines(periods: Period[], reducedDays: Set<string>): { key: string; line: SummaryLine }[] {
  const hoursOn = (d: string): string => {
    const p = periods.find((x) => x.kind === "reduced_hours" && x.startDate <= d && d <= x.endDate);
    return p?.dailyOpen && p.dailyClose ? `Open ${formatTime(p.dailyOpen)} – ${formatTime(p.dailyClose)}` : "";
  };
  const days = [...reducedDays].sort();
  const out: { key: string; line: SummaryLine }[] = [];
  let i = 0;
  while (i < days.length) {
    const first = days[i];
    const hours = hoursOn(first);
    let last = first;
    while (i + 1 < days.length && days[i + 1] === addDays(last, 1) && hoursOn(days[i + 1]) === hours) last = days[++i];
    i++;
    out.push({ key: `${first}T00:00`, line: { kind: "hours", text: `Different hours ${span(first, last)}`, detail: hours || null } });
  }
  return out;
}

/** Chronological lines describing every closure block and every run of different hours. Empty when nothing is affected. */
export function closureSummary(periods: Period[], timezone: string): SummaryLine[] {
  const states = dayStates(periods, timezone);
  const reducedDays = new Set([...states].filter(([, s]) => s === "reduced").map(([d]) => d));
  const lines = [...closedBlocks(periods, timezone).map((b) => closedLine(b, timezone, reducedDays)), ...hoursLines(periods, reducedDays)];
  return lines.sort((a, b) => a.key.localeCompare(b.key)).map((l) => l.line);
}
