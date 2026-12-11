import { z } from "zod";
import { checkForwardingNumber } from "../phone";
import { AUDIO_TYPES, GREETING_AUDIO_MAX_BYTES } from "./audio";
import { daysBetween, isValidDate, isValidTime, zonedToUtc } from "../time";

/** Shared by the client portal (browser) and the server. The server always re-validates. */

/** The most arrangements one request can hold (a server limit). */
export const MAX_PERIODS = 12;

export const OPERATIONS = ["normal", "closed", "reduced", "custom"] as const;
export const CALL_OPTIONS = [
  "greeting_voicemail",
  "greeting_only",
  "forward",
  "message_disconnect",
  "existing",
  "custom",
  "recommend",
] as const;
export type CallOption = (typeof CALL_OPTIONS)[number];

export const CALL_OPTION_LABELS: Record<CallOption | "normal", string> = {
  normal: "Phones work as normal",
  greeting_voicemail: "Play a holiday greeting, then take a voicemail",
  greeting_only: "Play a holiday greeting only",
  forward: "Forward calls to another number",
  message_disconnect: "Play a message, then end the call",
  existing: "Use our existing holiday arrangement",
  custom: "Something else — I'll describe it",
  recommend: "Ask TranTech to recommend an arrangement",
};

/** Call options that need greeting wording from the client. */
export function needsGreeting(option: CallOption | undefined): boolean {
  return option === "greeting_voicemail" || option === "greeting_only" || option === "message_disconnect" || option === "forward";
}

const id = z.string().min(1).max(64);
const shortText = (max: number) => z.string().max(max).transform((s) => s.replace(/\r\n/g, "\n"));

export const periodSchema = z.object({
  id,
  kind: z.enum(["closed", "reduced_hours"]),
  label: shortText(80).optional().default(""),
  holidayId: z.string().uuid().nullable().optional().default(null),
  startDate: z.string().default(""),
  startTime: z.string().default(""),
  endDate: z.string().default(""),
  endTime: z.string().default(""),
  dailyOpen: z.string().optional().default(""),
  dailyClose: z.string().optional().default(""),
  calls: z.object({
    option: z.enum(CALL_OPTIONS),
    forwardNumber: shortText(40).default(""),
    instructions: shortText(1500).default(""),
    /**
     * What callers hear during THIS period. Optional and additive: payloads saved before it existed have none,
     * and for them the request-level greeting (draft.greetingText / greetingAudio) still applies. An explicit
     * empty string means "written here, left blank" and is not the same as missing.
     */
    greetingText: shortText(1200).optional(),
  }).optional(),
});
export type Period = z.infer<typeof periodSchema>;

export const greetingAudioSchema = z.object({
  id: z.string().uuid(),
  durationMs: z.number().int().min(0).max(600_000).nullable().default(null),
  bytes: z.number().int().min(1).max(GREETING_AUDIO_MAX_BYTES),
  contentType: z.enum(AUDIO_TYPES),
  source: z.enum(["recorded", "uploaded"]),
  name: z.string().max(200).default(""),
});
export type GreetingAudio = z.infer<typeof greetingAudioSchema>;

export const draftSchema = z.object({
  operation: z.enum(OPERATIONS).nullable().default(null),
  periods: z.array(periodSchema).max(MAX_PERIODS).default([]),
  /**
   * Public holidays the client chose that sit inside a longer closure right now. They aren't in
   * `periods` (that would overlap), but come back if the closure is shortened or removed, so a
   * selection is never silently lost. Staff and validation ignore this; `periods` is the schedule.
   */
  keptHolidays: z.array(periodSchema).max(30).default([]),
  customHours: shortText(1500).default(""),
  scope: z
    .object({ mode: z.enum(["all", "selected"]).default("all"), locationIds: z.array(z.string().uuid()).max(50).default([]), phoneSystemIds: z.array(z.string().uuid()).max(50).default([]) })
    .default({ mode: "all", locationIds: [], phoneSystemIds: [] }),
  callOption: z.enum(CALL_OPTIONS).nullable().default(null),
  forwardNumber: shortText(40).default(""),
  callInstructions: shortText(1500).default(""),
  greetingMode: z.enum(["template", "custom", "previous", "assist", "audio"]).default("template"),
  templateId: z.string().uuid().nullable().default(null),
  greetingText: shortText(1200).default(""),
  greetingEdited: z.boolean().default(false),
  /** A recorded or uploaded greeting (mode "audio"). The id points at app.greeting_audio; the server re-checks it. */
  greetingAudio: greetingAudioSchema.nullable().default(null),
  emergencyContact: shortText(120).default(""),
  contactName: shortText(120).default(""),
  contactEmail: shortText(200).default(""),
  contactPhone: shortText(40).default(""),
  notes: shortText(1500).default(""),
  step: z.number().int().min(1).max(4).default(1),
});
export type Draft = z.infer<typeof draftSchema>;

