import { describePeriod } from "./presets";
import type { Period } from "./schema";
import { addDays, formatShortDate, isValidDate, isValidTime, localDate, zonedToUtc } from "../time";

/**
 * Finding overlapping date ranges in a client's request and offering one-click ways to fix them.
 * Shared by the portal (browser) only; the server still rejects overlaps in `validateForSubmit`.
 */

type Range = { startsAt: Date; endsAt: Date };

/** The instants a period covers, or null while it is incomplete or invalid (those get their own field errors). */
export function periodRange(p: Period, timezone: string): Range | null {
  if (!isValidDate(p.startDate) || !isValidDate(p.endDate) || p.endDate < p.startDate) return null;
  if (p.kind === "closed") {
    if (!isValidTime(p.startTime) || !isValidTime(p.endTime)) return null;
    const startsAt = zonedToUtc(p.startDate, p.startTime, timezone);
    const endsAt = zonedToUtc(p.endDate, p.endTime, timezone);
    return endsAt > startsAt ? { startsAt, endsAt } : null;
  }
  return { startsAt: zonedToUtc(p.startDate, "00:00", timezone), endsAt: zonedToUtc(p.endDate, "24:00", timezone) };
}

/** The periods in `others` that share any time with `p`. */
export function overlappingWith(p: Period, others: Period[], timezone: string): Period[] {
  const r = periodRange(p, timezone);
  if (!r) return [];
  return others.filter((o) => {
    const x = periodRange(o, timezone);
    return x !== null && r.startsAt < x.endsAt && x.startsAt < r.endsAt;
  });
}

/** The first pair of periods that overlap, earlier-starting first. */
export function findOverlap(periods: Period[], timezone: string): { a: Period; b: Period } | null {
  const ranged = periods.map((p) => ({ p, r: periodRange(p, timezone) })).filter((x): x is { p: Period; r: Range } => x.r !== null);
  ranged.sort((x, y) => x.r.startsAt.getTime() - y.r.startsAt.getTime());
  for (let i = 0; i < ranged.length; i++) {
    for (let j = i + 1; j < ranged.length; j++) {
      if (ranged[j].r.startsAt < ranged[i].r.endsAt) return { a: ranged[i].p, b: ranged[j].p };
    }
  }
  return null;
}

/** All period ids that overlap some other period, for highlighting. */
export function overlappingIds(periods: Period[], timezone: string): Set<string> {
  const ids = new Set<string>();
  const ranged = periods.map((p) => ({ p, r: periodRange(p, timezone) })).filter((x): x is { p: Period; r: Range } => x.r !== null);
  for (let i = 0; i < ranged.length; i++) {
    for (let j = i + 1; j < ranged.length; j++) {
      const [x, y] = [ranged[i].r, ranged[j].r];
      if (x.startsAt < y.endsAt && y.startsAt < x.endsAt) ids.add(ranged[i].p.id).add(ranged[j].p.id);
    }
  }
  return ids;
}

/** A short human name for a period: its label, or its kind and dates. */
export function periodName(p: Period): string {
  if (p.label.trim()) return `“${p.label.trim()}”`;
  const kind = p.kind === "closed" ? "Closed" : "Different hours";
  if (!p.startDate) return kind;
  // A closure that ends at midnight ends with the day before: show the last day the client is closed.
  const last = p.kind === "closed" && p.endTime === "00:00" && p.endDate > p.startDate ? addDays(p.endDate, -1) : p.endDate;
  return p.startDate === last ? `${kind} ${formatShortDate(p.startDate)}` : `${kind} ${formatShortDate(p.startDate)} – ${formatShortDate(last)}`;
}

/** Where a period starts / ends, as a local date + time a closure can start or end at. */
function startBoundary(p: Period): { date: string; time: string } {
  return p.kind === "closed" ? { date: p.startDate, time: p.startTime } : { date: p.startDate, time: "00:00" };
}
function endBoundary(p: Period): { date: string; time: string } {
  return p.kind === "closed" ? { date: p.endDate, time: p.endTime } : { date: addDays(p.endDate, 1), time: "00:00" };
}

