import type { Draft, Period } from "../portal/schema";

/**
 * Pure comparison of two request revisions, for the staff "what changed" view.
 * Arrangements are matched by id (the portal keeps ids stable when a client edits one), then by
 * public-holiday id for anything left over.
 */

export type PeriodField = "kind" | "label" | "startDate" | "startTime" | "endDate" | "endTime" | "dailyOpen" | "dailyClose" | "calls";
const FIELDS: Exclude<PeriodField, "calls">[] = ["kind", "label", "startDate", "startTime", "endDate", "endTime", "dailyOpen", "dailyClose"];

export type PeriodChange =
  | { type: "added"; before: null; after: Period; fields: [] }
  | { type: "removed"; before: Period; after: null; fields: [] }
  | { type: "changed"; before: Period; after: Period; fields: PeriodField[] }
  | { type: "unchanged"; before: Period; after: Period; fields: [] };

export type ValueChange = { changed: boolean; before: string; after: string };

export type RevisionDiff = {
  periods: PeriodChange[];
  callOption: ValueChange;
  forwardNumber: ValueChange;
  callInstructions: ValueChange;
  greeting: ValueChange;
  notes: ValueChange;
  /** True when anything a technician would need to redo differs. */
  hasChanges: boolean;
};

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "") === (b ?? "");
const value = (before: string | null | undefined, after: string | null | undefined): ValueChange => ({ changed: !same(before, after), before: before ?? "", after: after ?? "" });

function greetingKey(d: Draft, text: string | null): string {
  return d.greetingMode === "audio" && d.greetingAudio ? `audio:${d.greetingAudio.id}` : (text ?? d.greetingText ?? "").trim();
}

export function diffRevisions(
  prev: { draft: Draft; greetingText: string | null },
  next: { draft: Draft; greetingText: string | null },
): RevisionDiff {
  const before = [...prev.draft.periods];
  const out: PeriodChange[] = [];
  const unmatchedAfter: Period[] = [];

  for (const a of next.draft.periods) {
    let i = before.findIndex((b) => b.id === a.id);
    if (i < 0) {
      unmatchedAfter.push(a);
      continue;
    }
    const [b] = before.splice(i, 1);
    i = -1;
    out.push(compare(b!, a));
  }
  for (const a of unmatchedAfter) {
    const i = a.holidayId ? before.findIndex((b) => b.holidayId === a.holidayId) : -1;
    if (i >= 0) {
      const [b] = before.splice(i, 1);
      out.push(compare(b!, a));
    } else out.push({ type: "added", before: null, after: a, fields: [] });
  }
  for (const b of before) out.push({ type: "removed", before: b, after: null, fields: [] });

  const key = (c: PeriodChange) => (c.after ?? c.before).startDate;
  out.sort((x, y) => key(x).localeCompare(key(y)));

  const callOption = value(prev.draft.callOption, next.draft.callOption);
  const forwardNumber = value(prev.draft.forwardNumber, next.draft.forwardNumber);
  const callInstructions = value(prev.draft.callInstructions.trim(), next.draft.callInstructions.trim());
  const g0 = greetingKey(prev.draft, prev.greetingText);
  const g1 = greetingKey(next.draft, next.greetingText);
  const greeting: ValueChange = { changed: g0 !== g1, before: g0, after: g1 };
  const notes = value(prev.draft.notes.trim(), next.draft.notes.trim());
  const hasChanges = out.some((c) => c.type !== "unchanged") || callOption.changed || forwardNumber.changed || callInstructions.changed || greeting.changed || prev.draft.customHours.trim() !== next.draft.customHours.trim();
  return { periods: out, callOption, forwardNumber, callInstructions, greeting, notes, hasChanges };
}

function compare(b: Period, a: Period): PeriodChange {
  const fields: PeriodField[] = FIELDS.filter((f) => !same(b[f], a[f]));
  if (JSON.stringify(b.calls) !== JSON.stringify(a.calls)) fields.push("calls");
  return fields.length ? { type: "changed", before: b, after: a, fields } : { type: "unchanged", before: b, after: a, fields: [] };
}