export const emptyDraft = (): Draft => draftSchema.parse({});

export function callOptionsForDraft(draft: Draft): (CallOption | undefined)[] {
  const fallback = draft.callOption ?? undefined;
  return draft.periods.length ? draft.periods.map((p) => p.calls?.option ?? fallback) : [fallback];
}

/**
 * The greeting wording a period will use: its own if it has one, otherwise the request-level text.
 * `own` tells callers which, so a request-level greeting never silently overwrites an explicit one.
 */
export function greetingForPeriod(draft: Draft, p: Period): { text: string; own: boolean } {
  if (p.calls?.greetingText !== undefined) return { text: p.calls.greetingText, own: true };
  return { text: draft.greetingText, own: false };
}

export function draftNeedsGreeting(draft: Draft): boolean {
  return draft.operation !== "normal" && callOptionsForDraft(draft).some(needsGreeting);
}

/** Whether any period still relies on the request-level greeting (it has none of its own). */
export function draftNeedsRequestGreeting(draft: Draft): boolean {
  if (draft.operation === "normal") return false;
  if (draft.periods.length === 0) return needsGreeting(draft.callOption ?? undefined);
  return draft.periods.some((p) => needsGreeting(p.calls?.option ?? draft.callOption ?? undefined) && p.calls?.greetingText === undefined);
}

export type ValidationIssue = { path: string; message: string; step: 1 | 2 | 3 | 4 };

export type ResolvedPeriod = Period & { startsAt: Date; endsAt: Date };

