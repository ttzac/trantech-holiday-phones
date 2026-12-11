import { addDays, daysBetween, formatDate } from "@/lib/time";
import { arrangementErrors, deriveOperation } from "@/lib/portal/arrangements";
import { findOverlap } from "@/lib/portal/overlap";
import { checkForwardingNumber } from "@/lib/phone";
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

/** Every full closure on the request, earliest first. Other kinds of arrangement are never touched by this journey. */
export function closuresOf(draft: Draft): Period[] {
  return draft.periods.filter((p) => p.kind === "closed").sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.startTime < b.startTime ? -1 : 1));
}

/** The earliest closure: the one the request-level call and greeting fields mirror, for readers that predate several closures. */
export function primaryClosure(draft: Draft): Period | null {
  return closuresOf(draft)[0] ?? null;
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

/**
 * The closure being created or changed. It lives only in the wizard until the customer finishes step two, so an
 * unfinished closure can never be saved or sent; `before` is what a cancelled change goes back to (nothing is written
 * until it is committed, so cancelling never needs an undo).
 */
export type Working = {
  id: string;
  mode: "create" | "edit";
  label: string;
  holidayId: string | null;
  days: ClosureDays | null;
  option: CallOption;
  forwardNumber: string;
  /** Its own greeting. `null` = this closure still uses the request-level greeting (saved before closures had their own). */
  greeting: { text: string; edited: boolean } | null;
};

/** A new closure: the campaign's usual days for the first, empty dates for any other, and nothing carried over from another closure. */
export function newWorking(draft: Draft, campaign: { periodStart: string; periodEnd: string }, today: string, newId: () => string): Working {
  const first = closuresOf(draft).length === 0;
  return { id: newId(), mode: "create", label: "Holiday closure", holidayId: null, days: first ? suggestedDays(campaign, today) : null, option: DEFAULT_CALL_OPTION, forwardNumber: "", greeting: { text: "", edited: false } };
}

/**
 * An existing closure opened for changes, exactly as saved. Pass the wording we would suggest for it today so an
 * untouched greeting keeps following the dates (and a hand-edited one is never replaced).
 */
export function workingFrom(draft: Draft, p: Period, suggested: string | null = null): Working {
  const own = p.calls?.greetingText;
  const legacyText = draft.greetingMode === "audio" || draft.greetingMode === "assist" ? null : { text: draft.greetingText, edited: draft.greetingEdited || draft.greetingMode === "custom" };
  return {
    id: p.id,
    mode: "edit",
    label: p.label || "Holiday closure",
    holidayId: p.holidayId,
    days: daysFromPeriod(p),
    option: p.calls?.option ?? draft.callOption ?? DEFAULT_CALL_OPTION,
    forwardNumber: p.calls?.forwardNumber ?? (p.calls ? "" : draft.forwardNumber),
    greeting: own !== undefined ? { text: own, edited: suggested === null || own.trim() !== suggested.trim() } : legacyText,
  };
}

const plainRange = (first: string, last: string) => (first === last ? formatDate(first, { weekday: false }) : `${formatDate(first, { weekday: false })} to ${formatDate(last, { weekday: false })}`);

/** Why the chosen days can't be used yet (null when fine). Names the arrangement they clash with, by its real dates. */
export function workingProblem(w: Pick<Working, "id" | "days">, draft: Draft, ctx: { timezone: string; today: string }): string | null {
  const days = w.days;
  if (!days || !days.first || !days.last) return "Choose the first and last day your business will be closed.";
  if (days.last < days.first) return "Your last day closed must be on or after your first day closed.";
  if (days.last < ctx.today) return "These dates have already passed.";
  if (daysBetween(days.first, days.last) > 61) return "That's longer than 62 days. Plan the rest as another closure.";
  const period = periodFromDays(days, { id: w.id, label: "Holiday closure", holidayId: null });
  const first = Object.values(arrangementErrors(period, ctx)).find(Boolean);
  if (first) return first;
  const others = draft.periods.filter((p) => p.id !== w.id);
  const hit = findOverlap([...others, period], ctx.timezone);
  if (hit) {
    const other = hit.a.id === w.id ? hit.b : hit.a;
    const when = other.kind === "closed" ? plainRange(daysFromPeriod(other).first, daysFromPeriod(other).last) : plainRange(other.startDate, other.endDate);
    return `You've already planned ${other.kind === "closed" ? "a closure" : "different opening hours"} for ${when}. Please choose dates that don't overlap.`;
  }
  return null;
}

/** Forwarding needs a number; a message needs wording. Messages in plain words, keyed by the field they belong beside. */
export function callProblems(w: Working): { forwardNumber?: string; greeting?: string } {
  const out: { forwardNumber?: string; greeting?: string } = {};
  if (w.option === "forward" && !checkForwardingNumber(w.forwardNumber).ok) {
    const check = checkForwardingNumber(w.forwardNumber);
    out.forwardNumber = w.forwardNumber.trim() && !check.ok ? check.error : "Enter the phone number you want calls sent to.";
  }
  if (wantsGreetingFor(w.option) && w.greeting && w.greeting.text.trim().length < 10) out.greeting = "Add the greeting callers will hear.";
  return out;
}

/** Forwarding needs a number, not wording; the other message options need a greeting the customer can see and edit. */
export function wantsGreetingFor(option: CallOption): boolean {
  return needsGreeting(option) && option !== "forward";
}

/** Whether a greeting is stored with the closure. Forwarding closures keep the standard wording too, so technicians always have it. */
function storesGreeting(option: CallOption): boolean {
  return needsGreeting(option);
}

/** Copies the earliest closure's call handling and greeting to the request-level fields that older readers use. Deterministic, and never changes another closure. */
export function mirrorPrimary(draft: Draft): Draft {
  const p = primaryClosure(draft);
  if (!p?.calls) return draft;
  const next: Draft = { ...draft, callOption: p.calls.option, forwardNumber: p.calls.option === "forward" ? p.calls.forwardNumber : "", callInstructions: p.calls.instructions };
  if (p.calls.greetingText !== undefined) {
    next.greetingText = p.calls.greetingText;
    next.greetingMode = "custom";
    next.greetingEdited = true;
    next.greetingAudio = null;
  }
  return next;
}

/** Writes a finished closure to the draft: replaces the closure with the same id, or adds it. Every other arrangement stays as it was. */
export function commitWorking(draft: Draft, w: Working): Draft {
  if (!w.days) return draft;
  const existing = draft.periods.find((p) => p.id === w.id);
  const built = periodFromDays(w.days, { id: w.id, label: existing?.label || w.label, holidayId: existing?.holidayId ?? w.holidayId });
  const calls: NonNullable<Period["calls"]> = { option: w.option, forwardNumber: w.option === "forward" ? w.forwardNumber : "", instructions: existing?.calls?.instructions ?? "" };
  if (storesGreeting(w.option) && w.greeting) calls.greetingText = w.greeting.text;
  const period: Period = { ...built, calls };
  const periods = existing ? draft.periods.map((p) => (p.id === w.id ? period : p)) : [...draft.periods, period];
  return mirrorPrimary({ ...draft, periods, operation: deriveOperation(periods, draft.customHours) });
}

/** Takes one closure off the draft. Nothing else changes. */
export function removeClosure(draft: Draft, id: string): Draft {
  const periods = draft.periods.filter((p) => p.id !== id);
  return mirrorPrimary({ ...draft, periods, operation: deriveOperation(periods, draft.customHours) });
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