/** The parts of `x` left after removing everything `y` covers: none, one or two periods. */
export function trimPeriod(x: Period, y: Period, timezone: string, newId: () => string): Period[] {
  const xr = periodRange(x, timezone);
  const yr = periodRange(y, timezone);
  if (!xr || !yr) return [x];
  const pieces: Period[] = [];
  if (x.kind === "closed") {
    if (xr.startsAt < yr.startsAt) {
      const s = startBoundary(y);
      pieces.push({ ...x, endDate: s.date, endTime: s.time });
    }
    if (xr.endsAt > yr.endsAt) {
      const e = endBoundary(y);
      pieces.push({ ...x, id: pieces.length ? newId() : x.id, startDate: e.date, startTime: e.time });
    }
  } else {
    // Reduced hours cover whole days, so drop every day the other period touches.
    const firstTouched = localDate(yr.startsAt, timezone);
    const lastTouched = localDate(new Date(yr.endsAt.getTime() - 1), timezone);
    if (x.startDate < firstTouched) pieces.push({ ...x, endDate: addDays(firstTouched, -1) < x.endDate ? addDays(firstTouched, -1) : x.endDate });
    if (x.endDate > lastTouched) {
      const start = addDays(lastTouched, 1) > x.startDate ? addDays(lastTouched, 1) : x.startDate;
      pieces.push({ ...x, id: pieces.length ? newId() : x.id, startDate: start });
    }
  }
  return pieces.filter((p) => periodRange(p, timezone) !== null);
}

export type OverlapFix = {
  id: string;
  title: string;
  /** Plain-English result, one line per resulting date range. */
  result: string[];
  /** The periods that replace `a` and `b`, in order. */
  replacement: Period[];
};

/** Simple, ready-made ways to resolve one overlap, best first. */
export function overlapFixes(a: Period, b: Period, timezone: string, newId: () => string): OverlapFix[] {
  const ar = periodRange(a, timezone);
  const br = periodRange(b, timezone);
  if (!ar || !br) return [];
  const fixes: OverlapFix[] = [];
  const describe = (ps: Period[]) => ps.map((p) => describePeriod(p, timezone));

  const keep = (kept: Period, other: Period): OverlapFix => {
    const rest = trimPeriod(other, kept, timezone, newId);
    const replacement = [kept, ...rest].sort((x, y) => periodRange(x, timezone)!.startsAt.getTime() - periodRange(y, timezone)!.startsAt.getTime());
    return {
      id: `keep-${kept.id}`,
      title: rest.length === 0 ? `Remove ${periodName(other)} — it's already covered` : `Keep ${periodName(kept)} and shorten ${periodName(other)}`,
      result: describe(replacement),
      replacement,
    };
  };
  const keepA = keep(a, b);
  const keepB = keep(b, a);
  // When closed and reduced hours clash, being closed is usually what the client meant.
  const ordered = b.kind === "closed" && a.kind !== "closed" ? [keepB, keepA] : [keepA, keepB];
  for (const fix of ordered) {
    if (!fixes.some((f) => f.result.join("\n") === fix.result.join("\n"))) fixes.push(fix);
  }

  // Combining is the simplest answer when both ranges mean the same thing, unless it's just "remove one".
  const sameHours = a.kind === "reduced_hours" && b.kind === "reduced_hours" && a.dailyOpen === b.dailyOpen && a.dailyClose === b.dailyClose;
  if ((a.kind === "closed" && b.kind === "closed") || sameHours) {
    const later = br.endsAt > ar.endsAt ? b : a;
    const merged: Period = { ...a, label: a.label.trim() || b.label, holidayId: a.holidayId ?? b.holidayId, endDate: later.endDate, endTime: later.endTime };
    const result = describe([merged]);
    if (!fixes.some((f) => f.result.join("\n") === result.join("\n"))) fixes.unshift({ id: "merge", title: "Combine them into one", result, replacement: [merged] });
  }
  return fixes;
}

/** Applies a fix: `a` is replaced in place by the fix's periods, `b` is removed. */
export function applyOverlapFix(periods: Period[], a: Period, b: Period, fix: OverlapFix): Period[] {
  return periods.flatMap((p) => (p.id === a.id ? fix.replacement : p.id === b.id ? [] : [p]));
}