/** Full validation for submission. Returns issues keyed to the step that should be fixed. */
export function validateForSubmit(
  draft: Draft,
  ctx: { timezone: string; campaignStart: string; campaignEnd: string; today: string; allowedLocationIds: string[]; allowedPhoneSystemIds: string[] },
): { issues: ValidationIssue[]; periods: ResolvedPeriod[] } {
  const issues: ValidationIssue[] = [];
  const periods: ResolvedPeriod[] = [];
  const add = (step: ValidationIssue["step"], path: string, message: string) => issues.push({ step, path, message });

  if (!draft.operation) add(1, "operation", "Add your dates, or tell us you're open as normal.");

  if (draft.operation === "closed" || draft.operation === "reduced") {
    if (draft.periods.length === 0) add(1, "periods", "Add at least one date range.");
  }
  if (draft.operation === "custom" && draft.periods.length === 0 && draft.customHours.trim().length < 5) {
    add(1, "customHours", "Describe your hours, or add date ranges.");
  }

  if (draft.operation && draft.operation !== "normal") {
    draft.periods.forEach((p, i) => {
      const at = `periods.${i}`;
      if (!isValidDate(p.startDate)) return add(1, `${at}.startDate`, "Enter the first date.");
      if (!isValidDate(p.endDate)) return add(1, `${at}.endDate`, "Enter the last date.");
      if (p.endDate < p.startDate) return add(1, `${at}.endDate`, "The end date is before the start date.");
      if (p.endDate < ctx.today) return add(1, `${at}.endDate`, "These dates are in the past.");
      if (daysBetween(p.startDate, p.endDate) > 62) return add(1, `${at}.endDate`, "Date ranges can be up to 62 days. Split longer closures.");
      if (p.kind === "closed") {
        if (!isValidTime(p.startTime)) return add(1, `${at}.startTime`, "Enter the closing time.");
        if (!isValidTime(p.endTime)) return add(1, `${at}.endTime`, "Enter the reopening time.");
        const startsAt = zonedToUtc(p.startDate, p.startTime, ctx.timezone);
        const endsAt = zonedToUtc(p.endDate, p.endTime, ctx.timezone);
        if (endsAt <= startsAt) return add(1, `${at}.endTime`, "Reopening must be after closing.");
        periods.push({ ...p, startsAt, endsAt });
      } else {
        if (!isValidTime(p.dailyOpen ?? "")) return add(1, `${at}.dailyOpen`, "Enter the opening time.");
        if (!isValidTime(p.dailyClose ?? "")) return add(1, `${at}.dailyClose`, "Enter the closing time.");
        if ((p.dailyClose ?? "") <= (p.dailyOpen ?? "")) return add(1, `${at}.dailyClose`, "Closing time must be after opening time.");
        const startsAt = zonedToUtc(p.startDate, "00:00", ctx.timezone);
        const endsAt = zonedToUtc(p.endDate, "24:00", ctx.timezone);
        periods.push({ ...p, startsAt, endsAt });
      }
    });
    const sorted = [...periods].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startsAt < sorted[i - 1].endsAt) {
        add(1, "periods", "Two of your date ranges overlap. Adjust them so each day is covered once.");
        break;
      }
    }
  }

  if (draft.scope.mode === "selected") {
    const loc = draft.scope.locationIds.filter((l) => ctx.allowedLocationIds.includes(l));
    const sys = draft.scope.phoneSystemIds.filter((s) => ctx.allowedPhoneSystemIds.includes(s));
    if (loc.length + sys.length === 0) add(1, "scope", "Choose at least one location or phone system.");
    if (loc.length !== draft.scope.locationIds.length || sys.length !== draft.scope.phoneSystemIds.length) {
      add(1, "scope", "One of the selected locations is not part of this request.");
    }
  }

  if (draft.operation && draft.operation !== "normal") {
    const usesDefault = draft.periods.length === 0 || draft.periods.some((p) => !p.calls);
    draft.periods.forEach((p, index) => {
      if (!p.calls) return;
      const path = "periods." + index + ".calls.";
      const period = p.label || p.startDate;
      if (p.calls.option === "forward") {
        const check = checkForwardingNumber(p.calls.forwardNumber);
        if (!check.ok) add(2, path + "forwardNumber", period + ": " + check.error);
      }
      if (p.calls.option === "custom" && p.calls.instructions.trim().length < 5) {
        add(2, path + "instructions", period + ": tell us what should happen to calls.");
      }
    });
    if (usesDefault && !draft.callOption) add(2, "callOption", "Choose what should happen to incoming calls.");
    if (usesDefault && draft.callOption === "forward") {
      const check = checkForwardingNumber(draft.forwardNumber);
      if (!check.ok) add(2, "forwardNumber", check.error);
    }
    if (usesDefault && draft.callOption === "custom" && draft.callInstructions.trim().length < 5) {
      add(2, "callInstructions", "Tell us what should happen to calls.");
    }
    // Greeting: each period that plays a message needs wording. A period with its own text is checked on its own;
    // periods without one (saved before per-period greetings) fall back to the request-level greeting.
    const own = draft.periods.filter((p) => p.calls && needsGreeting(p.calls.option) && p.calls.greetingText !== undefined);
    own.forEach((p) => {
      if ((p.calls?.greetingText ?? "").trim().length < 10) add(3, "periods." + draft.periods.indexOf(p) + ".calls.greetingText", (p.label || p.startDate) + ": add the greeting callers will hear.");
    });
    const inherits = draftNeedsRequestGreeting(draft);
    if (inherits && draft.greetingMode === "audio") {
      if (!draft.greetingAudio) add(3, "greetingAudio", "Record or upload your greeting, or choose another way to give it to us.");
    } else if (inherits && draft.greetingMode !== "assist") {
      if (draft.greetingText.trim().length < 10) add(3, "greetingText", "Add the greeting callers will hear, or ask us to write it.");
    }
  }

  return { issues, periods };
}

/** Whether a change between two submitted drafts should send the request back for review. */
export function isMaterialChange(prev: Draft | null, next: Draft): boolean {
  if (!prev) return true;
  const pick = (d: Draft) =>
    JSON.stringify([d.operation, d.periods.map((p) => ({ ...p, id: "" })), d.customHours, d.scope, d.callOption, d.forwardNumber, d.callInstructions, d.greetingMode, d.greetingText.trim(), d.greetingAudio?.id ?? null, d.emergencyContact]);
  return pick(prev) !== pick(next);
}
