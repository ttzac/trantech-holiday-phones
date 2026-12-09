"use server";

import { assertStaff, PermissionError } from "@/lib/auth/staff";
import { logError } from "@/lib/http";
import type { Draft, ValidationIssue } from "@/lib/portal/schema";
import { markOwnPlanApplied, publishOwnPlan, saveOwnHours, getOwnRevision } from "@/lib/staff/own-hours";
import type { OwnHoursRow } from "@/lib/staff/own-hours-logic";

export type PublishActionResult =
  | { ok: true; revisionNumber: number; version: number; savedAt: string }
  | { ok: false; error: string; issues?: ValidationIssue[]; conflict?: { version: number; draft: Draft } };

const UNAVAILABLE = "Something went wrong. Please try again.";

export async function publishPlanAction(draft: unknown, baseVersion: number, note: string): Promise<PublishActionResult> {
  try {
    const staff = await assertStaff("operate");
    const r = await publishOwnPlan(staff, draft, baseVersion, note || null);
    if (r.ok) return { ok: true, revisionNumber: r.revisionNumber, version: r.version, savedAt: new Date().toISOString() };
    if (r.reason === "invalid") return { ok: false, error: "Some arrangements need attention before they can be saved.", issues: r.issues };
    if (r.reason === "unchanged") return { ok: false, error: "Nothing has changed since the last saved version." };
    return { ok: false, error: "Someone else changed these arrangements. Load the latest version first.", conflict: { version: r.version, draft: r.draft } };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message };
    logError("our-hours.publish", e);
    return { ok: false, error: UNAVAILABLE };
  }
}

export async function markAppliedAction(revisionNumber: number): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const staff = await assertStaff("operate");
    const r = await markOwnPlanApplied(staff, Number(revisionNumber));
    if (r.ok) return { ok: true };
    return { ok: false, error: r.reason === "older" ? "That version, or a newer one, is already recorded as applied." : "That saved version no longer exists." };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message };
    logError("our-hours.applied", e);
    return { ok: false, error: UNAVAILABLE };
  }
}

export async function saveHoursAction(rows: OwnHoursRow[]): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const staff = await assertStaff("operate");
    if (!Array.isArray(rows) || rows.length > 7) return { ok: false, error: "Those hours could not be read." };
    const r = await saveOwnHours(staff, rows.map((x) => ({ weekday: Number(x.weekday), isClosed: Boolean(x.isClosed), opens: x.opens || null, closes: x.closes || null })));
    if (r.ok) return { ok: true };
    return { ok: false, error: Object.values(r.errors)[0] ?? "Check the hours and try again." };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message };
    logError("our-hours.hours", e);
    return { ok: false, error: UNAVAILABLE };
  }
}

export async function loadRevisionAction(revisionNumber: number) {
  try {
    const staff = await assertStaff("view");
    return await getOwnRevision(staff, Number(revisionNumber));
  } catch (e) {
    logError("our-hours.revision", e);
    return null;
  }
}
