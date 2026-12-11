import { addDays, daysBetween, formatDate } from "@/lib/time";
import { arrangementErrors, deriveOperation } from "@/lib/portal/arrangements";
import { findOverlap } from "@/lib/portal/overlap";
import type { HolidayOption } from "@/lib/portal/presets";
import { needsGreeting, type CallOption, type Draft, type Period } from "@/lib/portal/schema";

/**
 * Pure rules for the one "Plan a closure" journey. No React here, so they are unit tested directly.
 * The journey edits a single closure; anything else already on the request is left exactly as it was.
 */

/** What callers can experience while the business is away, in plain words. Four choices, no phone jargon. */
export const CALL_CHOICES: { value: Extract<CallOption, "greeting_voicemail" | "greeting_only" | "forward" | "recommend">; title: string; description: string }[] = [
  { value: "greeting_voicemail", title: "A holiday message, then voicemail", description: "Callers hear your message and can leave a voicemail." },
  { value: "greeting_only", title: "A holiday message only", description: "Callers hear your message, then the call ends." },
  { value: "forward", title: "Send calls to another phone", description: "Your calls ring a mobile or another office while you're away." },
  { value: "recommend", title: "Let TranTech decide", description: "We'll suggest what suits you best and check it with you." },
];

export const DEFAULT_CALL_OPTION: CallOption = "greeting_voicemail";

/**
 * The closure as the customer thinks of it: the first and last day they're closed (inclusive), and
 * optionally an exact time to close on the first day and to reopen on the day after the last.
 * `null` times mean "from the start of the day".
 */
export type ClosureDays = { first: string; last: string; closeAt: string | null; reopenAt: string | null };

/** The closure this journey edits: the first full closure on the draft. */
export function closureOf(draft: Draft): Period | null {
  return draft.periods.find((p) => p.kind === "closed") ?? null;
}

export function periodFromDays(d: ClosureDays, base: Pick<Period, "id" | "label" | "holidayId">): Period {
  return { ...base, kind: "closed", startDate: d.first, startTime: d.closeAt ?? "00:00", endDate: addDays(d.last, 1), endTime: d.reopenAt ?? "00:00", dailyOpen: "", dailyClose: "" };
}

/** The inverse. Also reads closures saved by the retired editor (which could end on the reopening day). */
export function daysFromPeriod(p: Period): ClosureDays {
  return { first: p.startDate, last: p.endDate > p.startDate ? addDays(p.endDate, -1) : p.endDate, closeAt: p.startTime && p.startTime !== "00:00" ? p.startTime : null, reopenAt: p.endTime && p.endTime !== "00:00" ? p.endTime : null };
}

/** The dates to start from: the campaign's typical closed days (never in the past), or nothing when they're over. */
export function suggestedDays(campaign: { periodStart: string; periodEnd: string }, today: string): ClosureDays | null {
  if (campaign.periodEnd < today) return null;
  return { first: campaign.periodStart < today ? today : campaign.periodStart, last: campaign.periodEnd, closeAt: null, reopenAt: null };
}

export function daysOf(draft: Draft, campaign: { periodStart: string; periodEnd: string }, today: string): ClosureDays | null {
  const c = closureOf(draft);
  return c ? daysFromPeriod(c) : suggestedDays(campaign, today);
}

/** Why the chosen days can't be used yet (null when fine). Includes clashes with other arrangements on the request. */
export function daysProblem(days: ClosureDays | null, draft: Draft, ctx: { timezone: string; today: string }): string | null {
  if (!days || !days.first || !days.last) return "Choose the first and last day you're closed.";
  if (days.last < ctx.today) return "These dates have already passed.";
  if (daysBetween(days.first, days.last) > 61) return "That's longer than 62 days. Plan the rest as a second closure.";
  const existing = closureOf(draft);
  const period = periodFromDays(days, { id: existing?.id ?? "new", label: "Holiday closure", holidayId: null });
  const first = Object.values(arrangementErrors(period, ctx)).find(Boolean);
  if (first) return first;
  const others = draft.periods.filter((p) => p.id !== period.id);
  if (findOverlap([...others, period], ctx.timezone)) return "These dates overlap something already on your request. Choose different days.";
  return null;
}

/** Puts the chosen closure on the draft, replacing the one this journey edits and keeping every other arrangement. */
export function withClosure(draft: Draft, days: ClosureDays, newId: () => string): Draft {
  const existing = closureOf(draft);
  const built = periodFromDays(days, { id: existing?.id ?? newId(), label: existing?.label || "Holiday closure", holidayId: existing?.holidayId ?? null });
  const period: Period = existing ? { ...built, calls: existing.calls } : built;
  const periods = existing ? draft.periods.map((p) => (p.id === existing.id ? period : p)) : [...draft.periods, period];
  return { ...draft, periods, operation: deriveOperation(periods, draft.customHours) };
}

/** What callers will experience: the closure's own choice if it has one, else the request's. */
export function callChoiceOf(draft: Draft): CallOption {
  return closureOf(draft)?.calls?.option ?? draft.callOption ?? DEFAULT_CALL_OPTION;
}

export function forwardNumberOf(draft: Draft): string {
  return closureOf(draft)?.calls?.forwardNumber ?? draft.forwardNumber ?? "";
}

/** Writes the choice to the request and the closure so both always agree. */
export function withCalls(draft: Draft, option: CallOption, forwardNumber: string): Draft {
  const closure = closureOf(draft);
  const number = option === "forward" ? forwardNumber : "";
  const periods = closure ? draft.periods.map((p) => (p.id === closure.id ? { ...p, calls: { option, forwardNumber: number, instructions: "" } } : p)) : draft.periods;
  return { ...draft, periods, callOption: option, forwardNumber: number };
}

/** Forwarding needs a number, not wording; the other message options need a greeting. */
export function wantsGreeting(draft: Draft): boolean {
  const option = callChoiceOf(draft);
  return needsGreeting(option) && option !== "forward";
}

/** Plain-English facts about a closure, for the live summary and the review. */
export function closedSentence(days: ClosureDays): { range: string; back: string; length: number } {
  const day = (d: string) => formatDate(d, { weekday: true });
  return { range: days.first === days.last ? day(days.first) : `${day(days.first)} to ${day(days.last)}`, back: day(addDays(days.last, 1)), length: daysBetween(days.first, days.last) + 1 };
}

/** Public holidays inside the closure. Shown as information only: they never open a separate flow. */
export function holidaysWithin(days: ClosureDays, holidays: HolidayOption[]): HolidayOption[] {
  return holidays.filter((h) => h.holidayDate >= days.first && h.holidayDate <= days.last && !h.regionalNote);
}
