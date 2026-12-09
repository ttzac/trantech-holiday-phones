import { arrangementStatuses } from "../portal/calendar-model";
import { deriveOperation } from "../portal/arrangements";
import type { ArrangementStatus } from "../portal/request-types";
import { validateForSubmit, type Draft, type Period, type ValidationIssue } from "../portal/schema";
import { isValidTime } from "../time";

/** Pure logic for TranTech's own hours and arrangements (no I/O, safe in the browser and in tests). */

export type OwnHoursRow = { weekday: number; isClosed: boolean; opens: string | null; closes: string | null };

/** Fields that never matter when comparing two plans (wizard step, client contact details). */
const comparable = (d: Draft) => JSON.stringify({ ...d, step: 0, contactName: "", contactEmail: "", contactPhone: "" });

/** True when two drafts would produce a different saved revision. */
export function planDiffers(a: Draft | null, b: Draft | null): boolean {
  if (!a || !b) return a !== b;
  return comparable(a) !== comparable(b);
}

/** Nothing arranged and nothing chosen: a revision of this would say nothing. */
export function isEmptyPlan(d: Draft): boolean {
  return d.periods.length === 0 && !d.callOption && !d.customHours.trim();
}

/**
 * Validation before a revision is saved. Reuses the portal's rules (dates, times, overlaps, call handling,
 * greeting) with TranTech's timezone and no client scope. Past arrangements are not rejected: they are history.
 */
export function validateOwnPlan(draft: Draft, timezone: string): ValidationIssue[] {
  const operation = draft.periods.length === 0 ? "normal" : deriveOperation(draft.periods, draft.customHours);
  const { issues } = validateForSubmit({ ...draft, operation, scope: { mode: "all", locationIds: [], phoneSystemIds: [] } }, {
    timezone,
    campaignStart: "",
    campaignEnd: "",
    today: "1900-01-01",
    allowedLocationIds: [],
    allowedPhoneSystemIds: [],
  });
  return issues;
}

/** Validates the weekly hours. Returns a message per weekday with a problem. */
export function validateOwnHours(rows: OwnHoursRow[]): Record<number, string> {
  const errors: Record<number, string> = {};
  const seen = new Set<number>();
  for (const r of rows) {
    if (!Number.isInteger(r.weekday) || r.weekday < 0 || r.weekday > 6) {
      errors[r.weekday] = "Not a day of the week.";
      continue;
    }
    if (seen.has(r.weekday)) errors[r.weekday] = "Listed twice.";
    seen.add(r.weekday);
    if (r.isClosed) continue;
    if (!r.opens || !r.closes || !isValidTime(r.opens) || !isValidTime(r.closes)) errors[r.weekday] = "Choose when you open and close, or mark the day closed.";
    else if (r.opens >= r.closes) errors[r.weekday] = "Closing time must be after opening time.";
  }
  return errors;
}

/**
 * Where each arrangement stands: "draft" (unsaved), "requested" (in the latest saved revision; shown as
 * Saved) or "confirmed" (identical in the revision a technician recorded as applied in Maxo; shown as Applied).
 */
export function ownStatuses(draftPeriods: Period[], saved: Period[] | null, applied: Period[] | null): Record<string, ArrangementStatus> {
  const savedStatus = arrangementStatuses(draftPeriods, saved, "", "submitted");
  const appliedStatus = arrangementStatuses(draftPeriods, applied, "completed", "submitted");
  const out: Record<string, ArrangementStatus> = {};
  for (const p of draftPeriods) out[p.id] = appliedStatus[p.id] === "confirmed" ? "confirmed" : savedStatus[p.id] === "requested" ? "requested" : "draft";
  return out;
}

export const OWN_STATUS_LABEL: Record<ArrangementStatus, string> = { draft: "Unsaved", requested: "Saved", confirmed: "Applied in Maxo" };
